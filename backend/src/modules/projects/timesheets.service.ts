import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type {
  CreateTimesheetInput,
  CursorQuery,
  GenerateProjectInvoiceInput,
  GenerateProjectInvoiceResult,
  Paginated,
  Project,
  RejectInput,
  Timesheet,
  UpdateTimesheetInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import {
  hasAllProjectsScope,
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
import { fetchProfileNames, fetchProjectCodes } from './projects.shared.js';
import { INVOICE_COLUMNS, toInvoice, type InvoiceRow } from '../transactions/transactions.service.js';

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

interface TimesheetWithPmRow extends TimesheetRow {
  pm_id: string | null;
}

const TIMESHEET_COLUMNS =
  'id, employee_id, project_id, week_start, hours, note, rejection_reason, is_billable, billed_invoice_id, status, approved_by, payroll_period_id, created_at';

const MAX_WEEKLY_HOURS = 80;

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

@Injectable()
export class TimesheetsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  private async hydrateTimesheet(row: TimesheetRow): Promise<Timesheet> {
    const [names, codes] = await Promise.all([
      fetchProfileNames(this.db, [row.employee_id]),
      fetchProjectCodes(this.db, [row.project_id]),
    ]);
    return toTimesheet(
      row,
      names.get(row.employee_id) ?? '',
      codes.get(row.project_id) ?? '',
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
      const genResult = {
        invoice: toInvoice(invRes.rows[0]),
        billedTimesheetCount: Number(summary.billedTimesheetCount),
        billedHours: Number(summary.billedHours),
        billingRateUsd: Number(summary.billingRateUsd),
        totalUsd: Number(summary.totalUsd),
      };
      await this.audit.record(
        {
          actor: user,
          action: 'project.generate_invoice',
          entityType: 'invoice',
          entityId: genResult.invoice.id,
          afterData: genResult.invoice as unknown as Record<string, unknown>,
          metadata: {
            projectId,
            billedTimesheetCount: genResult.billedTimesheetCount,
            billedHours: genResult.billedHours,
            billingRateUsd: genResult.billingRateUsd,
          },
        },
        client,
      );
      return genResult;
    });

    await this.redis.bumpReportsVersion('projects', 'finance', 'search');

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
      fetchProfileNames(this.db, items.map((t) => t.employee_id)),
      fetchProjectCodes(this.db, items.map((t) => t.project_id)),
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

    await this.redis.bumpReportsVersion('search');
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

    // Validate project status on adminPool BEFORE opening appPool FOR UPDATE transaction (prevents dual-pool deadlock),
    // while skipping the active check for locked/billed rows so the transaction returns LOCKED_RECORD instead.
    const preCheck = await this.db.adminQuery<{
      project_id: string;
      status: string;
      billed_invoice_id: string | null;
    }>(
      'SELECT project_id, status, billed_invoice_id FROM public.timesheets WHERE id = $1 AND employee_id = $2',
      [id, user.id],
    );
    const preRow = preCheck.rows[0];
    if (
      preRow &&
      (preRow.status === 'draft' || preRow.status === 'rejected') &&
      !preRow.billed_invoice_id
    ) {
      await this.assertProjectActive(input.projectId ?? preRow.project_id);
    }

    const { row, wasRejected } = await this.db.withUserTransaction(user.id, async (client) => {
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

      const nextWeekStart = input.weekStart ?? existing.week_start;
      const nextHours = input.hours ?? Number(existing.hours);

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
      return { row: res.rows[0], wasRejected: existing.status === 'rejected' };
    });

    if (wasRejected) {
      await this.redis.bumpReportsVersion('projects', 'search');
    } else {
      await this.redis.bumpReportsVersion('search');
    }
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

      await this.audit.record(
        {
          actor: user,
          action: 'timesheet.delete',
          entityType: 'timesheet',
          entityId: id,
          beforeData: row as unknown as Record<string, unknown>,
        },
        client,
      );
      return row;
    });

    if (beforeRow.status === 'rejected') {
      await this.redis.bumpReportsVersion('projects', 'search');
    } else {
      await this.redis.bumpReportsVersion('search');
    }

    return { id, deleted: true };
  }

  async submitTimesheet(user: AuthUser, id: string): Promise<Timesheet> {
    // Check active project on adminPool BEFORE opening appPool FOR UPDATE transaction;
    // skip locked/billed rows so the transaction preserves LOCKED_RECORD error codes.
    const preCheck = await this.db.adminQuery<{
      project_id: string;
      status: string;
      billed_invoice_id: string | null;
    }>(
      'SELECT project_id, status, billed_invoice_id FROM public.timesheets WHERE id = $1 AND employee_id = $2',
      [id, user.id],
    );
    const preRow = preCheck.rows[0];
    if (
      preRow &&
      (preRow.status === 'draft' || preRow.status === 'rejected') &&
      !preRow.billed_invoice_id
    ) {
      await this.assertProjectActive(preRow.project_id);
    }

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
      await this.audit.record(
        {
          actor: user,
          action: decision === 'approved' ? 'timesheet.approve' : 'timesheet.reject',
          entityType: 'timesheet',
          entityId: id,
          beforeData: existing as unknown as Record<string, unknown>,
          afterData: res.rows[0] as unknown as Record<string, unknown>,
        },
        client,
      );
      return { beforeRow: existing, afterRow: res.rows[0] };
    });

    await this.redis.bumpReportsVersion('projects', 'hr', 'search');

    const [names, codes] = await Promise.all([
      fetchProfileNames(this.db, [beforeRow.employee_id]),
      fetchProjectCodes(this.db, [beforeRow.project_id]),
    ]);
    return toTimesheet(
      afterRow,
      names.get(afterRow.employee_id) ?? '',
      codes.get(afterRow.project_id) ?? '',
    );
  }
}
