import { z } from 'zod';
import { idSchema, isoDateSchema, timestampSchema, usdSchema } from './common.js';
import { approvalStatusSchema } from './hr.js';

export const PROJECT_STATUSES = ['active', 'on_hold', 'closed'] as const;

export const projectSchema = z.object({
  id: idSchema,
  code: z.string().min(2).max(12),
  name: z.string().min(1),
  clientName: z.string().min(1),
  pmId: idSchema,
  pmName: z.string(),
  budgetHours: z.number().nonnegative(),
  loggedHours: z.number().nonnegative(),
  budgetUsd: usdSchema,
  status: z.enum(PROJECT_STATUSES),
});
export type Project = z.infer<typeof projectSchema>;

export const createProjectSchema = projectSchema.omit({
  id: true,
  pmName: true,
  loggedHours: true,
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = createProjectSchema.partial();
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

/** `week_start` must be a Monday (UTC calendar date). */
export const weekStartSchema = isoDateSchema.refine(
  (d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1,
  'week_start must be a Monday',
);

export const timesheetSchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  employeeName: z.string(),
  projectId: idSchema,
  projectCode: z.string(),
  weekStart: weekStartSchema,
  hours: z.number().positive().max(80),
  note: z.string().nullable(),
  rejectionReason: z.string().nullable().optional(),
  status: approvalStatusSchema,
  approvedBy: idSchema.nullable(),
  payrollPeriodId: idSchema.nullable(),
  createdAt: timestampSchema,
});
export type Timesheet = z.infer<typeof timesheetSchema>;

/** POST /api/v1/timesheets — owner logs weekly hours per project as draft. */
export const createTimesheetSchema = z.object({
  projectId: idSchema,
  weekStart: weekStartSchema,
  hours: z.number().positive().max(80),
  note: z.string().trim().max(500).nullable(),
});
export type CreateTimesheetInput = z.infer<typeof createTimesheetSchema>;

export const updateTimesheetSchema = createTimesheetSchema.partial();
export type UpdateTimesheetInput = z.infer<typeof updateTimesheetSchema>;
