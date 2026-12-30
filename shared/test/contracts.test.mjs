import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditLogSchema,
  calculateWorkingDays,
  canAccessRouteWithPermissions,
  changePasswordSchema,
  createLeaveRequestSchema,
  createProjectSchema,
  createRoleSchema,
  createTimesheetSchema,
  creditNoteSchema,
  decideLeaveRequest,
  decideTimesheet,
  DEFAULT_ROLE_PERMISSIONS,
  generateProjectInvoiceSchema,
  getDefaultRouteForPermissions,
  getRoutesForPermissions,
  getTimesheetPeriodAnchorDate,
  inviteUserSchema,
  invoiceSchema,
  isBalanced,
  isDateInPeriod,
  isoDateSchema,
  isTimesheetInPeriod,
  journalEntrySchema,
  lockPayrollPeriod,
  projectProfitabilityReportSchema,
  submitLeaveRequest,
  submitTimesheet,
  updateUserSchema,
  usdSchema,
  weekStartSchema,
} from '../dist/index.js';

const EMP_ID = '11111111-1111-4111-8111-111111111105';
const PM_ID = '11111111-1111-4111-8111-111111111104';
const HR_ID = '11111111-1111-4111-8111-111111111102';
const PRJ_ID = '55555555-5555-4555-8555-555555555501';
const PERIOD_DEC_ID = '44444444-4444-4444-8444-444444444402';
const PERIOD_NOV_ID = '44444444-4444-4444-8444-444444444401';

const basePeriods = [
  {
    id: PERIOD_DEC_ID,
    periodKey: '2026-12',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    status: 'open',
    lockedBy: null,
    lockedAt: null,
  },
  {
    id: PERIOD_NOV_ID,
    periodKey: '2026-11',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    status: 'locked',
    lockedBy: HR_ID,
    lockedAt: '2026-12-01T10:00:00Z',
  },
];

const baseProfiles = [
  {
    id: EMP_ID,
    fullName: 'Nam Vu',
    email: 'nam.vu@software.com',
    role: 'employee',
    departmentId: null,
    position: 'Engineer',
    contractType: 'full_time',
    annualLeaveBalance: 5,
    hourlyRateUsd: 46,
    status: 'active',
  },
];

