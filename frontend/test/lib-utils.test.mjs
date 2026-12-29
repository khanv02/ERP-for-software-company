import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCurrencyAmount } from '../src/lib/currency.ts';
import { escapeCsvCell } from '../src/lib/csv.ts';
import {
  computeAgingBuckets,
  computeBudgetBurn,
  computeTeamUtilization,
} from '../src/lib/erp-analytics.ts';
import { paginate } from '../src/lib/paginate.ts';

test('formatCurrencyAmount formats USD, EUR, zero-decimal VND, and live FX rates', () => {
  assert.equal(formatCurrencyAmount(1250.5, 'USD'), '$1,250.50');
  assert.equal(formatCurrencyAmount(1250.5, 'USD', true), '$1,250.50');
  assert.equal(formatCurrencyAmount(1250, 'USD', true), '$1,250');
  assert.equal(formatCurrencyAmount(100, 'EUR'), '€92.13');
  assert.equal(formatCurrencyAmount(10, 'VND'), '259,874 ₫');
  assert.equal(formatCurrencyAmount(-50, 'USD'), '-$50.00');
  assert.equal(
    formatCurrencyAmount(1, 'VND', false, 'vi', { USD: 1, VND: 25989.5, EUR: 0.92 }),
    '25.990 ₫',
  );
});

test('paginate clamps out-of-range pages and guards invalid pageSize', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.deepEqual(paginate(list, 1, 4), {
    items: ['a', 'b', 'c', 'd'],
    page: 1,
    totalPages: 2,
    offset: 0,
  });
  assert.deepEqual(paginate(list, 99, 4), {
    items: ['e', 'f'],
    page: 2,
    totalPages: 2,
    offset: 4,
  });
  assert.deepEqual(paginate([], 3, 5), {
    items: [],
    page: 1,
    totalPages: 1,
    offset: 0,
  });
  assert.equal(paginate(list, 0, 0).items.length, 1);
});

test('escapeCsvCell neutralizes formula prefixes without corrupting numbers', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  assert.equal(escapeCsvCell('@cmd'), "'@cmd");
  assert.equal(escapeCsvCell(-42.5), '-42.5');
  assert.equal(escapeCsvCell('Hello, "ERP"'), '"Hello, ""ERP"""');
});

test('computeBudgetBurn classifies zero budget, healthy, warning, and over-budget states', () => {
  assert.deepEqual(computeBudgetBurn(10, 0), {
    percent: 0,
    clampedPercent: 0,
    status: 'no_budget',
  });
  assert.deepEqual(computeBudgetBurn(10, -20), {
    percent: 0,
    clampedPercent: 0,
    status: 'no_budget',
  });
  assert.deepEqual(computeBudgetBurn(180, 320), {
    percent: 56,
    clampedPercent: 56,
    status: 'healthy',
  });
  assert.deepEqual(computeBudgetBurn(79, 100), {
    percent: 79,
    clampedPercent: 79,
    status: 'healthy',
  });
  assert.deepEqual(computeBudgetBurn(320, 400), {
    percent: 80,
    clampedPercent: 80,
    status: 'warning',
  });
  assert.deepEqual(computeBudgetBurn(160, 160), {
    percent: 100,
    clampedPercent: 100,
    status: 'warning',
  });
  assert.deepEqual(computeBudgetBurn(416, 400), {
    percent: 104,
    clampedPercent: 100,
    status: 'over',
  });
});

