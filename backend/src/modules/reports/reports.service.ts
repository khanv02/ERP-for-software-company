import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  getTimesheetPeriodAnchorDate,
  type DashboardSummary,
  type ReportRow,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { AppException, throwIfSupabaseError } from '../../common/errors.js';
import { SupabaseService } from '../../common/supabase.service.js';

type ReportKind = ReportRow['kind'];

interface DashboardViewRow {
  cash_usd: number;
  receivable_usd: number;
  payable_usd: number;
  month_expenses_usd: number;
  headcount: number;
  pending_leaves: number;
  on_leave_today: number;
  current_period_key: string;
  current_period_locked: boolean;
  active_projects: number;
  pending_timesheets: number;
  month_hours: number;
  over_budget_projects: number;
}

const REPORT_ALLOWED_ROLES: Record<ReportKind, readonly AuthUser['role'][]> = {
  pnl: ['admin', 'finance'],
  department_cost: ['admin', 'finance', 'hr'],
  project_hours: ['admin', 'finance', 'hr', 'pm'],
};

@Injectable()
export class ReportsService {
  constructor(@Inject(SupabaseService) private readonly supabase: SupabaseService) {}

  async getDashboard(user: AuthUser): Promise<DashboardSummary> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client.from('v_dashboard_summary').select('*').single();
    throwIfSupabaseError(error);

    const row = data as DashboardViewRow;
    const summary: DashboardSummary = {};

    if (user.role === 'admin' || user.role === 'finance') {
      summary.finance = {
        cashUsd: Number(row.cash_usd),
        receivableUsd: Number(row.receivable_usd),
        payableUsd: Number(row.payable_usd),
        monthExpensesUsd: Number(row.month_expenses_usd),
      };
    }

    if (user.role === 'admin' || user.role === 'hr') {
      summary.hr = {
        headcount: Number(row.headcount),
        pendingLeaves: Number(row.pending_leaves),
        onLeaveToday: Number(row.on_leave_today),
        currentPeriodKey: row.current_period_key,
        currentPeriodLocked: Boolean(row.current_period_locked),
      };
    }

    if (user.role === 'admin' || user.role === 'pm') {
      summary.pm = {
        activeProjects: Number(row.active_projects),
        pendingTimesheets: Number(row.pending_timesheets),
        monthHours: Number(row.month_hours),
        overBudgetProjects: Number(row.over_budget_projects),
      };
    }

    return summary;
  }

  async getReports(user: AuthUser, kind?: ReportKind): Promise<ReportRow[]> {
    if (kind && !REPORT_ALLOWED_ROLES[kind].includes(user.role)) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Insufficient role for report kind');
    }

    const kinds: ReportKind[] = kind
      ? [kind]
      : (Object.keys(REPORT_ALLOWED_ROLES) as ReportKind[]).filter((k) =>
          REPORT_ALLOWED_ROLES[k].includes(user.role),
        );

    const client = this.supabase.createUserClient(user.accessToken);
    const results: ReportRow[] = [];

    if (kinds.includes('pnl')) {
      const { data, error } = await client
        .from('v_reports_pnl')
        .select('period, account_type, label, amount_usd')
        .order('period', { ascending: false });
      throwIfSupabaseError(error);

      for (const r of (data ?? []) as {
        period: string;
        account_type: 'revenue' | 'expense';
        label: string;
        amount_usd: number;
      }[]) {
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
      const deptClient =
        user.role === 'finance' ? this.supabase.getAdminClient() : client;
      const { data, error } = await deptClient
        .from('v_reports_department_cost')
        .select('period, label, amount_usd')
        .order('period', { ascending: false });
      throwIfSupabaseError(error);

      for (const r of (data ?? []) as { period: string; label: string; amount_usd: number }[]) {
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
      const { data, error } = await client
        .from('timesheets')
        .select('week_start, hours, project:projects!timesheets_project_id_fkey(code, name)')
        .in('status', ['approved', 'locked']);
      throwIfSupabaseError(error);

      const agg = new Map<string, { label: string; period: string; hours: number }>();
      for (const row of (data ?? []) as {
        week_start: string;
        hours: number;
        project?: { code: string; name: string } | { code: string; name: string }[] | null;
      }[]) {
        const proj = Array.isArray(row.project) ? row.project[0] : row.project;
        const label = proj ? `${proj.code} — ${proj.name}` : 'Unknown';
        const period = getTimesheetPeriodAnchorDate(row.week_start).slice(0, 7);
        const key = `${period}|${label}`;
        const cur = agg.get(key) ?? { label, period, hours: 0 };
        cur.hours += Number(row.hours);
        agg.set(key, cur);
      }

      for (const item of agg.values()) {
        results.push({
          kind: 'project_hours',
          label: item.label,
          period: item.period,
          amountUsd: Number(item.hours.toFixed(2)),
          unit: 'hours',
        });
      }
    }

    return results;
  }
}
