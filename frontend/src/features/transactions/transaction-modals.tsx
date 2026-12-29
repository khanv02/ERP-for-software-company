'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createInvoiceSchema,
  createJournalEntrySchema,
  type CreateInvoiceInput,
  type CreateJournalEntryInput,
  type Invoice,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import styles from '@/components/ui/data-page.module.css';
import type { AccountRecord } from '@/features/master-data/mock-data';
import { useLanguage } from '@/lib/i18n';

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOffsetAccountsForDirection(
  accounts: readonly AccountRecord[],
  direction: Invoice['direction'],
): AccountRecord[] {
  const active = accounts.filter((a) => a.isActive);
  if (direction === 'ar') {
    return active.filter((a) => a.type === 'revenue' || a.type === 'liability');
  }
  return active.filter((a) => a.type === 'expense' || a.type === 'asset');
}

function getDefaultOffsetAccountId(
  accounts: readonly AccountRecord[],
  direction: Invoice['direction'],
): string {
  const eligible = getOffsetAccountsForDirection(accounts, direction);
  const preferredType = direction === 'ar' ? 'revenue' : 'expense';
  return (
    eligible.find((a) => a.type === preferredType)?.id ??
    eligible[0]?.id ??
    ''
  );
}

interface JournalEntryModalProps {
  accounts: readonly AccountRecord[];
  onClose: () => void;
  onCreated: (
    input: CreateJournalEntryInput,
  ) => Promise<{ ok: boolean; message?: string }>;
}

