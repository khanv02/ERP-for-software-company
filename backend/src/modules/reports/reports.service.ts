import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AgingReport,
  AgingSideSummary,
  DashboardSummary,
  NotificationSummary,
  ProjectProfitabilityReport,
  ProjectProfitabilityRow,
  ReportRow,
  UtilizationReport,
  UtilizationRow,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import {
  hasAllProjectsScope,
  hasAnyPermission,
  hasPermission,
} from '../../common/security/permissions.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { AppException } from '../../common/http/errors.js';
import { RedisService } from '../../common/infra/redis.service.js';

const REPORTS_CACHE_TTL_SEC = 60;

type ReportKind = ReportRow['kind'];

interface DashboardViewRow {
  cash_usd: string | number;
  receivable_usd: string | number;
  payable_usd: string | number;
  month_expenses_usd: string | number;
  headcount: string | number;
  pending_leaves: string | number;
  on_leave_today: string | number;
  current_period_key: string;
  current_period_locked: boolean;
  active_projects: string | number;
  pending_timesheets: string | number;
  month_hours: string | number;
  over_budget_projects: string | number;
}

interface ScopedPmDashboardRow {
  active_projects: string | number;
  pending_timesheets: string | number;
  month_hours: string | number;
  over_budget_projects: string | number;
}

function canAccessReportKind(user: AuthUser, kind: ReportKind): boolean {
  if (kind === 'pnl') return hasPermission(user, 'reports:finance');
  if (kind === 'department_cost') return hasAnyPermission(user, ['reports:finance', 'reports:hr']);
  return hasPermission(user, 'reports:projects');
}

