'use client';

import { useState } from 'react';
import { CalendarPlus, Clock } from 'lucide-react';
import { Pagination } from '@/components/ui/pagination';
import { approvalStatusTone } from '@/components/ui/status-badge';
import styles from '@/components/ui/data-page.module.css';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { LeaveRequestModal, TimesheetModal } from './workspace-modals';

type WorkspaceTab = 'timesheets' | 'leaves';
type ModalKind = 'timesheet' | 'leave' | null;

const PAGE_SIZE = 5;

export function MyWorkspaceView() {
  const { t } = useLanguage();
  const { profile, me } = useRole();
  const [tab, setTab] = useState<WorkspaceTab>('timesheets');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalKind>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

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
    createLeaveRequest,
    submitTimesheet,
    submitLeaveRequest,
  } = useErpStore();
  const activeResource = tab === 'timesheets' ? 'timesheets' : 'leaveRequests';

  const timesheets = allTimesheets.filter((ts) => ts.employeeId === profile.profileId);
  const leaves = allLeaves.filter((l) => l.employeeId === profile.profileId);

  const myProfile = profiles.find((p) => p.id === profile.profileId);
  const lockedPeriods = payrollPeriods.filter((p) => p.status === 'locked');
  const latestLocked = lockedPeriods[0];
  const hoursThisWeek = timesheets[0]?.hours ?? 0;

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
        </article>
      </div>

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
                          <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4, maxWidth: 240 }}>
                            {ts.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className={styles.alignRight}>
                        {ts.status === 'draft' ? (
                          <button
                            type="button"
                            disabled={submittingId === ts.id}
                            className={`${styles.actionBtn} ${styles.approveBtn}`}
                            onClick={async () => {
                              setSubmittingId(ts.id);
                              try {
                                const result = await submitTimesheet(ts.id);
                                if (!result.ok && result.code === 'PERIOD_LOCKED') {
                                  setSubmitError(t.myWorkspacePage.lockedPeriodError);
                                  return;
                                }
                                setSubmitError(null);
                              } finally {
                                setSubmittingId(null);
                              }
                            }}
                          >
                            {t.myWorkspacePage.submit}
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
                          <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4, maxWidth: 240 }}>
                            {leave.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className={styles.alignRight}>
                        {leave.status === 'draft' ? (
                          <button
                            type="button"
                            disabled={submittingId === leave.id}
                            className={`${styles.actionBtn} ${styles.approveBtn}`}
                            onClick={async () => {
                              setSubmittingId(leave.id);
                              try {
                                const result = await submitLeaveRequest(leave.id);
                                if (!result.ok && result.code === 'PERIOD_LOCKED') {
                                  setSubmitError(t.myWorkspacePage.lockedPeriodError);
                                  return;
                                }
                                setSubmitError(null);
                              } finally {
                                setSubmittingId(null);
                              }
                            }}
                          >
                            {t.myWorkspacePage.submit}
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
    </div>
  );
}