test('usdSchema accepts valid 2-decimal floats including 19.99 and 1.15', () => {
  for (const valid of [0, 1, 19.99, 1.15, 2.3, 450900.5]) {
    assert.equal(usdSchema.safeParse(valid).success, true, `expected ${valid} valid`);
  }
  for (const invalid of [-0.01, 19.999, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(usdSchema.safeParse(invalid).success, false, `expected ${invalid} invalid`);
  }
});

test('isBalanced checks double-entry balance in integer cents', () => {
  assert.equal(
    isBalanced([
      { debitUsd: 19.99, creditUsd: 0 },
      { debitUsd: 0, creditUsd: 19.99 },
    ]),
    true,
  );
  assert.equal(
    isBalanced([
      { debitUsd: 10, creditUsd: 0 },
      { debitUsd: 0, creditUsd: 9.99 },
    ]),
    false,
  );
  assert.equal(isBalanced([{ debitUsd: 10, creditUsd: 0 }]), false);
});

test('weekStartSchema requires a Monday UTC calendar date', () => {
  assert.equal(weekStartSchema.safeParse('2026-12-07').success, true);
  assert.equal(weekStartSchema.safeParse('2026-12-08').success, false);
});

test('isDateInPeriod matches inclusive start/end boundaries', () => {
  const period = { startDate: '2026-12-01', endDate: '2026-12-31' };
  assert.equal(isDateInPeriod('2026-12-01', period), true);
  assert.equal(isDateInPeriod('2026-12-31', period), true);
  assert.equal(isDateInPeriod('2026-11-30', period), false);
});

test('cross-month timesheet week belongs to period with >= 3 working days (Wednesday rule)', () => {
  // 2026-11-30 (Mon) has 4 working days in Dec (Tue–Fri) -> Wednesday is 2026-12-02
  assert.equal(getTimesheetPeriodAnchorDate('2026-11-30'), '2026-12-02');
  assert.equal(isTimesheetInPeriod('2026-11-30', basePeriods[0]), true);
  assert.equal(isTimesheetInPeriod('2026-11-30', basePeriods[1]), false);
});

test('calculateWorkingDays and createLeaveRequestSchema enforce working-day match and single-day 0.5', () => {
  // 2026-12-11 (Fri) -> 2026-12-14 (Mon) = 2 working days (Sat/Sun excluded)
  assert.equal(calculateWorkingDays('2026-12-11', '2026-12-14'), 2);
  // Weekend only = 0 working days
  assert.equal(calculateWorkingDays('2026-12-12', '2026-12-13'), 0);

  assert.equal(
    createLeaveRequestSchema.safeParse({
      leaveType: 'annual',
      startDate: '2026-12-14',
      endDate: '2026-12-14',
      days: 0.5,
      reason: null,
    }).success,
    true,
  );
  assert.equal(
    createLeaveRequestSchema.safeParse({
      leaveType: 'annual',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      days: 1,
      reason: null,
    }).success,
    false,
  );
  assert.equal(
    createLeaveRequestSchema.safeParse({
      leaveType: 'annual',
      startDate: '2026-12-12',
      endDate: '2026-12-13',
      days: 1,
      reason: null,
    }).success,
    false,
  );
});

test('decideLeaveRequest deducts exact annual leave balance and rejects insufficient balance', () => {
  const leave = {
    id: '33333333-3333-4333-8333-333333333301',
    employeeId: EMP_ID,
    employeeName: 'Nam Vu',
    leaveType: 'annual',
    startDate: '2026-12-14',
    endDate: '2026-12-15',
    days: 2,
    reason: null,
    status: 'submitted',
    approvedBy: null,
    payrollPeriodId: null,
    createdAt: '2026-12-06T08:00:00Z',
  };

  const approved = decideLeaveRequest({
    leaveId: leave.id,
    decision: 'approved',
    profiles: baseProfiles,
    leaves: [leave],
    periods: basePeriods,
    approvedBy: HR_ID,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.data.profiles[0].annualLeaveBalance, 3);
  assert.equal(approved.data.leaves[0].status, 'approved');

  const tooManyDays = { ...leave, days: 10 };
  const rejected = decideLeaveRequest({
    leaveId: tooManyDays.id,
    decision: 'approved',
    profiles: baseProfiles,
    leaves: [tooManyDays],
    periods: basePeriods,
  });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'INSUFFICIENT_LEAVE');
});

test('lockPayrollPeriod locks both approved leaves and approved timesheets and blocks later approvals/submits', () => {
  const leaves = [
    {
      id: '33333333-3333-4333-8333-333333333301',
      employeeId: EMP_ID,
      employeeName: 'Nam Vu',
      leaveType: 'annual',
      startDate: '2026-12-02',
      endDate: '2026-12-03',
      days: 2,
      reason: null,
      status: 'approved',
      approvedBy: HR_ID,
      payrollPeriodId: null,
      createdAt: '2026-12-01T07:00:00Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333302',
      employeeId: EMP_ID,
      employeeName: 'Nam Vu',
      leaveType: 'annual',
      startDate: '2026-12-14',
      endDate: '2026-12-15',
      days: 2,
      reason: null,
      status: 'submitted',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: '2026-12-06T08:00:00Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333303',
      employeeId: EMP_ID,
      employeeName: 'Nam Vu',
      leaveType: 'annual',
      startDate: '2026-12-21',
      endDate: '2026-12-21',
      days: 1,
      reason: null,
      status: 'draft',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: '2026-12-06T08:00:00Z',
    },
  ];

  const timesheets = [
    {
      id: '66666666-6666-4666-8666-666666666601',
      employeeId: EMP_ID,
      employeeName: 'Nam Vu',
      projectId: PRJ_ID,
      projectCode: 'PRJ-FIN',
      weekStart: '2026-11-30', // Wednesday 2026-12-02 -> belongs to 2026-12
      hours: 40,
      note: null,
      status: 'approved',
      approvedBy: PM_ID,
      payrollPeriodId: null,
      createdAt: '2026-12-05T10:00:00Z',
    },
    {
      id: '66666666-6666-4666-8666-666666666602',
      employeeId: EMP_ID,
      employeeName: 'Nam Vu',
      projectId: PRJ_ID,
      projectCode: 'PRJ-FIN',
      weekStart: '2026-12-07',
      hours: 32,
      note: null,
      status: 'submitted',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: '2026-12-07T10:00:00Z',
    },
    {
      id: '66666666-6666-4666-8666-666666666603',
      employeeId: EMP_ID,
      employeeName: 'Nam Vu',
      projectId: PRJ_ID,
      projectCode: 'PRJ-FIN',
      weekStart: '2026-12-14',
      hours: 24,
      note: null,
      status: 'draft',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: '2026-12-07T10:00:00Z',
    },
  ];

  const locked = lockPayrollPeriod({
    periodId: PERIOD_DEC_ID,
    periods: basePeriods,
    leaves,
    timesheets,
    lockedAt: '2026-12-31T17:00:00Z',
    lockedBy: HR_ID,
  });
  assert.equal(locked.ok, true);
  assert.equal(locked.data.periods[0].status, 'locked');
  assert.equal(locked.data.leaves[0].status, 'locked');
  assert.equal(locked.data.leaves[0].payrollPeriodId, PERIOD_DEC_ID);
  assert.equal(locked.data.timesheets[0].status, 'locked');
  assert.equal(locked.data.timesheets[0].payrollPeriodId, PERIOD_DEC_ID);

  // Cannot approve submitted leave or timesheet in locked period
  const lateLeave = decideLeaveRequest({
    leaveId: leaves[1].id,
    decision: 'approved',
    profiles: baseProfiles,
    leaves: locked.data.leaves,
    periods: locked.data.periods,
  });
  assert.equal(lateLeave.ok, false);
  assert.equal(lateLeave.code, 'PERIOD_LOCKED');

  const lateTs = decideTimesheet({
    timesheetId: timesheets[1].id,
    decision: 'approved',
    timesheets: locked.data.timesheets,
    periods: locked.data.periods,
  });
  assert.equal(lateTs.ok, false);
  assert.equal(lateTs.code, 'PERIOD_LOCKED');

  // Cannot submit draft leave or timesheet in locked period
  const subLeave = submitLeaveRequest({
    leaveId: leaves[2].id,
    leaves: locked.data.leaves,
    periods: locked.data.periods,
  });
  assert.equal(subLeave.ok, false);
  assert.equal(subLeave.code, 'PERIOD_LOCKED');

  const subTs = submitTimesheet({
    timesheetId: timesheets[2].id,
    timesheets: locked.data.timesheets,
    periods: locked.data.periods,
  });
  assert.equal(subTs.ok, false);
  assert.equal(subTs.code, 'PERIOD_LOCKED');
});

test('isoDateSchema rejects calendar-invalid dates and accepts valid leap dates', () => {
  for (const valid of ['2026-01-01', '2026-12-31', '2024-02-29']) {
    assert.equal(isoDateSchema.safeParse(valid).success, true, `expected ${valid} valid`);
  }
  for (const invalid of ['2026-02-31', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-10']) {
    assert.equal(isoDateSchema.safeParse(invalid).success, false, `expected ${invalid} invalid`);
  }
});

test('inviteUserSchema, updateUserSchema, and changePasswordSchema validate new fields', () => {
  assert.equal(
    inviteUserSchema.safeParse({
      email: 'new.dev@acme.dev',
      fullName: 'New Dev',
      role: 'employee',
      departmentId: null,
      position: 'Engineer',
      contractType: 'full_time',
      hourlyRateUsd: 75.5,
      annualLeaveBalance: 15,
      temporaryPassword: 'TempPassword123!',
    }).success,
    true,
  );
  assert.equal(
    inviteUserSchema.safeParse({
      email: 'new.dev@acme.dev',
      fullName: 'New Dev',
      role: 'employee',
      departmentId: null,
      position: null,
      temporaryPassword: 'short',
    }).success,
    false,
  );
  assert.equal(
    updateUserSchema.safeParse({
      hourlyRateUsd: 80,
      annualLeaveBalance: 20,
      status: 'active',
    }).success,
    true,
  );
  assert.equal(
    updateUserSchema.safeParse({ annualLeaveBalance: 400 }).success,
    false,
  );
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: 'Password123!',
      newPassword: 'NewPassword123!',
    }).success,
    true,
  );
  assert.equal(
    changePasswordSchema.safeParse({ newPassword: 'NewPassword123!' }).success,
    true,
  );
  assert.equal(
    changePasswordSchema.safeParse({ newPassword: 'short' }).success,
    false,
  );
});