function getScopeKey(user: AuthUser, includePmScope: boolean): string {
  return includePmScope && !hasAllProjectsScope(user)
    ? `${user.role}:${user.id}`
    : user.role;
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async getDashboard(user: AuthUser): Promise<DashboardSummary> {
    const canFin = hasPermission(user, 'reports:finance');
    const canHr = hasPermission(user, 'reports:hr');
    const canProj = hasPermission(user, 'reports:projects');
    const allProj = hasAllProjectsScope(user);

    const ver = await this.redis.getReportsVersion('finance', 'hr', 'projects');
    const cacheKey = `dashboard:v${ver}:${getScopeKey(user, canProj)}`;
    const cached = await this.redis.getJson<DashboardSummary>(cacheKey);
    if (cached) return cached;

    const needsAdminSummary = canFin || canHr || (canProj && allProj);
    const needsScopedPm = canProj && !allProj;

    // Avoid holding an idle appPool transaction while running adminQuery.
    const [summaryRes, pmRow] = await Promise.all([
      needsAdminSummary
        ? this.db.adminQuery<DashboardViewRow>('SELECT * FROM public.v_dashboard_summary')
        : Promise.resolve(null),
      needsScopedPm
        ? this.db.withUserTransaction(user.id, async (client) => {
            const pmRes = await client.query<ScopedPmDashboardRow>(
              `WITH current_month AS (
                 SELECT
                   date_trunc('month', now() AT TIME ZONE 'UTC')::date AS month_start,
                   (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month')::date AS next_month_start
               ),
               pm_projects AS (
                 SELECT id, budget_hours, status
                 FROM public.projects
                 WHERE pm_id = $1
               ),
               project_logged AS (
                 SELECT
                   p.id,
                   p.budget_hours,
                   coalesce(sum(t.hours) FILTER (WHERE t.status IN ('approved', 'locked')), 0) AS logged_hours
                 FROM pm_projects p
                 LEFT JOIN public.timesheets t ON t.project_id = p.id
                 WHERE p.status = 'active'
                 GROUP BY p.id, p.budget_hours
               )
               SELECT
                 (SELECT count(*)::int FROM pm_projects WHERE status = 'active') AS active_projects,
                 (SELECT count(*)::int
                  FROM public.timesheets t
                  JOIN pm_projects p ON p.id = t.project_id
                  WHERE t.status = 'submitted') AS pending_timesheets,
                 coalesce((
                   SELECT round(sum(t.hours), 2)
                   FROM public.timesheets t
                   JOIN pm_projects p ON p.id = t.project_id
                   CROSS JOIN current_month cm
                   WHERE t.status IN ('approved', 'locked')
                     AND t.week_start >= (cm.month_start - 2)
                     AND t.week_start < (cm.next_month_start - 2)
                 ), 0)::numeric(10, 2) AS month_hours,
                 (SELECT count(*)::int
                  FROM project_logged
                  WHERE budget_hours > 0 AND logged_hours > budget_hours) AS over_budget_projects`,
              [user.id],
            );
            return pmRes.rows[0] ?? null;
          })
        : Promise.resolve(null),
    ]);

    const summary: DashboardSummary = {};
    const row = summaryRes?.rows[0];
    if (row && canFin) {
      summary.finance = {
        cashUsd: Number(row.cash_usd),
        receivableUsd: Number(row.receivable_usd),
        payableUsd: Number(row.payable_usd),
        monthExpensesUsd: Number(row.month_expenses_usd),
      };
    }
    if (row && canHr) {
      summary.hr = {
        headcount: Number(row.headcount),
        pendingLeaves: Number(row.pending_leaves),
        onLeaveToday: Number(row.on_leave_today),
        currentPeriodKey: row.current_period_key,
        currentPeriodLocked: Boolean(row.current_period_locked),
      };
    }
    if (row && canProj && allProj) {
      summary.pm = {
        activeProjects: Number(row.active_projects),
        pendingTimesheets: Number(row.pending_timesheets),
        monthHours: Number(row.month_hours),
        overBudgetProjects: Number(row.over_budget_projects),
      };
    }
    if (needsScopedPm) {
      summary.pm = {
        activeProjects: Number(pmRow?.active_projects ?? 0),
        pendingTimesheets: Number(pmRow?.pending_timesheets ?? 0),
        monthHours: Number(pmRow?.month_hours ?? 0),
        overBudgetProjects: Number(pmRow?.over_budget_projects ?? 0),
      };
    }

    await this.redis.setJson(cacheKey, summary, REPORTS_CACHE_TTL_SEC);
    return summary;
  }

  async getReports(user: AuthUser, kind?: ReportKind): Promise<ReportRow[]> {
    if (kind && !canAccessReportKind(user, kind)) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Insufficient permissions for report kind');
    }

    const verDomain =
      kind === 'pnl'
        ? (['finance'] as const)
        : kind === 'department_cost'
          ? (['hr'] as const)
          : kind === 'project_hours'
            ? (['projects'] as const)
            : (['finance', 'hr', 'projects'] as const);
    const ver = await this.redis.getReportsVersion(...verDomain);
    const cacheKey = `reports:v${ver}:${getScopeKey(user, true)}:${kind ?? 'all'}`;
    const cached = await this.redis.getJson<ReportRow[]>(cacheKey);
    if (cached) return cached;

    const allKinds: ReportKind[] = ['pnl', 'department_cost', 'project_hours'];
    const kinds: ReportKind[] = kind
      ? [kind]
      : allKinds.filter((k) => canAccessReportKind(user, k));

    const [pnlRows, deptRows, projRows] = await Promise.all([
      kinds.includes('pnl')
        ? this.db
            .adminQuery<{
              period: string;
              account_type: 'revenue' | 'expense';
              label: string;
              amount_usd: string | number;
            }>(
              `SELECT period, account_type, label, amount_usd
               FROM public.v_reports_pnl
               ORDER BY period DESC, account_code ASC`,
            )
            .then((r) => r.rows)
        : Promise.resolve([]),
      kinds.includes('department_cost')
        ? !hasPermission(user, 'hr:profiles:read')
          ? this.db
              .adminQuery<{ period: string; label: string; amount_usd: string | number }>(
                `SELECT period, label, amount_usd
                 FROM public.v_reports_department_cost
                 ORDER BY period DESC, label ASC`,
              )
              .then((r) => r.rows)
          : this.db.withUserTransaction(user.id, async (client) => {
              const res = await client.query<{
                period: string;
                label: string;
                amount_usd: string | number;
              }>(
                `SELECT period, label, amount_usd
                 FROM public.v_reports_department_cost
                 ORDER BY period DESC, label ASC`,
              );
              return res.rows;
            })
        : Promise.resolve([]),
      kinds.includes('project_hours')
        ? this.db.withUserTransaction(user.id, async (client) => {
            if (!hasAllProjectsScope(user)) {
              const res = await client.query<{
                period: string;
                project_code: string;
                label: string;
                total_hours: string | number;
              }>(
                `SELECT v.period, v.project_code, v.label, v.total_hours
                 FROM public.v_reports_project_hours v
                 JOIN public.projects p ON p.id = v.project_id
                 WHERE p.pm_id = $1
                 ORDER BY v.period DESC, v.project_code ASC`,
                [user.id],
              );
              return res.rows;
            }
            const res = await client.query<{
              period: string;
              project_code: string;
              label: string;
              total_hours: string | number;
            }>(
              `SELECT period, project_code, label, total_hours
               FROM public.v_reports_project_hours
               ORDER BY period DESC, project_code ASC`,
            );
            return res.rows;
          })
        : Promise.resolve([]),
    ]);

    const results: ReportRow[] = [];
    for (const r of pnlRows) {
      results.push({
        kind: 'pnl',
        label: r.label,
        period: r.period,
        amountUsd: Number(r.amount_usd),
        unit: 'usd',
        accountType: r.account_type,
      });
    }
    for (const r of deptRows) {
      results.push({
        kind: 'department_cost',
        label: r.label,
        period: r.period,
        amountUsd: Number(r.amount_usd),
        unit: 'usd',
      });
    }
    for (const r of projRows) {
      results.push({
        kind: 'project_hours',
        label: `${r.project_code} — ${r.label}`,
        period: r.period,
        amountUsd: Number(Number(r.total_hours).toFixed(2)),
        unit: 'hours',
      });
    }

    await this.redis.setJson(cacheKey, results, REPORTS_CACHE_TTL_SEC);
    return results;
  }

  /**
   * GET /api/v1/reports/aging — SQL GROUP BY over 100% of approved unpaid invoices
   * under `erp_app` RLS, cached by `reports:version`.
   */
  async getAgingReport(user: AuthUser): Promise<AgingReport> {
    const ver = await this.redis.getReportsVersion('finance');
    const cacheKey = `reports:aging:v${ver}:${user.role}`;
    const cached = await this.redis.getJson<AgingReport>(cacheKey);
    if (cached) return cached;

    const emptySide = (): AgingSideSummary => ({
      current: { count: 0, amountUsd: 0 },
      d1_30: { count: 0, amountUsd: 0 },
      d31_60: { count: 0, amountUsd: 0 },
      d60_plus: { count: 0, amountUsd: 0 },
      total: { count: 0, amountUsd: 0 },
    });

    const report = await (async () => {
      // Aggregate bucket counts/sums only (zero individual rows); gated by reports:finance.
      const res = await this.db.adminQuery<{
        direction: 'ar' | 'ap';
        as_of: string;
        current_count: number;
        current_usd: string | number;
        d1_30_count: number;
        d1_30_usd: string | number;
        d31_60_count: number;
        d31_60_usd: string | number;
        d60_plus_count: number;
        d60_plus_usd: string | number;
        total_count: number;
        total_usd: string | number;
      }>(
        `WITH today AS (SELECT (now() AT TIME ZONE 'UTC')::date AS d)
         SELECT
           direction,
           t.d::text AS as_of,
           count(*) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) <= 0)::int AS current_count,
           coalesce(sum(total_usd) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) <= 0), 0)::numeric(18, 2) AS current_usd,
           count(*) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) BETWEEN 1 AND 30)::int AS d1_30_count,
           coalesce(sum(total_usd) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) BETWEEN 1 AND 30), 0)::numeric(18, 2) AS d1_30_usd,
           count(*) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) BETWEEN 31 AND 60)::int AS d31_60_count,
           coalesce(sum(total_usd) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) BETWEEN 31 AND 60), 0)::numeric(18, 2) AS d31_60_usd,
           count(*) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) > 60)::int AS d60_plus_count,
           coalesce(sum(total_usd) FILTER (WHERE (t.d - coalesce(due_date, issue_date)) > 60), 0)::numeric(18, 2) AS d60_plus_usd,
           count(*)::int AS total_count,
           coalesce(sum(total_usd), 0)::numeric(18, 2) AS total_usd
         FROM public.invoices
         CROSS JOIN today t
         WHERE status = 'approved'
         GROUP BY direction, t.d`,
      );

      let asOf = new Date().toISOString().slice(0, 10);
      const ar = emptySide();
      const ap = emptySide();

      for (const r of res.rows) {
        asOf = r.as_of;
        const side: AgingSideSummary = {
          current: { count: Number(r.current_count), amountUsd: Number(r.current_usd) },
          d1_30: { count: Number(r.d1_30_count), amountUsd: Number(r.d1_30_usd) },
          d31_60: { count: Number(r.d31_60_count), amountUsd: Number(r.d31_60_usd) },
          d60_plus: { count: Number(r.d60_plus_count), amountUsd: Number(r.d60_plus_usd) },
          total: { count: Number(r.total_count), amountUsd: Number(r.total_usd) },
        };
        if (r.direction === 'ap') {
          Object.assign(ap, side);
        } else {
          Object.assign(ar, side);
        }
      }

      return { asOf, ar, ap };
    })();

    await this.redis.setJson(cacheKey, report, REPORTS_CACHE_TTL_SEC);
    return report;
  }

  /**
   * GET /api/v1/reports/utilization — per-employee weekly hours, peak load, burnout (>45h/wk),
   * and approved leaves aggregated in PostgreSQL for both HR and PM.
   * PM receives a least-privilege directory (position: null) and RLS-scoped timesheets/leaves.
   */
  async getUtilizationReport(user: AuthUser): Promise<UtilizationReport> {
    const canFullProfiles = hasPermission(user, 'hr:profiles:read');
    const pmScopedOnly = !hasAllProjectsScope(user) && !canFullProfiles;
    const ver = await this.redis.getReportsVersion('hr', 'projects');
    const cacheKey = `reports:utilization:v${ver}:${pmScopedOnly ? `${user.role}:${user.id}` : user.role}`;
    const cached = await this.redis.getJson<UtilizationReport>(cacheKey);
    if (cached) return cached;

    interface DirectoryRow {
      id: string;
      full_name: string;
      role: string;
      position: string | null;
      status: string;
    }

    // Callers without hr:profiles:read receive a least-privilege directory (position: null).
    const [directoryRows, txData] = await Promise.all([
      !canFullProfiles
        ? this.db
            .adminQuery<DirectoryRow>(
              `SELECT id, full_name, role, NULL::text AS position, status
               FROM public.profiles
               ORDER BY full_name ASC`,
            )
            .then((r) => r.rows)
        : Promise.resolve(null),
      this.db.withUserTransaction(user.id, async (client) => {
        const periodRes = await client.query<{
          period_key: string;
          start_date: string;
          end_date: string;
        }>(
          `SELECT period_key, start_date::text AS start_date, end_date::text AS end_date
           FROM public.payroll_periods
           ORDER BY period_key DESC
           LIMIT 1`,
        );
        const period = periodRes.rows[0] ?? null;

        const pmScopeClause = pmScopedOnly
          ? `AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = t.project_id AND p.pm_id = $3)`
          : '';
        const tsParams: unknown[] = period
          ? pmScopedOnly
            ? [period.start_date, period.end_date, user.id]
            : [period.start_date, period.end_date]
          : pmScopedOnly
            ? [user.id]
            : [];

        const profilesRes = canFullProfiles
          ? await client.query<DirectoryRow>(
              `SELECT id, full_name, role, position, status
               FROM public.profiles
               ORDER BY full_name ASC`,
            )
          : null;

        const tsRes = await client.query<{
          employee_id: string;
          total_hours: string | number;
          weeks_logged: number;
          avg_weekly_hours: string | number;
          peak_weekly_hours: string | number;
        }>(
          period
            ? `WITH valid_ts AS (
                 SELECT t.employee_id, t.week_start, t.hours
                 FROM public.timesheets t
                 WHERE t.status IN ('submitted', 'approved', 'locked')
                   ${pmScopeClause}
               ),
               in_period AS (
                 SELECT * FROM valid_ts
                 WHERE week_start >= ($1::date - 2) AND week_start <= ($2::date - 2)
               ),
               scoped AS (
                 SELECT * FROM in_period
                 UNION ALL
                 SELECT * FROM valid_ts WHERE NOT EXISTS (SELECT 1 FROM in_period)
               ),
               weekly AS (
                 SELECT employee_id, week_start, sum(hours) AS week_hours
                 FROM scoped
                 GROUP BY employee_id, week_start
               )
               SELECT
                 employee_id,
                 round(sum(week_hours), 2) AS total_hours,
                 count(*)::int AS weeks_logged,
                 round(avg(week_hours), 1) AS avg_weekly_hours,
                 round(max(week_hours), 1) AS peak_weekly_hours
               FROM weekly
               GROUP BY employee_id`
            : `WITH weekly AS (
                 SELECT t.employee_id, t.week_start, sum(t.hours) AS week_hours
                 FROM public.timesheets t
                 WHERE t.status IN ('submitted', 'approved', 'locked')
                   ${pmScopedOnly ? 'AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = t.project_id AND p.pm_id = $1)' : ''}
                 GROUP BY t.employee_id, t.week_start
               )
               SELECT
                 employee_id,
                 round(sum(week_hours), 2) AS total_hours,
                 count(*)::int AS weeks_logged,
                 round(avg(week_hours), 1) AS avg_weekly_hours,
                 round(max(week_hours), 1) AS peak_weekly_hours
               FROM weekly
               GROUP BY employee_id`,
          tsParams,
        );

        const leaveRes = await client.query<{
          employee_id: string;
          approved_leave_days: string | number;
          is_on_leave_today: boolean;
        }>(
          period
            ? `WITH today AS (SELECT (now() AT TIME ZONE 'UTC')::date AS d)
               SELECT
                 l.employee_id,
                 round(sum(l.days), 1) AS approved_leave_days,
                 bool_or(t.d >= l.start_date AND t.d <= l.end_date) AS is_on_leave_today
               FROM public.leave_requests l
               CROSS JOIN today t
               WHERE l.status IN ('approved', 'locked')
                 AND l.start_date >= $1::date
                 AND l.start_date <= $2::date
               GROUP BY l.employee_id`
            : `WITH today AS (SELECT (now() AT TIME ZONE 'UTC')::date AS d)
               SELECT
                 l.employee_id,
                 round(sum(l.days), 1) AS approved_leave_days,
                 bool_or(t.d >= l.start_date AND t.d <= l.end_date) AS is_on_leave_today
               FROM public.leave_requests l
               CROSS JOIN today t
               WHERE l.status IN ('approved', 'locked')
               GROUP BY l.employee_id`,
          period ? [period.start_date, period.end_date] : [],
        );

        return { period, profilesRows: profilesRes?.rows ?? null, tsRes, leaveRes };
      }),
    ]);

    const profilesRows = txData.profilesRows ?? directoryRows ?? [];
    const { period, tsRes, leaveRes } = txData;

    const aggregated: UtilizationReport = (() => {

      const tsByEmp = new Map(tsRes.rows.map((r) => [r.employee_id, r]));
      const leaveByEmp = new Map(leaveRes.rows.map((r) => [r.employee_id, r]));

      let utilSum = 0;
      let withLogsCount = 0;
      let activeCount = 0;
      let benchCount = 0;
      let burnoutCount = 0;

      const rows: UtilizationRow[] = profilesRows.map((p) => {
        const ts = tsByEmp.get(p.id);
        const lv = leaveByEmp.get(p.id);
        const isActive = p.status === 'active';
        const totalHours = Number(ts?.total_hours ?? 0);
        const weeksLogged = Number(ts?.weeks_logged ?? 0);
        const avgWeeklyHours = Number(ts?.avg_weekly_hours ?? 0);
        const peakWeeklyHours = Number(ts?.peak_weekly_hours ?? 0);
        const utilPercent = Math.round((avgWeeklyHours / 40) * 100);
        const hasBurnout = peakWeeklyHours > 45;
        const approvedLeaveDays = Number(lv?.approved_leave_days ?? 0);
        const isOnLeaveToday = Boolean(lv?.is_on_leave_today ?? false);
        const isBench = isActive && totalHours === 0;

        if (isActive) {
          activeCount += 1;
          if (totalHours > 0) {
            utilSum += (avgWeeklyHours / 40) * 100;
            withLogsCount += 1;
          } else {
            benchCount += 1;
          }
          if (hasBurnout) burnoutCount += 1;
        }

        return {
          id: p.id,
          name: p.full_name,
          role: p.role,
          position: p.position,
          isActive,
          totalHours,
          weeksLogged,
          avgWeeklyHours,
          peakWeeklyHours,
          utilPercent,
          hasBurnout,
          approvedLeaveDays,
          isOnLeaveToday,
          isBench,
        };
      });

      const avgUtilizationPct = withLogsCount > 0 ? Math.round(utilSum / withLogsCount) : 0;

      return {
        periodKey: period?.period_key ?? null,
        avgUtilizationPct,
        withLogsCount,
        activeCount,
        benchCount,
        burnoutCount,
        rows,
      };
    })();

    await this.redis.setJson(cacheKey, aggregated, REPORTS_CACHE_TTL_SEC);
    return aggregated;
  }

  /**
   * GET /api/v1/reports/project-profitability — billed AR revenue vs. labor cost
   * (approved/locked timesheets * hourly_rate_usd) aggregated strictly in PostgreSQL.
   * PM callers are scoped strictly to projects where `pm_id = user.id` and never see
   * individual employee hourly rates.
   */
  async getProjectProfitability(user: AuthUser): Promise<ProjectProfitabilityReport> {
    const allProj = hasAllProjectsScope(user) || hasPermission(user, 'reports:finance');
    const ver = await this.redis.getReportsVersion('finance', 'projects');
    const scopeKey = allProj ? user.role : `${user.role}:${user.id}`;
    const cacheKey = `reports:profitability:v${ver}:${scopeKey}`;
    const cached = await this.redis.getJson<ProjectProfitabilityReport>(cacheKey);
    if (cached) return cached;

    const pmScopeId = allProj ? null : user.id;
    const res = await this.db.adminQuery<{
      project_id: string;
      code: string;
      name: string;
      client_name: string;
      status: ProjectProfitabilityRow['status'];
      budget_hours: string | number;
      budget_usd: string | number;
      billing_rate_usd: string | number;
      logged_hours: string | number;
      billable_hours: string | number;
      unbilled_hours: string | number;
      unbilled_amount_usd: string | number;
      billed_revenue_usd: string | number;
      pending_revenue_usd: string | number;
      labor_cost_usd: string | number;
      gross_margin_usd: string | number;
      gross_margin_pct: string | number | null;
    }>(
      `WITH ts_agg AS (
         SELECT
           t.project_id,
           coalesce(sum(t.hours), 0)::numeric(12, 2) AS logged_hours,
           coalesce(sum(t.hours) FILTER (WHERE t.is_billable = true), 0)::numeric(12, 2) AS billable_hours,
           coalesce(sum(t.hours) FILTER (WHERE t.is_billable = true AND t.billed_invoice_id IS NULL), 0)::numeric(12, 2) AS unbilled_hours,
           coalesce(round(sum(t.hours * pr.hourly_rate_usd), 2), 0)::numeric(18, 2) AS labor_cost_usd
         FROM public.timesheets t
         JOIN public.profiles pr ON pr.id = t.employee_id
         WHERE t.status IN ('approved', 'locked')
         GROUP BY t.project_id
       ),
       inv_agg AS (
         SELECT
           i.project_id,
           coalesce(round(sum(i.total_usd) FILTER (WHERE i.direction = 'ar' AND i.status IN ('approved', 'paid', 'locked')), 2), 0)::numeric(18, 2) AS billed_revenue_usd,
           coalesce(round(sum(i.total_usd) FILTER (WHERE i.direction = 'ar' AND i.status IN ('draft', 'submitted')), 2), 0)::numeric(18, 2) AS pending_revenue_usd
         FROM public.invoices i
         WHERE i.project_id IS NOT NULL
         GROUP BY i.project_id
       )
       SELECT
         p.id AS project_id,
         p.code,
         p.name,
         p.client_name,
         p.status,
         p.budget_hours,
         p.budget_usd,
         p.billing_rate_usd,
         coalesce(ts.logged_hours, 0)::numeric(12, 2) AS logged_hours,
         coalesce(ts.billable_hours, 0)::numeric(12, 2) AS billable_hours,
         coalesce(ts.unbilled_hours, 0)::numeric(12, 2) AS unbilled_hours,
         round(coalesce(ts.unbilled_hours, 0) * p.billing_rate_usd, 2)::numeric(18, 2) AS unbilled_amount_usd,
         coalesce(inv.billed_revenue_usd, 0)::numeric(18, 2) AS billed_revenue_usd,
         coalesce(inv.pending_revenue_usd, 0)::numeric(18, 2) AS pending_revenue_usd,
         coalesce(ts.labor_cost_usd, 0)::numeric(18, 2) AS labor_cost_usd,
         round(coalesce(inv.billed_revenue_usd, 0) - coalesce(ts.labor_cost_usd, 0), 2)::numeric(18, 2) AS gross_margin_usd,
         CASE
           WHEN coalesce(inv.billed_revenue_usd, 0) > 0
             THEN round(((coalesce(inv.billed_revenue_usd, 0) - coalesce(ts.labor_cost_usd, 0)) / inv.billed_revenue_usd) * 100, 1)
           ELSE NULL
         END AS gross_margin_pct
       FROM public.projects p
       LEFT JOIN ts_agg ts ON ts.project_id = p.id
       LEFT JOIN inv_agg inv ON inv.project_id = p.id
       WHERE ($1::uuid IS NULL OR p.pm_id = $1)
       ORDER BY (coalesce(inv.billed_revenue_usd, 0) - coalesce(ts.labor_cost_usd, 0)) DESC, p.code ASC`,
      [pmScopeId],
    );

    const rows: ProjectProfitabilityRow[] = res.rows.map((r) => ({
      projectId: r.project_id,
      code: r.code,
      name: r.name,
      clientName: r.client_name,
      status: r.status,
      budgetHours: Number(r.budget_hours),
      budgetUsd: Number(r.budget_usd),
      billingRateUsd: Number(r.billing_rate_usd),
      loggedHours: Number(r.logged_hours),
      billableHours: Number(r.billable_hours),
      unbilledHours: Number(r.unbilled_hours),
      unbilledAmountUsd: Number(r.unbilled_amount_usd),
      billedRevenueUsd: Number(r.billed_revenue_usd),
      pendingRevenueUsd: Number(r.pending_revenue_usd),
      laborCostUsd: Number(r.labor_cost_usd),
      grossMarginUsd: Number(r.gross_margin_usd),
      grossMarginPct: r.gross_margin_pct === null ? null : Number(r.gross_margin_pct),
    }));

    const round2 = (n: number) => Number(n.toFixed(2));
    const report: ProjectProfitabilityReport = {
      totalBilledRevenueUsd: round2(rows.reduce((s, r) => s + r.billedRevenueUsd, 0)),
      totalPendingRevenueUsd: round2(rows.reduce((s, r) => s + r.pendingRevenueUsd, 0)),
      totalLaborCostUsd: round2(rows.reduce((s, r) => s + r.laborCostUsd, 0)),
      totalGrossMarginUsd: round2(rows.reduce((s, r) => s + r.grossMarginUsd, 0)),
      totalUnbilledHours: round2(rows.reduce((s, r) => s + r.unbilledHours, 0)),
      totalUnbilledAmountUsd: round2(rows.reduce((s, r) => s + r.unbilledAmountUsd, 0)),
      rows,
    };

    await this.redis.setJson(cacheKey, report, REPORTS_CACHE_TTL_SEC);
    return report;
  }

  /**
   * GET /api/v1/notifications/summary — lightweight SQL COUNT(*) summary for Topbar badges
   * scoped strictly to the caller's role & user ID under `erp_app` RLS.
   */
  async getNotificationSummary(user: AuthUser): Promise<NotificationSummary> {
    const ver = await this.redis.getReportsVersion('finance', 'hr', 'projects');
    const cacheKey = `notifications:summary:v${ver}:${user.role}:${user.id}`;
    const cached = await this.redis.getJson<NotificationSummary>(cacheKey);
    if (cached) return cached;

    const summary = await this.db.withUserTransaction(user.id, async (client) => {
      const canLeaves = hasPermission(user, 'hr:leaves:approve');
      const canManageAllProjects = hasPermission(user, 'projects:manage_all');
      const canTimesheets =
        canManageAllProjects || hasPermission(user, 'projects:manage_own');
      const canInvoices = hasAnyPermission(user, [
        'finance:invoices:approve',
        'finance:invoices:read',
      ]);

      const [
        myCountsRes,
        pendingLeavesRes,
        pendingTsRes,
        pendingInvRes,
        periodsRes,
      ] = await Promise.all([
        client.query<{ my_rejected: number; my_submitted: number }>(
          `SELECT
             (
               (SELECT count(*)::int FROM public.timesheets WHERE employee_id = $1 AND status = 'rejected') +
               (SELECT count(*)::int FROM public.leave_requests WHERE employee_id = $1 AND status = 'rejected')
             ) AS my_rejected,
             (
               (SELECT count(*)::int FROM public.timesheets WHERE employee_id = $1 AND status = 'submitted') +
               (SELECT count(*)::int FROM public.leave_requests WHERE employee_id = $1 AND status = 'submitted')
             ) AS my_submitted`,
          [user.id],
        ),
        canLeaves
          ? client.query<{ cnt: number }>(
              `SELECT count(*)::int AS cnt FROM public.leave_requests WHERE status = 'submitted'`,
            )
          : Promise.resolve({ rows: [{ cnt: 0 }] }),
        canTimesheets
          ? !canManageAllProjects
            ? client.query<{ cnt: number }>(
                `SELECT count(*)::int AS cnt
                 FROM public.timesheets t
                 JOIN public.projects p ON p.id = t.project_id
                 WHERE t.status = 'submitted' AND p.pm_id = $1`,
                [user.id],
              )
            : client.query<{ cnt: number }>(
                `SELECT count(*)::int AS cnt FROM public.timesheets WHERE status = 'submitted'`,
              )
          : Promise.resolve({ rows: [{ cnt: 0 }] }),
        canInvoices
          ? client.query<{ cnt: number }>(
              `SELECT count(*)::int AS cnt FROM public.invoices WHERE status = 'submitted'`,
            )
          : Promise.resolve({ rows: [{ cnt: 0 }] }),
        client.query<{ latest_locked: string | null; latest_open: string | null }>(
          `SELECT
             (SELECT period_key FROM public.payroll_periods WHERE status = 'locked' ORDER BY period_key DESC LIMIT 1) AS latest_locked,
             (SELECT period_key FROM public.payroll_periods WHERE status = 'open' ORDER BY period_key DESC LIMIT 1) AS latest_open`,
        ),
      ]);

      return {
        pendingLeaves: Number(pendingLeavesRes.rows[0]?.cnt ?? 0),
        pendingTimesheets: Number(pendingTsRes.rows[0]?.cnt ?? 0),
        pendingInvoices: Number(pendingInvRes.rows[0]?.cnt ?? 0),
        myRejectedCount: Number(myCountsRes.rows[0]?.my_rejected ?? 0),
        mySubmittedCount: Number(myCountsRes.rows[0]?.my_submitted ?? 0),
        latestLockedPeriodKey: periodsRes.rows[0]?.latest_locked ?? null,
        latestOpenPeriodKey: periodsRes.rows[0]?.latest_open ?? null,
      };
    });

    await this.redis.setJson(cacheKey, summary, REPORTS_CACHE_TTL_SEC);
    return summary;
  }
}
