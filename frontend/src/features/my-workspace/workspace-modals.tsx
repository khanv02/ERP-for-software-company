'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  calculateWorkingDays,
  createLeaveRequestSchema,
  createTimesheetSchema,
  isTimesheetInPeriod,
  type LeaveRequest,
  type PayrollPeriod,
  type Project,
  type Timesheet,
  type UpdateLeaveRequestInput,
  type UpdateTimesheetInput,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import styles from '@/components/ui/data-page.module.css';
import { toLocalIsoDate } from '@/lib/erp-analytics';
import type { StoreActionResult } from '@/lib/query-keys';
import { useLanguage } from '@/lib/i18n';

function getCurrentMondayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diff);
  return toLocalIsoDate(monday);
}

function getNextWorkingDayIso(): string {
  const date = new Date();
  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1);
  }
  return toLocalIsoDate(date);
}

interface TimesheetModalProps {
  employeeId: string;
  employeeName: string;
  projects: readonly Project[];
  lockedPeriods: readonly PayrollPeriod[];
  initialEntry?: Timesheet;
  prefill?: { projectId?: string; note?: string } | null;
  onClose: () => void;
  onCreated?: (entry: Timesheet) => boolean | Promise<boolean>;
  onUpdated?: (
    id: string,
    input: UpdateTimesheetInput,
    resubmit: boolean,
  ) => Promise<StoreActionResult<void>>;
}

