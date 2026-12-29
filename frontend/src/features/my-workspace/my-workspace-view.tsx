'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { flushSync } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  CalendarDays,
  CalendarPlus,
  Clock,
  Download,
  Mail,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  isDateInPeriod,
  isTimesheetInPeriod,
  type LeaveRequest,
  type ProjectTask,
  type Timesheet,
} from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import { approvalStatusTone } from '@/components/ui/status-badge';
import styles from '@/components/ui/data-page.module.css';
import { fetchTasks } from '@/features/projects/api';
import { INITIAL_DEV_TASKS, KanbanBoard } from '@/features/projects/kanban-board';
import { downloadCsv } from '@/lib/csv';
import { useCurrency } from '@/lib/currency-context';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { ERP_SEARCH_NAV_EVENT, type ErpSearchNavDetail } from '@/lib/use-query-search';
import { LeaveRequestModal, TimesheetModal } from './workspace-modals';

export type WorkspaceSection = 'tasks' | 'timesheets' | 'leaves' | 'payslips' | 'profile';
type WorkspaceTab = WorkspaceSection;
type ModalKind = 'timesheet' | 'leave' | null;

interface MyWorkspaceViewProps {
  section?: WorkspaceSection;
}

interface PayslipRow {
  periodId: string;
  periodKey: string;
  startDate: string;
  endDate: string;
  lockedHours: number;
  lockedLeaves: number;
  hourlyRateUsd: number;
  grossUsd: number;
}

const WORKSPACE_TABS: readonly WorkspaceTab[] = [
  'tasks',
  'timesheets',
  'leaves',
  'payslips',
];

const PAGE_SIZE = 5;

function isWorkspaceTab(value: string | null): value is WorkspaceTab {
  return (
    value === 'tasks' ||
    value === 'timesheets' ||
    value === 'leaves' ||
    value === 'payslips' ||
    value === 'profile'
  );
}

