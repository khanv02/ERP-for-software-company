'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  generateProjectInvoiceSchema,
  type GenerateProjectInvoiceResult,
  type Project,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import styles from '@/components/ui/data-page.module.css';
import { useAccountsQuery } from '@/features/master-data/queries';
import { useCurrency } from '@/lib/currency-context';
import { toLocalIsoDate } from '@/lib/erp-analytics';
import { useLanguage } from '@/lib/i18n';
import { useLiveQueryGate } from '@/lib/query-keys';
import { useGenerateProjectInvoiceMutation } from './queries';

interface BillProjectModalProps {
  project: Project;
  unbilledHours: number;
  onClose: () => void;
  onGenerated: (result: GenerateProjectInvoiceResult) => void;
}

function addDaysIso(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function BillProjectModal({
  project,
  unbilledHours,
  onClose,
  onGenerated,
}: BillProjectModalProps) {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { canAccounts } = useLiveQueryGate();
  const { data: accounts } = useAccountsQuery(canAccounts);
  const generateInvoice = useGenerateProjectInvoiceMutation();

  const offsetCandidates = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.isActive &&
          (a.type === 'revenue' || a.type === 'liability') &&
          a.systemCode !== 'ar',
      ),
    [accounts],
  );

  const [offsetAccountId, setOffsetAccountId] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [weekStartFrom, setWeekStartFrom] = useState('');
  const [weekStartTo, setWeekStartTo] = useState('');
  const [rateOverride, setRateOverride] = useState(
    project.billingRateUsd > 0 ? String(project.billingRateUsd) : '',
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // SSR-safe date initialization post-mount (SPEC V11)
  useEffect(() => {
    const today = toLocalIsoDate(new Date());
    setIssueDate((prev) => prev || today);
    setDueDate((prev) => prev || addDaysIso(today, 30));
  }, []);

  const effectiveOffsetAccountId =
    offsetAccountId ||
    offsetCandidates.find((a) => a.type === 'revenue')?.id ||
    offsetCandidates[0]?.id ||
    '';

  const effectiveRate = rateOverride.trim() ? Number(rateOverride) : project.billingRateUsd;
  const estimatedUsd =
    Number.isFinite(effectiveRate) && effectiveRate > 0
      ? Number((unbilledHours * effectiveRate).toFixed(2))
      : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedOverride = rateOverride.trim() ? Number(rateOverride) : undefined;
    const parsed = generateProjectInvoiceSchema.safeParse({
      ...(canAccounts && effectiveOffsetAccountId
        ? { offsetAccountId: effectiveOffsetAccountId }
        : {}),
      issueDate,
      dueDate,
      ...(weekStartFrom.trim() ? { weekStartFrom: weekStartFrom.trim() } : {}),
      ...(weekStartTo.trim() ? { weekStartTo: weekStartTo.trim() } : {}),
      ...(parsedOverride !== undefined ? { billingRateOverride: parsedOverride } : {}),
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid billing parameters');
      return;
    }

    setSubmitting(true);
    try {
      const res = await generateInvoice(project.id, parsed.data);
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      onGenerated(res.data);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      ariaLabel={
        locale === 'vi'
          ? `Xuất hóa đơn từ timesheet — ${project.code}`
          : `Bill unbilled hours — ${project.code}`
      }
    >
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
        <h3 className={styles.modalTitle}>
          {locale === 'vi' ? 'Xuất hóa đơn AR từ Timesheet' : 'Generate AR Invoice from Hours'}
        </h3>
        <p className={styles.subtitle} style={{ marginBottom: 14 }}>
          {project.code} — {project.name} ({project.clientName})
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--surface-raised)',
            marginBottom: 14,
          }}
        >
          <div>
            <div className={styles.metaSubtext} style={{ marginTop: 0 }}>
              {locale === 'vi' ? 'Giờ chưa xuất HĐ' : 'Unbilled Hours'}
            </div>
            <div className={`${styles.strong} ${styles.tabular}`}>{unbilledHours} h</div>
          </div>
          <div>
            <div className={styles.metaSubtext} style={{ marginTop: 0 }}>
              {locale === 'vi' ? 'Đơn giá (USD/h)' : 'Billing Rate'}
            </div>
            <div className={`${styles.strong} ${styles.tabular}`}>
              {Number.isFinite(effectiveRate) && effectiveRate > 0
                ? `${formatMoney(effectiveRate, true)}/h`
                : '—'}
            </div>
          </div>
          <div>
            <div className={styles.metaSubtext} style={{ marginTop: 0 }}>
              {locale === 'vi' ? 'Tổng tạm tính' : 'Estimated Total'}
            </div>
            <div className={`${styles.strong} ${styles.tabular}`}>
              {formatMoney(estimatedUsd, true)}
            </div>
          </div>
        </div>

        <div className={styles.formGrid}>
          {canAccounts && offsetCandidates.length > 0 ? (
            <label className={`${styles.formField} ${styles.formFieldFull}`}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Tài khoản đối ứng doanh thu' : 'Revenue Offset Account'}
              </span>
              <select
                className={styles.formInput}
                value={effectiveOffsetAccountId}
                onChange={(e) => setOffsetAccountId(e.target.value)}
                required
              >
                {offsetCandidates.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} — {locale === 'vi' ? acc.nameVi : acc.nameEn}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className={`${styles.formField} ${styles.formFieldFull}`}>
              <span className={styles.metaSubtext} style={{ marginTop: 0 }}>
                {locale === 'vi'
                  ? 'Hệ thống tự động chọn tài khoản doanh thu mặc định (bảo toàn phân quyền RLS của PM).'
                  : 'Server automatically selects the default active revenue account (preserves PM least-privilege RLS).'}
              </span>
            </div>
          )}

          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Ngày xuất HĐ' : 'Issue Date'}
            </span>
            <input
              type="date"
              className={styles.formInput}
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Hạn thanh toán' : 'Due Date'}
            </span>
            <input
              type="date"
              className={styles.formInput}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Từ tuần (T2, tùy chọn)' : 'From Week (Mon, opt.)'}
            </span>
            <input
              type="date"
              className={styles.formInput}
              value={weekStartFrom}
              onChange={(e) => setWeekStartFrom(e.target.value)}
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Đến tuần (T2, tùy chọn)' : 'To Week (Mon, opt.)'}
            </span>
            <input
              type="date"
              className={styles.formInput}
              value={weekStartTo}
              onChange={(e) => setWeekStartTo(e.target.value)}
            />
          </label>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Đơn giá ghi đè (USD/h)' : 'Billing Rate Override (USD/h)'}
            </span>
            <input
              type="number"
              min={0.01}
              step="0.01"
              className={styles.formInput}
              value={rateOverride}
              onChange={(e) => setRateOverride(e.target.value)}
              placeholder="150.00"
              required={project.billingRateUsd <= 0}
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
            {submitting
              ? locale === 'vi'
                ? 'Đang tạo...'
                : 'Generating...'
              : locale === 'vi'
                ? 'Tạo hóa đơn AR'
                : 'Generate AR Invoice'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
