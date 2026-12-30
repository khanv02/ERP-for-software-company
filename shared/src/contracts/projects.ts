import { z } from 'zod';
import { idSchema, isoDateSchema, timestampSchema, usdSchema } from './common.js';
import { approvalStatusSchema } from './hr.js';
import { invoiceSchema } from './transactions.js';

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
  billingRateUsd: usdSchema.default(0),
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
  isBillable: z.boolean().default(true),
  billedInvoiceId: idSchema.nullable().default(null),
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
  isBillable: z.boolean().optional(),
});
export type CreateTimesheetInput = z.infer<typeof createTimesheetSchema>;

export const updateTimesheetSchema = createTimesheetSchema.partial();
export type UpdateTimesheetInput = z.infer<typeof updateTimesheetSchema>;

/** POST /api/v1/projects/:id/generate-invoice — atomically bill approved/locked timesheets. */
export const generateProjectInvoiceSchema = z
  .object({
    invoiceNo: z.string().trim().min(3).max(40).optional(),
    offsetAccountId: idSchema.optional(),
    issueDate: isoDateSchema,
    dueDate: isoDateSchema,
    weekStartFrom: weekStartSchema.optional(),
    weekStartTo: weekStartSchema.optional(),
    billingRateOverride: usdSchema
      .refine((n) => n > 0, 'billingRateOverride must be > 0')
      .optional(),
  })
  .refine((v) => v.dueDate >= v.issueDate, {
    message: 'dueDate must be on or after issueDate',
    path: ['dueDate'],
  })
  .refine(
    (v) => !v.weekStartFrom || !v.weekStartTo || v.weekStartTo >= v.weekStartFrom,
    {
      message: 'weekStartTo must be on or after weekStartFrom',
      path: ['weekStartTo'],
    },
  );
export type GenerateProjectInvoiceInput = z.infer<typeof generateProjectInvoiceSchema>;

export const generateProjectInvoiceResultSchema = z.object({
  invoice: invoiceSchema,
  billedTimesheetCount: z.number().int().positive(),
  billedHours: z.number().positive(),
  billingRateUsd: usdSchema,
  totalUsd: usdSchema,
});
export type GenerateProjectInvoiceResult = z.infer<typeof generateProjectInvoiceResultSchema>;
