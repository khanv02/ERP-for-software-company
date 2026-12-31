import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CreateProjectTaskInput,
  Paginated,
  ProjectTask,
  TaskQuery,
  UpdateProjectTaskInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import {
  hasAllProjectsScope,
  hasPermission,
} from '../../common/security/permissions.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { AppException, assertNonEmptyPatch } from '../../common/http/errors.js';
import { RedisService } from '../../common/infra/redis.service.js';
import { fetchProfileNames, fetchProjectCodes } from './projects.shared.js';

interface ProjectTaskRow {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: ProjectTask['status'];
  priority: ProjectTask['priority'];
  assignee_id: string | null;
  due_date: string | null;
  position: string | number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

const PROJECT_TASK_COLUMNS =
  'id, project_id, title, description, status, priority, assignee_id, due_date, position, created_by, created_at, updated_at';

const EMPLOYEE_ALLOWED_TASK_FIELDS = new Set(['status', 'position']);

function toProjectTask(
  row: ProjectTaskRow,
  projectCode = '',
  assigneeName = '',
): ProjectTask {
  return {
    id: row.id,
    projectId: row.project_id,
    projectCode,
    title: row.title,
    description: row.description ?? null,
    status: row.status,
    priority: row.priority,
    assigneeId: row.assignee_id ?? null,
    assigneeName,
    dueDate: row.due_date ?? null,
    position: Number(row.position),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

@Injectable()
export class ProjectTasksService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  private async hydrateTask(row: ProjectTaskRow): Promise<ProjectTask> {
    const [codes, names] = await Promise.all([
      fetchProjectCodes(this.db, [row.project_id]),
      fetchProfileNames(this.db, row.assignee_id ? [row.assignee_id] : []),
    ]);
    return toProjectTask(
      row,
      codes.get(row.project_id) ?? '',
      row.assignee_id ? (names.get(row.assignee_id) ?? '') : '',
    );
  }

  async listTasks(user: AuthUser, query: TaskQuery): Promise<Paginated<ProjectTask>> {
    const { items, meta } = await this.db.withUserTransaction(user.id, async (client) => {
      const where: string[] = [];
      const params: unknown[] = [];

      // Defense-in-depth explicit scoping alongside PostgreSQL RLS
      if (!hasAllProjectsScope(user)) {
        if (hasPermission(user, 'projects:manage_own')) {
          params.push(user.id);
          where.push(
            `(t.assignee_id = $${params.length} OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = t.project_id AND p.pm_id = $${params.length}))`,
          );
        } else {
          params.push(user.id);
          where.push(`t.assignee_id = $${params.length}`);
        }
      }

      if (query.projectId) {
        params.push(query.projectId);
        where.push(`t.project_id = $${params.length}`);
      }
      if (query.status) {
        params.push(query.status);
        where.push(`t.status = $${params.length}`);
      }
      if (query.assigneeId) {
        params.push(query.assigneeId);
        where.push(`t.assignee_id = $${params.length}`);
      }
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        where.push(
          unaccentLike(
            "t.title || ' ' || coalesce(t.description, '') || ' ' || t.status || ' ' || t.priority",
            params.length,
          ),
        );
      }

      return paginateQuery<ProjectTaskRow>(client, {
        baseSql: `SELECT ${PROJECT_TASK_COLUMNS} FROM public.project_tasks t`,
        where,
        params,
        alias: 't',
        query,
      });
    });

    const [codes, names] = await Promise.all([
      fetchProjectCodes(this.db, items.map((t) => t.project_id)),
      fetchProfileNames(
        this.db,
        items.map((t) => t.assignee_id).filter((id): id is string => Boolean(id)),
      ),
    ]);

    return {
      data: items.map((row) =>
        toProjectTask(
          row,
          codes.get(row.project_id) ?? '',
          row.assignee_id ? (names.get(row.assignee_id) ?? '') : '',
        ),
      ),
      meta,
    };
  }

  async createTask(user: AuthUser, input: CreateProjectTaskInput): Promise<ProjectTask> {
    const canManageAll = hasPermission(user, 'projects:manage_all');
    if (!canManageAll && !hasPermission(user, 'projects:manage_own')) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have permission to create project tasks',
      );
    }

