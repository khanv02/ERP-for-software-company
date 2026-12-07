'use client';

import { useMemo, useState } from 'react';
import { Lock, Search } from 'lucide-react';
import {
  isDateInPeriod,
  type ApprovalStatus,
  type LeaveRequest,
  type PayrollPeriod,
  type Profile,
} from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { formatCurrencyAmount } from '@/features/dashboard/mock-data';
import { useLanguage } from '@/lib/i18n';
import {
  INITIAL_LEAVE_REQUESTS,
  INITIAL_PAYROLL_PERIODS,
  INITIAL_PROFILES,
} from './mock-data';

type HrTab = 'leaves' | 'employees' | 'payroll';

const PAGE_SIZE = 5;

const statusTone: Record<ApprovalStatus, string> = {
  draft: styles.badgeMuted,
  submitted: styles.badgeAmber,
  approved: styles.badgeGreen,
  rejected: styles.badgeRed,
  locked: styles.badgeBlue,
};

export function HrView() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<HrTab>('leaves');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [profiles, setProfiles] = useState<Profile[]>(INITIAL_PROFILES);
  const [leaves, setLeaves] = useState<LeaveRequest[]>(INITIAL_LEAVE_REQUESTS);
  const [periods, setPeriods] = useState<PayrollPeriod[]>(INITIAL_PAYROLL_PERIODS);
  const [lockingPeriod, setLockingPeriod] = useState<PayrollPeriod | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pendingLeavesCount = leaves.filter((l) => l.status === 'submitted').length;
  const currentPeriod = periods[0];

  const filteredLeaves = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return leaves;
    return leaves.filter(
      (l) =>
        l.employeeName.toLowerCase().includes(q) ||
        l.leaveType.toLowerCase().includes(q) ||
        l.status.toLowerCase().includes(q),
    );
  }, [leaves, query]);

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.position ?? '').toLowerCase().includes(q),
    );
  }, [profiles, query]);

  const activeTotal =
    tab === 'leaves'
      ? filteredLeaves.length
      : tab === 'employees'
        ? filteredProfiles.length
        : periods.length;

  const totalPages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const paginatedLeaves = filteredLeaves.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const paginatedProfiles = filteredProfiles.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const handleLeaveDecision = (leave: LeaveRequest, decision: 'approved' | 'rejected') => {
    setErrorMsg(null);
    if (leave.status !== 'submitted') return;

    // Enforce V13: annual leave approval checks & decrements annualLeaveBalance
    if (decision === 'approved' && leave.leaveType === 'annual') {
      const owner = profiles.find((p) => p.id === leave.employeeId);
      if (!owner || owner.annualLeaveBalance < leave.days) {
        setErrorMsg(t.hrPage.insufficientLeave);
        return;
      }
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === leave.employeeId
            ? { ...p, annualLeaveBalance: Number((p.annualLeaveBalance - leave.days).toFixed(1)) }
            : p,
        ),
      );
    }

    setLeaves((prev) =>
      prev.map((item) => (item.id === leave.id ? { ...item, status: decision } : item)),
    );
  };

  const handleConfirmLock = () => {
    if (!lockingPeriod || lockingPeriod.status === 'locked') return;
    const nowIso = new Date().toISOString();

    // Mirror V5: locking period atomically locks approved leave requests whose startDate is in period
    setPeriods((prev) =>
      prev.map((p) =>
        p.id === lockingPeriod.id ? { ...p, status: 'locked', lockedAt: nowIso } : p,
      ),
    );
    setLeaves((prev) =>
      prev.map((l) =>
        l.status === 'approved' && isDateInPeriod(l.startDate, lockingPeriod)
          ? { ...l, status: 'locked', payrollPeriodId: lockingPeriod.id }
          : l,
      ),
    );
    setLockingPeriod(null);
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
          {tab !== 'payroll' && (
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
                        <span className={`${styles.badge} ${statusTone[leave.status]}`}>
                          {t.approvalStatuses[leave.status]}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {leave.status === 'submitted' ? (
                          <div className={styles.actionGroup}>
                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.approveBtn}`}
                              onClick={() => handleLeaveDecision(leave, 'approved')}
                            >
                              {t.hrPage.approve}
                            </button>
                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.rejectBtn}`}
                              onClick={() => handleLeaveDecision(leave, 'rejected')}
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
                  <th className={styles.alignRight}>{t.hrPage.leaveBalance}</th>
                  <th className={styles.alignRight}>{t.hrPage.hourlyRate}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedProfiles.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedProfiles.map((p) => (
                    <tr key={p.id}>
                      <td className={styles.strong}>{p.fullName}</td>
                      <td>{p.email}</td>
                      <td>{p.position ?? '—'}</td>
                      <td>{t.hrPage.contracts[p.contractType]}</td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {p.annualLeaveBalance}
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {formatCurrencyAmount(p.hourlyRateUsd, 'USD', true)}
                      </td>
                    </tr>
                  ))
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
                {periods.map((period) => (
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
                          onClick={() => setLockingPeriod(period)}
                        >
                          <Lock size={13} aria-hidden />
                          {t.hrPage.lockPeriod}
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} />
        )}
      </section>

      {lockingPeriod && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <h3 className={styles.modalTitle}>
              {t.hrPage.lockModalTitle} ({lockingPeriod.periodKey})
            </h3>
            <p className={styles.modalText}>{t.hrPage.lockModalBody}</p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setLockingPeriod(null)}
              >
                {t.dashboard.cancel}
              </button>
              <button type="button" className={styles.lockBtn} onClick={handleConfirmLock}>
                <Lock size={13} aria-hidden />
                {t.hrPage.confirmLock}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
