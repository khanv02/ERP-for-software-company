'use client';

import { useState, type FormEvent } from 'react';
import {
  calculateWorkingDays,
  createLeaveRequestSchema,
  createTimesheetSchema,
  isDateInPeriod,
  isTimesheetInPeriod,
  type LeaveRequest,
  type PayrollPeriod,
  type Project,
  type Timesheet,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import styles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';

interface TimesheetModalProps {
  employeeId: string;
  employeeName: string;
  projects: readonly Project[];
  lockedPeriods: readonly PayrollPeriod[];
  onClose: () => void;
  onCreated: (entry: Timesheet) => boolean | Promise<boolean>;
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
  const [submitting, setSubmitting] = useState(false);
  const effectiveProjectId = projectId || projects[0]?.id || '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = createTimesheetSchema.safeParse({
      projectId: effectiveProjectId,
      weekStart,
      hours: Number(hours),
      note: note.trim() || null,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? t.myWorkspacePage.invalidInput);
      return;
    }

    if (lockedPeriods.some((p) => isTimesheetInPeriod(parsed.data.weekStart, p))) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    const project = projects.find((p) => p.id === parsed.data.projectId);
    setSubmitting(true);
    try {
      const ok = await onCreated({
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
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open onClose={onClose} ariaLabel={t.myWorkspacePage.logTime}>
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
        <h3 className={styles.modalTitle}>{t.myWorkspacePage.logTime}</h3>
        <div className={styles.formGrid}>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.projectsPage.project}</span>
            <select
              className={styles.formInput}
              value={effectiveProjectId}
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
          <button type="submit" className={styles.primaryBtn} disabled={submitting}>
            {t.myWorkspacePage.saveDraft}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface LeaveRequestModalProps {
  employeeId: string;
  employeeName: string;
  lockedPeriods: readonly PayrollPeriod[];
  onClose: () => void;
  onCreated: (entry: LeaveRequest) => boolean | Promise<boolean>;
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
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const workingDays = calculateWorkingDays(startDate, endDate);
  const isSingleWorkingDay = startDate === endDate && workingDays === 1;
  const computedDays = isSingleWorkingDay && isHalfDay ? 0.5 : workingDays;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (workingDays === 0) {
      setFormError(t.myWorkspacePage.noWorkingDays);
      return;
    }

    const parsed = createLeaveRequestSchema.safeParse({
      leaveType,
      startDate,
      endDate,
      days: computedDays,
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

    setSubmitting(true);
    try {
      const ok = await onCreated({
        id: crypto.randomUUID(),
        employeeId,
        employeeName,
        ...parsed.data,
        status: 'draft',
        approvedBy: null,
        payrollPeriodId: null,
        createdAt: new Date().toISOString(),
      });
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open onClose={onClose} ariaLabel={t.myWorkspacePage.requestLeave}>
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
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
          <div className={styles.formField}>
            <span className={styles.formLabel}>{t.myWorkspacePage.workingDaysLabel}</span>
            <output className={styles.formInput} style={{ display: 'flex', alignItems: 'center' }}>
              {computedDays} {t.myWorkspacePage.daysUnit}
            </output>
          </div>
          <label className={styles.formField}>
            <span className={styles.formLabel}>{t.myWorkspacePage.startDate}</span>
            <input
              type="date"
              className={styles.formInput}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value !== endDate) setIsHalfDay(false);
              }}
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>{t.myWorkspacePage.endDate}</span>
            <input
              type="date"
              className={styles.formInput}
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                if (startDate !== e.target.value) setIsHalfDay(false);
              }}
              required
            />
          </label>
          {isSingleWorkingDay && (
            <label
              className={`${styles.formField} ${styles.formFieldFull}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <input
                type="checkbox"
                checked={isHalfDay}
                onChange={(e) => setIsHalfDay(e.target.checked)}
              />
              <span className={styles.formLabel}>{t.myWorkspacePage.halfDay}</span>
            </label>
          )}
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
          <button type="submit" className={styles.primaryBtn} disabled={submitting}>
            {t.myWorkspacePage.saveDraft}
          </button>
        </div>
      </form>
    </Modal>
  );
}
