import { HttpStatus, Inject, Injectable } from '@nestjs/common';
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
import type { AuthUser } from '../../common/auth.types.js';
import { paginateTable } from '../../common/cursor.js';
import {
  AppException,
  assertNonEmptyPatch,
  throwIfSupabaseError,
  throwStatusTransitionError,
} from '../../common/errors.js';
import { SupabaseService } from '../../common/supabase.service.js';

interface LeaveRequestRow {
  id: string;
  employee_id: string;
  leave_type: LeaveRequest['leaveType'];
  start_date: string;
  end_date: string;
  days: number;
  reason: string | null;
  rejection_reason: string | null;
  status: LeaveRequest['status'];
  approved_by: string | null;
  payroll_period_id: string | null;
  created_at: string;
  employee?: { full_name: string } | { full_name: string }[] | null;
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

const LEAVE_SELECT =
  'id, employee_id, leave_type, start_date, end_date, days, reason, rejection_reason, status, approved_by, payroll_period_id, created_at, employee:profiles!leave_requests_employee_id_fkey(full_name)';

const PERIOD_SELECT = 'id, period_key, start_date, end_date, status, locked_by, locked_at, created_at';

function toLeaveRequest(row: LeaveRequestRow): LeaveRequest {
  const rel = Array.isArray(row.employee) ? row.employee[0] : row.employee;
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: rel?.full_name ?? '',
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
  constructor(@Inject(SupabaseService) private readonly supabase: SupabaseService) {}

  async listLeaveRequests(user: AuthUser, query: CursorQuery): Promise<Paginated<LeaveRequest>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<LeaveRequestRow>(
      client,
      'leave_requests',
      LEAVE_SELECT,
      query,
    );
    return { data: items.map(toLeaveRequest), meta };
  }

  async createLeaveRequest(user: AuthUser, input: CreateLeaveRequestInput): Promise<LeaveRequest> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('leave_requests')
      .insert({
        employee_id: user.id,
        leave_type: input.leaveType,
        start_date: input.startDate,
        end_date: input.endDate,
        days: input.days,
        reason: input.reason,
        status: 'draft',
      })
      .select(LEAVE_SELECT)
      .single();

    throwIfSupabaseError(error);
    return toLeaveRequest(data as LeaveRequestRow);
  }

  async updateLeaveRequest(
    user: AuthUser,
    id: string,
    input: UpdateLeaveRequestInput,
  ): Promise<LeaveRequest> {
    assertNonEmptyPatch(input as Record<string, unknown>);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data: existing, error: fetchError } = await client
      .from('leave_requests')
      .select(LEAVE_SELECT)
      .eq('id', id)
      .maybeSingle();

    throwIfSupabaseError(fetchError);
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Leave request not found');
    }
    const row = existing as LeaveRequestRow;
    if (row.employee_id !== user.id) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'You can only edit your own leave request');
    }
    if (row.status === 'locked') {
      throw new AppException(HttpStatus.CONFLICT, 'LOCKED_RECORD', 'Locked leave request cannot be modified');
    }
    if (row.status !== 'draft') {
      throw new AppException(HttpStatus.CONFLICT, 'INVALID_STATUS', 'Only draft leave requests can be edited');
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

    const { data, error } = await client
      .from('leave_requests')
      .update({
        leave_type: merged.data.leaveType,
        start_date: merged.data.startDate,
        end_date: merged.data.endDate,
        days: merged.data.days,
        reason: merged.data.reason,
      })
      .eq('id', id)
      .eq('employee_id', user.id)
      .eq('status', 'draft')
      .select(LEAVE_SELECT)
      .single();

    throwIfSupabaseError(error);
    return toLeaveRequest(data as LeaveRequestRow);
  }

  async submitLeaveRequest(user: AuthUser, id: string): Promise<LeaveRequest> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('leave_requests')
      .update({ status: 'submitted' })
      .eq('id', id)
      .eq('employee_id', user.id)
      .eq('status', 'draft')
      .select(LEAVE_SELECT)
      .maybeSingle();

    throwIfSupabaseError(error);
    if (!data) {
      await throwStatusTransitionError(client, 'leave_requests', 'Leave request', id, 'draft');
    }
    return toLeaveRequest(data as LeaveRequestRow);
  }

  async approveLeaveRequest(user: AuthUser, id: string): Promise<LeaveRequest> {
    const admin = this.supabase.getAdminClient();
    const { error: rpcError } = await admin.rpc('rpc_approve_leave_request', {
      p_leave_id: id,
      p_approved_by: user.id,
    });
    throwIfSupabaseError(rpcError);

    const { data, error } = await admin
      .from('leave_requests')
      .select(LEAVE_SELECT)
      .eq('id', id)
      .single();
    throwIfSupabaseError(error);

    return toLeaveRequest(data as LeaveRequestRow);
  }

  async rejectLeaveRequest(
    user: AuthUser,
    id: string,
    body: RejectInput,
  ): Promise<LeaveRequest> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('leave_requests')
      .update({ status: 'rejected', approved_by: user.id, rejection_reason: body.reason })
      .eq('id', id)
      .eq('status', 'submitted')
      .select(LEAVE_SELECT)
      .maybeSingle();

    throwIfSupabaseError(error);
    if (!data) {
      await throwStatusTransitionError(client, 'leave_requests', 'Leave request', id, 'submitted');
    }
    return toLeaveRequest(data as LeaveRequestRow);
  }

  async listPayrollPeriods(user: AuthUser, query: CursorQuery): Promise<Paginated<PayrollPeriod>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<PayrollPeriodRow>(
      client,
      'payroll_periods',
      PERIOD_SELECT,
      query,
    );
    return { data: items.map(toPayrollPeriod), meta };
  }

  async createPayrollPeriod(
    user: AuthUser,
    input: CreatePayrollPeriodInput,
  ): Promise<PayrollPeriod> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('payroll_periods')
      .insert({
        period_key: input.periodKey,
        start_date: input.startDate,
        end_date: input.endDate,
        status: 'open',
      })
      .select(PERIOD_SELECT)
      .single();

    throwIfSupabaseError(error);
    return toPayrollPeriod(data as PayrollPeriodRow);
  }

  async lockPayrollPeriod(user: AuthUser, id: string) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin.rpc('rpc_lock_payroll_period', {
      p_period_id: id,
      p_locked_by: user.id,
    });
    throwIfSupabaseError(error);
    return data as Record<string, unknown>;
  }
}
