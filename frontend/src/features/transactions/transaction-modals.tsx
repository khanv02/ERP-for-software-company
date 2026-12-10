'use client';

import { useState, type FormEvent } from 'react';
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

interface JournalEntryModalProps {
  accounts: readonly AccountRecord[];
  onClose: () => void;
  onCreated: (input: CreateJournalEntryInput) => void | Promise<void>;
}

export function JournalEntryModal({ accounts, onClose, onCreated }: JournalEntryModalProps) {
  const { locale, t } = useLanguage();
  const [entryDate, setEntryDate] = useState('2026-12-07');
  const [description, setDescription] = useState('');
  const [debitAccountId, setDebitAccountId] = useState(accounts[0]?.id ?? '');
  const [creditAccountId, setCreditAccountId] = useState(
    accounts[5]?.id ?? accounts[1]?.id ?? '',
  );
  const [amount, setAmount] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (debitAccountId === creditAccountId) {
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
        { accountId: debitAccountId, debitUsd: numericAmount, creditUsd: 0 },
        { accountId: creditAccountId, debitUsd: 0, creditUsd: numericAmount },
      ],
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid journal entry');
      return;
    }

    await onCreated(parsed.data);
    onClose();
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
              value={debitAccountId}
              onChange={(e) => setDebitAccountId(e.target.value)}
            >
              {accounts.map((acc) => (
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
              value={creditAccountId}
              onChange={(e) => setCreditAccountId(e.target.value)}
            >
              {accounts.map((acc) => (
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
          <button type="submit" className={styles.primaryBtn}>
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
  onCreated: (input: CreateInvoiceInput) => void | Promise<void>;
}

export function InvoiceModal({ accounts, onClose, onCreated }: InvoiceModalProps) {
  const { locale, t } = useLanguage();
  const [invoiceNo, setInvoiceNo] = useState('');
  const [direction, setDirection] = useState<Invoice['direction']>('ar');
  const [counterparty, setCounterparty] = useState('');
  const [offsetAccountId, setOffsetAccountId] = useState(
    accounts[5]?.id ?? accounts[0]?.id ?? '',
  );
  const [issueDate, setIssueDate] = useState('2026-12-07');
  const [dueDate, setDueDate] = useState('2026-12-21');
  const [totalUsd, setTotalUsd] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = createInvoiceSchema.safeParse({
      invoiceNo: invoiceNo.trim(),
      direction,
      projectId: null,
      offsetAccountId,
      counterparty: counterparty.trim(),
      issueDate,
      dueDate,
      totalUsd: Number(totalUsd),
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid invoice');
      return;
    }

    await onCreated(parsed.data);
    onClose();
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
              onChange={(e) => setDirection(e.target.value as Invoice['direction'])}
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
              value={offsetAccountId}
              onChange={(e) => setOffsetAccountId(e.target.value)}
            >
              {accounts.map((acc) => (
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
          <button type="submit" className={styles.primaryBtn}>
            {locale === 'vi' ? 'Tạo hóa đơn' : 'Create Invoice'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
