'use client';

import { useMemo, useState } from 'react';
import { CalendarPlus, Clock, Download, Printer, RotateCcw, Trash2 } from 'lucide-react';
import type { LeaveRequest, Timesheet } from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import { approvalStatusTone } from '@/components/ui/status-badge';
import styles from '@/components/ui/data-page.module.css';
import { downloadCsv } from '@/lib/csv';
import { useCurrency } from '@/lib/currency-context';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { LeaveRequestModal, TimesheetModal } from './workspace-modals';

type WorkspaceTab = 'timesheets' | 'leaves';
type ModalKind = 'timesheet' | 'leave' | null;

const PAGE_SIZE = 5;

export function MyWorkspaceView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { profile, me } = useRole();
  const [tab, setTab] = useState<WorkspaceTab>('timesheets');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalKind>(null);
  const [editingTimesheet, setEditingTimesheet] = useState<Timesheet | null>(null);
  const [editingLeave, setEditingLeave] = useState<LeaveRequest | null>(null);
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
  const activeResource = tab === 'timesheets' ? 'timesheets' : 'leaveRequests';

  const timesheets = allTimesheets.filter((ts) => ts.employeeId === profile.profileId);
  const leaves = allLeaves.filter((l) => l.employeeId === profile.profileId);

  const myProfile = profiles.find((p) => p.id === profile.profileId);
  const lockedPeriods = useMemo(
    () =>
      payrollPeriods
        .filter((p) => p.status === 'locked')
        .sort((a, b) => b.periodKey.localeCompare(a.periodKey)),
    [payrollPeriods],
  );
  const latestLocked = lockedPeriods[0];
  const hoursThisWeek = timesheets[0]?.hours ?? 0;

  const latestPayslip = useMemo(() => {
    if (!latestLocked) return null;
    const lockedHours = timesheets
      .filter((ts) => ts.payrollPeriodId === latestLocked.id || (ts.status === 'locked' && ts.weekStart >= latestLocked.startDate && ts.weekStart <= latestLocked.endDate))
      .reduce((sum, ts) => sum + ts.hours, 0);
    const lockedLeaves = leaves
      .filter((l) => l.payrollPeriodId === latestLocked.id || (l.status === 'locked' && l.startDate >= latestLocked.startDate && l.startDate <= latestLocked.endDate))
      .reduce((sum, l) => sum + l.days, 0);
    const hourlyRateUsd = myProfile?.hourlyRateUsd ?? me?.hourlyRateUsd ?? 0;
    const grossUsd = Number((lockedHours * hourlyRateUsd).toFixed(2));
    return {
      periodKey: latestLocked.periodKey,
      startDate: latestLocked.startDate,
      endDate: latestLocked.endDate,
      lockedHours: Number(lockedHours.toFixed(2)),
      lockedLeaves: Number(lockedLeaves.toFixed(1)),
      hourlyRateUsd,
      grossUsd,
    };
  }, [latestLocked, leaves, me?.hourlyRateUsd, myProfile?.hourlyRateUsd, timesheets]);

  const timesheetSlice = paginate(timesheets, page, PAGE_SIZE);
  const leaveSlice = paginate(leaves, page, PAGE_SIZE);
  const activeSlice = tab === 'timesheets' ? timesheetSlice : leaveSlice;

  return (
    <div className={styles.page}>
      <div className={styles.kpiGrid}>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.myWorkspacePage.remainingLeave}</p>
          <p className={styles.kpiValue}>
            {myProfile?.annualLeaveBalance ?? me?.annualLeaveBalance ?? 0} {t.myWorkspacePage.daysUnit}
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
                onClick={() =>
                  downloadCsv(
                    `payslip-${latestPayslip.periodKey}.csv`,
                    ['Employee', 'Period', 'Locked Hours', 'Hourly Rate (USD)', 'Locked Leave Days', 'Estimated Gross (USD)'],
                    [[
                      myProfile?.fullName ?? me?.fullName ?? profile.name,
                      latestPayslip.periodKey,
                      latestPayslip.lockedHours,
                      latestPayslip.hourlyRateUsd,
                      latestPayslip.lockedLeaves,
                      latestPayslip.grossUsd,
                    ]],
                  )
                }
              >
                <Download size={14} aria-hidden />
                CSV
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => window.print()}
              >
                <Printer size={14} aria-hidden />
                PDF
              </button>
            </div>
          )}
        </article>
      </div>

      {latestPayslip && (
        <section className="print-only" style={{ marginBottom: 16 }}>
          <h2>
            {locale === 'vi' ? 'Phiếu lương kỳ' : 'Payslip'} — {latestPayslip.periodKey}
          </h2>
          <p>
            {myProfile?.fullName ?? me?.fullName ?? profile.name} ({latestPayslip.startDate} → {latestPayslip.endDate})
          </p>
          <p>
            {locale === 'vi' ? 'Giờ chốt:' : 'Locked hours:'} {latestPayslip.lockedHours}h ·{' '}
            {locale === 'vi' ? 'Đơn giá:' : 'Hourly rate:'} {formatMoney(latestPayslip.hourlyRateUsd, true)}/h ·{' '}
            {locale === 'vi' ? 'Nghỉ phép:' : 'Leave days:'} {latestPayslip.lockedLeaves}d ·{' '}
            <strong>
              {locale === 'vi' ? 'Tạm tính:' : 'Estimated gross:'} {formatMoney(latestPayslip.grossUsd, true)}
            </strong>
          </p>
        </section>
      )}

      <section className={styles.card} aria-labelledby="workspace-title">
        <div className={styles.header}>
          <div>
            <h2 id="workspace-title" className={styles.title}>
              {t.myWorkspacePage.title}
            </h2>
            <p className={styles.subtitle}>{t.myWorkspacePage.subtitle}</p>
          </div>
          <div className={styles.toolbar}>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => setModal('timesheet')}
            >
              <Clock size={15} aria-hidden />
              {t.myWorkspacePage.logTime}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setModal('leave')}
            >
              <CalendarPlus size={15} aria-hidden />
              {t.myWorkspacePage.requestLeave}
            </button>
          </div>
        </div>

        <div className={styles.tabs} role="tablist">
          {(['timesheets', 'leaves'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`${styles.tab} ${tab === key ? styles.tabActive : ''}`}
              onClick={() => {
                setTab(key);
                setPage(1);
                setSubmitError(null);
              }}
            >
              {key === 'timesheets'
                ? t.myWorkspacePage.tabTimesheets
                : t.myWorkspacePage.tabLeaves}
            </button>
          ))}
        </div>

        {submitError && (
          <p className={styles.formError} role="alert">
            {submitError}
          </p>
        )}

        <div className={styles.tableWrap}>
          {tab === 'timesheets' ? (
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
          ) : (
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
          )}
        </div>

        {(activeSlice.totalPages > 1 || hasMore[activeResource]) && (
          <Pagination
            page={activeSlice.page}
            totalPages={activeSlice.totalPages}
            onChange={setPage}
            hasMore={hasMore[activeResource]}
            loadingMore={loadingMore[activeResource]}
            onLoadMore={() => void loadMore(activeResource)}
          />
        )}
      </section>

      {modal === 'timesheet' && (
        <TimesheetModal
          employeeId={profile.profileId}
          employeeName={profile.name}
          projects={projects}
          lockedPeriods={lockedPeriods}
          onClose={() => setModal(null)}
          onCreated={async (entry) => {
            const ok = await createTimesheet(entry);
            if (ok) setPage(1);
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