export function MyWorkspaceView({ section }: MyWorkspaceViewProps = {}) {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { role, profile, me, isDevAuth, authLoading, authSessionKey } = useRole();

  const [tab, setTab] = useState<WorkspaceTab>(section ?? 'tasks');
  const activeTab: WorkspaceTab = section ?? tab;
  const isStandaloneSection = section !== undefined || role === 'employee';
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalKind>(null);
  const [timesheetPrefill, setTimesheetPrefill] = useState<{
    projectId?: string;
    note?: string;
  } | null>(null);
  const [editingTimesheet, setEditingTimesheet] = useState<Timesheet | null>(null);
  const [editingLeave, setEditingLeave] = useState<LeaveRequest | null>(null);
  const [selectedPayslipKey, setSelectedPayslipKey] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    profiles,
    projects,
    timesheets: allTimesheets,
    leaveRequests: allLeaves,
    payrollPeriods,
    hasMore,
    loadingMore,
    loadMore,
    createTimesheet,
    updateTimesheet,
    deleteTimesheet,
    createLeaveRequest,
    updateLeaveRequest,
    deleteLeaveRequest,
    submitTimesheet,
    submitLeaveRequest,
  } = useErpStore();

  useEffect(() => {
    const syncFromSearch = (searchStr: string, fallbackToDefault = false) => {
      const params = new URLSearchParams(searchStr);
      if (!section) {
        const nextTab = params.get('tab');
        if (isWorkspaceTab(nextTab)) {
          setTab(nextTab);
          setPage(1);
          setSubmitError(null);
        } else if (fallbackToDefault) {
          setTab('tasks');
          setPage(1);
          setSubmitError(null);
        }
      }
      const q = params.get('q');
      setSearchQuery(q ?? '');
      if (q !== null) {
        setPage(1);
      }
    };

    syncFromSearch(window.location.search);

    const onPopState = () => syncFromSearch(window.location.search, true);
    const onSearchNav = (event: Event) => {
      const detail = (event as CustomEvent<ErpSearchNavDetail>).detail;
      if (!detail?.href) return;
      const url = new URL(detail.href, window.location.origin);
      if (url.pathname === window.location.pathname) {
        syncFromSearch(url.search);
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener(ERP_SEARCH_NAV_EVENT, onSearchNav);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(ERP_SEARCH_NAV_EVENT, onSearchNav);
    };
  }, [section]);

  const liveTasksEnabled =
    !isDevAuth && !authLoading && Boolean(me) && me?.status === 'active';

  const tasksQuery = useQuery({
    queryKey: ['projects-tasks', authSessionKey, '', ''] as const,
    queryFn: () => fetchTasks(undefined, 100),
    enabled: liveTasksEnabled,
    staleTime: 20_000,
  });

  const openAssignedTasksCount = useMemo(() => {
    const source = isDevAuth ? INITIAL_DEV_TASKS : (tasksQuery.data?.data ?? []);
    return source.filter(
      (task) => task.assigneeId === profile.profileId && task.status !== 'done',
    ).length;
  }, [isDevAuth, profile.profileId, tasksQuery.data?.data]);

  const timesheets = useMemo(
    () => allTimesheets.filter((ts) => ts.employeeId === profile.profileId),
    [allTimesheets, profile.profileId],
  );
  const leaves = useMemo(
    () => allLeaves.filter((l) => l.employeeId === profile.profileId),
    [allLeaves, profile.profileId],
  );

  const myProfile = profiles.find((p) => p.id === profile.profileId);
  const employeeDisplayName = myProfile?.fullName ?? me?.fullName ?? profile.name;

  const lockedPeriods = useMemo(
    () =>
      payrollPeriods
        .filter((p) => p.status === 'locked')
        .sort((a, b) => b.periodKey.localeCompare(a.periodKey)),
    [payrollPeriods],
  );
  const latestLocked = lockedPeriods[0];

  const hoursThisWeek = useMemo(() => {
    const nonRejected = timesheets.filter((ts) => ts.status !== 'rejected');
    if (nonRejected.length === 0) return 0;
    const latestWeek = nonRejected.reduce(
      (max, ts) => (ts.weekStart > max ? ts.weekStart : max),
      nonRejected[0].weekStart,
    );
    const total = nonRejected
      .filter((ts) => ts.weekStart === latestWeek)
      .reduce((sum, ts) => sum + ts.hours, 0);
    return Number(total.toFixed(1));
  }, [timesheets]);

  const payslipRows = useMemo<PayslipRow[]>(() => {
    const hourlyRateUsd = myProfile?.hourlyRateUsd ?? me?.hourlyRateUsd ?? 0;
    return lockedPeriods.map((period) => {
      const lockedHours = timesheets
        .filter(
          (ts) =>
            ts.payrollPeriodId === period.id ||
            (ts.status === 'locked' && isTimesheetInPeriod(ts.weekStart, period)),
        )
        .reduce((sum, ts) => sum + ts.hours, 0);
      const lockedLeaves = leaves
        .filter(
          (l) =>
            l.payrollPeriodId === period.id ||
            (l.status === 'locked' && isDateInPeriod(l.startDate, period)),
        )
        .reduce((sum, l) => sum + l.days, 0);
      const roundedHours = Number(lockedHours.toFixed(2));
      const roundedLeaves = Number(lockedLeaves.toFixed(1));
      const grossUsd = Number((roundedHours * hourlyRateUsd).toFixed(2));
      return {
        periodId: period.id,
        periodKey: period.periodKey,
        startDate: period.startDate,
        endDate: period.endDate,
        lockedHours: roundedHours,
        lockedLeaves: roundedLeaves,
        hourlyRateUsd,
        grossUsd,
      };
    });
  }, [leaves, lockedPeriods, me?.hourlyRateUsd, myProfile?.hourlyRateUsd, timesheets]);

  const latestPayslip = payslipRows[0] ?? null;
  const printablePayslip =
    payslipRows.find((row) => row.periodKey === selectedPayslipKey) ?? latestPayslip;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTimesheets = useMemo(() => {
    if (!normalizedQuery) return timesheets;
    return timesheets.filter(
      (ts) =>
        ts.projectCode.toLowerCase().includes(normalizedQuery) ||
        ts.weekStart.toLowerCase().includes(normalizedQuery) ||
        (ts.note ?? '').toLowerCase().includes(normalizedQuery) ||
        ts.status.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, timesheets]);

  const filteredLeaves = useMemo(() => {
    if (!normalizedQuery) return leaves;
    return leaves.filter(
      (l) =>
        l.leaveType.toLowerCase().includes(normalizedQuery) ||
        l.startDate.toLowerCase().includes(normalizedQuery) ||
        l.endDate.toLowerCase().includes(normalizedQuery) ||
        (l.reason ?? '').toLowerCase().includes(normalizedQuery) ||
        l.status.toLowerCase().includes(normalizedQuery),
    );
  }, [leaves, normalizedQuery]);

  const filteredPayslips = useMemo(() => {
    if (!normalizedQuery) return payslipRows;
    return payslipRows.filter(
      (row) =>
        row.periodKey.toLowerCase().includes(normalizedQuery) ||
        row.startDate.toLowerCase().includes(normalizedQuery) ||
        row.endDate.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, payslipRows]);

  const timesheetSlice = paginate(filteredTimesheets, page, PAGE_SIZE);
  const leaveSlice = paginate(filteredLeaves, page, PAGE_SIZE);
  const payslipSlice = paginate(filteredPayslips, page, PAGE_SIZE);

  const activeSlice =
    activeTab === 'timesheets'
      ? timesheetSlice
      : activeTab === 'leaves'
        ? leaveSlice
        : activeTab === 'payslips'
          ? payslipSlice
          : null;
  const activeResource =
    activeTab === 'timesheets'
      ? 'timesheets'
      : activeTab === 'leaves'
        ? 'leaveRequests'
        : null;

  const handleTabChange = (nextTab: WorkspaceTab) => {
    setTab(nextTab);
    setPage(1);
    setSubmitError(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'tasks') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', nextTab);
      }
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const handleLogTimeForTask = (task: ProjectTask) => {
    setEditingTimesheet(null);
    setTimesheetPrefill({ projectId: task.projectId, note: task.title });
    setModal('timesheet');
  };

  const exportPayslipCsv = (row: PayslipRow) => {
    downloadCsv(
      `payslip-${row.periodKey}.csv`,
      [
        'Employee',
        'Period',
        'Start Date',
        'End Date',
        'Locked Hours',
        'Hourly Rate (USD)',
        'Locked Leave Days',
        'Estimated Gross (USD)',
      ],
      [
        [
          employeeDisplayName,
          row.periodKey,
          row.startDate,
          row.endDate,
          row.lockedHours,
          row.hourlyRateUsd,
          row.lockedLeaves,
          row.grossUsd,
        ],
      ],
    );
  };

  const handlePrintPayslip = (periodKey: string) => {
    flushSync(() => {
      setSelectedPayslipKey(periodKey);
    });
    window.print();
  };

  const tabLabel = (key: WorkspaceTab): string => {
    switch (key) {
      case 'tasks':
        return locale === 'vi' ? 'Công việc của tôi' : 'My Tasks';
      case 'timesheets':
        return locale === 'vi' ? 'Chấm công' : 'Timesheets';
      case 'leaves':
        return locale === 'vi' ? 'Nghỉ phép' : 'Leave Requests';
      case 'payslips':
        return locale === 'vi' ? 'Phiếu lương' : 'My Payslips';
      case 'profile':
        return locale === 'vi' ? 'Hồ sơ cá nhân' : 'My Profile';
    }
  };

  const sectionMeta: Record<WorkspaceTab, { title: string; subtitle: string }> = {
    tasks: {
      title: locale === 'vi' ? 'Công việc của tôi' : 'My Tasks',
      subtitle:
        locale === 'vi'
          ? 'Kéo thả task và ghi giờ làm.'
          : 'Track tasks and log hours.',
    },
    timesheets: {
      title: locale === 'vi' ? 'Chấm công' : 'Timesheets',
      subtitle:
        locale === 'vi'
          ? 'Ghi giờ dự án và gửi PM duyệt.'
          : 'Log weekly hours and submit for approval.',
    },
    leaves: {
      title: locale === 'vi' ? 'Nghỉ phép' : 'Leave Requests',
      subtitle:
        locale === 'vi'
          ? 'Gửi đơn nghỉ và theo dõi duyệt HR.'
          : 'Request leave and track HR approval.',
    },
    payslips: {
      title: locale === 'vi' ? 'Phiếu lương' : 'Payslips',
      subtitle:
        locale === 'vi'
          ? 'Xem kỳ lương đã khóa và xuất CSV / PDF.'
          : 'View locked payslips and export CSV / PDF.',
    },
    profile: {
      title: locale === 'vi' ? 'Hồ sơ' : 'Profile',
      subtitle:
        locale === 'vi'
          ? 'Thông tin nhân sự, vai trò và ngày phép.'
          : 'Role, rate, and leave balance.',
    },
  };

  const cardTitle = isStandaloneSection ? sectionMeta[activeTab].title : t.myWorkspacePage.title;
  const cardSubtitle = isStandaloneSection
    ? sectionMeta[activeTab].subtitle
    : t.myWorkspacePage.subtitle;
  const profileEmail = myProfile?.email ?? me?.email ?? '';
  const profilePosition =
    myProfile?.position ?? me?.position ?? (locale === 'vi' ? profile.labelVi : profile.labelEn);
  const profileHourlyRate = myProfile?.hourlyRateUsd ?? me?.hourlyRateUsd ?? 0;
  const profileLeaveBalance = myProfile?.annualLeaveBalance ?? me?.annualLeaveBalance ?? 0;
  const profileStatus = myProfile?.status ?? me?.status ?? 'active';

  return (
    <div className={styles.page}>
      <div
        className={styles.kpiGrid}
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}
      >
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>
            {locale === 'vi' ? 'Việc đang mở' : 'Open Tasks'}
          </p>
          <p className={styles.kpiValue}>{openAssignedTasksCount}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.myWorkspacePage.remainingLeave}</p>
          <p className={styles.kpiValue}>
            {myProfile?.annualLeaveBalance ?? me?.annualLeaveBalance ?? 0}{' '}
            {t.myWorkspacePage.daysUnit}
          </p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.myWorkspacePage.hoursThisWeek}</p>
          <p className={styles.kpiValue}>{hoursThisWeek} h</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
          <p className={styles.kpiLabel}>{t.myWorkspacePage.latestPayslip}</p>
          <p className={styles.kpiValue}>
            {latestLocked
              ? `${latestLocked.periodKey} · ${t.hrPage.locked}`
              : '—'}
          </p>
          {latestPayslip && (
            <div className={styles.toolbar} style={{ marginTop: 8 }}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => exportPayslipCsv(latestPayslip)}
              >
                <Download size={14} aria-hidden />
                CSV
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => handlePrintPayslip(latestPayslip.periodKey)}
              >
                <Printer size={14} aria-hidden />
                PDF
              </button>
            </div>
          )}
        </article>
      </div>

      {printablePayslip && (
        <section className="print-only" style={{ marginBottom: 16 }}>
          <h2>
            {locale === 'vi' ? 'Phiếu lương kỳ' : 'Payslip'} — {printablePayslip.periodKey}
          </h2>
          <p>
            {employeeDisplayName} ({printablePayslip.startDate} → {printablePayslip.endDate})
          </p>
          <p>
            {locale === 'vi' ? 'Giờ chốt:' : 'Locked hours:'} {printablePayslip.lockedHours}h ·{' '}
            {locale === 'vi' ? 'Đơn giá:' : 'Hourly rate:'}{' '}
            {formatMoney(printablePayslip.hourlyRateUsd, true)}/h ·{' '}
            {locale === 'vi' ? 'Nghỉ phép:' : 'Leave days:'} {printablePayslip.lockedLeaves}d ·{' '}
            <strong>
              {locale === 'vi' ? 'Tạm tính:' : 'Estimated gross:'}{' '}
              {formatMoney(printablePayslip.grossUsd, true)}
            </strong>
          </p>
        </section>
      )}

      <section className={styles.card} aria-labelledby="workspace-title">
        <div className={styles.header}>
          <div>
            <h2 id="workspace-title" className={styles.title}>
              {cardTitle}
            </h2>
            <p className={styles.subtitle}>{cardSubtitle}</p>
          </div>
          {activeTab !== 'profile' && (
            <div className={styles.toolbar}>
              <label className={styles.search}>
                <span className="sr-only">{t.common.searchPlaceholder}</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t.common.searchPlaceholder}
                />
                <Search size={15} aria-hidden />
              </label>
              {(!isStandaloneSection || activeTab === 'tasks' || activeTab === 'timesheets') && (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => {
                    setEditingTimesheet(null);
                    setTimesheetPrefill(null);
                    setModal('timesheet');
                  }}
                >
                  <Clock size={15} aria-hidden />
                  {t.myWorkspacePage.logTime}
                </button>
              )}
              {(!isStandaloneSection || activeTab === 'leaves') && (
                <button
                  type="button"
                  className={
                    isStandaloneSection && activeTab === 'leaves'
                      ? styles.primaryBtn
                      : styles.secondaryBtn
                  }
                  onClick={() => setModal('leave')}
                >
                  <CalendarPlus size={15} aria-hidden />
                  {t.myWorkspacePage.requestLeave}
                </button>
              )}
            </div>
          )}
        </div>

        {!isStandaloneSection && (
          <div className={styles.tabs} role="tablist" aria-label={t.myWorkspacePage.title}>
            {WORKSPACE_TABS.map((key) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
                  onClick={() => handleTabChange(key)}
                >
                  {tabLabel(key)}
                </button>
              );
            })}
          </div>
        )}

        {submitError && (
          <p className={styles.formError} role="alert">
            {submitError}
          </p>
        )}

        {activeTab === 'profile' ? (
          <div style={{ display: 'grid', gap: 20 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                flexWrap: 'wrap',
                padding: 18,
                borderRadius: 14,
                background: 'var(--bg-subtle, rgba(99, 102, 241, 0.06))',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 22,
                  fontWeight: 700,
                  color: '#ffffff',
                  background: profile.accent,
                  flexShrink: 0,
                }}
                aria-hidden
              >
                {profile.initial}
              </span>
              <div style={{ flex: '1 1 220px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                    {employeeDisplayName}
                  </h3>
                  <span className={`${styles.badge} ${styles.badgeGreen}`}>
                    {profileStatus === 'active'
                      ? locale === 'vi'
                        ? 'Hoạt động'
                        : 'Active'
                      : profileStatus}
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 13.5, opacity: 0.78 }}>
                  {profilePosition} · {locale === 'vi' ? profile.labelVi : profile.labelEn}
                </p>
              </div>
              <div className={styles.toolbar}>
                <Link href="/my-workspace" className={styles.secondaryBtn}>
                  {t.nav.myTasks}
                </Link>
                <Link href="/my-workspace/payslips" className={styles.primaryBtn}>
                  <Receipt size={15} aria-hidden />
                  {t.nav.myPayslips}
                </Link>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 14,
              }}
            >
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.72, fontSize: 12.5 }}>
                  <Mail size={14} aria-hidden />
                  <span>{locale === 'vi' ? 'Email công ty' : 'Work Email'}</span>
                </div>
                <p className={styles.strong} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                  {profileEmail || '—'}
                </p>
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.72, fontSize: 12.5 }}>
                  <Briefcase size={14} aria-hidden />
                  <span>{locale === 'vi' ? 'Chức danh' : 'Position'}</span>
                </div>
                <p className={styles.strong} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                  {profilePosition}
                </p>
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.72, fontSize: 12.5 }}>
                  <ShieldCheck size={14} aria-hidden />
                  <span>{locale === 'vi' ? 'Vai trò' : 'Role'}</span>
                </div>
                <p className={styles.strong} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                  {locale === 'vi' ? profile.labelVi : profile.labelEn}
                </p>
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.72, fontSize: 12.5 }}>
                  <Clock size={14} aria-hidden />
                  <span>{locale === 'vi' ? 'Đơn giá / giờ' : 'Hourly Rate'}</span>
                </div>
                <p className={`${styles.strong} ${styles.tabular}`} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                  {formatMoney(profileHourlyRate, true)}/h
                </p>
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.72, fontSize: 12.5 }}>
                  <CalendarDays size={14} aria-hidden />
                  <span>{t.myWorkspacePage.remainingLeave}</span>
                </div>
                <p className={`${styles.strong} ${styles.tabular}`} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                  {profileLeaveBalance} {t.myWorkspacePage.daysUnit}
                </p>
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.72, fontSize: 12.5 }}>
                  <Receipt size={14} aria-hidden />
                  <span>{t.myWorkspacePage.latestPayslip}</span>
                </div>
                <p className={`${styles.strong} ${styles.tabular}`} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                  {latestPayslip
                    ? `${latestPayslip.periodKey} · ${formatMoney(latestPayslip.grossUsd, true)}`
                    : '—'}
                </p>
              </div>
            </div>
          </div>
        ) : activeTab === 'tasks' ? (
          <KanbanBoard
            personalMode
            query={searchQuery}
            onLogTimeForTask={handleLogTimeForTask}
          />
        ) : (
          <div className={styles.tableWrap}>
            {activeTab === 'timesheets' ? (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t.projectsPage.week}</th>
                    <th>{t.projectsPage.code}</th>
                    <th className={styles.alignRight}>{t.projectsPage.totalHours}</th>
                    <th>{t.projectsPage.note}</th>
                    <th>{t.common.status}</th>
                    <th className={styles.alignRight}>{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {timesheetSlice.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className={styles.empty}>
                        {t.common.noResults}
                      </td>
                    </tr>
                  ) : (
                    timesheetSlice.items.map((ts) => (
                      <tr key={ts.id}>
                        <td className={`${styles.strong} ${styles.tabular}`}>
                          {ts.weekStart}
                        </td>
                        <td className={styles.tabular}>{ts.projectCode}</td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {ts.hours} h
                        </td>
                        <td>{ts.note ?? '—'}</td>
                        <td>
                          <span className={`${styles.badge} ${approvalStatusTone[ts.status]}`}>
                            {t.approvalStatuses[ts.status]}
                          </span>
                          {ts.status === 'rejected' && ts.rejectionReason && (
                            <div className={styles.reasonNote}>
                              {ts.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className={styles.alignRight}>
                          {ts.status === 'draft' ? (
                            <div className={styles.actionGroup}>
                              <button
                                type="button"
                                disabled={busyId === ts.id}
                                className={`${styles.actionBtn} ${styles.approveBtn}`}
                                onClick={async () => {
                                  setBusyId(ts.id);
                                  try {
                                    const result = await submitTimesheet(ts.id);
                                    if (!result.ok) {
                                      setSubmitError(
                                        result.code === 'PERIOD_LOCKED'
                                          ? t.myWorkspacePage.lockedPeriodError
                                          : (result.message ?? t.myWorkspacePage.invalidInput),
                                      );
                                      return;
                                    }
                                    setSubmitError(null);
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                {t.myWorkspacePage.submit}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === ts.id}
                                className={`${styles.actionBtn} ${styles.rejectBtn}`}
                                aria-label={t.myWorkspacePage.deleteDraft}
                                onClick={async () => {
                                  setBusyId(ts.id);
                                  try {
                                    const result = await deleteTimesheet(ts.id);
                                    if (!result.ok) {
                                      setSubmitError(
                                        result.message ?? t.myWorkspacePage.invalidInput,
                                      );
                                      return;
                                    }
                                    setSubmitError(null);
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                <Trash2 size={13} aria-hidden /> {t.myWorkspacePage.deleteDraft}
                              </button>
                            </div>
                          ) : ts.status === 'rejected' ? (
                            <button
                              type="button"
                              disabled={busyId === ts.id}
                              className={`${styles.actionBtn} ${styles.approveBtn}`}
                              onClick={() => {
                                setSubmitError(null);
                                setEditingTimesheet(ts);
                              }}
                            >
                              <RotateCcw size={13} aria-hidden />{' '}
                              {t.myWorkspacePage.editAndResubmit}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : activeTab === 'leaves' ? (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t.hrPage.leaveType}</th>
                    <th>{t.hrPage.dates}</th>
                    <th className={styles.alignRight}>{t.hrPage.days}</th>
                    <th>{t.myWorkspacePage.reason}</th>
                    <th>{t.common.status}</th>
                    <th className={styles.alignRight}>{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {leaveSlice.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className={styles.empty}>
                        {t.common.noResults}
                      </td>
                    </tr>
                  ) : (
                    leaveSlice.items.map((leave) => (
                      <tr key={leave.id}>
                        <td className={styles.strong}>
                          {t.hrPage.leaveTypes[leave.leaveType]}
                        </td>
                        <td className={styles.tabular}>
                          {leave.startDate} → {leave.endDate}
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {leave.days}
                        </td>
                        <td>{leave.reason ?? '—'}</td>
                        <td>
                          <span className={`${styles.badge} ${approvalStatusTone[leave.status]}`}>
                            {t.approvalStatuses[leave.status]}
                          </span>
                          {leave.status === 'rejected' && leave.rejectionReason && (
                            <div className={styles.reasonNote}>
                              {leave.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className={styles.alignRight}>
                          {leave.status === 'draft' ? (
                            <div className={styles.actionGroup}>
                              <button
                                type="button"
                                disabled={busyId === leave.id}
                                className={`${styles.actionBtn} ${styles.approveBtn}`}
                                onClick={async () => {
                                  setBusyId(leave.id);
                                  try {
                                    const result = await submitLeaveRequest(leave.id);
                                    if (!result.ok) {
                                      setSubmitError(
                                        result.code === 'PERIOD_LOCKED'
                                          ? t.myWorkspacePage.lockedPeriodError
                                          : (result.message ?? t.myWorkspacePage.invalidInput),
                                      );
                                      return;
                                    }
                                    setSubmitError(null);
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                {t.myWorkspacePage.submit}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === leave.id}
                                className={`${styles.actionBtn} ${styles.rejectBtn}`}
                                aria-label={t.myWorkspacePage.deleteDraft}
                                onClick={async () => {
                                  setBusyId(leave.id);
                                  try {
                                    const result = await deleteLeaveRequest(leave.id);
                                    if (!result.ok) {
                                      setSubmitError(
                                        result.message ?? t.myWorkspacePage.invalidInput,
                                      );
                                      return;
                                    }
                                    setSubmitError(null);
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                <Trash2 size={13} aria-hidden /> {t.myWorkspacePage.deleteDraft}
                              </button>
                            </div>
                          ) : leave.status === 'rejected' ? (
                            <button
                              type="button"
                              disabled={busyId === leave.id}
                              className={`${styles.actionBtn} ${styles.approveBtn}`}
                              onClick={() => {
                                setSubmitError(null);
                                setEditingLeave(leave);
                              }}
                            >
                              <RotateCcw size={13} aria-hidden />{' '}
                              {t.myWorkspacePage.editAndResubmit}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t.hrPage.periodKey}</th>
                    <th>{locale === 'vi' ? 'Thời gian' : 'Dates'}</th>
                    <th className={styles.alignRight}>
                      {locale === 'vi' ? 'Giờ chốt' : 'Hours'}
                    </th>
                    <th className={styles.alignRight}>
                      {locale === 'vi' ? 'Ngày phép' : 'Leave'}
                    </th>
                    <th className={styles.alignRight}>
                      {locale === 'vi' ? 'Đơn giá / giờ' : 'Hourly Rate'}
                    </th>
                    <th className={styles.alignRight}>
                      {locale === 'vi' ? 'Tạm tính' : 'Est. Gross'}
                    </th>
                    <th className={styles.alignRight}>{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {payslipSlice.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className={styles.empty}>
                        {locale === 'vi'
                          ? 'Chưa có kỳ lương đã khóa.'
                          : 'No locked payslips yet.'}
                      </td>
                    </tr>
                  ) : (
                    payslipSlice.items.map((row) => (
                      <tr key={row.periodId}>
                        <td className={`${styles.strong} ${styles.tabular}`}>
                          {row.periodKey}
                        </td>
                        <td className={styles.tabular}>
                          {row.startDate} → {row.endDate}
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {row.lockedHours} h
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {row.lockedLeaves} {t.myWorkspacePage.daysUnit}
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {formatMoney(row.hourlyRateUsd, true)}/h
                        </td>
                        <td
                          className={`${styles.alignRight} ${styles.strong} ${styles.tabular}`}
                        >
                          {formatMoney(row.grossUsd, true)}
                        </td>
                        <td className={styles.alignRight}>
                          <div className={styles.actionGroup}>
                            <button
                              type="button"
                              className={styles.secondaryBtn}
                              style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                              onClick={() => exportPayslipCsv(row)}
                              aria-label={`${locale === 'vi' ? 'Tải CSV phiếu lương' : 'Download CSV payslip'} ${row.periodKey}`}
                            >
                              <Download size={13} aria-hidden />
                              CSV
                            </button>
                            <button
                              type="button"
                              className={styles.secondaryBtn}
                              style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                              onClick={() => handlePrintPayslip(row.periodKey)}
                              aria-label={`${locale === 'vi' ? 'In PDF phiếu lương' : 'Print PDF payslip'} ${row.periodKey}`}
                            >
                              <Printer size={13} aria-hidden />
                              PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeSlice &&
          (activeSlice.totalPages > 1 ||
            (activeResource !== null && hasMore[activeResource])) && (
            <Pagination
              page={activeSlice.page}
              totalPages={activeSlice.totalPages}
              onChange={setPage}
              hasMore={activeResource !== null ? hasMore[activeResource] : false}
              loadingMore={activeResource !== null ? loadingMore[activeResource] : false}
              onLoadMore={
                activeResource !== null ? () => void loadMore(activeResource) : undefined
              }
            />
          )}
      </section>

      {modal === 'timesheet' && (
        <TimesheetModal
          employeeId={profile.profileId}
          employeeName={profile.name}
          projects={projects}
          lockedPeriods={lockedPeriods}
          prefill={timesheetPrefill}
          onClose={() => {
            setModal(null);
            setTimesheetPrefill(null);
          }}
          onCreated={async (entry) => {
            const ok = await createTimesheet(entry);
            if (ok) {
              setPage(1);
              setTimesheetPrefill(null);
            }
            return ok;
          }}
        />
      )}

      {modal === 'leave' && (
        <LeaveRequestModal
          employeeId={profile.profileId}
          employeeName={profile.name}
          lockedPeriods={lockedPeriods}
          onClose={() => setModal(null)}
          onCreated={async (entry) => {
            const ok = await createLeaveRequest(entry);
            if (ok) setPage(1);
            return ok;
          }}
        />
      )}

      {editingTimesheet && (
        <TimesheetModal
          employeeId={profile.profileId}
          employeeName={profile.name}
          projects={projects}
          lockedPeriods={lockedPeriods}
          initialEntry={editingTimesheet}
          onClose={() => setEditingTimesheet(null)}
          onUpdated={async (id, input, resubmit) => {
            const patchRes = await updateTimesheet(id, input);
            if (!patchRes.ok) return patchRes;
            if (resubmit) {
              return submitTimesheet(id);
            }
            return patchRes;
          }}
        />
      )}

      {editingLeave && (
        <LeaveRequestModal
          employeeId={profile.profileId}
          employeeName={profile.name}
          lockedPeriods={lockedPeriods}
          initialEntry={editingLeave}
          onClose={() => setEditingLeave(null)}
          onUpdated={async (id, input, resubmit) => {
            const patchRes = await updateLeaveRequest(id, input);
            if (!patchRes.ok) return patchRes;
            if (resubmit) {
              return submitLeaveRequest(id);
            }
            return patchRes;
          }}
        />
      )}
    </div>
  );
}
