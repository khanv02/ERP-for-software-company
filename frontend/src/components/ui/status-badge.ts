import type { ApprovalStatus } from '@erp/shared';
import styles from './data-page.module.css';

export const approvalStatusTone: Record<ApprovalStatus, string> = {
  draft: styles.badgeMuted,
  submitted: styles.badgeAmber,
  approved: styles.badgeGreen,
  rejected: styles.badgeRed,
  locked: styles.badgeBlue,
};