test('Phase 2 schemas validate paid/reversed invoices, credit notes, payment/credit_note JEs, and audit logs', () => {
  assert.equal(creditNoteSchema.safeParse({ reason: 'Duplicate billing' }).success, true);
  assert.equal(creditNoteSchema.safeParse({ reason: 'no' }).success, false);

  const paidInvoice = {
    id: '77777777-7777-4777-8777-777777777701',
    invoiceNo: 'INV-2026-001',
    direction: 'ar',
    projectId: PRJ_ID,
    offsetAccountId: '88888888-8888-4888-8888-888888888801',
    counterparty: 'Northwind',
    issueDate: '2026-12-01',
    dueDate: '2026-12-31',
    totalUsd: 12000,
    status: 'paid',
    journalEntryId: '99999999-9999-4999-8999-999999999901',
    paidAt: '2026-12-10T10:00:00.123456Z',
    paymentJournalEntryId: '99999999-9999-4999-8999-999999999902',
    reversalJournalEntryId: null,
    reversalReason: null,
    createdAt: '2026-12-01T08:00:00Z',
  };
  assert.equal(invoiceSchema.safeParse(paidInvoice).success, true);
  assert.equal(
    invoiceSchema.safeParse({
      ...paidInvoice,
      status: 'reversed',
      paidAt: null,
      paymentJournalEntryId: null,
      reversalJournalEntryId: '99999999-9999-4999-8999-999999999903',
      reversalReason: 'Scope cancelled',
    }).success,
    true,
  );

  assert.equal(
    journalEntrySchema.safeParse({
      id: '99999999-9999-4999-8999-999999999902',
      referenceNo: 'PAY-INV-2026-001',
      entryDate: '2026-12-10',
      description: 'Payment settlement',
      sourceType: 'payment',
      sourceId: paidInvoice.id,
      status: 'posted',
      lines: [
        { accountId: '88888888-8888-4888-8888-888888888801', debitUsd: 100, creditUsd: 0 },
        { accountId: '88888888-8888-4888-8888-888888888802', debitUsd: 0, creditUsd: 100 },
      ],
      createdAt: '2026-12-10T10:00:00Z',
    }).success,
    true,
  );

  assert.equal(
    auditLogSchema.safeParse({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      actorId: HR_ID,
      actorEmail: 'hr@acme.dev',
      actorRole: 'hr',
      action: 'payroll_period.lock',
      entityType: 'payroll_period',
      entityId: PERIOD_DEC_ID,
      beforeData: { status: 'open' },
      afterData: { status: 'locked' },
      metadata: { lockedTimesheets: 2 },
      createdAt: '2026-12-31T17:00:00.123456Z',
    }).success,
    true,
  );
});

