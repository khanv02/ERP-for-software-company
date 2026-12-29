export type BudgetBurnStatus = 'healthy' | 'warning' | 'over' | 'no_budget';

export interface BudgetBurnResult {
  percent: number;
  clampedPercent: number;
  status: BudgetBurnStatus;
}

export interface AgingInvoiceInput {
  direction?: 'ar' | 'ap';
  status: string;
  totalUsd: number;
  dueDate?: string;
  date: string;
}

export interface AgingBucket {
  count: number;
  amountUsd: number;
}

export interface AgingSideSummary {
  current: AgingBucket;
  d1_30: AgingBucket;
  d31_60: AgingBucket;
  d60_plus: AgingBucket;
  total: AgingBucket;
}

export interface AgingReport {
  ar: AgingSideSummary;
  ap: AgingSideSummary;
}

export interface UtilizationPeriodWindow {
  startDate: string;
  endDate: string;
}

export interface UtilizationProfileInput {
  id: string;
  fullName: string;
  role: string;
  position?: string | null;
  status: string;
}

export interface UtilizationTimesheetInput {
  employeeId: string;
  employeeName: string;
  weekStart: string;
  hours: number;
  status: string;
}

export interface UtilizationLeaveInput {
  employeeId: string;
  startDate: string;
  endDate: string;
  days: number;
  status: string;
}

export interface EmployeeUtilizationRow {
  id: string;
  name: string;
  role: string;
  position: string | null;
  isActive: boolean;
  totalHours: number;
  weeksLogged: number;
  avgWeeklyHours: number;
  peakWeeklyHours: number;
  utilPercent: number;
  hasBurnout: boolean;
  approvedLeaveDays: number;
  isOnLeaveToday: boolean;
  isBench: boolean;
}

export interface TeamUtilizationReport {
  rows: EmployeeUtilizationRow[];
  byEmployeeId: Map<string, EmployeeUtilizationRow>;
  avgUtilizationPct: number;
  withLogsCount: number;
  activeCount: number;
  benchCount: number;
  burnoutCount: number;
}

export interface TeamUtilizationOptions {
  period?: UtilizationPeriodWindow | null;
  todayIso?: string | null;
  fallbackToAllWhenPeriodEmpty?: boolean;
  includeUnlistedEmployees?: boolean;
  weeklyTargetHours?: number;
  burnoutThresholdHours?: number;
}

const MS_PER_DAY = 86_400_000;
const VALID_LOGGED_STATUSES = new Set(['submitted', 'approved', 'locked']);

