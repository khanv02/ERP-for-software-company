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

/** GET /api/v1/reports/aging — AR/AP aging buckets aggregated across 100% of approved unpaid invoices. */
export const agingBucketSchema = z.object({
  count: z.number().int().nonnegative(),
  amountUsd: z.number().finite(),
});
export type AgingBucket = z.infer<typeof agingBucketSchema>;

export const agingSideSummarySchema = z.object({
  current: agingBucketSchema,
  d1_30: agingBucketSchema,
  d31_60: agingBucketSchema,
  d60_plus: agingBucketSchema,
  total: agingBucketSchema,
});
export type AgingSideSummary = z.infer<typeof agingSideSummarySchema>;

export const agingReportSchema = z.object({
  asOf: z.string(),
  ar: agingSideSummarySchema,
  ap: agingSideSummarySchema,
});
export type AgingReport = z.infer<typeof agingReportSchema>;

/** GET /api/v1/reports/utilization — per-employee weekly load & burnout for PM and HR. */
export const utilizationRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  role: z.string(),
  position: z.string().nullable(),
  isActive: z.boolean(),
  totalHours: z.number().nonnegative(),
  weeksLogged: z.number().int().nonnegative(),
  avgWeeklyHours: z.number().nonnegative(),
  peakWeeklyHours: z.number().nonnegative(),
  utilPercent: z.number().int().nonnegative(),
  hasBurnout: z.boolean(),
  approvedLeaveDays: z.number().nonnegative(),
  isOnLeaveToday: z.boolean(),
  isBench: z.boolean(),
});
export type UtilizationRow = z.infer<typeof utilizationRowSchema>;

export const utilizationReportSchema = z.object({
  periodKey: z.string().nullable(),
  avgUtilizationPct: z.number().int().nonnegative(),
  withLogsCount: z.number().int().nonnegative(),
  activeCount: z.number().int().nonnegative(),
  benchCount: z.number().int().nonnegative(),
  burnoutCount: z.number().int().nonnegative(),
  rows: z.array(utilizationRowSchema),
});
export type UtilizationReport = z.infer<typeof utilizationReportSchema>;

/** GET /api/v1/notifications/summary — lightweight role-scoped counts for Topbar badges. */
export const notificationSummarySchema = z.object({
  pendingLeaves: z.number().int().nonnegative(),
  pendingTimesheets: z.number().int().nonnegative(),
  pendingInvoices: z.number().int().nonnegative(),
  myRejectedCount: z.number().int().nonnegative(),
  mySubmittedCount: z.number().int().nonnegative(),
  latestLockedPeriodKey: z.string().nullable(),
  latestOpenPeriodKey: z.string().nullable(),
});
export type NotificationSummary = z.infer<typeof notificationSummarySchema>;

/** GET /api/v1/reports/project-profitability — billed revenue vs. labor cost per project. */
export const projectProfitabilityRowSchema = z.object({
  projectId: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  clientName: z.string(),
  status: z.enum(['active', 'on_hold', 'closed']),
  budgetHours: z.number().nonnegative(),
  budgetUsd: z.number().finite(),
  billingRateUsd: z.number().nonnegative(),
  loggedHours: z.number().nonnegative(),
  billableHours: z.number().nonnegative(),
  unbilledHours: z.number().nonnegative(),
  unbilledAmountUsd: z.number().finite(),
  billedRevenueUsd: z.number().finite(),
  pendingRevenueUsd: z.number().finite(),
  laborCostUsd: z.number().finite(),
  grossMarginUsd: z.number().finite(),
  grossMarginPct: z.number().finite().nullable(),
});
export type ProjectProfitabilityRow = z.infer<typeof projectProfitabilityRowSchema>;

export const projectProfitabilityReportSchema = z.object({
  totalBilledRevenueUsd: z.number().finite(),
  totalPendingRevenueUsd: z.number().finite(),
  totalLaborCostUsd: z.number().finite(),
  totalGrossMarginUsd: z.number().finite(),
  totalUnbilledHours: z.number().nonnegative(),
  totalUnbilledAmountUsd: z.number().finite(),
  rows: z.array(projectProfitabilityRowSchema),
});
export type ProjectProfitabilityReport = z.infer<typeof projectProfitabilityReportSchema>;
