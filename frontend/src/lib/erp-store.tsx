'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
  decideLeaveRequest as applyLeaveDecision,
  decideTimesheet as applyTimesheetDecision,
  lockPayrollPeriod as applyLockPeriod,
  submitLeaveRequest as applySubmitLeave,
  submitTimesheet as applySubmitTimesheet,
  type Account,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type Department,
  type HrRuleErrorCode,
  type LeaveRequest,
  type Paginated,
  type PayrollPeriod,
  type Profile,
  type Project,
  type Timesheet,
  type UpdateLeaveRequestInput,
  type UpdateTimesheetInput,
  type UpdateUserInput,
} from '@erp/shared';
import { createUser as createUserApi, fetchUsers, updateUser as updateUserApi } from '@/features/admin/api';
import {
  approveLeaveRequestApi,
  createLeaveRequestApi,
  createPayrollPeriodApi,
  deleteLeaveRequestApi,
  fetchLeaveRequests,
  fetchPayrollPeriods,
  lockPayrollPeriodApi,
  rejectLeaveRequestApi,
  submitLeaveRequestApi,
  updateLeaveRequestApi,
} from '@/features/hr/api';
import {
  INITIAL_LEAVE_REQUESTS,
  INITIAL_PAYROLL_PERIODS,
  INITIAL_PROFILES,
} from '@/features/hr/mock-data';
import {
  createAccount as createAccountApi,
  createDepartment as createDepartmentApi,
  fetchAccounts,
  fetchDepartments,
} from '@/features/master-data/api';
import {
  ACCOUNT_TYPE_LABELS,
  INITIAL_ACCOUNTS,
  INITIAL_DEPARTMENTS,
  type AccountRecord,
  type DepartmentRecord,
} from '@/features/master-data/mock-data';
import {
  approveTimesheetApi,
  createProject as createProjectApi,
  createTimesheet as createTimesheetApi,
  deleteTimesheetApi,
  fetchProjects,
  fetchTimesheets,
  rejectTimesheetApi,
  submitTimesheetApi,
  updateTimesheetApi,
} from '@/features/projects/api';
import { INITIAL_PROJECTS, INITIAL_TIMESHEETS } from '@/features/projects/mock-data';
import {
  approveInvoiceApi,
  createInvoiceApi,
  createJournalEntryApi,
  creditNoteInvoiceApi,
  fetchInvoices,
  fetchJournalEntries,
  payInvoiceApi,
  type InvoiceApiStatus,
  type InvoiceWithSettlement,
  type JournalEntryWithSource,
} from '@/features/transactions/api';
import {
  applyLineToAccount,
  buildAutoInvoiceJournal,
  INITIAL_INTERACTIVE_INVOICES,
  type InteractiveInvoice,
} from '@/features/transactions/ledger-helpers';
import {
  journalEntries as INITIAL_JOURNAL_MOCK,
  type JournalEntry as UiJournalEntry,
  type JournalLine as UiJournalLine,
} from '@/features/transactions/mock-data';
import { ApiClientError } from './api-client';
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
  dueDate?: string;
  paidAt?: string | null;
  paymentJournalEntryId?: string | null;
  reversalJournalEntryId?: string | null;
  reversalReason?: string | null;
}

export type StoreActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; code: HrRuleErrorCode; message?: string };

export {
  INITIAL_ACCOUNTS,
  INITIAL_DEPARTMENTS,
  type AccountRecord,
  type DepartmentRecord,
  type InteractiveInvoice,
};

export type ErpResourceKey =
  | 'profiles'
  | 'departments'
  | 'accounts'
  | 'projects'
  | 'timesheets'
  | 'leaveRequests'
  | 'payrollPeriods'
  | 'journalEntries'
  | 'invoices';

const HR_ERROR_CODES = new Set<HrRuleErrorCode>([
  'NOT_FOUND',
  'INVALID_STATUS',
  'PERIOD_LOCKED',
  'INSUFFICIENT_LEAVE',
  'ALREADY_LOCKED',
]);

function mapHrApiError(err: unknown): HrRuleErrorCode {
  if (err instanceof ApiClientError && HR_ERROR_CODES.has(err.code as HrRuleErrorCode)) {
    return err.code as HrRuleErrorCode;
  }
  return 'INVALID_STATUS';
}

export function mapApiDepartments(rows: readonly Department[]): DepartmentRecord[] {
  return rows.map((d) => ({
    id: d.id,
    code: d.code,
    nameEn: d.name,
    nameVi: d.name,
    catEn: 'Operations',
    catVi: 'Vận hành',
    balanceUsd: 0,
    isActive: d.isActive,
  }));
}

export function mapApiAccounts(rows: readonly Account[]): AccountRecord[] {
  return rows.map((a) => ({
    id: a.id,
    code: a.code,
    nameEn: a.name,
    nameVi: a.name,
    type: a.type,
    systemCode: a.systemCode,
    catEn: ACCOUNT_TYPE_LABELS[a.type].en,
    catVi: ACCOUNT_TYPE_LABELS[a.type].vi,
    balanceUsd: a.balanceUsd,
    isActive: a.isActive,
  }));
}

