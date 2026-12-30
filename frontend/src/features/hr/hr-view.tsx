'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Activity, AlertTriangle, CalendarPlus, Lock, Search, UserMinus } from 'lucide-react';
import {
  createPayrollPeriodSchema,
  type LeaveRequest,
  type PayrollPeriod,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import { Pagination } from '@/components/ui/pagination';
import { approvalStatusTone } from '@/components/ui/status-badge';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import { computeTeamUtilization } from '@/lib/erp-analytics';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { useServerSearch } from '@/lib/use-query-search';
import { fetchUsers } from '@/features/admin/api';
import { useProfilesQuery } from '@/features/admin/queries';
import { useTimesheetsQuery } from '@/features/projects/queries';
import { fetchLeaveRequests } from './api';
import {
  useCreatePayrollPeriodMutation,
  useDecideLeaveRequestMutation,
  useLeaveRequestsQuery,
  useLockPeriodMutation,
  usePayrollPeriodsQuery,
} from './queries';

type HrTab = 'leaves' | 'employees' | 'payroll';

const PAGE_SIZE = 5;

export function HrView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { profile, isDevAuth } = useRole();
  const profilesQuery = useProfilesQuery();
  const timesheetsQuery = useTimesheetsQuery();
  const leavesQuery = useLeaveRequestsQuery();
  const periodsQuery = usePayrollPeriodsQuery();
  const createPayrollPeriod = useCreatePayrollPeriodMutation();
  const decideLeaveRequest = useDecideLeaveRequestMutation();
  const lockPeriod = useLockPeriodMutation();
  const profiles = profilesQuery.data;
  const timesheets = timesheetsQuery.data;
  const leaves = leavesQuery.data;
  const periods = periodsQuery.data;
  const [tab, setTab] = useState<HrTab>('leaves');
  const activeQuery =
    tab === 'leaves' ? leavesQuery : tab === 'employees' ? profilesQuery : periodsQuery;
  const { query, setQuery, serverData: searchedHr } = useServerSearch({
    queryKey: `hr-${tab}`,
    enabled: !isDevAuth && (tab === 'leaves' || tab === 'employees'),
    onTabParam: (nextTab) => {
      if (nextTab === 'leaves' || nextTab === 'employees' || nextTab === 'payroll') {
        setTab(nextTab);
        setPage(1);
      }
    },
    fetcher: async (q) => {
      if (tab === 'leaves') {
        return { kind: 'leaves' as const, data: (await fetchLeaveRequests(undefined, 50, q)).data };
      }
      return { kind: 'employees' as const, data: (await fetchUsers(undefined, 50, q)).data };
    },
  });
  const [page, setPage] = useState(1);

  const [lockingPeriod, setLockingPeriod] = useState<PayrollPeriod | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);
  const [rejectingLeave, setRejectingLeave] = useState<LeaveRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [periodKey, setPeriodKey] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [submittingPeriod, setSubmittingPeriod] = useState(false);

  const pendingLeavesCount = leaves.filter((l) => l.status === 'submitted').length;
  const currentPeriod = useMemo(
    () => [...periods].sort((a, b) => b.periodKey.localeCompare(a.periodKey))[0],
    [periods],
  );

  // shortcut: computes HR utilization from loaded query rows (50/page); show Load More when timesheetsQuery.hasMore is true.
  const hrAnalytics = useMemo(
    () =>
      computeTeamUtilization(profiles, timesheets, leaves, {
        period: currentPeriod ?? null,
        fallbackToAllWhenPeriodEmpty: true,
      }),
    [currentPeriod, leaves, profiles, timesheets],
  );

  const filteredLeaves = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return leaves;
    if (!isDevAuth && searchedHr?.kind === 'leaves') return searchedHr.data;
    return leaves.filter(
      (l) =>
        l.employeeName.toLowerCase().includes(q) ||
        l.leaveType.toLowerCase().includes(q) ||
        l.status.toLowerCase().includes(q),
    );
  }, [isDevAuth, leaves, query, searchedHr]);

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profiles;
    if (!isDevAuth && searchedHr?.kind === 'employees') return searchedHr.data;
    return profiles.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.position ?? '').toLowerCase().includes(q),
    );
  }, [isDevAuth, profiles, query, searchedHr]);

  const leaveSlice = paginate(filteredLeaves, page, PAGE_SIZE);
  const profileSlice = paginate(filteredProfiles, page, PAGE_SIZE);
  const periodSlice = paginate(periods, page, PAGE_SIZE);
  const activeSlice =
    tab === 'leaves'
      ? leaveSlice
      : tab === 'employees'
        ? profileSlice
        : periodSlice;

  const totalPages = activeSlice.totalPages;
  const currentPage = activeSlice.page;
  const paginatedLeaves = leaveSlice.items;
  const paginatedProfiles = profileSlice.items;

  const handleLeaveDecision = async (
    leave: LeaveRequest,
    decision: 'approved' | 'rejected',
    reason?: string,
  ) => {
    setErrorMsg(null);
    setBusyId(leave.id);
    try {
      const result = await decideLeaveRequest(leave.id, decision, profile.profileId, reason);
      if (!result.ok) {
        if (result.code === 'PERIOD_LOCKED') {
          setErrorMsg(t.hrPage.periodLockedError);
        } else if (result.code === 'INSUFFICIENT_LEAVE') {
          setErrorMsg(t.hrPage.insufficientLeave);
        } else if (result.message) {
          setErrorMsg(result.message);
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: FormEvent) => {
    e.preventDefault();
    const target = rejectingLeave;
    const reason = rejectReason.trim();
    if (!target || !reason) return;
    setRejectingLeave(null);
    setRejectReason('');
    await handleLeaveDecision(target, 'rejected', reason);
  };

  const handleConfirmLock = async () => {
    if (!lockingPeriod || lockingPeriod.status === 'locked') return;
    setLockError(null);
    setBusyId(lockingPeriod.id);
    try {
      const result = await lockPeriod(lockingPeriod.id, profile.profileId);
      if (!result.ok) {
        setLockError(
          result.message ??
            (locale === 'vi'
              ? 'Không thể khóa kỳ. Xử lý các đơn chờ duyệt trước.'
              : 'Cannot lock period. Resolve pending items first.'),
        );
        return;
      }
      setLockingPeriod(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePeriod = async (e: FormEvent) => {
    e.preventDefault();
    setPeriodError(null);
    const parsed = createPayrollPeriodSchema.safeParse({
      periodKey: periodKey.trim(),
      startDate: periodStart,
      endDate: periodEnd,
    });

    if (!parsed.success) {
      setPeriodError(parsed.error.issues[0]?.message ?? 'Invalid payroll period');
      return;
    }
    if (periods.some((p) => p.periodKey === parsed.data.periodKey)) {
      setPeriodError(locale === 'vi' ? 'Kỳ lương đã tồn tại' : 'Payroll period already exists');
      return;
    }
    if (
      periods.some(
        (p) => p.startDate <= parsed.data.endDate && p.endDate >= parsed.data.startDate,
      )
    ) {
      setPeriodError(
        locale === 'vi' ? 'Trùng thời gian với kỳ khác' : 'Overlaps an existing period',
      );
      return;
    }

    setSubmittingPeriod(true);
    try {
      const ok = await createPayrollPeriod({
        id: crypto.randomUUID(),
        periodKey: parsed.data.periodKey,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        status: 'open',
        lockedBy: null,
        lockedAt: null,
      });
      if (!ok) {
        setPeriodError(
          locale === 'vi' ? 'Không thể tạo kỳ lương.' : 'Failed to create payroll period.',
        );
        return;
      }
      setPeriodKey('');
      setPeriodStart('');
      setPeriodEnd('');
      setPeriodModalOpen(false);
    } finally {
      setSubmittingPeriod(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.kpiGrid}>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.hrPage.totalEmployees}</p>
          <p className={styles.kpiValue}>{profiles.length}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.hrPage.pendingLeaves}</p>
          <p className={styles.kpiValue}>{pendingLeavesCount}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
          <p className={styles.kpiLabel}>{t.hrPage.payrollPeriod}</p>
          <p className={styles.kpiValue}>
            {currentPeriod
              ? `${currentPeriod.periodKey} · ${
                  currentPeriod.status === 'locked' ? t.hrPage.locked : t.hrPage.open
                }`
              : '—'}
          </p>
        </article>
      </div>

      <section className={styles.card} aria-labelledby="hr-title">
        <div className={styles.header}>
          <div>
            <h2 id="hr-title" className={styles.title}>
              {t.hrPage.title}
            </h2>
            <p className={styles.subtitle}>{t.hrPage.subtitle}</p>
          </div>
          {tab !== 'payroll' ? (
            <label className={styles.search}>
              <span className="sr-only">{t.common.searchPlaceholder}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t.common.searchPlaceholder}
              />
              <Search size={15} aria-hidden />
            </label>
          ) : (
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => {
                setPeriodError(null);
                setPeriodModalOpen(true);
              }}
            >
              <CalendarPlus size={15} aria-hidden />
              {locale === 'vi' ? 'Tạo kỳ lương' : 'New Period'}
            </button>
          )}
        </div>

        <div className={styles.tabs} role="tablist">
          {(['leaves', 'employees', 'payroll'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`${styles.tab} ${tab === key ? styles.tabActive : ''}`}
              onClick={() => {
                setTab(key);
                setPage(1);
                setErrorMsg(null);
              }}
            >
              {key === 'leaves'
                ? t.hrPage.tabLeaves
                : key === 'employees'
                  ? t.hrPage.tabDirectory
                  : t.hrPage.tabPayroll}
            </button>
          ))}
        </div>

        {errorMsg && (
          <p className={styles.formError} role="alert">
            {errorMsg}
          </p>
        )}

        {tab === 'employees' && timesheetsQuery.hasMore && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 12,
              flexWrap: 'wrap',
            }}
          >
            <p className={styles.metaSubtext} style={{ margin: 0 }}>
              {locale === 'vi'
                ? `Hiệu suất đang tính trên ${timesheets.length} dòng timesheet đã tải.`
                : `Utilization calculated from ${timesheets.length} loaded timesheets.`}
            </p>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={timesheetsQuery.loadingMore}
              onClick={() => void timesheetsQuery.loadMore()}
            >
              {timesheetsQuery.loadingMore
                ? locale === 'vi'
                  ? 'Đang tải...'
                  : 'Loading...'
                : locale === 'vi'
                  ? 'Tải thêm timesheet'
                  : 'Load more timesheets'}
            </button>
          </div>
        )}

        {tab === 'employees' && (
          <div
            aria-label={locale === 'vi' ? 'Hiệu suất đội ngũ' : 'Team Utilization'}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--surface-raised)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
                  {locale === 'vi' ? 'Hiệu suất TB' : 'Avg Utilization'}
                </p>
                <p
                  className={styles.tabular}
                  style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 700, color: 'var(--text)' }}
                >
                  {hrAnalytics.avgUtilizationPct}%
                </p>
                <p className={styles.metaSubtext} style={{ margin: '2px 0 0' }}>
                  {locale === 'vi'
                    ? `${hrAnalytics.withLogsCount}/${hrAnalytics.activeCount} có log · 40h/tuần`
                    : `${hrAnalytics.withLogsCount}/${hrAnalytics.activeCount} logged · 40h/wk`}
                </p>
              </div>
              <Activity size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} aria-hidden />
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--surface-raised)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
                  {locale === 'vi' ? 'Chưa phân bổ' : 'Bench'}
                </p>
                <p
                  className={styles.tabular}
                  style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 700, color: 'var(--text)' }}
                >
                  {hrAnalytics.benchCount}
                </p>
                <p className={styles.metaSubtext} style={{ margin: '2px 0 0' }}>
                  {locale === 'vi'
                    ? `0h (${currentPeriod?.periodKey ?? 'kỳ này'})`
                    : `0h (${currentPeriod?.periodKey ?? 'current'})`}
                </p>
              </div>
              <UserMinus
                size={18}
                style={{
                  color: hrAnalytics.benchCount > 0 ? 'var(--btn-lock-bg)' : 'var(--text-muted)',
                  flexShrink: 0,
                }}
                aria-hidden
              />
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                border:
                  hrAnalytics.burnoutCount > 0
                    ? '1px solid var(--error-border)'
                    : '1px solid var(--border)',
                background:
                  hrAnalytics.burnoutCount > 0 ? 'var(--error-bg)' : 'var(--surface-raised)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <p
                  style={{
                    margin: 0,
                    fontSize: 12,
                    color: hrAnalytics.burnoutCount > 0 ? 'var(--error-text)' : 'var(--text-muted)',
                    fontWeight: 500,
                  }}
                >
                  {locale === 'vi' ? 'Quá tải' : 'Overloaded'}
                </p>
                <p
                  className={styles.tabular}
                  style={{
                    margin: '4px 0 0',
                    fontSize: 20,
                    fontWeight: 700,
                    color: hrAnalytics.burnoutCount > 0 ? 'var(--metric-red)' : 'var(--metric-green)',
                  }}
                >
                  {hrAnalytics.burnoutCount}
                </p>
                <p className={styles.metaSubtext} style={{ margin: '2px 0 0' }}>
                  {locale === 'vi' ? '> 45h / tuần' : '> 45h / week'}
                </p>
              </div>
              <AlertTriangle
                size={18}
                style={{
                  color: hrAnalytics.burnoutCount > 0 ? 'var(--metric-red)' : 'var(--metric-green)',
                  flexShrink: 0,
                }}
                aria-hidden
              />
            </div>
          </div>
        )}

        <div className={styles.tableWrap}>
          {tab === 'leaves' && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t.hrPage.employee}</th>
                  <th>{t.hrPage.leaveType}</th>
                  <th>{t.hrPage.dates}</th>
                  <th className={styles.alignRight}>{t.hrPage.days}</th>
                  <th>{t.common.status}</th>
                  <th className={styles.alignRight}>{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedLeaves.map((leave) => (
                    <tr key={leave.id}>
                      <td className={styles.strong}>{leave.employeeName}</td>
                      <td>{t.hrPage.leaveTypes[leave.leaveType]}</td>
                      <td className={styles.tabular}>
                        {leave.startDate} → {leave.endDate}
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {leave.days}
                      </td>
                      <td>
                        <span className={`${styles.badge} ${approvalStatusTone[leave.status]}`}>
                          {t.approvalStatuses[leave.status]}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {leave.status === 'submitted' ? (
                          <div className={styles.actionGroup}>
                            <button
                              type="button"
                              disabled={busyId === leave.id}
                              className={`${styles.actionBtn} ${styles.approveBtn}`}
                              onClick={() => void handleLeaveDecision(leave, 'approved')}
                            >
                              {t.hrPage.approve}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === leave.id}
                              className={`${styles.actionBtn} ${styles.rejectBtn}`}
                              onClick={() => {
                                setRejectReason('');
                                setRejectingLeave(leave);
                              }}
                            >
                              {t.hrPage.reject}
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'employees' && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t.hrPage.employee}</th>
                  <th>{t.adminPage.email}</th>
                  <th>{t.hrPage.position}</th>
                  <th>{t.hrPage.contract}</th>
                  <th>{locale === 'vi' ? 'Hiệu suất' : 'Utilization'}</th>
                  <th className={styles.alignRight}>{t.hrPage.leaveBalance}</th>
                  <th className={styles.alignRight}>{t.hrPage.hourlyRate}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedProfiles.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedProfiles.map((p) => {
                    const stats = hrAnalytics.byEmployeeId.get(p.id);
                    let utilTone = styles.badgeMuted;
                    let utilText = '—';
                    if (p.status === 'active' && stats) {
                      if (stats.hasBurnout) {
                        utilTone = styles.badgeRed;
                        const prefix =
                          stats.utilPercent > 0 ? `${stats.utilPercent}%` : '>45h';
                        utilText = `${prefix} · ${
                          locale === 'vi' ? 'Quá tải' : 'Burnout'
                        }`;
                      } else if (stats.isBench) {
                        utilTone =
                          stats.approvedLeaveDays > 0 ? styles.badgeBlue : styles.badgeAmber;
                        utilText =
                          stats.approvedLeaveDays > 0
                            ? `0% · ${locale === 'vi' ? 'Nghỉ phép' : 'Leave'}`
                            : `0% · ${locale === 'vi' ? 'Bench' : 'Bench'}`;
                      } else if (stats.utilPercent >= 80) {
                        utilTone = styles.badgeGreen;
                        utilText = `${stats.utilPercent}%`;
                      } else {
                        utilTone = styles.badgeIndigo;
                        utilText = `${stats.utilPercent}%`;
                      }
                    }
                    return (
                      <tr key={p.id}>
                        <td className={styles.strong}>{p.fullName}</td>
                        <td>{p.email}</td>
                        <td>{p.position ?? '—'}</td>
                        <td>{t.hrPage.contracts[p.contractType]}</td>
                        <td className={styles.tabular}>
                          <span className={`${styles.badge} ${utilTone}`}>{utilText}</span>
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {p.annualLeaveBalance}
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {formatMoney(p.hourlyRateUsd, true)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {tab === 'payroll' && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t.hrPage.periodKey}</th>
                  <th>{t.hrPage.dates}</th>
                  <th>{t.common.status}</th>
                  <th className={styles.alignRight}>{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {periodSlice.items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  periodSlice.items.map((period) => (
                    <tr key={period.id}>
                      <td className={`${styles.strong} ${styles.tabular}`}>
                        {period.periodKey}
                      </td>
                      <td className={styles.tabular}>
                        {period.startDate} → {period.endDate}
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            period.status === 'locked' ? styles.badgeBlue : styles.badgeGreen
                          }`}
                        >
                          {period.status === 'locked' ? t.hrPage.locked : t.hrPage.open}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {period.status === 'open' ? (
                          <button
                            type="button"
                            className={styles.lockBtn}
                            onClick={() => {
                              setLockError(null);
                              setLockingPeriod(period);
                            }}
                          >
                            <Lock size={13} aria-hidden />
                            {t.hrPage.lockPeriod}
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
          )}
        </div>

        {(totalPages > 1 || activeQuery.hasMore) && (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            onChange={setPage}
            hasMore={activeQuery.hasMore}
            loadingMore={activeQuery.loadingMore}
            onLoadMore={() => void activeQuery.loadMore()}
          />
        )}
      </section>

      <Modal
        open={Boolean(lockingPeriod)}
        onClose={() => {
          setLockError(null);
          setLockingPeriod(null);
        }}
        ariaLabel={t.hrPage.lockModalTitle}
      >
        {lockingPeriod && (
          <div className={styles.modal}>
            <h3 className={styles.modalTitle}>
              {t.hrPage.lockModalTitle} ({lockingPeriod.periodKey})
            </h3>
            <p className={styles.modalText}>{t.hrPage.lockModalBody}</p>
            {lockError && (
              <p className={styles.formError} role="alert">
                {lockError}
              </p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => {
                  setLockError(null);
                  setLockingPeriod(null);
                }}
              >
                {t.dashboard.cancel}
              </button>
              <button
                type="button"
                className={styles.lockBtn}
                disabled={busyId === lockingPeriod.id}
                onClick={() => void handleConfirmLock()}
              >
                <Lock size={13} aria-hidden />
                {t.hrPage.confirmLock}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={periodModalOpen}
        onClose={() => setPeriodModalOpen(false)}
        ariaLabel={locale === 'vi' ? 'Tạo kỳ lương' : 'New Payroll Period'}
      >
        <form className={styles.modal} onSubmit={(e) => void handleCreatePeriod(e)}>
          <h3 className={styles.modalTitle}>
            {locale === 'vi' ? 'Tạo kỳ lương' : 'New Payroll Period'}
          </h3>
          <div className={styles.formGrid}>
            <label className={`${styles.formField} ${styles.formFieldFull}`}>
              <span className={styles.formLabel}>{t.hrPage.periodKey} (YYYY-MM)</span>
              <input
                type="text"
                className={styles.formInput}
                value={periodKey}
                onChange={(e) => setPeriodKey(e.target.value)}
                placeholder="2027-01"
                required
              />
            </label>
            <label className={styles.formField}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Ngày bắt đầu' : 'Start Date'}
              </span>
              <input
                type="date"
                className={styles.formInput}
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                required
              />
            </label>
            <label className={styles.formField}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Ngày kết thúc' : 'End Date'}
              </span>
              <input
                type="date"
                className={styles.formInput}
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                required
              />
            </label>
          </div>
          {periodError && (
            <p className={styles.formError} role="alert">
              {periodError}
            </p>
          )}
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setPeriodModalOpen(false)}
            >
              {t.dashboard.cancel}
            </button>
            <button type="submit" className={styles.primaryBtn} disabled={submittingPeriod}>
              {locale === 'vi' ? 'Tạo kỳ' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(rejectingLeave)}
        onClose={() => setRejectingLeave(null)}
        ariaLabel={t.hrPage.reject}
      >
        {rejectingLeave && (
          <form className={styles.modal} onSubmit={(e) => void handleConfirmReject(e)}>
            <h3 className={styles.modalTitle}>
              {t.hrPage.reject} — {rejectingLeave.employeeName}
            </h3>
            <label className={`${styles.formField} ${styles.formFieldFull}`}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Lý do từ chối' : 'Rejection Reason'}
              </span>
              <input
                type="text"
                className={styles.formInput}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={locale === 'vi' ? 'Nhập lý do...' : 'Enter reason...'}
                maxLength={500}
                required
              />
            </label>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setRejectingLeave(null)}
              >
                {t.dashboard.cancel}
              </button>
              <button
                type="submit"
                className={`${styles.actionBtn} ${styles.rejectBtn}`}
                style={{ height: 36, padding: '0 14px', fontSize: 13 }}
              >
                {t.hrPage.reject}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