test('Phase 1 PSA billing schemas validate billingRateUsd, isBillable, invoice generation, and profitability report', () => {
  const parsedProject = createProjectSchema.safeParse({
    code: 'PRJ-PSA',
    name: 'PSA Billing Demo',
    clientName: 'Acme Corp',
    pmId: PM_ID,
    budgetHours: 100,
    budgetUsd: 15000,
    status: 'active',
  });
  assert.equal(parsedProject.success, true);
  assert.equal(parsedProject.data.billingRateUsd, 0);

  assert.equal(
    createTimesheetSchema.safeParse({
      projectId: PRJ_ID,
      weekStart: '2026-12-07',
      hours: 32,
      note: 'Client feature work',
      isBillable: true,
    }).success,
    true,
  );

  assert.equal(
    generateProjectInvoiceSchema.safeParse({
      issueDate: '2026-12-10',
      dueDate: '2027-01-09',
      weekStartFrom: '2026-11-30',
      weekStartTo: '2026-12-07',
      billingRateOverride: 150,
    }).success,
    true,
  );
  assert.equal(
    generateProjectInvoiceSchema.safeParse({
      issueDate: '2026-12-10',
      dueDate: '2026-12-01',
    }).success,
    false,
  );
  assert.equal(
    generateProjectInvoiceSchema.safeParse({
      issueDate: '2026-12-10',
      dueDate: '2027-01-09',
      weekStartFrom: '2026-12-14',
      weekStartTo: '2026-12-07',
    }).success,
    false,
  );

  assert.equal(
    projectProfitabilityReportSchema.safeParse({
      totalBilledRevenueUsd: 48000,
      totalPendingRevenueUsd: 5400,
      totalLaborCostUsd: 5960,
      totalGrossMarginUsd: 42040,
      totalUnbilledHours: 36,
      totalUnbilledAmountUsd: 5400,
      rows: [
        {
          projectId: PRJ_ID,
          code: 'PRJ-FIN',
          name: 'FinTech Payment Gateway',
          clientName: 'Northstar Financial',
          status: 'active',
          budgetHours: 320,
          budgetUsd: 48000,
          billingRateUsd: 150,
          loggedHours: 74.5,
          billableHours: 74.5,
          unbilledHours: 36,
          unbilledAmountUsd: 5400,
          billedRevenueUsd: 48000,
          pendingRevenueUsd: 0,
          laborCostUsd: 5960,
          grossMarginUsd: 42040,
          grossMarginPct: 87.6,
        },
      ],
    }).success,
    true,
  );
});