export function mapApiJournalEntries(
  rows: readonly JournalEntryWithSource[],
  accById: ReadonlyMap<string, { code: string; name: string }>,
): StoreJournalEntry[] {
  return rows.map((je) => ({
    id: je.id,
    date: je.entryDate,
    referenceNo: je.referenceNo,
    descriptionEn: je.description,
    descriptionVi: je.description,
    amount: je.lines.reduce((sum, line) => sum + line.debitUsd, 0),
    status: je.status,
    sourceType: je.sourceType,
    lines: je.lines.map((line) => {
      const acc = accById.get(line.accountId);
      const label = acc ? `${acc.code} ${acc.name}` : line.accountId;
      return {
        accountId: line.accountId,
        accountEn: label,
        accountVi: label,
        debit: line.debitUsd,
        credit: line.creditUsd,
      };
    }),
  }));
}

export function mapApiInvoices(rows: readonly InvoiceWithSettlement[]): StoreInvoice[] {
  return rows.map((inv) => ({
    id: inv.id,
    apiId: inv.id,
    recipient: `${inv.counterparty} (${inv.invoiceNo})`,
    category: inv.direction === 'ar' ? 'electronics' : 'shopping',
    date: inv.issueDate,
    dueDate: inv.dueDate,
    totalUsd: inv.totalUsd,
    direction: inv.direction,
    offsetAccountId: inv.offsetAccountId,
    status: inv.status,
    paidAt: inv.paidAt ?? null,
    paymentJournalEntryId: inv.paymentJournalEntryId ?? null,
    reversalJournalEntryId: inv.reversalJournalEntryId ?? null,
    reversalReason: inv.reversalReason ?? null,
  }));
}

