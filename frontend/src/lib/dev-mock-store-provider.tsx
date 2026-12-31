'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_ROLE_PERMISSIONS,
  type LeaveRequest,
  type PayrollPeriod,
  type Profile,
  type Project,
  type RoleDefinition,
  type Timesheet,
} from '@erp/shared';
import {
  INITIAL_LEAVE_REQUESTS,
  INITIAL_PAYROLL_PERIODS,
  INITIAL_PROFILES,
} from '@/features/hr/mock-data';
import {
  INITIAL_ACCOUNTS,
  INITIAL_DEPARTMENTS,
  type AccountRecord,
  type DepartmentRecord,
} from '@/features/master-data/mock-data';
import { INITIAL_PROJECTS, INITIAL_TIMESHEETS } from '@/features/projects/mock-data';
import { INITIAL_INTERACTIVE_INVOICES } from '@/features/transactions/ledger-helpers';
import { journalEntries as INITIAL_JOURNAL_MOCK } from '@/features/transactions/mock-data';
import {
  DevMockStoreContext,
  type DevMockStoreValue,
  type StoreInvoice,
  type StoreJournalEntry,
} from './dev-mock-store';

const INITIAL_DEV_ROLES: RoleDefinition[] = [
  {
    slug: 'admin',
    name: 'Administrator',
    description: 'Full system access, user provisioning, RBAC builder, settings & audit logs.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.admin],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'hr',
    name: 'HR & Payroll',
    description: 'Employee directory, leave approvals, utilization analytics & payroll period lock.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.hr],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'finance',
    name: 'Finance & Accounting',
    description: 'Chart of Accounts, AR/AP invoices, double-entry ledger, aging & P&L reports.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.finance],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'pm',
    name: 'Project Manager',
    description: 'Owned projects, Kanban tasks, budget burn, timesheet approvals & PSA billing.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.pm],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'employee',
    name: 'Employee',
    description: 'Self-service workspace: assigned tasks, timesheets, leaves, payslips & profile.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.employee],
    userCount: 2,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'executive',
    name: 'Executive (Read-Only)',
    description: 'CFO / Leadership read-only visibility across dashboards, reports & audit logs.',
    isSystem: false,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.executive],
    userCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

export default function DevMockStoreProviderImpl({ children }: { children: ReactNode }) {
  const [departments, setDepartments] = useState<DepartmentRecord[]>(INITIAL_DEPARTMENTS);
  const [accounts, setAccounts] = useState<AccountRecord[]>(INITIAL_ACCOUNTS);
  const [profiles, setProfiles] = useState<Profile[]>(INITIAL_PROFILES);
  const [roles, setRoles] = useState<RoleDefinition[]>(INITIAL_DEV_ROLES);
  const [projects, setProjects] = useState<Project[]>(INITIAL_PROJECTS);
  const [timesheets, setTimesheets] = useState<Timesheet[]>(INITIAL_TIMESHEETS);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>(INITIAL_LEAVE_REQUESTS);
  const [payrollPeriods, setPayrollPeriods] = useState<PayrollPeriod[]>(INITIAL_PAYROLL_PERIODS);
  const [journalEntries, setJournalEntries] = useState<StoreJournalEntry[]>(INITIAL_JOURNAL_MOCK);
  const [invoices, setInvoices] = useState<StoreInvoice[]>(INITIAL_INTERACTIVE_INVOICES);

  const value = useMemo<DevMockStoreValue>(
    () => ({
      departments,
      setDepartments,
      accounts,
      setAccounts,
      profiles,
      setProfiles,
      roles,
      setRoles,
      projects,
      setProjects,
      timesheets,
      setTimesheets,
      leaveRequests,
      setLeaveRequests,
      payrollPeriods,
      setPayrollPeriods,
      journalEntries,
      setJournalEntries,
      invoices,
      setInvoices,
    }),
    [
      accounts,
      departments,
      invoices,
      journalEntries,
      leaveRequests,
      payrollPeriods,
      profiles,
      projects,
      roles,
      timesheets,
    ],
  );

  return <DevMockStoreContext.Provider value={value}>{children}</DevMockStoreContext.Provider>;
}
