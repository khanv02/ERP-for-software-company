import type { ApprovalStatus } from '@erp/shared';
import styles from './data-page.module.css';

export type InvoiceUiStatus = ApprovalStatus | 'paid' | 'reversed';
export type JournalSourceKey = 'manual' | 'invoice' | 'payroll' | 'payment' | 'credit_note';

export const approvalStatusTone: Record<ApprovalStatus, string> = {
  draft: styles.badgeMuted,
  submitted: styles.badgeAmber,
  approved: styles.badgeGreen,
  rejected: styles.badgeRed,
  locked: styles.badgeBlue,
};

export const invoiceStatusTone: Record<InvoiceUiStatus, string> = {
  draft: styles.badgeMuted,
  submitted: styles.badgeAmber,
  approved: styles.badgeBlue,
  rejected: styles.badgeRed,
  locked: styles.badgeBlue,
  paid: styles.badgeGreen,
  reversed: styles.badgeRed,
};
