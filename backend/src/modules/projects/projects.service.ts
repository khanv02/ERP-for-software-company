import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CreateProjectInput,
  CursorQuery,
  Paginated,
  Project,
  UpdateProjectInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import {
  hasAllProjectsScope,
  hasPermission,
} from '../../common/security/permissions.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { AppException, assertNonEmptyPatch } from '../../common/http/errors.js';
import { RedisService } from '../../common/infra/redis.service.js';
import {
  fetchProfileNames,
  fetchProjectLoggedHours,
  toProject,
  type ProjectRow,
} from './projects.shared.js';

interface ProjectDirectoryRow {
  id: string;
  code: string;
  name: string;
  status: Project['status'];
  created_at: string;
}

const PROJECT_COLUMNS =
  'id, code, name, client_name, pm_id, budget_hours, budget_usd, billing_rate_usd, status, created_at';

const PROJECT_DIRECTORY_COLUMNS = 'id, code, name, status, created_at';

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async listProjects(user: AuthUser, query: CursorQuery): Promise<Paginated<Project>> {
    const canReadAll = hasAllProjectsScope(user);
    const canManageOwn = hasPermission(user, 'projects:manage_own');
    if (!canReadAll && !canManageOwn) {
      // Least-privilege projection: employees/basic roles only need project code & name for timesheet selection.
      return this.db.withAdminTransaction(async (client) => {
        const where: string[] = [];
        const params: unknown[] = [];
        if (query.q) {
          params.push(buildIlikePattern(query.q));
          where.push(unaccentLike("code || ' ' || name", params.length));
        }
        const { items, meta } = await paginateQuery<ProjectDirectoryRow>(client, {
          baseSql: `SELECT ${PROJECT_DIRECTORY_COLUMNS} FROM public.projects`,
          where,
          params,
          query,
        });
        return {
          data: items.map((row) => ({
            id: row.id,
            code: row.code,
            name: row.name,
            clientName: '',
            pmId: user.id,
            pmName: '',
            budgetHours: 0,
            loggedHours: 0,
            budgetUsd: 0,
            billingRateUsd: 0,
            status: row.status,
          })),
          meta,
        };
      });
    }

    const { items, meta } = await this.db.withUserTransaction(user.id, async (client) => {
      // Defense-in-depth PM scoping alongside PostgreSQL RLS (Audit #4)
      const where: string[] = [];
      const params: unknown[] = [];
      if (!canReadAll) {
        params.push(user.id);
        where.push(`pm_id = $${params.length}`);
      }
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        where.push(unaccentLike("code || ' ' || name || ' ' || client_name", params.length));
      }

      return paginateQuery<ProjectRow>(client, {
        baseSql: `SELECT ${PROJECT_COLUMNS} FROM public.projects`,
        where,
        params,
        query,
      });
    });

    const [hoursMap, pmNames] = await Promise.all([
      fetchProjectLoggedHours(this.db, items.map((p) => p.id)),
      fetchProfileNames(this.db, items.map((p) => p.pm_id)),
    ]);

    return {
      data: items.map((row) =>
        toProject(row, hoursMap.get(row.id) ?? 0, pmNames.get(row.pm_id) ?? ''),
      ),
      meta,
    };
  }

  async createProject(user: AuthUser, input: CreateProjectInput): Promise<Project> {
    if (!hasPermission(user, 'projects:manage_all') && input.pmId !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'PM can only create projects assigned to themselves',
      );
    }

    const row = await this.db.withUserTransaction(user.id, async (client) => {
      const res = await client.query<ProjectRow>(
        `INSERT INTO public.projects (
           code, name, client_name, pm_id, budget_hours, budget_usd, billing_rate_usd, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING ${PROJECT_COLUMNS}`,
        [
          input.code,
          input.name,
          input.clientName,
          input.pmId,
          input.budgetHours,
          input.budgetUsd,
          input.billingRateUsd ?? 0,
          input.status,
        ],
      );
      return res.rows[0];
    });

    await this.redis.bumpReportsVersion('projects', 'search');

    const pmNames = await fetchProfileNames(this.db, [row.pm_id]);
    return toProject(row, 0, pmNames.get(row.pm_id) ?? '');
  }

  async updateProject(
    user: AuthUser,
    id: string,
    input: UpdateProjectInput,
  ): Promise<Project> {
    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = input.name;
    if (input.clientName !== undefined) patch.client_name = input.clientName;
    if (input.pmId !== undefined) patch.pm_id = input.pmId;
    if (input.budgetHours !== undefined) patch.budget_hours = input.budgetHours;
    if (input.budgetUsd !== undefined) patch.budget_usd = input.budgetUsd;
    if (input.billingRateUsd !== undefined) patch.billing_rate_usd = input.billingRateUsd;
    if (input.status !== undefined) patch.status = input.status;
    assertNonEmptyPatch(patch);

    const canManageAll = hasPermission(user, 'projects:manage_all');
    if (!canManageAll && input.pmId !== undefined && input.pmId !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'PM cannot reassign a project to another manager',
      );
    }

    const row = await this.db.withUserTransaction(user.id, async (client) => {
      const keys = Object.keys(patch);
      const setSql = keys.map((col, idx) => `${col} = $${idx + 1}`).join(', ');
      const values = keys.map((col) => patch[col]);
      values.push(id);
      let whereSql = `id = $${values.length}`;

      // Defense-in-depth PM scoping alongside PostgreSQL RLS (Audit #4)
      if (!canManageAll) {
        values.push(user.id);
        whereSql += ` AND pm_id = $${values.length}`;
      }

      const res = await client.query<ProjectRow>(
        `UPDATE public.projects SET ${setSql} WHERE ${whereSql} RETURNING ${PROJECT_COLUMNS}`,
        values,
      );
      const updated = res.rows[0];
      if (!updated) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Project not found');
      }
      return updated;
    });

    await this.redis.bumpReportsVersion('projects', 'search');

    const [hoursMap, pmNames] = await Promise.all([
      fetchProjectLoggedHours(this.db, [id]),
      fetchProfileNames(this.db, [row.pm_id]),
    ]);
    return toProject(row, hoursMap.get(id) ?? 0, pmNames.get(row.pm_id) ?? '');
  }
}