    const projRes = await this.db.adminQuery<{ id: string; pm_id: string }>(
      'SELECT id, pm_id FROM public.projects WHERE id = $1',
      [input.projectId],
    );
    const project = projRes.rows[0];
    if (!project) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Project not found');
    }
    if (!canManageAll && project.pm_id !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'PM can only create tasks for projects they manage',
      );
    }

    const row = await this.db.withUserTransaction(user.id, async (client) => {
      const res = await client.query<ProjectTaskRow>(
        `INSERT INTO public.project_tasks (
           project_id, title, description, status, priority, assignee_id, due_date, position, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9)
         RETURNING ${PROJECT_TASK_COLUMNS}`,
        [
          input.projectId,
          input.title,
          input.description ?? null,
          input.status ?? 'todo',
          input.priority ?? 'medium',
          input.assigneeId ?? null,
          input.dueDate ?? null,
          input.position ?? 0,
          user.id,
        ],
      );
      return res.rows[0];
    });

    await this.redis.bumpReportsVersion('search');

    const created = await this.hydrateTask(row);
    await this.audit.record({
      actor: user,
      action: 'task.create',
      entityType: 'project_task',
      entityId: created.id,
      afterData: created as unknown as Record<string, unknown>,
    });

    return created;
  }

  async updateTask(
    user: AuthUser,
    id: string,
    input: UpdateProjectTaskInput,
  ): Promise<ProjectTask> {
    const canManageAll = hasPermission(user, 'projects:manage_all');
    const canManageOwn = hasPermission(user, 'projects:manage_own');
    const isSelfOnlyRole = !canManageAll && !canManageOwn;

    if (isSelfOnlyRole) {
      const hasForbiddenField = Object.entries(input).some(
        ([key, value]) => value !== undefined && !EMPLOYEE_ALLOWED_TASK_FIELDS.has(key),
      );
      if (hasForbiddenField) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Employees can only update task status or board position',
        );
      }
    }

    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.status !== undefined) patch.status = input.status;
    if (input.priority !== undefined) patch.priority = input.priority;
    if (input.assigneeId !== undefined) patch.assignee_id = input.assigneeId;
    if (input.dueDate !== undefined) patch.due_date = input.dueDate;
    if (input.position !== undefined) patch.position = input.position;
    assertNonEmptyPatch(patch);

    const { beforeRow, afterRow } = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<ProjectTaskRow>(
        `SELECT ${PROJECT_TASK_COLUMNS} FROM public.project_tasks WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Task not found');
      }

      if (isSelfOnlyRole && existing.assignee_id !== user.id) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You can only update tasks assigned to you',
        );
      }

      let pmOwnsProject = false;
      if (!canManageAll && canManageOwn) {
        const ownerRes = await client.query<{ id: string }>(
          `SELECT id FROM public.projects WHERE id = $1 AND pm_id = $2`,
          [existing.project_id, user.id],
        );
        pmOwnsProject = ownerRes.rows.length > 0;
        if (!pmOwnsProject) {
          if (existing.assignee_id !== user.id) {
            throw new AppException(
              HttpStatus.FORBIDDEN,
              'FORBIDDEN',
              'PM can only update tasks for projects they manage or tasks assigned to them',
            );
          }
          const hasForbiddenField = Object.entries(input).some(
            ([key, value]) => value !== undefined && !EMPLOYEE_ALLOWED_TASK_FIELDS.has(key),
          );
          if (hasForbiddenField) {
            throw new AppException(
              HttpStatus.FORBIDDEN,
              'FORBIDDEN',
              'Assigned PMs can only update task status or board position on projects they do not manage',
            );
          }
        }
      }

      const keys = Object.keys(patch);
      const setClauses = keys.map((col, idx) =>
        col === 'due_date' ? `${col} = $${idx + 1}::date` : `${col} = $${idx + 1}`,
      );
      setClauses.push('updated_at = now()');

      const values = keys.map((col) => patch[col]);
      values.push(id);
      let whereSql = `id = $${values.length}`;

      if (isSelfOnlyRole) {
        values.push(user.id);
        whereSql += ` AND assignee_id = $${values.length}`;
      } else if (!canManageAll) {
        values.push(user.id);
        whereSql += pmOwnsProject
          ? ` AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = public.project_tasks.project_id AND p.pm_id = $${values.length})`
          : ` AND assignee_id = $${values.length}`;
      }

      const res = await client.query<ProjectTaskRow>(
        `UPDATE public.project_tasks
         SET ${setClauses.join(', ')}
         WHERE ${whereSql}
         RETURNING ${PROJECT_TASK_COLUMNS}`,
        values,
      );
      const updated = res.rows[0];
      if (!updated) {
        if (!canManageAll && canManageOwn) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'PM can only update tasks for projects they manage or tasks assigned to them',
          );
        }
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Task not found');
      }
      return { beforeRow: existing, afterRow: updated };
    });

    await this.redis.bumpReportsVersion('search');

    const assigneeIds = [beforeRow.assignee_id, afterRow.assignee_id].filter(
      (uid): uid is string => Boolean(uid),
    );
    const [codes, names] = await Promise.all([
      fetchProjectCodes(this.db, [beforeRow.project_id, afterRow.project_id]),
      fetchProfileNames(this.db, assigneeIds),
    ]);
    const before = toProjectTask(
      beforeRow,
      codes.get(beforeRow.project_id) ?? '',
      beforeRow.assignee_id ? (names.get(beforeRow.assignee_id) ?? '') : '',
    );
    const after = toProjectTask(
      afterRow,
      codes.get(afterRow.project_id) ?? '',
      afterRow.assignee_id ? (names.get(afterRow.assignee_id) ?? '') : '',
    );

    await this.audit.record({
      actor: user,
      action: 'task.update',
      entityType: 'project_task',
      entityId: id,
      beforeData: before as unknown as Record<string, unknown>,
      afterData: after as unknown as Record<string, unknown>,
    });

    return after;
  }

  async deleteTask(user: AuthUser, id: string): Promise<{ id: string; deleted: true }> {
    const canManageAll = hasPermission(user, 'projects:manage_all');
    if (!canManageAll && !hasPermission(user, 'projects:manage_own')) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have permission to delete project tasks',
      );
    }

    const deletedRow = await this.db.withUserTransaction(user.id, async (client) => {
      const params: unknown[] = [id];
      let scopeSql = '';
      if (!canManageAll) {
        params.push(user.id);
        scopeSql = ` AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = public.project_tasks.project_id AND p.pm_id = $${params.length})`;
      }

      const res = await client.query<ProjectTaskRow>(
        `DELETE FROM public.project_tasks
         WHERE id = $1${scopeSql}
         RETURNING ${PROJECT_TASK_COLUMNS}`,
        params,
      );
      const row = res.rows[0];
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Task not found');
      }
      return row;
    });

    await this.redis.bumpReportsVersion('search');

    const before = await this.hydrateTask(deletedRow);
    await this.audit.record({
      actor: user,
      action: 'task.delete',
      entityType: 'project_task',
      entityId: id,
      beforeData: before as unknown as Record<string, unknown>,
    });

    return { id, deleted: true };
  }
}
