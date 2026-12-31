import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  createLeaveRequestSchema,
  type CreateLeaveRequestInput,
  type CreatePayrollPeriodInput,
  type CursorQuery,
  type LeaveRequest,
  type Paginated,
  type PayrollPeriod,
  type RejectInput,
  type UpdateLeaveRequestInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { hasAnyPermission, hasPermission } from '../../common/security/permissions.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import {
  AppException,
  assertNonEmptyPatch,
  throwStatusTransitionError,
} from '../../common/http/errors.js';
import { OutboxService } from '../../common/infra/outbox.service.js';
import { RedisService } from '../../common/infra/redis.service.js';

interface LeaveRequestRow {
  id: string;
  employee_id: string;
  employee_name: string | null;
  leave_type: LeaveRequest['leaveType'];
  start_date: string;
  end_date: string;
  days: string | number;
  reason: string | null;
  rejection_reason: string | null;
  status: LeaveRequest['status'];
  approved_by: string | null;
  payroll_period_id: string | null;
  created_at: string;
}

interface PayrollPeriodRow {
  id: string;
  period_key: string;
  start_date: string;
  end_date: string;
  status: PayrollPeriod['status'];
  locked_by: string | null;
  locked_at: string | null;
  created_at: string;
}

const LEAVE_BASE_SELECT = `
  SELECT
    lr.id,
    lr.employee_id,
    p.full_name AS employee_name,
    lr.leave_type,
    lr.start_date,
    lr.end_date,
    lr.days,
    lr.reason,
    lr.rejection_reason,
    lr.status,
    lr.approved_by,
    lr.payroll_period_id,
    lr.created_at
  FROM public.leave_requests lr
  LEFT JOIN public.profiles p ON p.id = lr.employee_id
`;

const PERIOD_COLUMNS =
  'id, period_key, start_date, end_date, status, locked_by, locked_at, created_at';

function toLeaveRequest(row: LeaveRequestRow): LeaveRequest {
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? '',
    leaveType: row.leave_type,
    startDate: row.start_date,
    endDate: row.end_date,
    days: Number(row.days),
    reason: row.reason,
    rejectionReason: row.rejection_reason ?? null,
    status: row.status,
    approvedBy: row.approved_by,
    payrollPeriodId: row.payroll_period_id,
    createdAt: row.created_at,
  };
}

function toPayrollPeriod(row: PayrollPeriodRow): PayrollPeriod {
  return {
    id: row.id,
    periodKey: row.period_key,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    lockedBy: row.locked_by,
    lockedAt: row.locked_at,
  };
}

