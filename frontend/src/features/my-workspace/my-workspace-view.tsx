'use client';

import { useState, type FormEvent } from 'react';
import { CalendarPlus, Clock } from 'lucide-react';
import {
  createLeaveRequestSchema,
  createTimesheetSchema,
  isDateInPeriod,
  type ApprovalStatus,
  type LeaveRequest,
  type Timesheet,
} from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import {
  INITIAL_LEAVE_REQUESTS,
  INITIAL_PAYROLL_PERIODS,
  INITIAL_PROFILES,
} from '@/features/hr/mock-data';
import { INITIAL_PROJECTS, INITIAL_TIMESHEETS } from '@/features/projects/mock-data';
import { useLanguage } from '@/lib/i18n';

type WorkspaceTab = 'timesheets' | 'leaves';
type ModalKind = 'timesheet' | 'leave' | null;

const PAGE_SIZE = 5;
const CURRENT_EMPLOYEE_ID = '11111111-1111-4111-8111-111111111105';
const CURRENT_EMPLOYEE_NAME = 'Nam Vu';

const statusTone: Record<ApprovalStatus, string> = {
  draft: styles.badgeMuted,
  submitted: styles.badgeAmber,
  approved: styles.badgeGreen,
  rejected: styles.badgeRed,
  locked: styles.badgeBlue,
};