function roundUsd(amount: number): number {
  const rounded = Number(amount.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function parseUtcDateMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function diffDaysUtc(todayIso: string, dueIso: string): number {
  const todayMs = parseUtcDateMs(todayIso);
  const dueMs = parseUtcDateMs(dueIso);
  if (todayMs === null || dueMs === null) return 0;
  return Math.floor((todayMs - dueMs) / MS_PER_DAY);
}

/** Matches @erp/shared isTimesheetInPeriod (SPEC V5 Wednesday rule: week_start + 2 days). */
function isWeekInPeriodUtc(weekStart: string, period: UtilizationPeriodWindow): boolean {
  const weekMs = parseUtcDateMs(weekStart);
  const startMs = parseUtcDateMs(period.startDate);
  const endMs = parseUtcDateMs(period.endDate);
  if (weekMs === null || startMs === null || endMs === null) return false;
  const wedMs = weekMs + 2 * MS_PER_DAY;
  return wedMs >= startMs && wedMs <= endMs;
}

function createEmptySide(): AgingSideSummary {
  return {
    current: { count: 0, amountUsd: 0 },
    d1_30: { count: 0, amountUsd: 0 },
    d31_60: { count: 0, amountUsd: 0 },
    d60_plus: { count: 0, amountUsd: 0 },
    total: { count: 0, amountUsd: 0 },
  };
}

function finalizeSide(side: AgingSideSummary): AgingSideSummary {
  return {
    current: { count: side.current.count, amountUsd: roundUsd(side.current.amountUsd) },
    d1_30: { count: side.d1_30.count, amountUsd: roundUsd(side.d1_30.amountUsd) },
    d31_60: { count: side.d31_60.count, amountUsd: roundUsd(side.d31_60.amountUsd) },
    d60_plus: { count: side.d60_plus.count, amountUsd: roundUsd(side.d60_plus.amountUsd) },
    total: { count: side.total.count, amountUsd: roundUsd(side.total.amountUsd) },
  };
}

/** Formats a local Date instance as YYYY-MM-DD (intended for post-mount client effects per V11). */
export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Computes project or capacity burn percentage and threshold status. */
export function computeBudgetBurn(
  loggedHours: number,
  budgetHours: number,
): BudgetBurnResult {
  if (!Number.isFinite(budgetHours) || budgetHours <= 0) {
    return { percent: 0, clampedPercent: 0, status: 'no_budget' };
  }
  const safeLogged = Number.isFinite(loggedHours) ? Math.max(0, loggedHours) : 0;
  const percent = Math.round((safeLogged / budgetHours) * 100);
  const clampedPercent = Math.min(100, Math.max(0, percent));
  const status: BudgetBurnStatus =
    percent > 100 ? 'over' : percent >= 80 ? 'warning' : 'healthy';
  return { percent, clampedPercent, status };
}

/**
 * Computes AR/AP aging buckets for posted unpaid invoices (`approved`)
 * relative to `todayIso` using pure UTC calendar math.
 */
export function computeAgingBuckets(
  invoices: readonly AgingInvoiceInput[],
  todayIso: string,
): AgingReport {
  const ar = createEmptySide();
  const ap = createEmptySide();

  for (const inv of invoices) {
    if (inv.status !== 'approved') continue;
    const amount = Number.isFinite(inv.totalUsd) ? inv.totalUsd : 0;
    const side = inv.direction === 'ap' ? ap : ar;
    const daysOverdue = diffDaysUtc(todayIso, inv.dueDate || inv.date);

    let bucket: AgingBucket;
    if (daysOverdue <= 0) {
      bucket = side.current;
    } else if (daysOverdue <= 30) {
      bucket = side.d1_30;
    } else if (daysOverdue <= 60) {
      bucket = side.d31_60;
    } else {
      bucket = side.d60_plus;
    }

    bucket.count += 1;
    bucket.amountUsd += amount;
    side.total.count += 1;
    side.total.amountUsd += amount;
  }

  return {
    ar: finalizeSide(ar),
    ap: finalizeSide(ap),
  };
}

/**
 * Computes per-employee weekly utilization, peak hours, burnout (>45h/wk), and
 * approved leave days for both PM Workload and HR Utilization dashboards.
 * Only active employees contribute to summary KPIs (`burnoutCount`, `benchCount`, `avgUtilizationPct`).
 */
export function computeTeamUtilization(
  profiles: readonly UtilizationProfileInput[],
  timesheets: readonly UtilizationTimesheetInput[],
  leaves: readonly UtilizationLeaveInput[],
  options: TeamUtilizationOptions = {},
): TeamUtilizationReport {
  const {
    period = null,
    todayIso = null,
    fallbackToAllWhenPeriodEmpty = false,
    includeUnlistedEmployees = false,
    weeklyTargetHours = 40,
    burnoutThresholdHours = 45,
  } = options;

  const validTimesheets = timesheets.filter((ts) => VALID_LOGGED_STATUSES.has(ts.status));
  const inPeriodTimesheets = period
    ? validTimesheets.filter((ts) => isWeekInPeriodUtc(ts.weekStart, period))
    : validTimesheets;
  const scopedTimesheets =
    fallbackToAllWhenPeriodEmpty && inPeriodTimesheets.length === 0
      ? validTimesheets
      : inPeriodTimesheets;

  const perEmployeeWeeks = new Map<string, Map<string, number>>();
  const unlistedNames = new Map<string, string>();

  for (const ts of scopedTimesheets) {
    let weeks = perEmployeeWeeks.get(ts.employeeId);
    if (!weeks) {
      weeks = new Map<string, number>();
      perEmployeeWeeks.set(ts.employeeId, weeks);
    }
    weeks.set(ts.weekStart, (weeks.get(ts.weekStart) ?? 0) + ts.hours);
    if (!unlistedNames.has(ts.employeeId)) {
      unlistedNames.set(ts.employeeId, ts.employeeName);
    }
  }

  const approvedLeaveDaysByEmployee = new Map<string, number>();
  const onLeaveTodayIds = new Set<string>();
  for (const lv of leaves) {
    if (lv.status !== 'approved' && lv.status !== 'locked') continue;
    if (period && (lv.startDate < period.startDate || lv.startDate > period.endDate)) {
      continue;
    }
    approvedLeaveDaysByEmployee.set(
      lv.employeeId,
      (approvedLeaveDaysByEmployee.get(lv.employeeId) ?? 0) + lv.days,
    );
    if (todayIso && todayIso >= lv.startDate && todayIso <= lv.endDate) {
      onLeaveTodayIds.add(lv.employeeId);
    }
  }

  const seenIds = new Set<string>();
  const rows: EmployeeUtilizationRow[] = [];
  const byEmployeeId = new Map<string, EmployeeUtilizationRow>();

  let utilSum = 0;
  let withLogsCount = 0;
  let activeCount = 0;
  let benchCount = 0;
  let burnoutCount = 0;

  const buildRow = (
    id: string,
    name: string,
    role: string,
    position: string | null,
    isActive: boolean,
  ): EmployeeUtilizationRow => {
    const weeks = perEmployeeWeeks.get(id);
    const weekTotals = weeks ? Array.from(weeks.values()) : [];
    const totalHours = Number(weekTotals.reduce((sum, h) => sum + h, 0).toFixed(2));
    const weeksLogged = weekTotals.length;
    const avgWeeklyHours =
      weeksLogged > 0 ? Number((totalHours / weeksLogged).toFixed(1)) : 0;
    const peakWeeklyHours =
      weeksLogged > 0 ? Number(Math.max(...weekTotals).toFixed(1)) : 0;
    const utilPercent =
      weeklyTargetHours > 0 ? Math.round((avgWeeklyHours / weeklyTargetHours) * 100) : 0;
    const hasBurnout = peakWeeklyHours > burnoutThresholdHours;
    const approvedLeaveDays = Number(
      (approvedLeaveDaysByEmployee.get(id) ?? 0).toFixed(1),
    );
    const isOnLeaveToday = onLeaveTodayIds.has(id);
    const isBench = isActive && totalHours === 0;

    return {
      id,
      name,
      role,
      position,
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
  };

  for (const p of profiles) {
    seenIds.add(p.id);
    const isActive = p.status === 'active';
    const row = buildRow(p.id, p.fullName, p.role, p.position ?? null, isActive);
    rows.push(row);
    byEmployeeId.set(row.id, row);

    if (isActive) {
      activeCount += 1;
      if (row.totalHours > 0) {
        utilSum += (row.avgWeeklyHours / weeklyTargetHours) * 100;
        withLogsCount += 1;
      } else {
        benchCount += 1;
      }
      if (row.hasBurnout) {
        burnoutCount += 1;
      }
    }
  }

  if (includeUnlistedEmployees) {
    for (const [empId, empName] of unlistedNames.entries()) {
      if (seenIds.has(empId)) continue;
      const row = buildRow(empId, empName, 'employee', null, true);
      rows.push(row);
      byEmployeeId.set(row.id, row);
    }
  }

  const avgUtilizationPct =
    withLogsCount > 0 ? Math.round(utilSum / withLogsCount) : 0;

  return {
    rows,
    byEmployeeId,
    avgUtilizationPct,
    withLogsCount,
    activeCount,
    benchCount,
    burnoutCount,
  };
}
