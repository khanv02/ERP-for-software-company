import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type {
  CreateProjectInput,
  CreateProjectTaskInput,
  CreateTimesheetInput,
  CursorQuery,
  GenerateProjectInvoiceInput,
  GenerateProjectInvoiceResult,
  Invoice,
  Paginated,
  Project,
  ProjectTask,
  RejectInput,
  TaskQuery,
  Timesheet,
  UpdateProjectInput,
  UpdateProjectTaskInput,
  UpdateTimesheetInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import {
  hasAllProjectsScope,
  hasAnyPermission,
  hasPermission,
} from '../../common/security/permissions.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import {
  AppException,
  assertNonEmptyPatch,
  throwStatusTransitionError,
} from '../../common/http/errors.js';
import { RedisService } from '../../common/infra/redis.service.js';

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  client_name: string;
  pm_id: string;
  budget_hours: string | number;
  budget_usd: string | number;
  billing_rate_usd: string | number;
  status: Project['status'];
  created_at: string;
}

interface ProjectDirectoryRow {
  id: string;
  code: string;
  name: string;
  status: Project['status'];
  created_at: string;
}

interface TimesheetRow {
  id: string;
  employee_id: string;
  project_id: string;
  week_start: string;
  hours: string | number;
  note: string | null;
  rejection_reason: string | null;
  is_billable: boolean;
  billed_invoice_id: string | null;
  status: Timesheet['status'];
  approved_by: string | null;
  payroll_period_id: string | null;
  created_at: string;
}

interface InvoiceRow {
  id: string;
  invoice_no: string;
  direction: Invoice['direction'];
  project_id: string | null;
  offset_account_id: string;
  counterparty: string;
  issue_date: string;
  due_date: string;
  total_usd: string | number;
  status: Invoice['status'];
  journal_entry_id: string | null;
  paid_at: string | null;
  payment_journal_entry_id: string | null;
  reversal_journal_entry_id: string | null;
  reversal_reason: string | null;
  created_at: string;
}

interface TimesheetWithPmRow extends TimesheetRow {
  pm_id: string | null;
}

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

const PROJECT_COLUMNS =
  'id, code, name, client_name, pm_id, budget_hours, budget_usd, billing_rate_usd, status, created_at';

const PROJECT_DIRECTORY_COLUMNS = 'id, code, name, status, created_at';

const TIMESHEET_COLUMNS =
  'id, employee_id, project_id, week_start, hours, note, rejection_reason, is_billable, billed_invoice_id, status, approved_by, payroll_period_id, created_at';

const INVOICE_COLUMNS =
  'id, invoice_no, direction, project_id, offset_account_id, counterparty, issue_date, due_date, total_usd, status, journal_entry_id, paid_at, payment_journal_entry_id, reversal_journal_entry_id, reversal_reason, created_at';

const PROJECT_TASK_COLUMNS =
  'id, project_id, title, description, status, priority, assignee_id, due_date, position, created_by, created_at, updated_at';

const EMPLOYEE_ALLOWED_TASK_FIELDS = new Set(['status', 'position']);

const MAX_WEEKLY_HOURS = 80;

function toProject(row: ProjectRow, loggedHours = 0, pmName = ''): Project {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    clientName: row.client_name,
    pmId: row.pm_id,
    pmName,
    budgetHours: Number(row.budget_hours),
    loggedHours: Number(loggedHours.toFixed(2)),
    budgetUsd: Number(row.budget_usd),
    billingRateUsd: Number(row.billing_rate_usd ?? 0),
    status: row.status,
  };
}

function toInvoice(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    invoiceNo: row.invoice_no,
    direction: row.direction,
    projectId: row.project_id,
    offsetAccountId: row.offset_account_id,
    counterparty: row.counterparty,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    totalUsd: Number(row.total_usd),
    status: row.status,
    journalEntryId: row.journal_entry_id,
    paidAt: row.paid_at ?? null,
    paymentJournalEntryId: row.payment_journal_entry_id ?? null,
    reversalJournalEntryId: row.reversal_journal_entry_id ?? null,
    reversalReason: row.reversal_reason ?? null,
    createdAt: row.created_at,
  };
}

