import { z } from 'zod';
import { APPROVAL_STATUSES } from '../constants.js';
import { idSchema, isoDateSchema, timestampSchema } from './common.js';

export const approvalStatusSchema = z.enum(APPROVAL_STATUSES);

export const LEAVE_TYPES = ['annual', 'sick', 'unpaid'] as const;

export const leaveRequestSchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  employeeName: z.string(),
  leaveType: z.enum(LEAVE_TYPES),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  days: z.number().positive().multipleOf(0.5),
  reason: z.string().nullable(),
  rejectionReason: z.string().nullable().optional(),
  status: approvalStatusSchema,
  approvedBy: idSchema.nullable(),
  payrollPeriodId: idSchema.nullable(),
  createdAt: timestampSchema,
});
export type LeaveRequest = z.infer<typeof leaveRequestSchema>;

/**
 * Count Mon–Fri working days inclusive between two UTC `YYYY-MM-DD` dates.
 * Returns 0 if `endDate < startDate` or if the range only spans weekend days.
 */
export function calculateWorkingDays(startDate: string, endDate: string): number {
  if (endDate < startDate) return 0;
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) return 0;

  let count = 0;
  while (cursor <= end) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

/** POST /api/v1/leave-requests — owner creates draft. */
export const createLeaveRequestSchema = z
  .object({
    leaveType: z.enum(LEAVE_TYPES),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    days: z.number().positive().multipleOf(0.5),
    reason: z.string().trim().max(500).nullable(),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  })
  .superRefine((v, ctx) => {
    if (v.endDate < v.startDate) return;
    const workingDays = calculateWorkingDays(v.startDate, v.endDate);
    if (workingDays === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Selected date range has no working days',
        path: ['startDate'],
      });
      return;
    }
    const isSingleWorkingDay = v.startDate === v.endDate && workingDays === 1;
    const validDays = isSingleWorkingDay
      ? v.days === 0.5 || v.days === 1
      : v.days === workingDays;
    if (!validDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: isSingleWorkingDay
          ? 'Single working day leave must be 0.5 or 1 day'
          : `days must equal working days in range (${workingDays})`,
        path: ['days'],
      });
    }
  });
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;

export const updateLeaveRequestSchema = leaveRequestSchema
  .pick({ leaveType: true, startDate: true, endDate: true, days: true, reason: true })
  .partial();
export type UpdateLeaveRequestInput = z.infer<typeof updateLeaveRequestSchema>;

/** POST /:id/reject body (approve/submit have no body). */
export const rejectSchema = z.object({ reason: z.string().trim().min(1).max(500) });
export type RejectInput = z.infer<typeof rejectSchema>;

export const PAYROLL_PERIOD_STATUSES = ['open', 'locked'] as const;

export const payrollPeriodSchema = z.object({
  id: idSchema,
  periodKey: z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM'),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  status: z.enum(PAYROLL_PERIOD_STATUSES),
  lockedBy: idSchema.nullable(),
  lockedAt: timestampSchema.nullable(),
});
export type PayrollPeriod = z.infer<typeof payrollPeriodSchema>;

export const createPayrollPeriodSchema = payrollPeriodSchema
  .pick({ periodKey: true, startDate: true, endDate: true })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });
export type CreatePayrollPeriodInput = z.infer<typeof createPayrollPeriodSchema>;

/**
 * Period membership rule (V5/V12):
 * - Leave requests belong to the period containing `startDate`.
 * - Weekly timesheets (`weekStart` = Monday) belong to the period containing
 *   >= 3 of the 5 Mon–Fri working days, which is equivalent to Wednesday (`weekStart + 2 days`).
 */
export function isDateInPeriod(date: string, period: Pick<PayrollPeriod, 'startDate' | 'endDate'>) {
  return date >= period.startDate && date <= period.endDate;
}

export function getTimesheetPeriodAnchorDate(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 2);
  return date.toISOString().slice(0, 10);
}

export function isTimesheetInPeriod(
  weekStart: string,
  period: Pick<PayrollPeriod, 'startDate' | 'endDate'>,
): boolean {
  return isDateInPeriod(getTimesheetPeriodAnchorDate(weekStart), period);
}

export function isDateInLockedPeriod(
  date: string,
  periods: readonly PayrollPeriod[],
): boolean {
  return periods.some((p) => p.status === 'locked' && isDateInPeriod(date, p));
}

export function isTimesheetInLockedPeriod(
  weekStart: string,
  periods: readonly PayrollPeriod[],
): boolean {
  return periods.some((p) => p.status === 'locked' && isTimesheetInPeriod(weekStart, p));
}
