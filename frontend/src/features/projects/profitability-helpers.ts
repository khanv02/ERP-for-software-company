import type {
  Profile,
  Project,
  ProjectProfitabilityReport,
  ProjectProfitabilityRow,
  Timesheet,
} from '@erp/shared';
import type { StoreInvoice } from '@/lib/dev-mock-store';

/**
 * Pure Dev Mode mirror of `GET /api/v1/reports/project-profitability`.
 * Live Mode always executes this aggregation in PostgreSQL CTEs.
 */
export function computeDevProjectProfitability(
  projects: readonly Project[],
  timesheets: readonly Timesheet[],
  profiles: readonly Profile[],
  invoices: readonly StoreInvoice[],
  pmScopeId?: string | null,
): ProjectProfitabilityReport {
  const rateByEmp = new Map(profiles.map((p) => [p.id, p.hourlyRateUsd]));
  const scopedProjects = pmScopeId
    ? projects.filter((p) => p.pmId === pmScopeId)
    : projects;

  const round2 = (n: number) => Number(n.toFixed(2));

  const rows: ProjectProfitabilityRow[] = scopedProjects
    .map((p) => {
      const projTs = timesheets.filter(
        (t) =>
          t.projectId === p.id &&
          (t.status === 'approved' || t.status === 'locked'),
      );
      const loggedHours = round2(projTs.reduce((s, t) => s + t.hours, 0));
      const billableHours = round2(
        projTs.filter((t) => t.isBillable).reduce((s, t) => s + t.hours, 0),
      );
      const unbilledHours = round2(
        projTs
          .filter((t) => t.isBillable && !t.billedInvoiceId)
          .reduce((s, t) => s + t.hours, 0),
      );
      const laborCostUsd = round2(
        projTs.reduce((s, t) => s + t.hours * (rateByEmp.get(t.employeeId) ?? 0), 0),
      );
      const unbilledAmountUsd = round2(unbilledHours * p.billingRateUsd);

      const projInvoices = invoices.filter(
        (inv) =>
          inv.projectId === p.id && (inv.direction ?? 'ar') === 'ar',
      );
      const billedRevenueUsd = round2(
        projInvoices
          .filter(
            (inv) =>
              inv.status === 'approved' ||
              inv.status === 'paid' ||
              inv.status === 'locked',
          )
          .reduce((s, inv) => s + inv.totalUsd, 0),
      );
      const pendingRevenueUsd = round2(
        projInvoices
          .filter((inv) => inv.status === 'draft' || inv.status === 'submitted')
          .reduce((s, inv) => s + inv.totalUsd, 0),
      );

      const grossMarginUsd = round2(billedRevenueUsd - laborCostUsd);
      const grossMarginPct =
        billedRevenueUsd > 0
          ? Number(((grossMarginUsd / billedRevenueUsd) * 100).toFixed(1))
          : null;

      return {
        projectId: p.id,
        code: p.code,
        name: p.name,
        clientName: p.clientName,
        status: p.status,
        budgetHours: p.budgetHours,
        budgetUsd: p.budgetUsd,
        billingRateUsd: p.billingRateUsd,
        loggedHours,
        billableHours,
        unbilledHours,
        unbilledAmountUsd,
        billedRevenueUsd,
        pendingRevenueUsd,
        laborCostUsd,
        grossMarginUsd,
        grossMarginPct,
      };
    })
    .sort((a, b) => b.grossMarginUsd - a.grossMarginUsd || a.code.localeCompare(b.code));

  return {
    totalBilledRevenueUsd: round2(rows.reduce((s, r) => s + r.billedRevenueUsd, 0)),
    totalPendingRevenueUsd: round2(rows.reduce((s, r) => s + r.pendingRevenueUsd, 0)),
    totalLaborCostUsd: round2(rows.reduce((s, r) => s + r.laborCostUsd, 0)),
    totalGrossMarginUsd: round2(rows.reduce((s, r) => s + r.grossMarginUsd, 0)),
    totalUnbilledHours: round2(rows.reduce((s, r) => s + r.unbilledHours, 0)),
    totalUnbilledAmountUsd: round2(rows.reduce((s, r) => s + r.unbilledAmountUsd, 0)),
    rows,
  };
}