export function MyWorkspaceView() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<WorkspaceTab>('timesheets');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalKind>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [timesheets, setTimesheets] = useState<Timesheet[]>(() =>
    INITIAL_TIMESHEETS.filter((ts) => ts.employeeId === CURRENT_EMPLOYEE_ID),
  );
  const [leaves, setLeaves] = useState<LeaveRequest[]>(() =>
    INITIAL_LEAVE_REQUESTS.filter((l) => l.employeeId === CURRENT_EMPLOYEE_ID),
  );

  // Timesheet form state (2026-12-07 is a Monday)
  const [projectId, setProjectId] = useState(INITIAL_PROJECTS[0]?.id ?? '');
  const [weekStart, setWeekStart] = useState('2026-12-07');
  const [hours, setHours] = useState('40');
  const [note, setNote] = useState('');

  // Leave form state
  const [leaveType, setLeaveType] = useState<LeaveRequest['leaveType']>('annual');
  const [startDate, setStartDate] = useState('2026-12-21');
  const [endDate, setEndDate] = useState('2026-12-22');
  const [days, setDays] = useState('2');
  const [reason, setReason] = useState('');

  const myProfile = INITIAL_PROFILES.find((p) => p.id === CURRENT_EMPLOYEE_ID);
  const lockedPeriods = INITIAL_PAYROLL_PERIODS.filter((p) => p.status === 'locked');
  const latestLocked = lockedPeriods[0];
  const hoursThisWeek = timesheets[0]?.hours ?? 0;

  const totalCount = tab === 'timesheets' ? timesheets.length : leaves.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const paginatedTimesheets = timesheets.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const paginatedLeaves = leaves.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const handleLogTimesheet = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = createTimesheetSchema.safeParse({
      projectId,
      weekStart,
      hours: Number(hours),
      note: note.trim() || null,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? t.myWorkspacePage.invalidInput);
      return;
    }

    // Enforce V12: reject logging into an already locked payroll period
    if (lockedPeriods.some((p) => isDateInPeriod(parsed.data.weekStart, p))) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    const project = INITIAL_PROJECTS.find((p) => p.id === parsed.data.projectId);
    const created: Timesheet = {
      id: crypto.randomUUID(),
      employeeId: CURRENT_EMPLOYEE_ID,
      employeeName: CURRENT_EMPLOYEE_NAME,
      projectId: parsed.data.projectId,
      projectCode: project?.code ?? 'PRJ',
      weekStart: parsed.data.weekStart,
      hours: parsed.data.hours,
      note: parsed.data.note,
      status: 'draft',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: new Date().toISOString(),
    };
    setTimesheets((prev) => [created, ...prev]);
    setNote('');
    setModal(null);
  };

  const handleRequestLeave = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = createLeaveRequestSchema.safeParse({
      leaveType,
      startDate,
      endDate,
      days: Number(days),
      reason: reason.trim() || null,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? t.myWorkspacePage.invalidInput);
      return;
    }

    // Enforce V12: reject leave requests starting in a locked payroll period
    if (lockedPeriods.some((p) => isDateInPeriod(parsed.data.startDate, p))) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    const created: LeaveRequest = {
      id: crypto.randomUUID(),
      employeeId: CURRENT_EMPLOYEE_ID,
      employeeName: CURRENT_EMPLOYEE_NAME,
      ...parsed.data,
      status: 'draft',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: new Date().toISOString(),
    };
    setLeaves((prev) => [created, ...prev]);
    setReason('');
    setModal(null);
  };

  return (
    <div className={styles.page}>
      <div className={styles.kpiGrid}>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.myWorkspacePage.remainingLeave}</p>
          <p className={styles.kpiValue}>
            {myProfile?.annualLeaveBalance ?? 0} {t.myWorkspacePage.daysUnit}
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
              onClick={() => {
                setFormError(null);
                setModal('timesheet');
              }}
            >
              <Clock size={15} aria-hidden />
              {t.myWorkspacePage.logTime}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                setFormError(null);
                setModal('leave');
              }}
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
              }}
            >
              {key === 'timesheets'
                ? t.myWorkspacePage.tabTimesheets
                : t.myWorkspacePage.tabLeaves}
            </button>
          ))}
        </div>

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
                {paginatedTimesheets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedTimesheets.map((ts) => (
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
                        <span className={`${styles.badge} ${statusTone[ts.status]}`}>
                          {t.approvalStatuses[ts.status]}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {ts.status === 'draft' ? (
                          <button
                            type="button"
                            className={`${styles.actionBtn} ${styles.approveBtn}`}
                            onClick={() =>
                              setTimesheets((prev) =>
                                prev.map((item) =>
                                  item.id === ts.id
                                    ? { ...item, status: 'submitted' }
                                    : item,
                                ),
                              )
                            }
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
                {paginatedLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedLeaves.map((leave) => (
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
                        <span className={`${styles.badge} ${statusTone[leave.status]}`}>
                          {t.approvalStatuses[leave.status]}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {leave.status === 'draft' ? (
                          <button
                            type="button"
                            className={`${styles.actionBtn} ${styles.approveBtn}`}
                            onClick={() =>
                              setLeaves((prev) =>
                                prev.map((item) =>
                                  item.id === leave.id
                                    ? { ...item, status: 'submitted' }
                                    : item,
                                ),
                              )
                            }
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

        {totalPages > 1 && (
          <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} />
        )}
      </section>

      {modal === 'timesheet' && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
          <form className={styles.modal} onSubmit={handleLogTimesheet}>
            <h3 className={styles.modalTitle}>{t.myWorkspacePage.logTime}</h3>
            <div className={styles.formGrid}>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>{t.projectsPage.project}</span>
                <select
                  className={styles.formInput}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  {INITIAL_PROJECTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.projectsPage.week}</span>
                <input
                  type="date"
                  className={styles.formInput}
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.projectsPage.totalHours}</span>
                <input
                  type="number"
                  min={1}
                  max={80}
                  step="0.5"
                  className={styles.formInput}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  required
                />
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>{t.projectsPage.note}</span>
                <input
                  className={styles.formInput}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Sprint deliverables..."
                />
              </label>
            </div>
            {formError && (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setModal(null)}
              >
                {t.dashboard.cancel}
              </button>
              <button type="submit" className={styles.primaryBtn}>
                {t.myWorkspacePage.saveDraft}
              </button>
            </div>
          </form>
        </div>
      )}

      {modal === 'leave' && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
          <form className={styles.modal} onSubmit={handleRequestLeave}>
            <h3 className={styles.modalTitle}>{t.myWorkspacePage.requestLeave}</h3>
            <div className={styles.formGrid}>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.hrPage.leaveType}</span>
                <select
                  className={styles.formInput}
                  value={leaveType}
                  onChange={(e) =>
                    setLeaveType(e.target.value as LeaveRequest['leaveType'])
                  }
                >
                  <option value="annual">{t.hrPage.leaveTypes.annual}</option>
                  <option value="sick">{t.hrPage.leaveTypes.sick}</option>
                  <option value="unpaid">{t.hrPage.leaveTypes.unpaid}</option>
                </select>
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.hrPage.days}</span>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  className={styles.formInput}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.myWorkspacePage.startDate}</span>
                <input
                  type="date"
                  className={styles.formInput}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.myWorkspacePage.endDate}</span>
                <input
                  type="date"
                  className={styles.formInput}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>{t.myWorkspacePage.reason}</span>
                <input
                  className={styles.formInput}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional reason..."
                />
              </label>
            </div>
            {formError && (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setModal(null)}
              >
                {t.dashboard.cancel}
              </button>
              <button type="submit" className={styles.primaryBtn}>
                {t.myWorkspacePage.saveDraft}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
