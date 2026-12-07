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
  status: approvalStatusSchema,
  approvedBy: idSchema.nullable(),
  payrollPeriodId: idSchema.nullable(),
  createdAt: timestampSchema,
});
export type LeaveRequest = z.infer<typeof leaveRequestSchema>;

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
  });
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;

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

/**
 * Period membership rule (V5/V12): item belongs to the period containing its anchor date
 * (`timesheets.week_start`, `leave_requests.start_date`).
 */
export function isDateInPeriod(date: string, period: Pick<PayrollPeriod, 'startDate' | 'endDate'>) {
  return date >= period.startDate && date <= period.endDate;
}
