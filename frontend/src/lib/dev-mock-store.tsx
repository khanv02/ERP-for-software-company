'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type { LeaveRequest, PayrollPeriod, Profile, Project, Timesheet } from '@erp/shared';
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
import type { InvoiceApiStatus, JournalEntryWithSource } from '@/features/transactions/api';
import {
  INITIAL_INTERACTIVE_INVOICES,
  type InteractiveInvoice,
} from '@/features/transactions/ledger-helpers';
import {
  journalEntries as INITIAL_JOURNAL_MOCK,
  type JournalEntry as UiJournalEntry,
  type JournalLine as UiJournalLine,
} from '@/features/transactions/mock-data';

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

interface DevMockStoreValue {
  departments: DepartmentRecord[];
  setDepartments: Dispatch<SetStateAction<DepartmentRecord[]>>;
  accounts: AccountRecord[];
  setAccounts: Dispatch<SetStateAction<AccountRecord[]>>;
  profiles: Profile[];
  setProfiles: Dispatch<SetStateAction<Profile[]>>;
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

const DevMockStoreContext = createContext<DevMockStoreValue | null>(null);

/**
 * Isolated in-memory state used ONLY when `isDevAuth === true` (Dev Mode sandbox).
 * Live Mode bypasses this store completely and reads/writes via TanStack Query hooks.
 */
export function DevMockStoreProvider({ children }: { children: ReactNode }) {
  const [departments, setDepartments] = useState<DepartmentRecord[]>(INITIAL_DEPARTMENTS);
  const [accounts, setAccounts] = useState<AccountRecord[]>(INITIAL_ACCOUNTS);
  const [profiles, setProfiles] = useState<Profile[]>(INITIAL_PROFILES);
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
      timesheets,
    ],
  );

  return <DevMockStoreContext.Provider value={value}>{children}</DevMockStoreContext.Provider>;
}

export function useDevMockStore(): DevMockStoreValue {
  const ctx = useContext(DevMockStoreContext);
  if (!ctx) {
    throw new Error('useDevMockStore must be used within a DevMockStoreProvider');
  }
  return ctx;
}
