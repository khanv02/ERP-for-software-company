import type { Profile } from '../contracts/auth.js';
import {
  isDateInLockedPeriod,
  isDateInPeriod,
  isTimesheetInLockedPeriod,
  isTimesheetInPeriod,
  type LeaveRequest,
  type PayrollPeriod,
} from '../contracts/hr.js';
import type { Timesheet } from '../contracts/projects.js';

export type HrRuleErrorCode =
  | 'NOT_FOUND'
  | 'INVALID_STATUS'
  | 'PERIOD_LOCKED'
  | 'INSUFFICIENT_LEAVE'
  | 'ALREADY_LOCKED';

export type HrRuleResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: HrRuleErrorCode };

export interface LockPayrollPeriodInput {
  periodId: string;
  periods: readonly PayrollPeriod[];
  leaves: readonly LeaveRequest[];
  timesheets: readonly Timesheet[];
  lockedAt: string;
  lockedBy?: string | null;
}

export interface LockPayrollPeriodOutput {
  periods: PayrollPeriod[];
  leaves: LeaveRequest[];
  timesheets: Timesheet[];
}

/**
 * Atomically lock a payroll period along with all approved leaves and timesheets
 * belonging to that period (SPEC.md V5).
 */
export function lockPayrollPeriod(
  input: LockPayrollPeriodInput,
): HrRuleResult<LockPayrollPeriodOutput> {
  const period = input.periods.find((p) => p.id === input.periodId);
  if (!period) return { ok: false, code: 'NOT_FOUND' };
  if (period.status === 'locked') return { ok: false, code: 'ALREADY_LOCKED' };

  const periods = input.periods.map((p) =>
    p.id === period.id
      ? {
          ...p,
          status: 'locked' as const,
          lockedAt: input.lockedAt,
          lockedBy: input.lockedBy ?? p.lockedBy,
        }
      : p,
  );

  const leaves = input.leaves.map((l) =>
    l.status === 'approved' && isDateInPeriod(l.startDate, period)
      ? { ...l, status: 'locked' as const, payrollPeriodId: period.id }
      : l,
  );

  const timesheets = input.timesheets.map((ts) =>
    ts.status === 'approved' && isTimesheetInPeriod(ts.weekStart, period)
      ? { ...ts, status: 'locked' as const, payrollPeriodId: period.id }
      : ts,
  );

  return { ok: true, data: { periods, leaves, timesheets } };
}

export interface DecideLeaveRequestInput {
  leaveId: string;
  decision: 'approved' | 'rejected';
  profiles: readonly Profile[];
  leaves: readonly LeaveRequest[];
  periods: readonly PayrollPeriod[];
  approvedBy?: string | null;
}

export interface DecideLeaveRequestOutput {
  profiles: Profile[];
  leaves: LeaveRequest[];
}

/**
 * Approve or reject a submitted leave request.
 * Rejects mutations inside a locked payroll period (V4/V12) and deducts
 * annual leave balance atomically on approval (V13).
 */
export function decideLeaveRequest(
  input: DecideLeaveRequestInput,
): HrRuleResult<DecideLeaveRequestOutput> {
  const leave = input.leaves.find((l) => l.id === input.leaveId);
  if (!leave) return { ok: false, code: 'NOT_FOUND' };
  if (leave.status !== 'submitted') return { ok: false, code: 'INVALID_STATUS' };
  if (isDateInLockedPeriod(leave.startDate, input.periods)) {
    return { ok: false, code: 'PERIOD_LOCKED' };
  }

  let profiles = [...input.profiles];
  if (input.decision === 'approved' && leave.leaveType === 'annual') {
    const owner = input.profiles.find((p) => p.id === leave.employeeId);
    if (!owner || owner.annualLeaveBalance < leave.days) {
      return { ok: false, code: 'INSUFFICIENT_LEAVE' };
    }
    profiles = input.profiles.map((p) =>
      p.id === leave.employeeId
        ? {
            ...p,
            annualLeaveBalance: Number((p.annualLeaveBalance - leave.days).toFixed(1)),
          }
        : p,
    );
  }

  const leaves = input.leaves.map((l) =>
    l.id === leave.id
      ? {
          ...l,
          status: input.decision,
          approvedBy: input.approvedBy ?? l.approvedBy,
        }
      : l,
  );

  return { ok: true, data: { profiles, leaves } };
}

export interface DecideTimesheetInput {
  timesheetId: string;
  decision: 'approved' | 'rejected';
  timesheets: readonly Timesheet[];
  periods: readonly PayrollPeriod[];
  approvedBy?: string | null;
}

/**
 * Approve or reject a submitted timesheet, rejecting mutations in locked periods (V4/V12).
 */
export function decideTimesheet(
  input: DecideTimesheetInput,
): HrRuleResult<{ timesheets: Timesheet[] }> {
  const ts = input.timesheets.find((item) => item.id === input.timesheetId);
  if (!ts) return { ok: false, code: 'NOT_FOUND' };
  if (ts.status !== 'submitted') return { ok: false, code: 'INVALID_STATUS' };
  if (isTimesheetInLockedPeriod(ts.weekStart, input.periods)) {
    return { ok: false, code: 'PERIOD_LOCKED' };
  }

  const timesheets = input.timesheets.map((item) =>
    item.id === ts.id
      ? {
          ...item,
          status: input.decision,
          approvedBy: input.approvedBy ?? item.approvedBy,
        }
      : item,
  );

  return { ok: true, data: { timesheets } };
}

export function submitLeaveRequest(input: {
  leaveId: string;
  leaves: readonly LeaveRequest[];
  periods: readonly PayrollPeriod[];
}): HrRuleResult<{ leaves: LeaveRequest[] }> {
  const leave = input.leaves.find((item) => item.id === input.leaveId);
  if (!leave) return { ok: false, code: 'NOT_FOUND' };
  if (leave.status !== 'draft') return { ok: false, code: 'INVALID_STATUS' };
  if (isDateInLockedPeriod(leave.startDate, input.periods)) {
    return { ok: false, code: 'PERIOD_LOCKED' };
  }

  const leaves = input.leaves.map((item) =>
    item.id === leave.id ? { ...item, status: 'submitted' as const } : item,
  );
  return { ok: true, data: { leaves } };
}

export function submitTimesheet(input: {
  timesheetId: string;
  timesheets: readonly Timesheet[];
  periods: readonly PayrollPeriod[];
}): HrRuleResult<{ timesheets: Timesheet[] }> {
  const ts = input.timesheets.find((item) => item.id === input.timesheetId);
  if (!ts) return { ok: false, code: 'NOT_FOUND' };
  if (ts.status !== 'draft') return { ok: false, code: 'INVALID_STATUS' };
  if (isTimesheetInLockedPeriod(ts.weekStart, input.periods)) {
    return { ok: false, code: 'PERIOD_LOCKED' };
  }

  const timesheets = input.timesheets.map((item) =>
    item.id === ts.id ? { ...item, status: 'submitted' as const } : item,
  );
  return { ok: true, data: { timesheets } };
}