test('computeAgingBuckets filters approved unpaid invoices and splits AR/AP across overdue bands', () => {
  const report = computeAgingBuckets(
    [
      // Ignored statuses (paid, reversed, draft, and unapproved submitted)
      { direction: 'ar', status: 'paid', totalUsd: 5000, dueDate: '2026-10-01', date: '2026-09-01' },
      { direction: 'ap', status: 'reversed', totalUsd: 1200, dueDate: '2026-11-01', date: '2026-10-01' },
      { direction: 'ar', status: 'draft', totalUsd: 900, dueDate: '2026-12-01', date: '2026-12-01' },
      { direction: 'ar', status: 'submitted', totalUsd: 200.2, dueDate: '2026-12-20', date: '2026-12-01' },
      { direction: 'ap', status: 'submitted', totalUsd: 640, dueDate: '2026-12-28', date: '2026-12-04' },
      // AR across all 4 bands (relative to 2026-12-20)
      { direction: 'ar', status: 'approved', totalUsd: 100.1, dueDate: '2026-12-25', date: '2026-12-01' },
      { direction: 'ar', status: 'approved', totalUsd: 1500, dueDate: '2026-12-19', date: '2026-11-19' },
      { direction: 'ar', status: 'approved', totalUsd: 2500, dueDate: '2026-11-20', date: '2026-10-20' },
      { direction: 'ar', status: 'approved', totalUsd: 3100, dueDate: '2026-11-19', date: '2026-10-19' },
      { direction: 'ar', status: 'approved', totalUsd: 900, dueDate: '2026-10-21', date: '2026-09-21' },
      { status: 'approved', totalUsd: 4200, date: '2026-10-20' }, // defaults to AR & falls back to date
      // AP across bands
      { direction: 'ap', status: 'approved', totalUsd: 1850.55, dueDate: '2026-12-05', date: '2026-11-20' },
      { direction: 'ap', status: 'approved', totalUsd: 720.45, dueDate: '2026-11-05', date: '2026-10-05' },
      { direction: 'ap', status: 'approved', totalUsd: 330, dueDate: '2026-10-01', date: '2026-09-01' },
    ],
    '2026-12-20',
  );

  assert.deepEqual(report.ar, {
    current: { count: 1, amountUsd: 100.1 },
    d1_30: { count: 2, amountUsd: 4000 },
    d31_60: { count: 2, amountUsd: 4000 },
    d60_plus: { count: 1, amountUsd: 4200 },
    total: { count: 6, amountUsd: 12300.1 },
  });

  assert.deepEqual(report.ap, {
    current: { count: 0, amountUsd: 0 },
    d1_30: { count: 1, amountUsd: 1850.55 },
    d31_60: { count: 1, amountUsd: 720.45 },
    d60_plus: { count: 1, amountUsd: 330 },
    total: { count: 3, amountUsd: 2901 },
  });
});

test('computeTeamUtilization sums multi-project weeks, scopes burnout to period, and excludes inactive staff from KPIs', () => {
  const report = computeTeamUtilization(
    [
      { id: 'u1', fullName: 'Active Burnout', role: 'employee', position: 'Senior Dev', status: 'active' },
      { id: 'u2', fullName: 'Active Bench', role: 'employee', position: null, status: 'active' },
      { id: 'u3', fullName: 'Inactive Former', role: 'employee', position: 'QA', status: 'inactive' },
    ],
    [
      // u1 splits 24h + 24h = 48h in the same week inside Dec 2026 -> burnout!
      { employeeId: 'u1', employeeName: 'Active Burnout', weekStart: '2026-11-30', hours: 24, status: 'approved' },
      { employeeId: 'u1', employeeName: 'Active Burnout', weekStart: '2026-11-30', hours: 24, status: 'submitted' },
      // u2 had 50h months ago outside Dec 2026 -> should NOT trigger burnout in Dec 2026
      { employeeId: 'u2', employeeName: 'Active Bench', weekStart: '2026-09-07', hours: 50, status: 'locked' },
      // u3 is inactive with 52h -> should NOT inflate active burnoutCount
      { employeeId: 'u3', employeeName: 'Inactive Former', weekStart: '2026-12-07', hours: 52, status: 'approved' },
    ],
    [
      { employeeId: 'u2', startDate: '2026-12-10', endDate: '2026-12-11', days: 2, status: 'approved' },
    ],
    {
      period: { startDate: '2026-12-01', endDate: '2026-12-31' },
      todayIso: '2026-12-10',
    },
  );

  assert.equal(report.activeCount, 2);
  assert.equal(report.withLogsCount, 1);
  assert.equal(report.benchCount, 1);
  assert.equal(report.burnoutCount, 1);
  assert.equal(report.avgUtilizationPct, 120);
  assert.equal(report.byEmployeeId.get('u1')?.peakWeeklyHours, 48);
  assert.equal(report.byEmployeeId.get('u1')?.hasBurnout, true);
  assert.equal(report.byEmployeeId.get('u2')?.hasBurnout, false);
  assert.equal(report.byEmployeeId.get('u2')?.isBench, true);
  assert.equal(report.byEmployeeId.get('u2')?.isOnLeaveToday, true);
});