export function JournalEntryModal({ accounts, onClose, onCreated }: JournalEntryModalProps) {
  const { locale, t } = useLanguage();
  const activeAccounts = useMemo(() => accounts.filter((a) => a.isActive), [accounts]);
  const [entryDate, setEntryDate] = useState('');
  const [description, setDescription] = useState('');
  const [debitAccountId, setDebitAccountId] = useState(activeAccounts[0]?.id ?? '');
  const [creditAccountId, setCreditAccountId] = useState(
    activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? '',
  );
  const [amount, setAmount] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setEntryDate((prev) => prev || toIsoDate(new Date()));
  }, []);

  const effectiveDebitId =
    activeAccounts.some((a) => a.id === debitAccountId)
      ? debitAccountId
      : (activeAccounts[0]?.id ?? '');
  const effectiveCreditId =
    activeAccounts.some((a) => a.id === creditAccountId)
      ? creditAccountId
      : (activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? '');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (effectiveDebitId === effectiveCreditId) {
      setFormError(
        locale === 'vi'
          ? 'Tài khoản Nợ và Có phải khác nhau'
          : 'Debit and Credit accounts must differ',
      );
      return;
    }

    const numericAmount = Number(amount);
    const parsed = createJournalEntrySchema.safeParse({
      entryDate,
      description: description.trim(),
      lines: [
        { accountId: effectiveDebitId, debitUsd: numericAmount, creditUsd: 0 },
        { accountId: effectiveCreditId, debitUsd: 0, creditUsd: numericAmount },
      ],
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid journal entry');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCreated(parsed.data);
      if (!result.ok) {
        setFormError(
          result.message ??
            (locale === 'vi'
              ? 'Không thể ghi sổ bút toán. Vui lòng thử lại.'
              : 'Failed to post journal entry. Please try again.'),
        );
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      ariaLabel={locale === 'vi' ? 'Tạo bút toán kép' : 'New Journal Entry'}
    >
      <form className={styles.modal} onSubmit={handleSubmit}>
        <h3 className={styles.modalTitle}>
          {locale === 'vi' ? 'Tạo bút toán kép (Nợ = Có)' : 'New Journal Entry (Balanced)'}
        </h3>
        <div className={styles.formGrid}>
          <label className={styles.formField}>
            <span className={styles.formLabel}>{t.transactionsPage.date}</span>
            <input
              type="date"
              className={styles.formInput}
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>{t.transactionsPage.amount} (USD)</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className={styles.formInput}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="1500.00"
              required
            />
          </label>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.transactionsPage.description}</span>
            <input
              type="text"
              className={styles.formInput}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={locale === 'vi' ? 'Thanh toán AWS tháng 12' : 'December AWS settlement'}
              required
            />
          </label>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Tài khoản Nợ (Debit)' : 'Debit Account'}
            </span>
            <select
              className={styles.formInput}
              value={effectiveDebitId}
              onChange={(e) => setDebitAccountId(e.target.value)}
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.code} · {locale === 'vi' ? acc.nameVi : acc.nameEn}
                </option>
              ))}
            </select>
          </label>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Tài khoản Có (Credit)' : 'Credit Account'}
            </span>
            <select
              className={styles.formInput}
              value={effectiveCreditId}
              onChange={(e) => setCreditAccountId(e.target.value)}
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.code} · {locale === 'vi' ? acc.nameVi : acc.nameEn}
                </option>
              ))}
            </select>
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
            {locale === 'vi' ? 'Ghi sổ' : 'Post Entry'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface InvoiceModalProps {
  accounts: readonly AccountRecord[];
  onClose: () => void;
  onCreated: (
    input: CreateInvoiceInput,
  ) => Promise<{ ok: boolean; message?: string }>;
}

export function InvoiceModal({ accounts, onClose, onCreated }: InvoiceModalProps) {
  const { locale, t } = useLanguage();
  const [invoiceNo, setInvoiceNo] = useState('');
  const [direction, setDirection] = useState<Invoice['direction']>('ar');
  const [counterparty, setCounterparty] = useState('');
  const eligibleOffsetAccounts = useMemo(
    () => getOffsetAccountsForDirection(accounts, direction),
    [accounts, direction],
  );
  const [offsetAccountId, setOffsetAccountId] = useState(() =>
    getDefaultOffsetAccountId(accounts, 'ar'),
  );
  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [totalUsd, setTotalUsd] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const today = new Date();
    const due = new Date(today);
    due.setDate(due.getDate() + 14);
    setIssueDate((prev) => prev || toIsoDate(today));
    setDueDate((prev) => prev || toIsoDate(due));
  }, []);

  const effectiveOffsetAccountId = eligibleOffsetAccounts.some((a) => a.id === offsetAccountId)
    ? offsetAccountId
    : getDefaultOffsetAccountId(accounts, direction);

  const handleDirectionChange = (nextDirection: Invoice['direction']) => {
    setDirection(nextDirection);
    setOffsetAccountId(getDefaultOffsetAccountId(accounts, nextDirection));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = createInvoiceSchema.safeParse({
      invoiceNo: invoiceNo.trim(),
      direction,
      projectId: null,
      offsetAccountId: effectiveOffsetAccountId,
      counterparty: counterparty.trim(),
      issueDate,
      dueDate,
      totalUsd: Number(totalUsd),
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid invoice');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCreated(parsed.data);
      if (!result.ok) {
        setFormError(
          result.message ??
            (locale === 'vi'
              ? 'Không thể tạo hóa đơn. Vui lòng kiểm tra lại.'
              : 'Failed to create invoice. Please check your input.'),
        );
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      ariaLabel={locale === 'vi' ? 'Tạo hóa đơn mới' : 'New Invoice'}
    >
      <form className={styles.modal} onSubmit={handleSubmit}>
        <h3 className={styles.modalTitle}>
          {locale === 'vi' ? 'Tạo hóa đơn (AR / AP)' : 'Create Invoice (AR / AP)'}
        </h3>
        <div className={styles.formGrid}>
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Số hóa đơn' : 'Invoice No.'}
            </span>
            <input
              type="text"
              className={styles.formInput}
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder="INV-2026-089"
              required
            />
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Loại hóa đơn' : 'Direction'}
            </span>
            <select
              className={styles.formInput}
              value={direction}
              onChange={(e) => handleDirectionChange(e.target.value as Invoice['direction'])}
            >
              <option value="ar">
                AR — {locale === 'vi' ? 'Phải thu' : 'Receivable'}
              </option>
              <option value="ap">
                AP — {locale === 'vi' ? 'Phải trả' : 'Payable'}
              </option>
            </select>
          </label>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.dashboard.recipient}</span>
            <input
              type="text"
              className={styles.formInput}
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="Acme Corp"
              required
            />
          </label>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Tài khoản đối ứng' : 'Offset Account'}
            </span>
            <select
              className={styles.formInput}
              value={effectiveOffsetAccountId}
              onChange={(e) => setOffsetAccountId(e.target.value)}
            >
              {eligibleOffsetAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.code} · {locale === 'vi' ? acc.nameVi : acc.nameEn}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Ngày phát hành' : 'Issue Date'}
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
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.dashboard.total} (USD)</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className={styles.formInput}
              value={totalUsd}
              onChange={(e) => setTotalUsd(e.target.value)}
              placeholder="4800.00"
              required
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
            {locale === 'vi' ? 'Tạo hóa đơn' : 'Create Invoice'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface CreditNoteModalProps {
  invoiceLabel: string;
  amountFormatted: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<{ ok: boolean; message?: string }>;
}

export function CreditNoteModal({
  invoiceLabel,
  amountFormatted,
  onClose,
  onConfirm,
}: CreditNoteModalProps) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setFormError(t.transactionsPage.creditNoteReasonMin);
      return;
    }

    setSubmitting(true);
    try {
      const result = await onConfirm(trimmed);
      if (!result.ok) {
        setFormError(result.message ?? t.transactionsPage.creditNoteReasonMin);
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open onClose={onClose} ariaLabel={t.transactionsPage.creditNoteTitle}>
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
        <h3 className={styles.modalTitle}>{t.transactionsPage.creditNoteTitle}</h3>
        <p className={styles.modalText}>
          <strong>{invoiceLabel}</strong> ({amountFormatted}) — {t.transactionsPage.creditNoteSubtitle}
        </p>
        <div className={styles.formGrid}>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>{t.transactionsPage.creditNoteReason}</span>
            <input
              type="text"
              className={styles.formInput}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t.transactionsPage.creditNotePlaceholder}
              minLength={3}
              maxLength={500}
              required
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
          <button
            type="submit"
            className={`${styles.actionBtn} ${styles.rejectBtn}`}
            style={{ height: 36, padding: '0 14px', fontSize: 13 }}
            disabled={submitting}
          >
            {t.transactionsPage.creditNote}
          </button>
        </div>
      </form>
    </Modal>
  );
}