test('Phase 2 Dynamic RBAC schemas and permission route derivation', () => {
  assert.equal(
    createRoleSchema.safeParse({
      slug: 'junior_accountant',
      name: 'Junior Accountant',
      description: 'Creates draft invoices only',
      permissions: ['finance:invoices:read', 'finance:invoices:write'],
    }).success,
    true,
  );
  assert.equal(
    createRoleSchema.safeParse({
      slug: 'Invalid Role!',
      name: 'Bad',
      permissions: [],
    }).success,
    false,
  );

  // Employee (empty permissions) -> self-service only
  assert.deepEqual(getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.employee), [
    '/calendar',
    '/my-workspace',
  ]);
  assert.equal(getDefaultRouteForPermissions(DEFAULT_ROLE_PERMISSIONS.employee), '/my-workspace');
  assert.equal(canAccessRouteWithPermissions([], '/transactions'), false);
  assert.equal(canAccessRouteWithPermissions([], '/my-workspace/timesheets'), true);

  // Executive -> dashboard + all read modules + admin (audit logs)
  const execRoutes = getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.executive);
  assert.ok(execRoutes.includes('/dashboard'));
  assert.ok(execRoutes.includes('/admin'));
  assert.ok(execRoutes.includes('/transactions'));
  assert.ok(execRoutes.includes('/reports'));
  assert.equal(getDefaultRouteForPermissions(DEFAULT_ROLE_PERMISSIONS.executive), '/dashboard');

  // Custom role: Junior Accountant -> only transactions, calendar, my-workspace
  assert.deepEqual(getRoutesForPermissions(['finance:invoices:read', 'finance:invoices:write']), [
    '/calendar',
    '/transactions',
    '/my-workspace',
  ]);
  assert.equal(
    getDefaultRouteForPermissions(['finance:invoices:read', 'finance:invoices:write']),
    '/my-workspace',
  );
});