@Injectable()
export class HrService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  private async assertNoOverlappingLeave(
    client: PoolClient,
    employeeId: string,
    startDate: string,
    endDate: string,
    excludeId?: string,
  ): Promise<void> {
    const params: unknown[] = [employeeId, startDate, endDate];
    let excludeClause = '';
    if (excludeId) {
      params.push(excludeId);
      excludeClause = ` AND id <> $${params.length}`;
    }

    const res = await client.query<{ id: string }>(
      `SELECT id
       FROM public.leave_requests
       WHERE employee_id = $1
         AND status <> 'rejected'
         AND start_date <= $3::date
         AND end_date >= $2::date${excludeClause}
       LIMIT 1`,
      params,
    );

    if (res.rows.length > 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'LEAVE_OVERLAP',
        'Leave request overlaps with an existing non-rejected leave request',
      );
    }
  }

  private async fetchLeaveById(client: PoolClient, id: string): Promise<LeaveRequest> {
    const res = await client.query<LeaveRequestRow>(`${LEAVE_BASE_SELECT} WHERE lr.id = $1`, [id]);
    const row = res.rows[0];
    if (!row) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Leave request not found');
    }
    return toLeaveRequest(row);
  }

  async listLeaveRequests(user: AuthUser, query: CursorQuery): Promise<Paginated<LeaveRequest>> {
    // Match timesheets pattern: resolve matching employee IDs via profiles GIN index first
    // so leave_requests search stays index-friendly instead of concatenating joined columns.
    let matchedEmployeeIds: string[] = [];
    if (query.q) {
      const pattern = buildIlikePattern(query.q);
      const empMatches = await this.db.adminQuery<{ id: string }>(
        `SELECT id FROM public.profiles WHERE ${unaccentLike("full_name || ' ' || email", 1)}`,
        [pattern],
      );
      matchedEmployeeIds = empMatches.rows.map((r) => r.id);
    }

    return this.db.withUserTransaction(user.id, async (client) => {
      // Defense-in-depth explicit scoping alongside PostgreSQL RLS (Audit #4)
      const where: string[] = [];
      const params: unknown[] = [];
      if (!hasAnyPermission(user, ['hr:profiles:read', 'hr:leaves:approve'])) {
        params.push(user.id);
        where.push(`lr.employee_id = $${params.length}`);
      }
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        const likeClauses = [
          unaccentLike(
            "lr.leave_type || ' ' || coalesce(lr.reason, '') || ' ' || lr.status",
            params.length,
          ),
        ];
        if (matchedEmployeeIds.length > 0) {
          params.push(matchedEmployeeIds);
          likeClauses.push(`lr.employee_id = ANY($${params.length}::uuid[])`);
        }
        where.push(`(${likeClauses.join(' OR ')})`);
      }

      const { items, meta } = await paginateQuery<LeaveRequestRow>(client, {
        baseSql: LEAVE_BASE_SELECT,
        where,
        params,
        alias: 'lr',
        query,
      });
      return { data: items.map(toLeaveRequest), meta };
    });
  }

  async createLeaveRequest(user: AuthUser, input: CreateLeaveRequestInput): Promise<LeaveRequest> {
    const created = await this.db.withUserTransaction(user.id, async (client) => {
      // Prevent overlapping non-rejected leave requests (Audit #10)
      await this.assertNoOverlappingLeave(client, user.id, input.startDate, input.endDate);

      const insertRes = await client.query<{ id: string }>(
        `INSERT INTO public.leave_requests (
           employee_id, leave_type, start_date, end_date, days, reason, status
         )
         VALUES ($1, $2, $3::date, $4::date, $5, $6, 'draft')
         RETURNING id`,
        [user.id, input.leaveType, input.startDate, input.endDate, input.days, input.reason],
      );

      return this.fetchLeaveById(client, insertRes.rows[0].id);
    });

    await this.redis.bumpReportsVersion('search');
    return created;
  }

  async updateLeaveRequest(
    user: AuthUser,
    id: string,
    input: UpdateLeaveRequestInput,
  ): Promise<LeaveRequest> {
    assertNonEmptyPatch(input as Record<string, unknown>);

    const { updated, wasRejected } = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<LeaveRequestRow>(
        `SELECT
           id, employee_id, NULL::text AS employee_name, leave_type, start_date, end_date,
           days, reason, rejection_reason, status, approved_by, payroll_period_id, created_at
         FROM public.leave_requests
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );
      const row = existingRes.rows[0];
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Leave request not found');
      }
      if (row.employee_id !== user.id) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You can only edit your own leave request',
        );
      }
      if (row.status === 'locked') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCKED_RECORD',
          'Locked leave request cannot be modified',
        );
      }
      if (row.status !== 'draft' && row.status !== 'rejected') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS',
          'Only draft or rejected leave requests can be edited',
        );
      }

      // Re-validate merged payload so V14 working-days rule cannot be bypassed via partial PATCH
      const merged = createLeaveRequestSchema.safeParse({
        leaveType: input.leaveType ?? row.leave_type,
        startDate: input.startDate ?? row.start_date,
        endDate: input.endDate ?? row.end_date,
        days: input.days ?? Number(row.days),
        reason: input.reason !== undefined ? input.reason : row.reason,
      });
      if (!merged.success) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Validation failed',
          merged.error.flatten(),
        );
      }

      // Prevent overlapping non-rejected leave requests (Audit #10)
      await this.assertNoOverlappingLeave(
        client,
        user.id,
        merged.data.startDate,
        merged.data.endDate,
        id,
      );

      // Reset rejected items to draft and clear approval/rejection fields to satisfy RLS WITH CHECK
      const updateRes = await client.query<{ id: string }>(
        `UPDATE public.leave_requests
         SET leave_type = $1,
             start_date = $2::date,
             end_date = $3::date,
             days = $4,
             reason = $5,
             status = 'draft',
             approved_by = NULL,
             rejection_reason = NULL
         WHERE id = $6 AND employee_id = $7 AND status IN ('draft', 'rejected')
         RETURNING id`,
        [
          merged.data.leaveType,
          merged.data.startDate,
          merged.data.endDate,
          merged.data.days,
          merged.data.reason,
          id,
          user.id,
        ],
      );

      if (updateRes.rows.length === 0) {
        await throwStatusTransitionError(
          client,
          'leave_requests',
          'Leave request',
          id,
          'draft or rejected',
        );
      }

      return { updated: await this.fetchLeaveById(client, id), wasRejected: row.status === 'rejected' };
    });

    if (wasRejected) {
      await this.redis.bumpReportsVersion('hr', 'search');
    } else {
      await this.redis.bumpReportsVersion('search');
    }
    return updated;
  }

  async deleteLeaveRequest(
    user: AuthUser,
    id: string,
  ): Promise<{ id: string; deleted: true }> {
    const before = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<LeaveRequestRow>(
        `SELECT
           id, employee_id, NULL::text AS employee_name, leave_type, start_date, end_date,
           days, reason, rejection_reason, status, approved_by, payroll_period_id, created_at
         FROM public.leave_requests
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );
      const row = existingRes.rows[0];
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Leave request not found');
      }
      if (row.status === 'locked') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCKED_RECORD',
          'Locked leave request cannot be deleted',
        );
      }

      // Restrict deletion to draft/rejected for ALL roles (including admin) so approved annual leave balances are never lost
      if (row.status !== 'draft' && row.status !== 'rejected') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS',
          'Only draft or rejected leave requests can be deleted',
        );
      }

      if (!hasPermission(user, 'admin:users')) {
        if (row.employee_id !== user.id) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'You can only delete your own draft leave request',
          );
        }
        if (row.status !== 'draft') {
          throw new AppException(
            HttpStatus.CONFLICT,
            'INVALID_STATUS',
            'Only draft leave requests can be deleted',
          );
        }
      }

      const params: unknown[] = [id];
      let scopeSql = " AND status IN ('draft', 'rejected')";
      if (!hasPermission(user, 'admin:users')) {
        params.push(user.id);
        scopeSql = ` AND employee_id = $${params.length} AND status = 'draft'`;
      }

      const delRes = await client.query<{ id: string }>(
        `DELETE FROM public.leave_requests WHERE id = $1${scopeSql} RETURNING id`,
        params,
      );
      if (delRes.rows.length === 0) {
        await throwStatusTransitionError(client, 'leave_requests', 'Leave request', id, 'draft');
      }

      const beforeLeave = toLeaveRequest(row);
      await this.audit.record(
        {
          actor: user,
          action: 'leave.delete',
          entityType: 'leave_request',
          entityId: id,
          beforeData: beforeLeave as unknown as Record<string, unknown>,
        },
        client,
      );
      return beforeLeave;
    });

    if (before.status === 'rejected') {
      await this.redis.bumpReportsVersion('hr', 'search');
    } else {
      await this.redis.bumpReportsVersion('search');
    }

    return { id, deleted: true };
  }

  async submitLeaveRequest(user: AuthUser, id: string): Promise<LeaveRequest> {
    const submitted = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<{
        id: string;
        employee_id: string;
        start_date: string;
        end_date: string;
        status: string;
      }>(
        `SELECT id, employee_id, start_date, end_date, status
         FROM public.leave_requests
         WHERE id = $1 AND employee_id = $2
         FOR UPDATE`,
        [id, user.id],
      );
      const existing = existingRes.rows[0];
      if (!existing || (existing.status !== 'draft' && existing.status !== 'rejected')) {
        await throwStatusTransitionError(
          client,
          'leave_requests',
          'Leave request',
          id,
          'draft or rejected',
        );
      }

      await this.assertNoOverlappingLeave(
        client,
        user.id,
        existing.start_date,
        existing.end_date,
        id,
      );

      const res = await client.query<{ id: string }>(
        `UPDATE public.leave_requests
         SET status = 'submitted', approved_by = NULL, rejection_reason = NULL
         WHERE id = $1 AND employee_id = $2 AND status IN ('draft', 'rejected')
         RETURNING id`,
        [id, user.id],
      );
      if (res.rows.length === 0) {
        await throwStatusTransitionError(
          client,
          'leave_requests',
          'Leave request',
          id,
          'draft or rejected',
        );
      }

      return this.fetchLeaveById(client, id);
    });

    await this.redis.bumpReportsVersion('hr', 'search');
    return submitted;
  }

  async approveLeaveRequest(user: AuthUser, id: string): Promise<LeaveRequest> {
    const { before, after } = await this.db.withAdminTransaction(async (client) => {
      const existingRes = await client.query<{
        id: string;
        employee_id: string;
        start_date: string;
        end_date: string;
        status: string;
      }>(
        `SELECT id, employee_id, start_date, end_date, status
         FROM public.leave_requests
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Leave request not found');
      }

      const beforeLeave = await this.fetchLeaveById(client, id);

      // Guard against overlapping non-rejected leaves on approval (Audit #10)
      await this.assertNoOverlappingLeave(
        client,
        existing.employee_id,
        existing.start_date,
        existing.end_date,
        id,
      );

      // Atomic approval RPC blocks self-approval (Audit #2) and deducts annual_leave_balance
      await client.query('SELECT * FROM public.rpc_approve_leave_request($1, $2)', [id, user.id]);

      const afterLeave = await this.fetchLeaveById(client, id);
      await this.audit.record(
        {
          actor: user,
          action: 'leave.approve',
          entityType: 'leave_request',
          entityId: id,
          beforeData: beforeLeave as unknown as Record<string, unknown>,
          afterData: afterLeave as unknown as Record<string, unknown>,
        },
        client,
      );
      return { before: beforeLeave, after: afterLeave };
    });

    await this.redis.bumpReportsVersion('hr', 'search');

    return after;
  }

  async rejectLeaveRequest(
    user: AuthUser,
    id: string,
    body: RejectInput,
  ): Promise<LeaveRequest> {
    const { before, after } = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<LeaveRequestRow>(
        `${LEAVE_BASE_SELECT} WHERE lr.id = $1`,
        [id],
      );
      const beforeLeave = existingRes.rows[0] ? toLeaveRequest(existingRes.rows[0]) : null;

      const res = await client.query<{ id: string }>(
        `UPDATE public.leave_requests
         SET status = 'rejected', approved_by = $1, rejection_reason = $2
         WHERE id = $3 AND status = 'submitted'
         RETURNING id`,
        [user.id, body.reason, id],
      );
      if (res.rows.length === 0) {
        await throwStatusTransitionError(
          client,
          'leave_requests',
          'Leave request',
          id,
          'submitted',
        );
      }

      const afterLeave = await this.fetchLeaveById(client, id);
      await this.audit.record(
        {
          actor: user,
          action: 'leave.reject',
          entityType: 'leave_request',
          entityId: id,
          beforeData: beforeLeave as unknown as Record<string, unknown> | null,
          afterData: afterLeave as unknown as Record<string, unknown>,
        },
        client,
      );
      return { before: beforeLeave, after: afterLeave };
    });

    await this.redis.bumpReportsVersion('hr', 'search');

    return after;
  }

  async listPayrollPeriods(user: AuthUser, query: CursorQuery): Promise<Paginated<PayrollPeriod>> {
    return this.db.withUserTransaction(user.id, async (client) => {
      const { items, meta } = await paginateQuery<PayrollPeriodRow>(client, {
        baseSql: `SELECT ${PERIOD_COLUMNS} FROM public.payroll_periods`,
        query,
      });
      return { data: items.map(toPayrollPeriod), meta };
    });
  }

  async createPayrollPeriod(
    user: AuthUser,
    input: CreatePayrollPeriodInput,
  ): Promise<PayrollPeriod> {
    // Validate periodKey (YYYY-MM) matches startDate & endDate month/year (Audit #13)
    const startYm = input.startDate.slice(0, 7);
    const endYm = input.endDate.slice(0, 7);
    if (startYm !== input.periodKey || endYm !== input.periodKey) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_PERIOD_DATES',
        `startDate and endDate must belong to month ${input.periodKey}`,
      );
    }

    const created = await this.db.withUserTransaction(user.id, async (client) => {
      const res = await client.query<PayrollPeriodRow>(
        `INSERT INTO public.payroll_periods (period_key, start_date, end_date, status)
         VALUES ($1, $2::date, $3::date, 'open')
         RETURNING ${PERIOD_COLUMNS}`,
        [input.periodKey, input.startDate, input.endDate],
      );
      return toPayrollPeriod(res.rows[0]);
    });

    await this.redis.bumpReportsVersion('hr', 'search');
    return created;
  }

  async lockPayrollPeriod(user: AuthUser, id: string): Promise<Record<string, unknown>> {
    // Atomic RPC blocks locking while submitted items exist (Audit #12)
    const result = await this.db.withAdminTransaction(async (client) => {
      const res = await client.query<{ result: Record<string, unknown> }>(
        'SELECT public.rpc_lock_payroll_period($1, $2) AS result',
        [id, user.id],
      );
      const locked = res.rows[0].result;
      await this.audit.record(
        {
          actor: user,
          action: 'payroll_period.lock',
          entityType: 'payroll_period',
          entityId: id,
          afterData: locked,
        },
        client,
      );
      const periodKey = typeof locked.periodKey === 'string' ? locked.periodKey : id;
      await this.outbox.enqueue(
        'slack.alert',
        { text: `[ERP] Payroll period \`${periodKey}\` locked by ${user.email}.` },
        client,
      );
      return locked;
    });

    this.outbox.nudge();
    await this.redis.bumpReportsVersion('hr', 'projects', 'finance', 'search');

    return result;
  }
}
