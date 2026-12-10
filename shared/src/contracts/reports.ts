import { z } from 'zod';

/** GET /api/v1/dashboard — sections present only for roles allowed to see them (V2). */
export const dashboardSummarySchema = z.object({
  finance: z
    .object({
      cashUsd: z.number().finite(),
      receivableUsd: z.number().finite(),
      payableUsd: z.number().finite(),
      monthExpensesUsd: z.number().finite(),
    })
    .optional(),
  hr: z
    .object({
      headcount: z.number().int().nonnegative(),
      pendingLeaves: z.number().int().nonnegative(),
      onLeaveToday: z.number().int().nonnegative(),
      currentPeriodKey: z.string(),
      currentPeriodLocked: z.boolean(),
    })
    .optional(),
  pm: z
    .object({
      activeProjects: z.number().int().nonnegative(),
      pendingTimesheets: z.number().int().nonnegative(),
      monthHours: z.number().nonnegative(),
      overBudgetProjects: z.number().int().nonnegative(),
    })
    .optional(),
});
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;

export const REPORT_KINDS = ['pnl', 'project_hours', 'department_cost'] as const;

export const reportRowSchema = z.object({
  kind: z.enum(REPORT_KINDS),
  label: z.string(),
  period: z.string(),
  amountUsd: z.number().finite(),
  unit: z.enum(['usd', 'hours']).optional(),
  accountType: z.enum(['revenue', 'expense']).optional(),
});
export type ReportRow = z.infer<typeof reportRowSchema>;

export const reportQuerySchema = z.object({
  kind: z.enum(REPORT_KINDS).optional(),
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;
