'use client';

import { useState, type FormEvent } from 'react';
import {
  createLeaveRequestSchema,
  createTimesheetSchema,
  isDateInPeriod,
  type LeaveRequest,
  type PayrollPeriod,
  type Project,
  type Timesheet,
} from '@erp/shared';
import styles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';

interface TimesheetModalProps {
  employeeId: string;
  employeeName: string;
  projects: readonly Project[];
  lockedPeriods: readonly PayrollPeriod[];
  onClose: () => void;
  onCreated: (entry: Timesheet) => void;
}

export function TimesheetModal({
  employeeId,
  employeeName,
  projects,
  lockedPeriods,
  onClose,
  onCreated,
}: TimesheetModalProps) {
  const { t } = useLanguage();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [weekStart, setWeekStart] = useState('2026-12-07');
  const [hours, setHours] = useState('40');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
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

    if (lockedPeriods.some((p) => isDateInPeriod(parsed.data.weekStart, p))) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    const project = projects.find((p) => p.id === parsed.data.projectId);
    onCreated({
      id: crypto.randomUUID(),
      employeeId,
      employeeName,
      projectId: parsed.data.projectId,
      projectCode: project?.code ?? 'PRJ',
      weekStart: parsed.data.weekStart,
      hours: parsed.data.hours,
      note: parsed.data.note,
      status: 'draft',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
      <form className={styles.modal} onSubmit={handleSubmit}>
        <h3 className={styles.modalTitle}>{t.myWorkspacePage.logTime}</h3>
        <div className={styles.formGrid}>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.projectsPage.project}</span>
            <select
              className={styles.formInput}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {projects.map((p) => (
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
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>
            {t.dashboard.cancel}
          </button>
          <button type="submit" className={styles.primaryBtn}>
            {t.myWorkspacePage.saveDraft}
          </button>
        </div>
      </form>
    </div>
  );
}

interface LeaveRequestModalProps {
  employeeId: string;
  employeeName: string;
  lockedPeriods: readonly PayrollPeriod[];
  onClose: () => void;
  onCreated: (entry: LeaveRequest) => void;
}

export function LeaveRequestModal({
  employeeId,
  employeeName,
  lockedPeriods,
  onClose,
  onCreated,
}: LeaveRequestModalProps) {
  const { t } = useLanguage();
  const [leaveType, setLeaveType] = useState<LeaveRequest['leaveType']>('annual');
  const [startDate, setStartDate] = useState('2026-12-21');
  const [endDate, setEndDate] = useState('2026-12-22');
  const [days, setDays] = useState('2');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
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

    if (lockedPeriods.some((p) => isDateInPeriod(parsed.data.startDate, p))) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    onCreated({
      id: crypto.randomUUID(),
      employeeId,
      employeeName,
      ...parsed.data,
      status: 'draft',
      approvedBy: null,
      payrollPeriodId: null,
      createdAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
      <form className={styles.modal} onSubmit={handleSubmit}>
        <h3 className={styles.modalTitle}>{t.myWorkspacePage.requestLeave}</h3>
        <div className={styles.formGrid}>
          <label className={styles.formField}>
            <span className={styles.formLabel}>{t.hrPage.leaveType}</span>
            <select
              className={styles.formInput}
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as LeaveRequest['leaveType'])}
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
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>
            {t.dashboard.cancel}
          </button>
          <button type="submit" className={styles.primaryBtn}>
            {t.myWorkspacePage.saveDraft}
          </button>
        </div>
      </form>
    </div>
  );
}