function toTimesheet(
  row: TimesheetRow,
  employeeName = '',
  projectCode = '',
): Timesheet {
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName,
    projectId: row.project_id,
    projectCode,
    weekStart: row.week_start,
    hours: Number(row.hours),
    note: row.note,
    rejectionReason: row.rejection_reason ?? null,
    isBillable: Boolean(row.is_billable ?? true),
    billedInvoiceId: row.billed_invoice_id ?? null,
    status: row.status,
    approvedBy: row.approved_by,
    payrollPeriodId: row.payroll_period_id,
    createdAt: row.created_at,
  };
}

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
export class ProjectsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  private async fetchProjectLoggedHours(projectIds: string[]): Promise<Map<string, number>> {
    const unique = [...new Set(projectIds.filter(Boolean))];
    const hoursMap = new Map<string, number>();
    if (unique.length === 0) return hoursMap;

    const res = await this.db.adminQuery<{ project_id: string; logged_hours: string | number }>(
      'SELECT project_id, logged_hours FROM public.v_project_logged_hours WHERE project_id = ANY($1::uuid[])',
      [unique],
    );
    for (const row of res.rows) {
      hoursMap.set(row.project_id, Number(row.logged_hours));
    }
    return hoursMap;
  }

  private async fetchProfileNames(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map<string, string>();
    if (unique.length === 0) return map;

    const res = await this.db.adminQuery<{ id: string; full_name: string }>(
      'SELECT id, full_name FROM public.profiles WHERE id = ANY($1::uuid[])',
      [unique],
    );
    for (const row of res.rows) {
      map.set(row.id, row.full_name);
    }
    return map;
  }

  private async fetchProjectCodes(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map<string, string>();
    if (unique.length === 0) return map;

    const res = await this.db.adminQuery<{ id: string; code: string }>(
      'SELECT id, code FROM public.projects WHERE id = ANY($1::uuid[])',
      [unique],
    );
    for (const row of res.rows) {
      map.set(row.id, row.code);
    }
    return map;
  }

  private async hydrateTimesheet(row: TimesheetRow): Promise<Timesheet> {
    const [names, codes] = await Promise.all([
      this.fetchProfileNames([row.employee_id]),
      this.fetchProjectCodes([row.project_id]),
    ]);
    return toTimesheet(
      row,
      names.get(row.employee_id) ?? '',
      codes.get(row.project_id) ?? '',
    );
  }

  private async hydrateTask(row: ProjectTaskRow): Promise<ProjectTask> {
    const [codes, names] = await Promise.all([
      this.fetchProjectCodes([row.project_id]),
      this.fetchProfileNames(row.assignee_id ? [row.assignee_id] : []),
    ]);
    return toProjectTask(
      row,
      codes.get(row.project_id) ?? '',
      row.assignee_id ? (names.get(row.assignee_id) ?? '') : '',
    );
  }

  /** Verify project exists and is active (Audit #14). Uses adminPool because employees have no direct SELECT on projects. */
  private async assertProjectActive(projectId: string): Promise<void> {
    const res = await this.db.adminQuery<{ status: Project['status'] }>(
      'SELECT status FROM public.projects WHERE id = $1',
      [projectId],
    );
    const project = res.rows[0];
    if (!project) {
      throw new AppException(HttpStatus.UNPROCESSABLE_ENTITY, 'INVALID_REFERENCE', 'Project not found');
    }
    if (project.status !== 'active') {
      throw new AppException(
        HttpStatus.CONFLICT,
        'PROJECT_NOT_ACTIVE',
        'Timesheets can only be logged or submitted against active projects',
      );
    }
  }

  /** Enforce weekly 80-hour cap per (employee, week_start) across non-rejected timesheets (Audit #14). */
  private async assertWeeklyHoursWithinCap(
    client: PoolClient,
    employeeId: string,
    weekStart: string,
    hoursToAdd: number,
    excludeTimesheetId?: string,
  ): Promise<void> {
    const params: unknown[] = [employeeId, weekStart];
    let excludeClause = '';
    if (excludeTimesheetId) {
      params.push(excludeTimesheetId);
      excludeClause = ` AND id <> $${params.length}`;
    }

    const res = await client.query<{ total_hours: string | number }>(
      `SELECT coalesce(sum(hours), 0)::numeric AS total_hours
       FROM public.timesheets
       WHERE employee_id = $1
         AND week_start = $2::date
         AND status <> 'rejected'${excludeClause}`,
      params,
    );

    const existingTotal = Number(res.rows[0]?.total_hours ?? 0);
    if (existingTotal + hoursToAdd > MAX_WEEKLY_HOURS + 1e-6) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'WEEKLY_HOURS_EXCEEDED',
        `Total non-rejected hours for week ${weekStart} cannot exceed ${MAX_WEEKLY_HOURS} (currently ${existingTotal}h)`,
      );
    }
  }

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
      this.fetchProjectLoggedHours(items.map((p) => p.id)),
      this.fetchProfileNames(items.map((p) => p.pm_id)),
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

    await this.redis.bumpReportsVersion();

    const pmNames = await this.fetchProfileNames([row.pm_id]);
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

    await this.redis.bumpReportsVersion();

    const [hoursMap, pmNames] = await Promise.all([
      this.fetchProjectLoggedHours([id]),
      this.fetchProfileNames([row.pm_id]),
    ]);
    return toProject(row, hoursMap.get(id) ?? 0, pmNames.get(row.pm_id) ?? '');
  }

  /**
   * POST /api/v1/projects/:id/generate-invoice — atomically bill unbilled
   * approved/locked billable timesheets into a submitted AR invoice via RPC.
   */
  async generateProjectInvoice(
    user: AuthUser,
    projectId: string,
    input: GenerateProjectInvoiceInput,
  ): Promise<GenerateProjectInvoiceResult> {
    const projectCheck = await this.db.adminQuery<{
      id: string;
      code: string;
      pm_id: string;
    }>('SELECT id, code, pm_id FROM public.projects WHERE id = $1', [projectId]);
    const project = projectCheck.rows[0];
    if (!project) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Project not found');
    }
    if (!hasAllProjectsScope(user) && project.pm_id !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You can only generate invoices for projects you manage',
      );
    }

    const invoiceNo =
      input.invoiceNo?.trim() ||
      `INV-${project.code.replace(/[^A-Z0-9-]/gi, '')}-${input.issueDate.replace(/-/g, '')}-${randomUUID().slice(0, 4).toUpperCase()}`;

    const result = await this.db.withAdminTransaction(async (client) => {
      const rpcRes = await client.query<{
        result: {
          invoiceId: string;
          billedTimesheetCount: number;
          billedHours: number | string;
          billingRateUsd: number | string;
          totalUsd: number | string;
        };
      }>(
        `SELECT public.rpc_generate_project_invoice(
           $1, $2, $3, $4, $5::date, $6::date, $7::date, $8::date, $9
         ) AS result`,
        [
          projectId,
          user.id,
          invoiceNo,
          input.offsetAccountId ?? null,
          input.issueDate,
          input.dueDate,
          input.weekStartFrom ?? null,
          input.weekStartTo ?? null,
          input.billingRateOverride ?? null,
        ],
      );
      const summary = rpcRes.rows[0].result;
      const invRes = await client.query<InvoiceRow>(
        `SELECT ${INVOICE_COLUMNS} FROM public.invoices WHERE id = $1`,
        [summary.invoiceId],
      );
      return {
        invoice: toInvoice(invRes.rows[0]),
        billedTimesheetCount: Number(summary.billedTimesheetCount),
        billedHours: Number(summary.billedHours),
        billingRateUsd: Number(summary.billingRateUsd),
        totalUsd: Number(summary.totalUsd),
      };
    });

    await this.redis.bumpReportsVersion();

    await this.audit.record({
      actor: user,
      action: 'project.generate_invoice',
      entityType: 'invoice',
      entityId: result.invoice.id,
      afterData: result.invoice as unknown as Record<string, unknown>,
      metadata: {
        projectId,
        billedTimesheetCount: result.billedTimesheetCount,
        billedHours: result.billedHours,
        billingRateUsd: result.billingRateUsd,
      },
    });

    return result;
  }

  async listTimesheets(user: AuthUser, query: CursorQuery): Promise<Paginated<Timesheet>> {
    // Resolve matching project/employee UUIDs when searching so PM/employee can filter by code/name
    // while `withUserTransaction` RLS still restricts returned timesheet rows strictly to caller scope.
    let matchedProjectIds: string[] = [];
    let matchedEmployeeIds: string[] = [];
    if (query.q) {
      const pattern = buildIlikePattern(query.q);
      const [projMatches, empMatches] = await Promise.all([
        this.db.adminQuery<{ id: string }>(
          `SELECT id FROM public.projects WHERE ${unaccentLike("code || ' ' || name", 1)}`,
          [pattern],
        ),
        this.db.adminQuery<{ id: string }>(
          `SELECT id FROM public.profiles WHERE ${unaccentLike("full_name || ' ' || email", 1)}`,
          [pattern],
        ),
      ]);
      matchedProjectIds = projMatches.rows.map((r) => r.id);
      matchedEmployeeIds = empMatches.rows.map((r) => r.id);
    }

    const { items, meta } = await this.db.withUserTransaction(user.id, async (client) => {
      // Defense-in-depth explicit scoping alongside PostgreSQL RLS (Audit #4)
      const where: string[] = [];
      const params: unknown[] = [];

      if (!hasAllProjectsScope(user) && !hasPermission(user, 'hr:profiles:read')) {
        if (hasPermission(user, 'projects:manage_own')) {
          params.push(user.id);
          where.push(
            `(t.employee_id = $${params.length} OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = t.project_id AND p.pm_id = $${params.length}))`,
          );
        } else {
          params.push(user.id);
          where.push(`t.employee_id = $${params.length}`);
        }
      }
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        const likeClauses = [unaccentLike("coalesce(t.note, '') || ' ' || t.status", params.length)];
        if (matchedProjectIds.length > 0) {
          params.push(matchedProjectIds);
          likeClauses.push(`t.project_id = ANY($${params.length}::uuid[])`);
        }
        if (matchedEmployeeIds.length > 0) {
          params.push(matchedEmployeeIds);
          likeClauses.push(`t.employee_id = ANY($${params.length}::uuid[])`);
        }
        where.push(`(${likeClauses.join(' OR ')})`);
      }

      return paginateQuery<TimesheetRow>(client, {
        baseSql: `SELECT ${TIMESHEET_COLUMNS} FROM public.timesheets t`,
        where,
        params,
        alias: 't',
        query,
      });
    });

    const [names, codes] = await Promise.all([
      this.fetchProfileNames(items.map((t) => t.employee_id)),
      this.fetchProjectCodes(items.map((t) => t.project_id)),
    ]);

    return {
      data: items.map((row) =>
        toTimesheet(row, names.get(row.employee_id) ?? '', codes.get(row.project_id) ?? ''),
      ),
      meta,
    };
  }

  async createTimesheet(user: AuthUser, input: CreateTimesheetInput): Promise<Timesheet> {
    // Require active project (Audit #14)
    await this.assertProjectActive(input.projectId);

    const row = await this.db.withUserTransaction(user.id, async (client) => {
      // Enforce weekly 80h cap across non-rejected entries (Audit #14)
      await this.assertWeeklyHoursWithinCap(client, user.id, input.weekStart, input.hours);

      const res = await client.query<TimesheetRow>(
        `INSERT INTO public.timesheets (
           employee_id, project_id, week_start, hours, note, is_billable, status
         )
         VALUES ($1, $2, $3::date, $4, $5, $6, 'draft')
         RETURNING ${TIMESHEET_COLUMNS}`,
        [
          user.id,
          input.projectId,
          input.weekStart,
          input.hours,
          input.note,
          input.isBillable ?? true,
        ],
      );
      return res.rows[0];
    });

    await this.redis.bumpReportsVersion();
    return this.hydrateTimesheet(row);
  }

  async updateTimesheet(
    user: AuthUser,
    id: string,
    input: UpdateTimesheetInput,
  ): Promise<Timesheet> {
    const patch: Record<string, unknown> = {};
    if (input.projectId !== undefined) patch.project_id = input.projectId;
    if (input.weekStart !== undefined) patch.week_start = input.weekStart;
    if (input.hours !== undefined) patch.hours = input.hours;
    if (input.note !== undefined) patch.note = input.note;
    if (input.isBillable !== undefined) patch.is_billable = input.isBillable;
    assertNonEmptyPatch(patch);

    const row = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<TimesheetRow>(
        `SELECT ${TIMESHEET_COLUMNS}
         FROM public.timesheets
         WHERE id = $1 AND employee_id = $2
         FOR UPDATE`,
        [id, user.id],
      );
      const existing = existingRes.rows[0];
      if (existing?.billed_invoice_id) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCKED_RECORD',
          'Billed timesheet cannot be modified',
        );
      }
      if (!existing || (existing.status !== 'draft' && existing.status !== 'rejected')) {
        await throwStatusTransitionError(
          client,
          'timesheets',
          'Timesheet',
          id,
          'draft or rejected',
        );
      }

      const nextProjectId = input.projectId ?? existing.project_id;
      const nextWeekStart = input.weekStart ?? existing.week_start;
      const nextHours = input.hours ?? Number(existing.hours);

      // Require active project and weekly <= 80h cap (Audit #14)
      await this.assertProjectActive(nextProjectId);
      await this.assertWeeklyHoursWithinCap(client, user.id, nextWeekStart, nextHours, id);

      const keys = Object.keys(patch);
      const setClauses = keys.map((col, idx) =>
        col === 'week_start' ? `${col} = $${idx + 1}::date` : `${col} = $${idx + 1}`,
      );
      // Reset rejected items back to editable draft and clear approval/rejection metadata
      setClauses.push("status = 'draft'", 'approved_by = NULL', 'rejection_reason = NULL');

      const values = keys.map((col) => patch[col]);
      values.push(id, user.id);

      const res = await client.query<TimesheetRow>(
        `UPDATE public.timesheets
         SET ${setClauses.join(', ')}
         WHERE id = $${values.length - 1} AND employee_id = $${values.length} AND status IN ('draft', 'rejected')
         RETURNING ${TIMESHEET_COLUMNS}`,
        values,
      );
      if (res.rows.length === 0) {
        await throwStatusTransitionError(
          client,
          'timesheets',
          'Timesheet',
          id,
          'draft or rejected',
        );
      }
      return res.rows[0];
    });

    await this.redis.bumpReportsVersion();
    return this.hydrateTimesheet(row);
  }

  async deleteTimesheet(
    user: AuthUser,
    id: string,
  ): Promise<{ id: string; deleted: true }> {
    const beforeRow = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<TimesheetRow>(
        `SELECT ${TIMESHEET_COLUMNS} FROM public.timesheets WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const row = existingRes.rows[0];
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Timesheet not found');
      }
      if (row.status === 'locked' || row.billed_invoice_id) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCKED_RECORD',
          'Locked or billed timesheet cannot be deleted',
        );
      }

      // Restrict deletion to draft/rejected for ALL roles (including admin) so approved/submitted work logs are never silently removed
      if (row.status !== 'draft' && row.status !== 'rejected') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS',
          'Only draft or rejected timesheets can be deleted',
        );
      }

      if (!hasPermission(user, 'projects:manage_all')) {
        if (row.employee_id !== user.id) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'You can only delete your own draft timesheet',
          );
        }
        if (row.status !== 'draft') {
          throw new AppException(
            HttpStatus.CONFLICT,
            'INVALID_STATUS',
            'Only draft timesheets can be deleted',
          );
        }
      }

      const params: unknown[] = [id];
      let scopeSql = " AND status IN ('draft', 'rejected')";
      if (!hasPermission(user, 'projects:manage_all')) {
        params.push(user.id);
        scopeSql = ` AND employee_id = $${params.length} AND status = 'draft'`;
      }

      const delRes = await client.query<{ id: string }>(
        `DELETE FROM public.timesheets WHERE id = $1${scopeSql} RETURNING id`,
        params,
      );
      if (delRes.rows.length === 0) {
        await throwStatusTransitionError(client, 'timesheets', 'Timesheet', id, 'draft');
      }

      return row;
    });

    await this.redis.bumpReportsVersion();

    const before = await this.hydrateTimesheet(beforeRow);
    await this.audit.record({
      actor: user,
      action: 'timesheet.delete',
      entityType: 'timesheet',
      entityId: id,
      beforeData: before as unknown as Record<string, unknown>,
    });

    return { id, deleted: true };
  }

  async submitTimesheet(user: AuthUser, id: string): Promise<Timesheet> {
    const row = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<TimesheetRow>(
        `SELECT ${TIMESHEET_COLUMNS}
         FROM public.timesheets
         WHERE id = $1 AND employee_id = $2
         FOR UPDATE`,
        [id, user.id],
      );
      const existing = existingRes.rows[0];
      if (!existing || (existing.status !== 'draft' && existing.status !== 'rejected')) {
        await throwStatusTransitionError(
          client,
          'timesheets',
          'Timesheet',
          id,
          'draft or rejected',
        );
      }

      // Require active project and weekly <= 80h cap on submission (Audit #14)
      await this.assertProjectActive(existing.project_id);
      await this.assertWeeklyHoursWithinCap(
        client,
        user.id,
        existing.week_start,
        Number(existing.hours),
        id,
      );

      const res = await client.query<TimesheetRow>(
        `UPDATE public.timesheets
         SET status = 'submitted', approved_by = NULL, rejection_reason = NULL
         WHERE id = $1 AND employee_id = $2 AND status IN ('draft', 'rejected')
         RETURNING ${TIMESHEET_COLUMNS}`,
        [id, user.id],
      );
      if (res.rows.length === 0) {
        await throwStatusTransitionError(
          client,
          'timesheets',
          'Timesheet',
          id,
          'draft or rejected',
        );
      }
      return res.rows[0];
    });

    await this.redis.bumpReportsVersion();
    return this.hydrateTimesheet(row);
  }

  async decideTimesheet(
    user: AuthUser,
    id: string,
    decision: 'approved' | 'rejected',
    rejectBody?: RejectInput,
  ): Promise<Timesheet> {
    const { beforeRow, afterRow } = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<TimesheetWithPmRow>(
        `SELECT
           t.id, t.employee_id, t.project_id, t.week_start, t.hours, t.note,
           t.rejection_reason, t.is_billable, t.billed_invoice_id, t.status,
           t.approved_by, t.payroll_period_id, t.created_at,
           p.pm_id
         FROM public.timesheets t
         LEFT JOIN public.projects p ON p.id = t.project_id
         WHERE t.id = $1
         FOR UPDATE OF t`,
        [id],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Timesheet not found');
      }

      const canManageAll = hasPermission(user, 'projects:manage_all');
      // Explicit PM ownership check alongside PostgreSQL RLS (Audit #4)
      if (!canManageAll && existing.pm_id !== user.id) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You can only review timesheets for projects you manage',
        );
      }

      // Segregation of duties: block PM/Admin self-approval of own timesheet (Audit #2)
      if (decision === 'approved' && existing.employee_id === user.id) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'SELF_APPROVAL_FORBIDDEN',
          'Users cannot approve their own timesheet',
        );
      }

      if (existing.status === 'locked') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCKED_RECORD',
          'Locked timesheet cannot be modified',
        );
      }
      if (existing.status !== 'submitted') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS',
          'Timesheet must be in submitted status',
        );
      }

      const params: unknown[] = [
        decision,
        user.id,
        decision === 'rejected' ? (rejectBody?.reason ?? null) : null,
        id,
      ];
      let pmClause = '';
      if (!canManageAll) {
        params.push(user.id);
        pmClause = ` AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = public.timesheets.project_id AND p.pm_id = $${params.length})`;
      }

      const res = await client.query<TimesheetRow>(
        `UPDATE public.timesheets
         SET status = $1, approved_by = $2, rejection_reason = $3
         WHERE id = $4 AND status = 'submitted'${pmClause}
         RETURNING ${TIMESHEET_COLUMNS}`,
        params,
      );
      if (res.rows.length === 0) {
        await throwStatusTransitionError(client, 'timesheets', 'Timesheet', id, 'submitted');
      }
      return { beforeRow: existing, afterRow: res.rows[0] };
    });

    await this.redis.bumpReportsVersion();

    const [before, after] = await Promise.all([
      this.hydrateTimesheet(beforeRow),
      this.hydrateTimesheet(afterRow),
    ]);

    await this.audit.record({
      actor: user,
      action: decision === 'approved' ? 'timesheet.approve' : 'timesheet.reject',
      entityType: 'timesheet',
      entityId: id,
      beforeData: before as unknown as Record<string, unknown>,
      afterData: after as unknown as Record<string, unknown>,
    });

    return after;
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
      this.fetchProjectCodes(items.map((t) => t.project_id)),
      this.fetchProfileNames(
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

    await this.redis.bumpReportsVersion();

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

    // Read-only roles (e.g. executive) without write/manage permission can only move tasks assigned to them.
    if (isSelfOnlyRole && hasAnyPermission(user, ['projects:read_all'])) {
      const hasForbiddenField = Object.entries(input).some(
        ([key, value]) => value !== undefined && !EMPLOYEE_ALLOWED_TASK_FIELDS.has(key),
      );
      if (hasForbiddenField) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You do not have permission to edit project tasks',
        );
      }
    }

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

    await this.redis.bumpReportsVersion();

    const [before, after] = await Promise.all([
      this.hydrateTask(beforeRow),
      this.hydrateTask(afterRow),
    ]);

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

    await this.redis.bumpReportsVersion();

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
