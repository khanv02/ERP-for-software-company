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
  type HrRuleResult,
  type Invoice,
  type JournalEntry,
  type LeaveRequest,
  type Paginated,
  type PayrollPeriod,
  type Profile,
  type Project,
  type Timesheet,
  type UpdateUserInput,
} from '@erp/shared';
import { createUser as createUserApi, fetchUsers, updateUser as updateUserApi } from '@/features/admin/api';
import {
  approveLeaveRequestApi,
  createLeaveRequestApi,
  createPayrollPeriodApi,
  fetchLeaveRequests,
  fetchPayrollPeriods,
  lockPayrollPeriodApi,
  rejectLeaveRequestApi,
  submitLeaveRequestApi,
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
  fetchProjects,
  fetchTimesheets,
  rejectTimesheetApi,
  submitTimesheetApi,
} from '@/features/projects/api';
import { INITIAL_PROJECTS, INITIAL_TIMESHEETS } from '@/features/projects/mock-data';
import {
  approveInvoiceApi,
  createInvoiceApi,
  createJournalEntryApi,
  fetchInvoices,
  fetchJournalEntries,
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
} from '@/features/transactions/mock-data';
import { ApiClientError } from './api-client';
import { useRole } from './role-context';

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

function mapApiDepartments(rows: readonly Department[]): DepartmentRecord[] {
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

function mapApiAccounts(rows: readonly Account[]): AccountRecord[] {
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

function mapApiJournalEntries(
  rows: readonly JournalEntry[],
  accById: ReadonlyMap<string, { code: string; name: string }>,
): UiJournalEntry[] {
  return rows.map((je, idx) => ({
    id: idx + 1,
    date: je.entryDate,
    referenceNo: je.referenceNo,
    descriptionEn: je.description,
    descriptionVi: je.description,
    amount: je.lines.reduce((sum, line) => sum + line.debitUsd, 0),
    status: je.status,
    lines: je.lines.map((line) => {
      const acc = accById.get(line.accountId);
      const label = acc ? `${acc.code} ${acc.name}` : line.accountId;
      return {
        accountEn: label,
        accountVi: label,
        debit: line.debitUsd,
        credit: line.creditUsd,
      };
    }),
  }));
}

function mapApiInvoices(rows: readonly Invoice[]): InteractiveInvoice[] {
  return rows.map((inv, idx) => ({
    id: idx + 1,
    apiId: inv.id,
    recipient: `${inv.counterparty} (${inv.invoiceNo})`,
    category: inv.direction === 'ar' ? 'electronics' : 'shopping',
    date: inv.issueDate,
    totalUsd: inv.totalUsd,
    direction: inv.direction,
    offsetAccountId: inv.offsetAccountId,
    status: inv.status === 'approved' || inv.status === 'locked' ? 'approved' : 'submitted',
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
  journalEntries: readonly UiJournalEntry[];
  invoices: readonly InteractiveInvoice[];
  hasMore: Readonly<Record<ErpResourceKey, boolean>>;
  loadingMore: Readonly<Record<ErpResourceKey, boolean>>;
  loadMore: (key: ErpResourceKey) => Promise<void>;
  lastSyncError: string | null;
  clearSyncError: () => void;
  createDepartment: (dept: DepartmentRecord) => Promise<boolean>;
  createAccount: (account: AccountRecord) => Promise<boolean>;
  createPayrollPeriod: (period: PayrollPeriod) => Promise<boolean>;
  createUser: (profile: Profile, password?: string) => Promise<boolean>;
  updateUser: (id: string, input: UpdateUserInput) => Promise<boolean>;
  createProject: (project: Project) => Promise<boolean>;
  createTimesheet: (entry: Timesheet) => Promise<boolean>;
  createLeaveRequest: (entry: LeaveRequest) => Promise<boolean>;
  createJournalEntry: (input: CreateJournalEntryInput) => Promise<number | null>;
  createInvoice: (input: CreateInvoiceInput) => Promise<boolean>;
  approveInvoice: (invoiceId: number) => Promise<void>;
  submitTimesheet: (timesheetId: string) => Promise<HrRuleResult<void>>;
  submitLeaveRequest: (leaveId: string) => Promise<HrRuleResult<void>>;
  decideTimesheet: (
    timesheetId: string,
    decision: 'approved' | 'rejected',
    approvedBy: string,
    reason?: string,
  ) => Promise<HrRuleResult<void>>;
  decideLeaveRequest: (
    leaveId: string,
    decision: 'approved' | 'rejected',
    approvedBy: string,
    reason?: string,
  ) => Promise<HrRuleResult<void>>;
  lockPeriod: (periodId: string, lockedBy: string) => Promise<HrRuleResult<void>>;
}

const ErpStoreContext = createContext<ErpStoreValue | null>(null);

export function ErpStoreProvider({ children }: { children: ReactNode }) {
  const { isDevAuth, role, authLoading, authSessionKey } = useRole();
  const queryClient = useQueryClient();

  const [devDepartments, setDevDepartments] = useState<DepartmentRecord[]>(INITIAL_DEPARTMENTS);
  const [devAccounts, setDevAccounts] = useState<AccountRecord[]>(INITIAL_ACCOUNTS);
  const [devProfiles, setDevProfiles] = useState<Profile[]>(INITIAL_PROFILES);
  const [devProjects, setDevProjects] = useState<Project[]>(INITIAL_PROJECTS);
  const [devTimesheets, setDevTimesheets] = useState<Timesheet[]>(INITIAL_TIMESHEETS);
  const [devLeaveRequests, setDevLeaveRequests] = useState<LeaveRequest[]>(INITIAL_LEAVE_REQUESTS);
  const [devPayrollPeriods, setDevPayrollPeriods] = useState<PayrollPeriod[]>(INITIAL_PAYROLL_PERIODS);
  const [devJournalEntries, setDevJournalEntries] = useState<UiJournalEntry[]>(INITIAL_JOURNAL_MOCK);
  const [devInvoices, setDevInvoices] = useState<InteractiveInvoice[]>(INITIAL_INTERACTIVE_INVOICES);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const liveMode = !isDevAuth;
  const liveReady = liveMode && !authLoading;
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
            openingBalanceUsd: Math.max(0, account.balanceUsd),
          });
          await invalidateResources('accounts');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevAccounts((prev) => [account, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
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
    async (profile: Profile, password?: string): Promise<boolean> => {
      if (liveMode) {
        try {
          await createUserApi({
            email: profile.email,
            fullName: profile.fullName,
            role: profile.role,
            departmentId: profile.departmentId,
            position: profile.position,
            contractType: profile.contractType,
            ...(password ? { password } : {}),
          });
          await invalidateResources('profiles');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }
      setDevProfiles((prev) => [profile, ...prev]);
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
  );

  const updateUser = useCallback(
    async (id: string, input: UpdateUserInput): Promise<boolean> => {
      if (liveMode) {
        try {
          await updateUserApi(id, input);
          await invalidateResources('profiles');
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
              }
            : p,
        ),
      );
      return true;
    },
    [invalidateResources, liveMode, reportSyncError],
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

  const createJournalEntry = useCallback(
    async (input: CreateJournalEntryInput): Promise<number | null> => {
      if (liveMode) {
        try {
          await createJournalEntryApi(input);
          await invalidateResources('journalEntries', 'accounts');
          invalidateDashboard();
          return 1;
        } catch (err) {
          reportSyncError(err);
          return null;
        }
      }

      const nextId = Math.max(0, ...devJournalEntries.map((item) => item.id)) + 1;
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
      return nextId;
    },
    [devAccounts, devJournalEntries, invalidateDashboard, invalidateResources, liveMode, reportSyncError],
  );

  const createInvoice = useCallback(
    async (input: CreateInvoiceInput): Promise<boolean> => {
      if (liveMode) {
        try {
          await createInvoiceApi(input);
          await invalidateResources('invoices');
          return true;
        } catch (err) {
          reportSyncError(err);
          return false;
        }
      }

      const nextId = Math.max(0, ...devInvoices.map((item) => item.id)) + 1;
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
      return true;
    },
    [devInvoices, invalidateResources, liveMode, reportSyncError],
  );

  const approveInvoice = useCallback(
    async (invoiceId: number): Promise<void> => {
      const inv = invoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status === 'approved') return;

      if (liveMode) {
        if (!inv.apiId) {
          reportSyncError(new Error('Invoice is missing server ID'));
          return;
        }
        try {
          await approveInvoiceApi(inv.apiId);
          await invalidateResources('invoices', 'journalEntries', 'accounts');
          invalidateDashboard();
        } catch (err) {
          reportSyncError(err);
        }
        return;
      }

      setDevInvoices((prev) =>
        prev.map((item) => (item.id === invoiceId ? { ...item, status: 'approved' } : item)),
      );
      const nextJeId = Math.max(0, ...devJournalEntries.map((item) => item.id)) + 1;
      const { entry, controlAccount, offsetAccount, isAr } = buildAutoInvoiceJournal(
        nextJeId,
        inv,
        devAccounts,
      );
      setDevJournalEntries((prev) => [entry, ...prev]);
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
    },
    [
      devAccounts,
      devJournalEntries,
      invalidateDashboard,
      invalidateResources,
      invoices,
      liveMode,
      reportSyncError,
    ],
  );

  const submitTimesheet = useCallback(
    async (timesheetId: string): Promise<HrRuleResult<void>> => {
      const result = applySubmitTimesheet({ timesheetId, timesheets, periods: payrollPeriods });
      if (!result.ok) return result;

      if (liveMode) {
        try {
          await submitTimesheetApi(timesheetId);
          await invalidateResources('timesheets');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return { ok: false, code: mapHrApiError(err) };
        }
      }

      setDevTimesheets(result.data.timesheets);
      return { ok: true, data: undefined };
    },
    [invalidateResources, liveMode, payrollPeriods, reportSyncError, timesheets],
  );

  const submitLeaveRequest = useCallback(
    async (leaveId: string): Promise<HrRuleResult<void>> => {
      const result = applySubmitLeave({ leaveId, leaves: leaveRequests, periods: payrollPeriods });
      if (!result.ok) return result;

      if (liveMode) {
        try {
          await submitLeaveRequestApi(leaveId);
          await invalidateResources('leaveRequests');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return { ok: false, code: mapHrApiError(err) };
        }
      }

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
    ): Promise<HrRuleResult<void>> => {
      const target = timesheets.find((ts) => ts.id === timesheetId);
      const result = applyTimesheetDecision({
        timesheetId,
        decision,
        timesheets,
        periods: payrollPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      if (liveMode) {
        try {
          if (decision === 'approved') {
            await approveTimesheetApi(timesheetId);
            invalidateDashboard();
          } else {
            await rejectTimesheetApi(timesheetId, { reason });
          }
          await invalidateResources('timesheets', 'projects');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return { ok: false, code: mapHrApiError(err) };
        }
      }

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
    [invalidateDashboard, invalidateResources, liveMode, payrollPeriods, reportSyncError, timesheets],
  );

  const decideLeaveRequest = useCallback(
    async (
      leaveId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
      reason = 'Rejected by HR',
    ): Promise<HrRuleResult<void>> => {
      const result = applyLeaveDecision({
        leaveId,
        decision,
        profiles,
        leaves: leaveRequests,
        periods: payrollPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      if (liveMode) {
        try {
          if (decision === 'approved') {
            await approveLeaveRequestApi(leaveId);
            invalidateDashboard();
          } else {
            await rejectLeaveRequestApi(leaveId, { reason });
          }
          await invalidateResources('leaveRequests', 'profiles');
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return { ok: false, code: mapHrApiError(err) };
        }
      }

      setDevProfiles(result.data.profiles);
      setDevLeaveRequests(result.data.leaves);
      return { ok: true, data: undefined };
    },
    [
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
    async (periodId: string, lockedBy: string): Promise<HrRuleResult<void>> => {
      const result = applyLockPeriod({
        periodId,
        periods: payrollPeriods,
        leaves: leaveRequests,
        timesheets,
        lockedAt: new Date().toISOString(),
        lockedBy,
      });
      if (!result.ok) return result;

      if (liveMode) {
        try {
          await lockPayrollPeriodApi(periodId);
          await invalidateResources('payrollPeriods', 'leaveRequests', 'timesheets');
          invalidateDashboard();
          return { ok: true, data: undefined };
        } catch (err) {
          reportSyncError(err);
          return { ok: false, code: mapHrApiError(err) };
        }
      }

      setDevPayrollPeriods(result.data.periods);
      setDevLeaveRequests(result.data.leaves);
      setDevTimesheets(result.data.timesheets);
      return { ok: true, data: undefined };
    },
    [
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
      createLeaveRequest,
      createJournalEntry,
      createInvoice,
      approveInvoice,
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
      departments,
      hasMore,
      invoices,
      journalEntries,
      lastSyncError,
      leaveRequests,
      loadMore,
      loadingMore,
      lockPeriod,
      payrollPeriods,
      profiles,
      projects,
      submitLeaveRequest,
      submitTimesheet,
      timesheets,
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
