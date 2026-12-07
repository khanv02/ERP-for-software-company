'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  decideLeaveRequest as applyLeaveDecision,
  decideTimesheet as applyTimesheetDecision,
  lockPayrollPeriod as applyLockPeriod,
  submitLeaveRequest as applySubmitLeave,
  submitTimesheet as applySubmitTimesheet,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type HrRuleResult,
  type LeaveRequest,
  type PayrollPeriod,
  type Profile,
  type Project,
  type Timesheet,
} from '@erp/shared';
import { fetchUsers, inviteUser } from '@/features/admin/api';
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
  createAccount,
  createDepartment,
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
  createProject,
  createTimesheet,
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
import { useRole } from './role-context';

export {
  INITIAL_ACCOUNTS,
  INITIAL_DEPARTMENTS,
  type AccountRecord,
  type DepartmentRecord,
  type InteractiveInvoice,
};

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
  lastSyncError: string | null;
  clearSyncError: () => void;
  addDepartment: (dept: DepartmentRecord) => void;
  addAccount: (account: AccountRecord) => void;
  addPayrollPeriod: (period: PayrollPeriod) => void;
  addProfile: (profile: Profile) => void;
  addProject: (project: Project) => void;
  addTimesheet: (entry: Timesheet) => void;
  addLeaveRequest: (entry: LeaveRequest) => void;
  addJournalEntry: (input: CreateJournalEntryInput) => number;
  addInvoice: (input: CreateInvoiceInput) => void;
  approveInvoice: (invoiceId: number) => void;
  submitTimesheet: (timesheetId: string) => HrRuleResult<void>;
  submitLeaveRequest: (leaveId: string) => HrRuleResult<void>;
  decideTimesheet: (
    timesheetId: string,
    decision: 'approved' | 'rejected',
    approvedBy: string,
  ) => HrRuleResult<void>;
  decideLeaveRequest: (
    leaveId: string,
    decision: 'approved' | 'rejected',
    approvedBy: string,
  ) => HrRuleResult<void>;
  lockPeriod: (periodId: string, lockedBy: string) => HrRuleResult<void>;
}

const ErpStoreContext = createContext<ErpStoreValue | null>(null);