function useErpListQuery<T>(
  key: ErpResourceKey,
  enabled: boolean,
  authSessionKey: number,
  fetcher: (cursor?: string) => Promise<Paginated<T>>,
) {
  return useInfiniteQuery({
    queryKey: ['erp', key, authSessionKey] as const,
    queryFn: ({ pageParam }) => fetcher(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor ?? undefined,
    enabled,
  });
}

interface ErpStoreValue {
  departments: readonly DepartmentRecord[];
  accounts: readonly AccountRecord[];
  profiles: readonly Profile[];
  projects: readonly Project[];
  timesheets: readonly Timesheet[];
  leaveRequests: readonly LeaveRequest[];
  payrollPeriods: readonly PayrollPeriod[];
  journalEntries: readonly StoreJournalEntry[];
  invoices: readonly StoreInvoice[];
  hasMore: Readonly<Record<ErpResourceKey, boolean>>;
  loadingMore: Readonly<Record<ErpResourceKey, boolean>>;
  loadMore: (key: ErpResourceKey) => Promise<void>;
  lastSyncError: string | null;
  clearSyncError: () => void;
  createDepartment: (dept: DepartmentRecord) => Promise<boolean>;
  createAccount: (account: AccountRecord) => Promise<boolean>;
  createPayrollPeriod: (period: PayrollPeriod) => Promise<boolean>;
  createUser: (profile: Profile, temporaryPassword?: string) => Promise<boolean>;
  updateUser: (id: string, input: UpdateUserInput) => Promise<boolean>;
  createProject: (project: Project) => Promise<boolean>;
  createTimesheet: (entry: Timesheet) => Promise<boolean>;
  updateTimesheet: (id: string, input: UpdateTimesheetInput) => Promise<StoreActionResult<void>>;
  deleteTimesheet: (id: string) => Promise<StoreActionResult<void>>;
  createLeaveRequest: (entry: LeaveRequest) => Promise<boolean>;
  updateLeaveRequest: (id: string, input: UpdateLeaveRequestInput) => Promise<StoreActionResult<void>>;
  deleteLeaveRequest: (id: string) => Promise<StoreActionResult<void>>;
  createJournalEntry: (input: CreateJournalEntryInput) => Promise<StoreActionResult<string | number>>;
  createInvoice: (input: CreateInvoiceInput) => Promise<StoreActionResult<void>>;
  approveInvoice: (invoiceId: string | number) => Promise<StoreActionResult<void>>;
  payInvoice: (invoiceId: string | number) => Promise<StoreActionResult<void>>;
  reverseInvoice: (invoiceId: string | number, reason: string) => Promise<StoreActionResult<void>>;
  submitTimesheet: (timesheetId: string) => Promise<StoreActionResult<void>>;
  submitLeaveRequest: (leaveId: string) => Promise<StoreActionResult<void>>;
  decideTimesheet: (
    timesheetId: string,
    decision: 'approved' | 'rejected',
    approvedBy: string,
    reason?: string,
  ) => Promise<StoreActionResult<void>>;
  decideLeaveRequest: (
    leaveId: string,
    decision: 'approved' | 'rejected',
    approvedBy: string,
    reason?: string,
  ) => Promise<StoreActionResult<void>>;
  lockPeriod: (periodId: string, lockedBy: string) => Promise<StoreActionResult<void>>;
}

const ErpStoreContext = createContext<ErpStoreValue | null>(null);

export function ErpStoreProvider({ children }: { children: ReactNode }) {
  const { isDevAuth, role, me, authLoading, authSessionKey } = useRole();
  const queryClient = useQueryClient();

  const [devDepartments, setDevDepartments] = useState<DepartmentRecord[]>(INITIAL_DEPARTMENTS);
  const [devAccounts, setDevAccounts] = useState<AccountRecord[]>(INITIAL_ACCOUNTS);
  const [devProfiles, setDevProfiles] = useState<Profile[]>(INITIAL_PROFILES);
  const [devProjects, setDevProjects] = useState<Project[]>(INITIAL_PROJECTS);
  const [devTimesheets, setDevTimesheets] = useState<Timesheet[]>(INITIAL_TIMESHEETS);
  const [devLeaveRequests, setDevLeaveRequests] = useState<LeaveRequest[]>(INITIAL_LEAVE_REQUESTS);
  const [devPayrollPeriods, setDevPayrollPeriods] = useState<PayrollPeriod[]>(INITIAL_PAYROLL_PERIODS);
  const [devJournalEntries, setDevJournalEntries] = useState<StoreJournalEntry[]>(INITIAL_JOURNAL_MOCK);
  const [devInvoices, setDevInvoices] = useState<StoreInvoice[]>(INITIAL_INTERACTIVE_INVOICES);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const liveMode = !isDevAuth;
  const liveReady = liveMode && !authLoading && Boolean(me) && me?.status === 'active';
  const clearSyncError = useCallback(() => setLastSyncError(null), []);
  const reportSyncError = useCallback((err: unknown) => {
    setLastSyncError(err instanceof Error ? err.message : 'API sync failed');
  }, []);

  const canUsers = role === 'admin' || role === 'hr' || role === 'pm';
  const canDepartments = role === 'admin' || role === 'hr' || role === 'finance' || role === 'pm';
  const canAccounts = role === 'admin' || role === 'finance' || role === 'hr';
  const canFinance = role === 'admin' || role === 'finance';

  const profilesQuery = useErpListQuery('profiles', liveReady && canUsers, authSessionKey, fetchUsers);
  const departmentsQuery = useErpListQuery('departments', liveReady && canDepartments, authSessionKey, fetchDepartments);
  const accountsQuery = useErpListQuery('accounts', liveReady && canAccounts, authSessionKey, fetchAccounts);
  const projectsQuery = useErpListQuery('projects', liveReady, authSessionKey, fetchProjects);
  const timesheetsQuery = useErpListQuery('timesheets', liveReady, authSessionKey, fetchTimesheets);
  const leaveQuery = useErpListQuery('leaveRequests', liveReady, authSessionKey, fetchLeaveRequests);
  const periodsQuery = useErpListQuery('payrollPeriods', liveReady, authSessionKey, fetchPayrollPeriods);
  const journalQuery = useErpListQuery('journalEntries', liveReady && canFinance, authSessionKey, fetchJournalEntries);
  const invoicesQuery = useErpListQuery('invoices', liveReady && canFinance, authSessionKey, fetchInvoices);

  const liveProfiles = useMemo(
    () => profilesQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [profilesQuery.data],
  );
  const liveDepartments = useMemo(
    () => mapApiDepartments(departmentsQuery.data?.pages.flatMap((p) => p.data) ?? []),
    [departmentsQuery.data],
  );
  const liveAccounts = useMemo(
    () => mapApiAccounts(accountsQuery.data?.pages.flatMap((p) => p.data) ?? []),
    [accountsQuery.data],
  );
  const accById = useMemo(
    () => new Map(liveAccounts.map((a) => [a.id, { code: a.code, name: a.nameEn }])),
    [liveAccounts],
  );
  const liveProjects = useMemo(
    () => projectsQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [projectsQuery.data],
  );
  const liveTimesheets = useMemo(
    () => timesheetsQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [timesheetsQuery.data],
  );
  const liveLeaveRequests = useMemo(
    () => leaveQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [leaveQuery.data],
  );
  const livePayrollPeriods = useMemo(
    () => periodsQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [periodsQuery.data],
  );
  const liveJournalEntries = useMemo(
    () => mapApiJournalEntries(journalQuery.data?.pages.flatMap((p) => p.data) ?? [], accById),
    [accById, journalQuery.data],
  );
  const liveInvoices = useMemo(
    () => mapApiInvoices(invoicesQuery.data?.pages.flatMap((p) => p.data) ?? []),
    [invoicesQuery.data],
  );

  const departments = isDevAuth ? devDepartments : liveDepartments;
  const accounts = isDevAuth ? devAccounts : liveAccounts;
  const profiles = isDevAuth ? devProfiles : liveProfiles;
  const projects = isDevAuth ? devProjects : liveProjects;
  const timesheets = isDevAuth ? devTimesheets : liveTimesheets;
  const leaveRequests = isDevAuth ? devLeaveRequests : liveLeaveRequests;
  const payrollPeriods = isDevAuth ? devPayrollPeriods : livePayrollPeriods;
  const journalEntries = isDevAuth ? devJournalEntries : liveJournalEntries;
  const invoices = isDevAuth ? devInvoices : liveInvoices;

  const hasMore = useMemo<Record<ErpResourceKey, boolean>>(
    () => ({
      profiles: Boolean(liveMode && profilesQuery.hasNextPage),
      departments: Boolean(liveMode && departmentsQuery.hasNextPage),
      accounts: Boolean(liveMode && accountsQuery.hasNextPage),
      projects: Boolean(liveMode && projectsQuery.hasNextPage),
      timesheets: Boolean(liveMode && timesheetsQuery.hasNextPage),
      leaveRequests: Boolean(liveMode && leaveQuery.hasNextPage),
      payrollPeriods: Boolean(liveMode && periodsQuery.hasNextPage),
      journalEntries: Boolean(liveMode && journalQuery.hasNextPage),
      invoices: Boolean(liveMode && invoicesQuery.hasNextPage),
    }),
    [
      accountsQuery.hasNextPage,
      departmentsQuery.hasNextPage,
      invoicesQuery.hasNextPage,
      journalQuery.hasNextPage,
      leaveQuery.hasNextPage,
      liveMode,
      periodsQuery.hasNextPage,
      profilesQuery.hasNextPage,
      projectsQuery.hasNextPage,
      timesheetsQuery.hasNextPage,
    ],
  );

  const loadingMore = useMemo<Record<ErpResourceKey, boolean>>(
    () => ({
      profiles: profilesQuery.isFetchingNextPage,
      departments: departmentsQuery.isFetchingNextPage,
      accounts: accountsQuery.isFetchingNextPage,
      projects: projectsQuery.isFetchingNextPage,
      timesheets: timesheetsQuery.isFetchingNextPage,
      leaveRequests: leaveQuery.isFetchingNextPage,
      payrollPeriods: periodsQuery.isFetchingNextPage,
      journalEntries: journalQuery.isFetchingNextPage,
      invoices: invoicesQuery.isFetchingNextPage,
    }),
    [
      accountsQuery.isFetchingNextPage,
      departmentsQuery.isFetchingNextPage,
      invoicesQuery.isFetchingNextPage,
      journalQuery.isFetchingNextPage,
      leaveQuery.isFetchingNextPage,
      periodsQuery.isFetchingNextPage,
      profilesQuery.isFetchingNextPage,
      projectsQuery.isFetchingNextPage,
      timesheetsQuery.isFetchingNextPage,
    ],
  );

  const loadMore = useCallback(
    async (key: ErpResourceKey) => {
      if (!liveMode) return;
      const queryMap = {
        profiles: profilesQuery,
        departments: departmentsQuery,
        accounts: accountsQuery,
        projects: projectsQuery,
        timesheets: timesheetsQuery,
        leaveRequests: leaveQuery,
        payrollPeriods: periodsQuery,
        journalEntries: journalQuery,
        invoices: invoicesQuery,
      };
      const target = queryMap[key];
      if (!target.hasNextPage || target.isFetchingNextPage) return;
      try {
        await target.fetchNextPage();
      } catch (err) {
        reportSyncError(err);
      }
    },
    [
      accountsQuery,
      departmentsQuery,
      invoicesQuery,
      journalQuery,
      leaveQuery,
      liveMode,
      periodsQuery,
      profilesQuery,
      projectsQuery,
      reportSyncError,
      timesheetsQuery,
    ],
  );

  const invalidateResources = useCallback(
    (...keys: ErpResourceKey[]) =>
      Promise.all(
        keys.map((k) => queryClient.invalidateQueries({ queryKey: ['erp', k, authSessionKey] })),
      ),
    [authSessionKey, queryClient],
  );

  const invalidateDashboard = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  }, [queryClient]);

  const invalidateAuditLogs = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
  }, [queryClient]);

  const createDepartment = useCallback(
    async (dept: DepartmentRecord): Promise<boolean> => {
      if (liveMode) {
        try {
          await createDepartmentApi({
            code: dept.code,
            name: dept.nameEn,
            managerId: null,
            isActive: dept.isActive,
          });
          await invalidateResources('departments');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevDepartments((prev) => [dept, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const createAccount = useCallback(
    async (account: AccountRecord): Promise<boolean> => {
      if (liveMode) {
        try {
          await createAccountApi({
            code: account.code,
            name: account.nameEn,
            type: account.type,
            systemCode: account.systemCode,
            isActive: account.isActive,
            openingBalanceUsd: 0,
          });
          await invalidateResources('accounts');
          invalidateAuditLogs();
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevAccounts((prev) => [account, ...prev]);
      return true;
    },
    [invalidateAuditLogs, invalidateResources, liveMode, reportSyncError],
  );

  const createPayrollPeriod = useCallback(
    async (period: PayrollPeriod): Promise<boolean> => {
      if (liveMode) {
        try {
          await createPayrollPeriodApi({
            periodKey: period.periodKey,
            startDate: period.startDate,
            endDate: period.endDate,
          });
          await invalidateResources('payrollPeriods');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevPayrollPeriods((prev) => [period, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const createUser = useCallback(
    async (profile: Profile, temporaryPassword?: string): Promise<boolean> => {
      if (liveMode) {
        try {
          await createUserApi({
            email: profile.email,
            fullName: profile.fullName,
            role: profile.role,
            departmentId: profile.departmentId,
            position: profile.position,
            contractType: profile.contractType,
            hourlyRateUsd: profile.hourlyRateUsd,
            annualLeaveBalance: profile.annualLeaveBalance,
            ...(temporaryPassword ? { temporaryPassword } : {}),
          });
          await invalidateResources('profiles');
          invalidateAuditLogs();
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevProfiles((prev) => [profile, ...prev]);
      return true;
    },
    [invalidateAuditLogs, invalidateResources, liveMode, reportSyncError],
  );

  const updateUser = useCallback(
    async (id: string, input: UpdateUserInput): Promise<boolean> => {
      if (liveMode) {
        try {
          await updateUserApi(id, input);
          await invalidateResources('profiles');
          invalidateAuditLogs();
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevProfiles((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(input.role !== undefined ? { role: input.role } : {}),
                ...(input.status !== undefined ? { status: input.status } : {}),
                ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
                ...(input.hourlyRateUsd !== undefined ? { hourlyRateUsd: input.hourlyRateUsd } : {}),
                ...(input.annualLeaveBalance !== undefined
                  ? { annualLeaveBalance: input.annualLeaveBalance }
                  : {}),
              }
            : p,
        ),
      );
      return true;
    },
    [invalidateAuditLogs, invalidateResources, liveMode, reportSyncError],
  );

  const createProject = useCallback(
    async (project: Project): Promise<boolean> => {
      if (liveMode) {
        try {
          await createProjectApi({
            code: project.code,
            name: project.name,
            clientName: project.clientName,
            pmId: project.pmId,
            budgetHours: project.budgetHours,
            budgetUsd: project.budgetUsd,
            status: project.status,
          });
          await invalidateResources('projects');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevProjects((prev) => [project, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const createTimesheet = useCallback(
    async (entry: Timesheet): Promise<boolean> => {
      if (liveMode) {
        try {
          await createTimesheetApi({
            projectId: entry.projectId,
            weekStart: entry.weekStart,
            hours: entry.hours,
            note: entry.note,
          });
          await invalidateResources('timesheets');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevTimesheets((prev) => [entry, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const updateTimesheet = useCallback(
    async (id: string, input: UpdateTimesheetInput): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await updateTimesheetApi(id, input);
          await invalidateResources('timesheets');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }
      setDevTimesheets((prev) =>
        prev.map((ts) => {
          if (ts.id !== id) return ts;
          const nextProj = input.projectId
            ? devProjects.find((p) => p.id === input.projectId)
            : undefined;
          return {
            ...ts,
            ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
            ...(nextProj ? { projectCode: nextProj.code } : {}),
            ...(input.weekStart !== undefined ? { weekStart: input.weekStart } : {}),
            ...(input.hours !== undefined ? { hours: input.hours } : {}),
            ...(input.note !== undefined ? { note: input.note } : {}),
            status: 'draft',
            rejectionReason: null,
          };
        }),
      );
      return { ok: true, data: undefined };
    },
    [devProjects, invalidateResources, liveMode, reportSyncError],
  );

  const deleteTimesheet = useCallback(
    async (id: string): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await deleteTimesheetApi(id);
          await invalidateResources('timesheets', 'projects');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }
      setDevTimesheets((prev) => prev.filter((ts) => ts.id !== id));
      return { ok: true, data: undefined };
    },
    [invalidateAuditLogs, invalidateDashboard, invalidateResources, liveMode, reportSyncError],
  );

  const createLeaveRequest = useCallback(
    async (entry: LeaveRequest): Promise<boolean> => {
      if (liveMode) {
        try {
          await createLeaveRequestApi({
            leaveType: entry.leaveType,
            startDate: entry.startDate,
            endDate: entry.endDate,
            days: entry.days,
            reason: entry.reason,
          });
          await invalidateResources('leaveRequests');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevLeaveRequests((prev) => [entry, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const updateLeaveRequest = useCallback(
    async (id: string, input: UpdateLeaveRequestInput): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await updateLeaveRequestApi(id, input);
          await invalidateResources('leaveRequests');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }
      setDevLeaveRequests((prev) =>
        prev.map((l) =>
          l.id === id
            ? {
                ...l,
                ...(input.leaveType !== undefined ? { leaveType: input.leaveType } : {}),
                ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
                ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
                ...(input.days !== undefined ? { days: input.days } : {}),
                ...(input.reason !== undefined ? { reason: input.reason } : {}),
                status: 'draft',
                rejectionReason: null,
              }
            : l,
        ),
      );
      return { ok: true, data: undefined };
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const deleteLeaveRequest = useCallback(
    async (id: string): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await deleteLeaveRequestApi(id);
          await invalidateResources('leaveRequests', 'profiles');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }
      setDevLeaveRequests((prev) => prev.filter((l) => l.id !== id));
      return { ok: true, data: undefined };
    },
    [invalidateAuditLogs, invalidateDashboard, invalidateResources, liveMode, reportSyncError],
  );

  const createJournalEntry = useCallback(
    async (input: CreateJournalEntryInput): Promise<StoreActionResult<string | number>> => {
      if (liveMode) {
        try {
          const { data } = await createJournalEntryApi(input);
          await invalidateResources('journalEntries', 'accounts');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: data.id };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const nextId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const accMap = new Map(devAccounts.map((a) => [a.id, a]));
      const amount = input.lines.reduce((sum, l) => sum + l.debitUsd, 0);
      setDevJournalEntries((prev) => [
        {
          id: nextId,
          date: input.entryDate,
          referenceNo: `JE-${new Date().getUTCFullYear()}-${String(nextId).padStart(4, '0')}`,
          descriptionEn: input.description,
          descriptionVi: input.description,
          amount,
          status: 'posted',
          lines: input.lines.map((line) => {
            const acc = accMap.get(line.accountId);
            return {
              accountEn: acc ? `${acc.code} ${acc.nameEn}` : line.accountId,
              accountVi: acc ? `${acc.code} ${acc.nameVi}` : line.accountId,
              debit: line.debitUsd,
              credit: line.creditUsd,
            };
          }),
        },
        ...prev,
      ]);
      setDevAccounts((prev) =>
        prev.map((acc) =>
          input.lines
            .filter((l) => l.accountId === acc.id)
            .reduce((cur, l) => applyLineToAccount(cur, l.debitUsd, l.creditUsd), acc),
        ),
      );
      return { ok: true, data: nextId };
    },
    [
      devAccounts,
      devJournalEntries,
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      liveMode,
      reportSyncError,
    ],
  );

  const createInvoice = useCallback(
    async (input: CreateInvoiceInput): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await createInvoiceApi(input);
          await invalidateResources('invoices');
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const nextId =
        Math.max(0, ...devInvoices.map((item) => (typeof item.id === 'number' ? item.id : 0))) + 1;
      setDevInvoices((prev) => [
        {
          id: nextId,
          recipient: `${input.counterparty} (${input.invoiceNo})`,
          category: input.direction === 'ar' ? 'electronics' : 'shopping',
          date: input.issueDate,
          totalUsd: input.totalUsd,
          direction: input.direction,
          offsetAccountId: input.offsetAccountId,
          status: 'submitted',
        },
        ...prev,
      ]);
      return { ok: true, data: undefined };
    },
    [devInvoices, invalidateAuditLogs, invalidateResources, liveMode, reportSyncError],
  );

  const approveInvoice = useCallback(
    async (invoiceId: string | number): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        const liveInv = liveInvoices.find((item) => item.id === invoiceId);
        if (liveInv && liveInv.status === 'approved') return { ok: true, data: undefined };
        const targetId =
          liveInv?.apiId ?? (typeof invoiceId === 'string' ? invoiceId : null);
        if (!targetId) {
          const err = new Error('Invoice is missing server ID');
          reportSyncError(err);
          return { ok: false, code: 'NOT_FOUND', message: err.message };
        }
        try {
          await approveInvoiceApi(targetId);
          await invalidateResources('invoices', 'journalEntries', 'accounts');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const inv = devInvoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status !== 'submitted') return { ok: true, data: undefined };

      setDevInvoices((prev) =>
        prev.map((item) => (item.id === invoiceId ? { ...item, status: 'approved' } : item)),
      );
      const nextJeId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const numericId = typeof inv.id === 'number' ? inv.id : nextJeId;
      const { entry, controlAccount, offsetAccount, isAr } = buildAutoInvoiceJournal(
        nextJeId,
        { ...inv, id: numericId, status: 'submitted' },
        devAccounts,
      );
      setDevJournalEntries((prev) => [{ ...entry, sourceType: 'invoice' }, ...prev]);
      setDevAccounts((prev) =>
        prev.map((acc) => {
          if (controlAccount && acc.id === controlAccount.id) {
            return applyLineToAccount(acc, isAr ? inv.totalUsd : 0, isAr ? 0 : inv.totalUsd);
          }
          if (offsetAccount && acc.id === offsetAccount.id) {
            return applyLineToAccount(acc, isAr ? 0 : inv.totalUsd, isAr ? inv.totalUsd : 0);
          }
          return acc;
        }),
      );
      return { ok: true, data: undefined };
    },
    [
      devAccounts,
      devInvoices,
      devJournalEntries,
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      liveInvoices,
      liveMode,
      reportSyncError,
    ],
  );

  const payInvoice = useCallback(
    async (invoiceId: string | number): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        const liveInv = liveInvoices.find((item) => item.id === invoiceId);
        const targetId =
          liveInv?.apiId ?? (typeof invoiceId === 'string' ? invoiceId : null);
        if (!targetId) {
          const err = new Error('Invoice is missing server ID');
          reportSyncError(err);
          return { ok: false, code: 'NOT_FOUND', message: err.message };
        }
        try {
          await payInvoiceApi(targetId);
          await invalidateResources('invoices', 'journalEntries', 'accounts');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const inv = devInvoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status !== 'approved') {
        return { ok: false, code: 'INVALID_STATUS', message: 'Invoice must be approved before payment' };
      }
      const paidAt = new Date().toISOString();
      setDevInvoices((prev) =>
        prev.map((item) => (item.id === invoiceId ? { ...item, status: 'paid', paidAt } : item)),
      );
      const isAr = (inv.direction ?? 'ar') === 'ar';
      const cashAcc = devAccounts.find((a) => a.systemCode === 'cash');
      const ctrlAcc = devAccounts.find((a) => a.systemCode === (isAr ? 'ar' : 'ap'));
      const nextJeId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const cashLabelEn = cashAcc ? `${cashAcc.code} ${cashAcc.nameEn}` : '1000 Cash & Bank';
      const cashLabelVi = cashAcc ? `${cashAcc.code} ${cashAcc.nameVi}` : '1000 Tiền mặt & Ngân hàng';
      const ctrlLabelEn = ctrlAcc
        ? `${ctrlAcc.code} ${ctrlAcc.nameEn}`
        : isAr
          ? '1200 Accounts Receivable'
          : '2100 Accounts Payable';
      const ctrlLabelVi = ctrlAcc
        ? `${ctrlAcc.code} ${ctrlAcc.nameVi}`
        : isAr
          ? '1200 Phải thu khách hàng'
          : '2100 Phải trả nhà cung cấp';

      setDevJournalEntries((prev) => [
        {
          id: nextJeId,
          date: paidAt.slice(0, 10),
          referenceNo: `PAY-INV-${inv.id}`,
          descriptionEn: `Payment settlement for ${inv.recipient}`,
          descriptionVi: `Thanh toán hóa đơn ${inv.recipient}`,
          amount: inv.totalUsd,
          status: 'posted',
          sourceType: 'payment',
          lines: isAr
            ? [
                { accountId: cashAcc?.id, accountEn: cashLabelEn, accountVi: cashLabelVi, debit: inv.totalUsd, credit: 0 },
                { accountId: ctrlAcc?.id, accountEn: ctrlLabelEn, accountVi: ctrlLabelVi, debit: 0, credit: inv.totalUsd },
              ]
            : [
                { accountId: ctrlAcc?.id, accountEn: ctrlLabelEn, accountVi: ctrlLabelVi, debit: inv.totalUsd, credit: 0 },
                { accountId: cashAcc?.id, accountEn: cashLabelEn, accountVi: cashLabelVi, debit: 0, credit: inv.totalUsd },
              ],
        },
        ...prev,
      ]);
      setDevAccounts((prev) =>
        prev.map((acc) => {
          if (cashAcc && acc.id === cashAcc.id) {
            return applyLineToAccount(acc, isAr ? inv.totalUsd : 0, isAr ? 0 : inv.totalUsd);
          }
          if (ctrlAcc && acc.id === ctrlAcc.id) {
            return applyLineToAccount(acc, isAr ? 0 : inv.totalUsd, isAr ? inv.totalUsd : 0);
          }
          return acc;
        }),
      );
      return { ok: true, data: undefined };
    },
    [
      devAccounts,
      devInvoices,
      devJournalEntries,
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      liveInvoices,
      liveMode,
      reportSyncError,
    ],
  );

  const reverseInvoice = useCallback(
    async (invoiceId: string | number, reason: string): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        const liveInv = liveInvoices.find((item) => item.id === invoiceId);
        const targetId =
          liveInv?.apiId ?? (typeof invoiceId === 'string' ? invoiceId : null);
        if (!targetId) {
          const err = new Error('Invoice is missing server ID');
          reportSyncError(err);
          return { ok: false, code: 'NOT_FOUND', message: err.message };
        }
        try {
          await creditNoteInvoiceApi(targetId, reason);
          await invalidateResources('invoices', 'journalEntries', 'accounts');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const inv = devInvoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status !== 'approved') {
        return { ok: false, code: 'INVALID_STATUS', message: 'Only approved invoices can be reversed' };
      }
      setDevInvoices((prev) =>
        prev.map((item) =>
          item.id === invoiceId ? { ...item, status: 'reversed', reversalReason: reason } : item,
        ),
      );
      const nextJeId =
        Math.max(0, ...devJournalEntries.map((item) => (typeof item.id === 'number' ? item.id : 0))) +
        1;
      const numericId = typeof inv.id === 'number' ? inv.id : nextJeId;
      const { entry, controlAccount, offsetAccount, isAr } = buildAutoInvoiceJournal(
        nextJeId,
        { ...inv, id: numericId, status: 'approved' },
        devAccounts,
      );
      setDevJournalEntries((prev) => [
        {
          ...entry,
          referenceNo: `CN-INV-${inv.id}`,
          descriptionEn: `Credit note for ${inv.recipient}: ${reason}`,
          descriptionVi: `Phiếu ghi có hoàn hủy ${inv.recipient}: ${reason}`,
          sourceType: 'credit_note',
          lines: entry.lines.map((l) => ({
            ...l,
            debit: l.credit,
            credit: l.debit,
          })),
        },
        ...prev,
      ]);
      setDevAccounts((prev) =>
        prev.map((acc) => {
          if (controlAccount && acc.id === controlAccount.id) {
            return applyLineToAccount(acc, isAr ? 0 : inv.totalUsd, isAr ? inv.totalUsd : 0);
          }
          if (offsetAccount && acc.id === offsetAccount.id) {
            return applyLineToAccount(acc, isAr ? inv.totalUsd : 0, isAr ? 0 : inv.totalUsd);
          }
          return acc;
        }),
      );
      return { ok: true, data: undefined };
    },
    [
      devAccounts,
      devInvoices,
      devJournalEntries,
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      liveInvoices,
      liveMode,
      reportSyncError,
    ],
  );

  const submitTimesheet = useCallback(
    async (timesheetId: string): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await submitTimesheetApi(timesheetId);
          await invalidateResources('timesheets');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const existingTs = timesheets.find((t) => t.id === timesheetId);
      if (existingTs?.status === 'rejected') {
        setDevTimesheets((prev) =>
          prev.map((t) =>
            t.id === timesheetId ? { ...t, status: 'submitted', rejectionReason: null } : t,
          ),
        );
        return { ok: true, data: undefined };
      }

      const result = applySubmitTimesheet({ timesheetId, timesheets, periods: payrollPeriods });
      if (!result.ok) return result;
      setDevTimesheets(result.data.timesheets);
      return { ok: true, data: undefined };
    },
    [invalidateResources, liveMode, payrollPeriods, reportSyncError, timesheets],
  );

  const submitLeaveRequest = useCallback(
    async (leaveId: string): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await submitLeaveRequestApi(leaveId);
          await invalidateResources('leaveRequests');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const existingLeave = leaveRequests.find((l) => l.id === leaveId);
      if (existingLeave?.status === 'rejected') {
        setDevLeaveRequests((prev) =>
          prev.map((l) =>
            l.id === leaveId ? { ...l, status: 'submitted', rejectionReason: null } : l,
          ),
        );
        return { ok: true, data: undefined };
      }

      const result = applySubmitLeave({ leaveId, leaves: leaveRequests, periods: payrollPeriods });
      if (!result.ok) return result;
      setDevLeaveRequests(result.data.leaves);
      return { ok: true, data: undefined };
    },
    [invalidateResources, leaveRequests, liveMode, payrollPeriods, reportSyncError],
  );

  const decideTimesheet = useCallback(
    async (
      timesheetId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
      reason = 'Rejected by manager',
    ): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          if (decision === 'approved') {
            await approveTimesheetApi(timesheetId);
            invalidateDashboard();
          } else {
            await rejectTimesheetApi(timesheetId, { reason });
          }
          await invalidateResources('timesheets', 'projects');
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const target = timesheets.find((ts) => ts.id === timesheetId);
      const result = applyTimesheetDecision({
        timesheetId,
        decision,
        timesheets,
        periods: payrollPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      setDevTimesheets(result.data.timesheets);
      if (decision === 'approved' && target) {
        setDevProjects((prev) =>
          prev.map((p) =>
            p.id === target.projectId
              ? { ...p, loggedHours: Number((p.loggedHours + target.hours).toFixed(1)) }
              : p,
          ),
        );
      }
      return { ok: true, data: undefined };
    },
    [
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      liveMode,
      payrollPeriods,
      reportSyncError,
      timesheets,
    ],
  );

  const decideLeaveRequest = useCallback(
    async (
      leaveId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
      reason = 'Rejected by HR',
    ): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          if (decision === 'approved') {
            await approveLeaveRequestApi(leaveId);
            invalidateDashboard();
          } else {
            await rejectLeaveRequestApi(leaveId, { reason });
          }
          await invalidateResources('leaveRequests', 'profiles');
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const result = applyLeaveDecision({
        leaveId,
        decision,
        profiles,
        leaves: leaveRequests,
        periods: payrollPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      setDevProfiles(result.data.profiles);
      setDevLeaveRequests(result.data.leaves);
      return { ok: true, data: undefined };
    },
    [
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      leaveRequests,
      liveMode,
      payrollPeriods,
      profiles,
      reportSyncError,
    ],
  );

  const lockPeriod = useCallback(
    async (periodId: string, lockedBy: string): Promise<StoreActionResult<void>> => {
      if (liveMode) {
        try {
          await lockPayrollPeriodApi(periodId);
          await invalidateResources('payrollPeriods', 'leaveRequests', 'timesheets');
          invalidateDashboard();
          invalidateAuditLogs();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return {
            ok: false,
            code: mapHrApiError(err),
            message: err instanceof Error ? err.message : undefined,
          };
        }
      }

      const result = applyLockPeriod({
        periodId,
        periods: payrollPeriods,
        leaves: leaveRequests,
        timesheets,
        lockedAt: new Date().toISOString(),
        lockedBy,
      });
      if (!result.ok) return result;

      setDevPayrollPeriods(result.data.periods);
      setDevLeaveRequests(result.data.leaves);
      setDevTimesheets(result.data.timesheets);
      return { ok: true, data: undefined };
    },
    [
      invalidateAuditLogs,
      invalidateDashboard,
      invalidateResources,
      leaveRequests,
      liveMode,
      payrollPeriods,
      reportSyncError,
      timesheets,
    ],
  );

  const value = useMemo<ErpStoreValue>(
    () => ({
      departments,
      accounts,
      profiles,
      projects,
      timesheets,
      leaveRequests,
      payrollPeriods,
      journalEntries,
      invoices,
      hasMore,
      loadingMore,
      loadMore,
      lastSyncError,
      clearSyncError,
      createDepartment,
      createAccount,
      createPayrollPeriod,
      createUser,
      updateUser,
      createProject,
      createTimesheet,
      updateTimesheet,
      deleteTimesheet,
      createLeaveRequest,
      updateLeaveRequest,
      deleteLeaveRequest,
      createJournalEntry,
      createInvoice,
      approveInvoice,
      payInvoice,
      reverseInvoice,
      submitTimesheet,
      submitLeaveRequest,
      decideTimesheet,
      decideLeaveRequest,
      lockPeriod,
    }),
    [
      accounts,
      approveInvoice,
      clearSyncError,
      createAccount,
      createDepartment,
      createInvoice,
      createJournalEntry,
      createLeaveRequest,
      createPayrollPeriod,
      createProject,
      createTimesheet,
      createUser,
      decideLeaveRequest,
      decideTimesheet,
      deleteLeaveRequest,
      deleteTimesheet,
      departments,
      hasMore,
      invoices,
      journalEntries,
      lastSyncError,
      leaveRequests,
      loadMore,
      loadingMore,
      lockPeriod,
      payInvoice,
      payrollPeriods,
      profiles,
      projects,
      reverseInvoice,
      submitLeaveRequest,
      submitTimesheet,
      timesheets,
      updateLeaveRequest,
      updateTimesheet,
      updateUser,
    ],
  );

  return <ErpStoreContext.Provider value={value}>{children}</ErpStoreContext.Provider>;
}

export function useErpStore() {
  const ctx = useContext(ErpStoreContext);
  if (!ctx) {
    throw new Error('useErpStore must be used within an ErpStoreProvider');
  }
  return ctx;
}
