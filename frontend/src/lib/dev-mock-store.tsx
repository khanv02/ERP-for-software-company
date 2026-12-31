'use client';

import {
  createContext,
  useContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import dynamic from 'next/dynamic';
import type {
  LeaveRequest,
  PayrollPeriod,
  Profile,
  Project,
  RoleDefinition,
  Timesheet,
} from '@erp/shared';
import type { AccountRecord, DepartmentRecord } from '@/features/master-data/mock-data';
import type { InvoiceApiStatus, JournalEntryWithSource } from '@/features/transactions/api';
import type { InteractiveInvoice } from '@/features/transactions/ledger-helpers';
import type {
  JournalEntry as UiJournalEntry,
  JournalLine as UiJournalLine,
} from '@/features/transactions/mock-data';
import { useRole } from './role-context';

export interface StoreJournalLine extends UiJournalLine {
  accountId?: string;
}

export interface StoreJournalEntry extends Omit<UiJournalEntry, 'id' | 'lines'> {
  id: string | number;
  sourceType?: JournalEntryWithSource['sourceType'];
  lines: StoreJournalLine[];
}

export interface StoreInvoice extends Omit<InteractiveInvoice, 'id' | 'status'> {
  id: string | number;
  status: InvoiceApiStatus;
  projectId?: string | null;
  dueDate?: string;
  paidAt?: string | null;
  paymentJournalEntryId?: string | null;
  reversalJournalEntryId?: string | null;
  reversalReason?: string | null;
}

export interface DevMockStoreValue {
  departments: DepartmentRecord[];
  setDepartments: Dispatch<SetStateAction<DepartmentRecord[]>>;
  accounts: AccountRecord[];
  setAccounts: Dispatch<SetStateAction<AccountRecord[]>>;
  profiles: Profile[];
  setProfiles: Dispatch<SetStateAction<Profile[]>>;
  roles: RoleDefinition[];
  setRoles: Dispatch<SetStateAction<RoleDefinition[]>>;
  projects: Project[];
  setProjects: Dispatch<SetStateAction<Project[]>>;
  timesheets: Timesheet[];
  setTimesheets: Dispatch<SetStateAction<Timesheet[]>>;
  leaveRequests: LeaveRequest[];
  setLeaveRequests: Dispatch<SetStateAction<LeaveRequest[]>>;
  payrollPeriods: PayrollPeriod[];
  setPayrollPeriods: Dispatch<SetStateAction<PayrollPeriod[]>>;
  journalEntries: StoreJournalEntry[];
  setJournalEntries: Dispatch<SetStateAction<StoreJournalEntry[]>>;
  invoices: StoreInvoice[];
  setInvoices: Dispatch<SetStateAction<StoreInvoice[]>>;
}

export const DevMockStoreContext = createContext<DevMockStoreValue | null>(null);

const noop = () => {};

const EMPTY_DEV_STORE: DevMockStoreValue = {
  departments: [],
  setDepartments: noop,
  accounts: [],
  setAccounts: noop,
  profiles: [],
  setProfiles: noop,
  roles: [],
  setRoles: noop,
  projects: [],
  setProjects: noop,
  timesheets: [],
  setTimesheets: noop,
  leaveRequests: [],
  setLeaveRequests: noop,
  payrollPeriods: [],
  setPayrollPeriods: noop,
  journalEntries: [],
  setJournalEntries: noop,
  invoices: [],
  setInvoices: noop,
};

const LazyDevMockStoreProvider = dynamic(
  () => import('./dev-mock-store-provider'),
  { ssr: false },
);

/**
 * Lazy-loads the isolated Dev Mode mock store ONLY when `isDevAuth === true`.
 * Live Mode / production builds never allocate or ship the mock fixtures.
 */
export function DevMockStoreProvider({ children }: { children: ReactNode }) {
  const { isDevAuth } = useRole();
  if (!isDevAuth) return <>{children}</>;
  return <LazyDevMockStoreProvider>{children}</LazyDevMockStoreProvider>;
}

export function useDevMockStore(): DevMockStoreValue {
  return useContext(DevMockStoreContext) ?? EMPTY_DEV_STORE;
}