export function ErpStoreProvider({ children }: { children: ReactNode }) {
  const { isDevAuth } = useRole();
  const queryClient = useQueryClient();
  const [departments, setDepartments] = useState<DepartmentRecord[]>(INITIAL_DEPARTMENTS);
  const [accounts, setAccounts] = useState<AccountRecord[]>(INITIAL_ACCOUNTS);
  const [profiles, setProfiles] = useState<Profile[]>(INITIAL_PROFILES);
  const [projects, setProjects] = useState<Project[]>(INITIAL_PROJECTS);
  const [timesheets, setTimesheets] = useState<Timesheet[]>(INITIAL_TIMESHEETS);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>(INITIAL_LEAVE_REQUESTS);
  const [payrollPeriods, setPayrollPeriods] = useState<PayrollPeriod[]>(INITIAL_PAYROLL_PERIODS);
  const [journalEntries, setJournalEntries] = useState<UiJournalEntry[]>(INITIAL_JOURNAL_MOCK);
  const [invoices, setInvoices] = useState<InteractiveInvoice[]>(INITIAL_INTERACTIVE_INVOICES);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const liveMode = !isDevAuth;
  const clearSyncError = useCallback(() => setLastSyncError(null), []);
  const reportSyncError = useCallback((err: unknown) => {
    setLastSyncError(err instanceof Error ? err.message : 'API sync failed');
  }, []);

  useEffect(() => {
    if (!liveMode) return;
    let cancelled = false;

    void Promise.allSettled([
      fetchUsers(),
      fetchDepartments(),
      fetchAccounts(),
      fetchProjects(),
      fetchTimesheets(),
      fetchLeaveRequests(),
      fetchPayrollPeriods(),
      fetchJournalEntries(),
      fetchInvoices(),
    ]).then(([uRes, dRes, aRes, pRes, tRes, lRes, ppRes, jeRes, invRes]) => {
      if (cancelled) return;
      if (uRes.status === 'fulfilled') setProfiles(uRes.value.data);
      if (dRes.status === 'fulfilled') {
        setDepartments(
          dRes.value.data.map((d) => ({
            id: d.id,
            code: d.code,
            nameEn: d.name,
            nameVi: d.name,
            catEn: 'Operations',
            catVi: 'Vận hành',
            balanceUsd: 0,
            isActive: d.isActive,
          })),
        );
      }
      if (aRes.status === 'fulfilled') {
        setAccounts(
          aRes.value.data.map((a) => ({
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
          })),
        );
      }
      if (pRes.status === 'fulfilled') setProjects(pRes.value.data);
      if (tRes.status === 'fulfilled') setTimesheets(tRes.value.data);
      if (lRes.status === 'fulfilled') setLeaveRequests(lRes.value.data);
      if (ppRes.status === 'fulfilled') setPayrollPeriods(ppRes.value.data);
      if (jeRes.status === 'fulfilled') {
        setJournalEntries(
          jeRes.value.data.map((je, idx) => ({
            id: idx + 1,
            date: je.entryDate,
            referenceNo: je.referenceNo,
            descriptionEn: je.description,
            descriptionVi: je.description,
            amount: je.lines.reduce((sum, line) => sum + line.debitUsd, 0),
            status: je.status,
            lines: je.lines.map((line) => ({
              accountEn: line.accountId,
              accountVi: line.accountId,
              debit: line.debitUsd,
              credit: line.creditUsd,
            })),
          })),
        );
      }
      if (invRes.status === 'fulfilled') {
        setInvoices(
          invRes.value.data.map((inv, idx) => ({
            id: idx + 1,
            apiId: inv.id,
            recipient: `${inv.counterparty} (${inv.invoiceNo})`,
            category: inv.direction === 'ar' ? 'electronics' : 'shopping',
            date: inv.issueDate,
            totalUsd: inv.totalUsd,
            direction: inv.direction,
            offsetAccountId: inv.offsetAccountId,
            status: inv.status === 'approved' || inv.status === 'locked' ? 'approved' : 'submitted',
          })),
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [liveMode]);

  const invalidateDashboard = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  }, [queryClient]);

  const addDepartment = useCallback(
    (dept: DepartmentRecord) => {
      setDepartments((prev) => [dept, ...prev]);
      if (liveMode) {
        void createDepartment({
          code: dept.code,
          name: dept.nameEn,
          managerId: null,
          isActive: dept.isActive,
        })
          .then(({ data }) => {
            setDepartments((prev) =>
              prev.map((d) => (d.id === dept.id ? { ...d, id: data.id } : d)),
            );
          })
          .catch((err) => {
            setDepartments((prev) => prev.filter((d) => d.id !== dept.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addAccount = useCallback(
    (account: AccountRecord) => {
      setAccounts((prev) => [account, ...prev]);
      if (liveMode) {
        void createAccount({
          code: account.code,
          name: account.nameEn,
          type: account.type,
          systemCode: account.systemCode,
          isActive: account.isActive,
          openingBalanceUsd: Math.max(0, account.balanceUsd),
        })
          .then(({ data }) => {
            setAccounts((prev) =>
              prev.map((a) => (a.id === account.id ? { ...a, id: data.id } : a)),
            );
          })
          .catch((err) => {
            setAccounts((prev) => prev.filter((a) => a.id !== account.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addPayrollPeriod = useCallback(
    (period: PayrollPeriod) => {
      setPayrollPeriods((prev) => [period, ...prev]);
      if (liveMode) {
        void createPayrollPeriodApi({
          periodKey: period.periodKey,
          startDate: period.startDate,
          endDate: period.endDate,
        })
          .then(({ data }) => {
            setPayrollPeriods((prev) => prev.map((p) => (p.id === period.id ? data : p)));
          })
          .catch((err) => {
            setPayrollPeriods((prev) => prev.filter((p) => p.id !== period.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addProfile = useCallback(
    (profile: Profile) => {
      setProfiles((prev) => [profile, ...prev]);
      if (liveMode) {
        void inviteUser({
          email: profile.email,
          fullName: profile.fullName,
          role: profile.role,
          departmentId: profile.departmentId,
          position: profile.position,
          contractType: profile.contractType,
        })
          .then(({ data }) => {
            setProfiles((prev) => prev.map((p) => (p.id === profile.id ? data : p)));
          })
          .catch((err) => {
            setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addProject = useCallback(
    (project: Project) => {
      setProjects((prev) => [project, ...prev]);
      if (liveMode) {
        void createProject({
          code: project.code,
          name: project.name,
          clientName: project.clientName,
          pmId: project.pmId,
          budgetHours: project.budgetHours,
          budgetUsd: project.budgetUsd,
          status: project.status,
        })
          .then(({ data }) => {
            setProjects((prev) => prev.map((p) => (p.id === project.id ? data : p)));
          })
          .catch((err) => {
            setProjects((prev) => prev.filter((p) => p.id !== project.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addTimesheet = useCallback(
    (entry: Timesheet) => {
      setTimesheets((prev) => [entry, ...prev]);
      if (liveMode) {
        void createTimesheet({
          projectId: entry.projectId,
          weekStart: entry.weekStart,
          hours: entry.hours,
          note: entry.note,
        })
          .then(({ data }) => {
            setTimesheets((prev) => prev.map((t) => (t.id === entry.id ? data : t)));
          })
          .catch((err) => {
            setTimesheets((prev) => prev.filter((t) => t.id !== entry.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addLeaveRequest = useCallback(
    (entry: LeaveRequest) => {
      setLeaveRequests((prev) => [entry, ...prev]);
      if (liveMode) {
        void createLeaveRequestApi({
          leaveType: entry.leaveType,
          startDate: entry.startDate,
          endDate: entry.endDate,
          days: entry.days,
          reason: entry.reason,
        })
          .then(({ data }) => {
            setLeaveRequests((prev) => prev.map((l) => (l.id === entry.id ? data : l)));
          })
          .catch((err) => {
            setLeaveRequests((prev) => prev.filter((l) => l.id !== entry.id));
            reportSyncError(err);
          });
      }
    },
    [liveMode, reportSyncError],
  );

  const addJournalEntry = useCallback(
    (input: CreateJournalEntryInput): number => {
      const nextId = Math.max(0, ...journalEntries.map((item) => item.id)) + 1;
      const amount = input.lines.reduce((sum, l) => sum + l.debitUsd, 0);
      const refNo = `JE-${new Date().getUTCFullYear()}-${String(nextId).padStart(4, '0')}`;
      const accMap = new Map(accounts.map((a) => [a.id, a]));

      setJournalEntries((prev) => [
        {
          id: nextId,
          date: input.entryDate,
          referenceNo: refNo,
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

      setAccounts((prev) =>
        prev.map((acc) =>
          input.lines
            .filter((l) => l.accountId === acc.id)
            .reduce((cur, l) => applyLineToAccount(cur, l.debitUsd, l.creditUsd), acc),
        ),
      );

      if (liveMode) {
        void createJournalEntryApi(input).then(invalidateDashboard).catch(reportSyncError);
      }
      return nextId;
    },
    [accounts, invalidateDashboard, journalEntries, liveMode, reportSyncError],
  );

  const addInvoice = useCallback(
    (input: CreateInvoiceInput) => {
      const nextId = Math.max(0, ...invoices.map((item) => item.id)) + 1;
      setInvoices((prev) => [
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

      if (liveMode) {
        void createInvoiceApi(input)
          .then(({ data }) => {
            setInvoices((prev) =>
              prev.map((item) => (item.id === nextId ? { ...item, apiId: data.id } : item)),
            );
          })
          .catch((err) => {
            setInvoices((prev) => prev.filter((item) => item.id !== nextId));
            reportSyncError(err);
          });
      }
    },
    [invoices, liveMode, reportSyncError],
  );

  const approveInvoice = useCallback(
    (invoiceId: number) => {
      const inv = invoices.find((item) => item.id === invoiceId);
      if (!inv || inv.status === 'approved') return;

      setInvoices((prev) =>
        prev.map((item) => (item.id === invoiceId ? { ...item, status: 'approved' } : item)),
      );

      const nextJeId = Math.max(0, ...journalEntries.map((item) => item.id)) + 1;
      const { entry, controlAccount, offsetAccount, isAr } = buildAutoInvoiceJournal(
        nextJeId,
        inv,
        accounts,
      );
      setJournalEntries((prev) => [entry, ...prev]);

      setAccounts((prev) =>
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

      if (liveMode && inv.apiId) {
        void approveInvoiceApi(inv.apiId).then(invalidateDashboard).catch(reportSyncError);
      }
    },
    [accounts, invalidateDashboard, invoices, journalEntries, liveMode, reportSyncError],
  );

  const submitTimesheet = useCallback(
    (timesheetId: string): HrRuleResult<void> => {
      const result = applySubmitTimesheet({ timesheetId, timesheets, periods: payrollPeriods });
      if (!result.ok) return result;
      setTimesheets(result.data.timesheets);
      if (liveMode) void submitTimesheetApi(timesheetId).catch(reportSyncError);
      return { ok: true, data: undefined };
    },
    [liveMode, payrollPeriods, reportSyncError, timesheets],
  );

  const submitLeaveRequest = useCallback(
    (leaveId: string): HrRuleResult<void> => {
      const result = applySubmitLeave({ leaveId, leaves: leaveRequests, periods: payrollPeriods });
      if (!result.ok) return result;
      setLeaveRequests(result.data.leaves);
      if (liveMode) void submitLeaveRequestApi(leaveId).catch(reportSyncError);
      return { ok: true, data: undefined };
    },
    [leaveRequests, liveMode, payrollPeriods, reportSyncError],
  );

  const decideTimesheet = useCallback(
    (
      timesheetId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
    ): HrRuleResult<void> => {
      const target = timesheets.find((ts) => ts.id === timesheetId);
      const result = applyTimesheetDecision({
        timesheetId,
        decision,
        timesheets,
        periods: payrollPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      setTimesheets(result.data.timesheets);
      if (decision === 'approved' && target) {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === target.projectId
              ? { ...p, loggedHours: Number((p.loggedHours + target.hours).toFixed(1)) }
              : p,
          ),
        );
      }
      if (liveMode) {
        if (decision === 'approved') {
          void approveTimesheetApi(timesheetId).then(invalidateDashboard).catch(reportSyncError);
        } else {
          void rejectTimesheetApi(timesheetId, { reason: 'Rejected by manager' }).catch(
            reportSyncError,
          );
        }
      }
      return { ok: true, data: undefined };
    },
    [invalidateDashboard, liveMode, payrollPeriods, reportSyncError, timesheets],
  );

  const decideLeaveRequest = useCallback(
    (
      leaveId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
    ): HrRuleResult<void> => {
      const result = applyLeaveDecision({
        leaveId,
        decision,
        profiles,
        leaves: leaveRequests,
        periods: payrollPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      setProfiles(result.data.profiles);
      setLeaveRequests(result.data.leaves);
      if (liveMode) {
        if (decision === 'approved') {
          void approveLeaveRequestApi(leaveId).then(invalidateDashboard).catch(reportSyncError);
        } else {
          void rejectLeaveRequestApi(leaveId, { reason: 'Rejected by HR' }).catch(reportSyncError);
        }
      }
      return { ok: true, data: undefined };
    },
    [invalidateDashboard, leaveRequests, liveMode, payrollPeriods, profiles, reportSyncError],
  );

  const lockPeriod = useCallback(
    (periodId: string, lockedBy: string): HrRuleResult<void> => {
      const result = applyLockPeriod({
        periodId,
        periods: payrollPeriods,
        leaves: leaveRequests,
        timesheets,
        lockedAt: new Date().toISOString(),
        lockedBy,
      });
      if (!result.ok) return result;

      setPayrollPeriods(result.data.periods);
      setLeaveRequests(result.data.leaves);
      setTimesheets(result.data.timesheets);
      if (liveMode) {
        void lockPayrollPeriodApi(periodId).then(invalidateDashboard).catch(reportSyncError);
      }
      return { ok: true, data: undefined };
    },
    [invalidateDashboard, leaveRequests, liveMode, payrollPeriods, reportSyncError, timesheets],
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
      lastSyncError,
      clearSyncError,
      addDepartment,
      addAccount,
      addPayrollPeriod,
      addProfile,
      addProject,
      addTimesheet,
      addLeaveRequest,
      addJournalEntry,
      addInvoice,
      approveInvoice,
      submitTimesheet,
      submitLeaveRequest,
      decideTimesheet,
      decideLeaveRequest,
      lockPeriod,
    }),
    [
      accounts,
      addAccount,
      addDepartment,
      addInvoice,
      addJournalEntry,
      addLeaveRequest,
      addPayrollPeriod,
      addProfile,
      addProject,
      addTimesheet,
      approveInvoice,
      clearSyncError,
      decideLeaveRequest,
      decideTimesheet,
      departments,
      invoices,
      journalEntries,
      lastSyncError,
      leaveRequests,
      lockPeriod,
      payrollPeriods,
      profiles,
      projects,
      submitLeaveRequest,
      submitTimesheet,
      timesheets,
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
