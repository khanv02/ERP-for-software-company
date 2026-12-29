import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { DashboardSummary, ReportRow } from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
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

const REPORT_ALLOWED_ROLES: Record<ReportKind, readonly AuthUser['role'][]> = {
  pnl: ['admin', 'finance'],
  department_cost: ['admin', 'finance', 'hr'],
  project_hours: ['admin', 'finance', 'hr', 'pm'],
};

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async getDashboard(user: AuthUser): Promise<DashboardSummary> {
    const ver = await this.redis.getReportsVersion();
    const cacheKey = `dashboard:v${ver}:${user.role === 'pm' ? `pm:${user.id}` : user.role}`;
    const cached = await this.redis.getJson<DashboardSummary>(cacheKey);
    if (cached) return cached;

    const summary = await this.db.withUserTransaction(user.id, async (client) => {
      const result: DashboardSummary = {};

      if (user.role === 'admin' || user.role === 'finance' || user.role === 'hr') {
        const res = await client.query<DashboardViewRow>(
          'SELECT * FROM public.v_dashboard_summary',
        );
        const row = res.rows[0];

        if (row && (user.role === 'admin' || user.role === 'finance')) {
          result.finance = {
            cashUsd: Number(row.cash_usd),
            receivableUsd: Number(row.receivable_usd),
            payableUsd: Number(row.payable_usd),
            monthExpensesUsd: Number(row.month_expenses_usd),
          };
        }

        if (row && (user.role === 'admin' || user.role === 'hr')) {
          result.hr = {
            headcount: Number(row.headcount),
            pendingLeaves: Number(row.pending_leaves),
            onLeaveToday: Number(row.on_leave_today),
            currentPeriodKey: row.current_period_key,
            currentPeriodLocked: Boolean(row.current_period_locked),
          };
        }

        if (row && user.role === 'admin') {
          result.pm = {
            activeProjects: Number(row.active_projects),
            pendingTimesheets: Number(row.pending_timesheets),
            monthHours: Number(row.month_hours),
            overBudgetProjects: Number(row.over_budget_projects),
          };
        }
      }

      // Scope PM KPIs strictly to projects owned by this PM so a PM's personal timesheets
      // logged on another PM's project never leak into their KPIs (Audit #4).
      if (user.role === 'pm') {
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
                 AND (t.week_start + 2) >= cm.month_start
                 AND (t.week_start + 2) < cm.next_month_start
             ), 0)::numeric(10, 2) AS month_hours,
             (SELECT count(*)::int
              FROM project_logged
              WHERE budget_hours > 0 AND logged_hours > budget_hours) AS over_budget_projects`,
          [user.id],
        );

        const pmRow = pmRes.rows[0];
        result.pm = {
          activeProjects: Number(pmRow?.active_projects ?? 0),
          pendingTimesheets: Number(pmRow?.pending_timesheets ?? 0),
          monthHours: Number(pmRow?.month_hours ?? 0),
          overBudgetProjects: Number(pmRow?.over_budget_projects ?? 0),
        };
      }

      return result;
    });

    await this.redis.setJson(cacheKey, summary, REPORTS_CACHE_TTL_SEC);
    return summary;
  }

  async getReports(user: AuthUser, kind?: ReportKind): Promise<ReportRow[]> {
    if (kind && !REPORT_ALLOWED_ROLES[kind].includes(user.role)) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Insufficient role for report kind');
    }

    const ver = await this.redis.getReportsVersion();
    const cacheKey = `reports:v${ver}:${user.role === 'pm' ? `pm:${user.id}` : user.role}:${kind ?? 'all'}`;
    const cached = await this.redis.getJson<ReportRow[]>(cacheKey);
    if (cached) return cached;

    const kinds: ReportKind[] = kind
      ? [kind]
      : (Object.keys(REPORT_ALLOWED_ROLES) as ReportKind[]).filter((k) =>
          REPORT_ALLOWED_ROLES[k].includes(user.role),
        );

    const results: ReportRow[] = [];

    if (kinds.includes('pnl')) {
      const rows = await this.db.withUserTransaction(user.id, async (client) => {
        const res = await client.query<{
          period: string;
          account_type: 'revenue' | 'expense';
          label: string;
          amount_usd: string | number;
        }>(
          `SELECT period, account_type, label, amount_usd
           FROM public.v_reports_pnl
           ORDER BY period DESC, account_code ASC`,
        );
        return res.rows;
      });

      for (const r of rows) {
        results.push({
          kind: 'pnl',
          label: r.label,
          period: r.period,
          amountUsd: Number(r.amount_usd),
          unit: 'usd',
          accountType: r.account_type,
        });
      }
    }

    if (kinds.includes('department_cost')) {
      // Finance role cannot directly SELECT public.profiles under RLS; aggregate view is safe via adminQuery.
      const rows =
        user.role === 'finance'
          ? (
              await this.db.adminQuery<{
                period: string;
                label: string;
                amount_usd: string | number;
              }>(
                `SELECT period, label, amount_usd
                 FROM public.v_reports_department_cost
                 ORDER BY period DESC, label ASC`,
              )
            ).rows
          : await this.db.withUserTransaction(user.id, async (client) => {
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
            });

      for (const r of rows) {
        results.push({
          kind: 'department_cost',
          label: r.label,
          period: r.period,
          amountUsd: Number(r.amount_usd),
          unit: 'usd',
        });
      }
    }

    if (kinds.includes('project_hours')) {
      // Aggregate directly in PostgreSQL via v_reports_project_hours (Audit #8)
      // and explicitly scope PMs to projects they manage (Audit #4).
      const rows = await this.db.withUserTransaction(user.id, async (client) => {
        if (user.role === 'pm') {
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
      });

      for (const r of rows) {
        results.push({
          kind: 'project_hours',
          label: `${r.project_code} — ${r.label}`,
          period: r.period,
          amountUsd: Number(Number(r.total_hours).toFixed(2)),
          unit: 'hours',
        });
      }
    }

    await this.redis.setJson(cacheKey, results, REPORTS_CACHE_TTL_SEC);
    return results;
  }
}