export function TimesheetModal({
  employeeId,
  employeeName,
  projects,
  lockedPeriods,
  initialEntry,
  prefill,
  onClose,
  onCreated,
  onUpdated,
}: TimesheetModalProps) {
  const { locale, t } = useLanguage();
  const isEditing = Boolean(initialEntry);
  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'active'),
    [projects],
  );
  const [projectId, setProjectId] = useState(
    initialEntry?.projectId || prefill?.projectId || activeProjects[0]?.id || '',
  );
  const [weekStart, setWeekStart] = useState(initialEntry?.weekStart ?? '');
  const [hours, setHours] = useState(initialEntry ? String(initialEntry.hours) : '40');
  const [note, setNote] = useState(initialEntry?.note ?? prefill?.note ?? '');
  const [isBillable, setIsBillable] = useState(initialEntry?.isBillable ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!initialEntry) {
      setWeekStart((prev) => prev || getCurrentMondayIso());
    }
  }, [initialEntry]);

  const effectiveProjectId = activeProjects.some((p) => p.id === projectId)
    ? projectId
    : (activeProjects[0]?.id ?? '');

  const submitForm = async (resubmit: boolean) => {
    setFormError(null);

    const parsed = createTimesheetSchema.safeParse({
      projectId: effectiveProjectId,
      weekStart,
      hours: Number(hours),
      note: note.trim() || null,
      isBillable,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? t.myWorkspacePage.invalidInput);
      return;
    }

    if (lockedPeriods.some((p) => isTimesheetInPeriod(parsed.data.weekStart, p))) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    setSubmitting(true);
    try {
      if (initialEntry && onUpdated) {
        const res = await onUpdated(initialEntry.id, parsed.data, resubmit);
        if (!res.ok) {
          setFormError(
            res.code === 'PERIOD_LOCKED'
              ? t.myWorkspacePage.lockedPeriodError
              : (res.message ?? t.myWorkspacePage.invalidInput),
          );
          return;
        }
        onClose();
        return;
      }

      if (onCreated) {
        const project = activeProjects.find((p) => p.id === parsed.data.projectId);
        const ok = await onCreated({
          id: crypto.randomUUID(),
          employeeId,
          employeeName,
          projectId: parsed.data.projectId,
          projectCode: project?.code ?? 'PRJ',
          weekStart: parsed.data.weekStart,
          hours: parsed.data.hours,
          note: parsed.data.note,
          isBillable: parsed.data.isBillable ?? true,
          billedInvoiceId: null,
          status: 'draft',
          approvedBy: null,
          payrollPeriodId: null,
          createdAt: new Date().toISOString(),
        });
        if (ok) onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitForm(isEditing);
  };

  return (
    <Modal
      open
      onClose={onClose}
      ariaLabel={isEditing ? t.myWorkspacePage.editAndResubmit : t.myWorkspacePage.logTime}
    >
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
        <h3 className={styles.modalTitle}>
          {isEditing ? t.myWorkspacePage.editAndResubmit : t.myWorkspacePage.logTime}
        </h3>
        {initialEntry?.rejectionReason && (
          <div className={styles.reasonNote} style={{ maxWidth: '100%', marginBottom: 14 }}>
            <strong>{t.myWorkspacePage.rejectionReasonLabel}:</strong>{' '}
            {initialEntry.rejectionReason}
          </div>
        )}
        <div className={styles.formGrid}>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.projectsPage.project}</span>
            <select
              className={styles.formInput}
              value={effectiveProjectId}
              onChange={(e) => setProjectId(e.target.value)}
              disabled={activeProjects.length === 0}
            >
              {activeProjects.length === 0 ? (
                <option value="">
                  {locale === 'vi' ? 'Không có dự án đang chạy' : 'No active projects available'}
                </option>
              ) : (
                activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))
              )}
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
              min={0.5}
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
          <label
            className={`${styles.formField} ${styles.formFieldFull}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <input
              type="checkbox"
              checked={isBillable}
              onChange={(e) => setIsBillable(e.target.checked)}
            />
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Tính phí khách hàng (Billable)' : 'Billable to client'}
            </span>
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
          {isEditing ? (
            <>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={submitting || activeProjects.length === 0}
                onClick={() => void submitForm(false)}
              >
                {t.myWorkspacePage.saveDraft}
              </button>
              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={submitting || activeProjects.length === 0}
              >
                {t.myWorkspacePage.saveAndResubmit}
              </button>
            </>
          ) : (
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={submitting || activeProjects.length === 0}
            >
              {t.myWorkspacePage.saveDraft}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

interface LeaveRequestModalProps {
  employeeId: string;
  employeeName: string;
  lockedPeriods: readonly PayrollPeriod[];
  initialEntry?: LeaveRequest;
  onClose: () => void;
  onCreated?: (entry: LeaveRequest) => boolean | Promise<boolean>;
  onUpdated?: (
    id: string,
    input: UpdateLeaveRequestInput,
    resubmit: boolean,
  ) => Promise<StoreActionResult<void>>;
}

export function LeaveRequestModal({
  employeeId,
  employeeName,
  lockedPeriods,
  initialEntry,
  onClose,
  onCreated,
  onUpdated,
}: LeaveRequestModalProps) {
  const { t } = useLanguage();
  const isEditing = Boolean(initialEntry);
  const [leaveType, setLeaveType] = useState<LeaveRequest['leaveType']>(
    initialEntry?.leaveType ?? 'annual',
  );
  const [startDate, setStartDate] = useState(initialEntry?.startDate ?? '');
  const [endDate, setEndDate] = useState(initialEntry?.endDate ?? '');
  const [isHalfDay, setIsHalfDay] = useState(initialEntry?.days === 0.5);
  const [reason, setReason] = useState(initialEntry?.reason ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!initialEntry) {
      const defaultDay = getNextWorkingDayIso();
      setStartDate((prev) => prev || defaultDay);
      setEndDate((prev) => prev || defaultDay);
    }
  }, [initialEntry]);

  const workingDays = startDate && endDate ? calculateWorkingDays(startDate, endDate) : 0;
  const isSingleWorkingDay = Boolean(startDate) && startDate === endDate && workingDays === 1;
  const computedDays = isSingleWorkingDay && isHalfDay ? 0.5 : workingDays;

  const submitForm = async (resubmit: boolean) => {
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

    if (
      lockedPeriods.some(
        (p) => parsed.data.startDate <= p.endDate && parsed.data.endDate >= p.startDate,
      )
    ) {
      setFormError(t.myWorkspacePage.lockedPeriodError);
      return;
    }

    setSubmitting(true);
    try {
      if (initialEntry && onUpdated) {
        const res = await onUpdated(initialEntry.id, parsed.data, resubmit);
        if (!res.ok) {
          setFormError(
            res.code === 'PERIOD_LOCKED'
              ? t.myWorkspacePage.lockedPeriodError
              : (res.message ?? t.myWorkspacePage.invalidInput),
          );
          return;
        }
        onClose();
        return;
      }

      if (onCreated) {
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
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitForm(isEditing);
  };

  return (
    <Modal
      open
      onClose={onClose}
      ariaLabel={isEditing ? t.myWorkspacePage.editAndResubmit : t.myWorkspacePage.requestLeave}
    >
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
        <h3 className={styles.modalTitle}>
          {isEditing ? t.myWorkspacePage.editAndResubmit : t.myWorkspacePage.requestLeave}
        </h3>
        {initialEntry?.rejectionReason && (
          <div className={styles.reasonNote} style={{ maxWidth: '100%', marginBottom: 14 }}>
            <strong>{t.myWorkspacePage.rejectionReasonLabel}:</strong>{' '}
            {initialEntry.rejectionReason}
          </div>
        )}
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
          {isEditing ? (
            <>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={submitting}
                onClick={() => void submitForm(false)}
              >
                {t.myWorkspacePage.saveDraft}
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                {t.myWorkspacePage.saveAndResubmit}
              </button>
            </>
          ) : (
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>
              {t.myWorkspacePage.saveDraft}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
