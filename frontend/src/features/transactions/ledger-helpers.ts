import type { Invoice } from '@erp/shared';
import type { AccountRecord } from '@/features/master-data/mock-data';
import {
  invoiceList as INITIAL_INVOICE_MOCK,
  type JournalEntry as UiJournalEntry,
} from './mock-data';

type MockInvoiceItem = (typeof INITIAL_INVOICE_MOCK)[number];

export interface InteractiveInvoice extends MockInvoiceItem {
  apiId?: string;
  direction?: Invoice['direction'];
  offsetAccountId?: string;
  status: 'submitted' | 'approved';
}

export const INITIAL_INTERACTIVE_INVOICES: InteractiveInvoice[] = INITIAL_INVOICE_MOCK.map(
  (inv, idx) => ({
    ...inv,
    direction: idx % 2 === 0 ? 'ar' : 'ap',
    status: idx === 0 ? 'submitted' : 'approved',
  }),
);

/** Normal-balance sign rule: asset/expense increase on debit; liability/equity/revenue on credit. */
export function applyLineToAccount(
  acc: AccountRecord,
  debitUsd: number,
  creditUsd: number,
): AccountRecord {
  const delta =
    acc.type === 'asset' || acc.type === 'expense'
      ? debitUsd - creditUsd
      : creditUsd - debitUsd;
  return { ...acc, balanceUsd: Number((acc.balanceUsd + delta).toFixed(2)) };
}

export function buildAutoInvoiceJournal(
  nextJeId: number,
  inv: InteractiveInvoice,
  accounts: readonly AccountRecord[],
): {
  entry: UiJournalEntry;
  controlAccount?: AccountRecord;
  offsetAccount?: AccountRecord;
  isAr: boolean;
} {
  const isAr = (inv.direction ?? 'ar') === 'ar';
  const controlAccount = accounts.find((a) => a.systemCode === (isAr ? 'ar' : 'ap'));
  const offsetAccount =
    accounts.find((a) => a.id === inv.offsetAccountId) ??
    accounts.find((a) => a.type === (isAr ? 'revenue' : 'expense'));

  const entry: UiJournalEntry = {
    id: nextJeId,
    date: inv.date,
    referenceNo: `INV-AUTO-${inv.id}`,
    descriptionEn: `Auto-posted from invoice: ${inv.recipient}`,
    descriptionVi: `Tự động hạch toán hóa đơn: ${inv.recipient}`,
    amount: inv.totalUsd,
    status: 'posted',
    lines: isAr
      ? [
          {
            accountEn: controlAccount
              ? `${controlAccount.code} ${controlAccount.nameEn}`
              : '1200 Accounts Receivable',
            accountVi: controlAccount
              ? `${controlAccount.code} ${controlAccount.nameVi}`
              : '1200 Phải thu khách hàng',
            debit: inv.totalUsd,
            credit: 0,
          },
          {
            accountEn: offsetAccount
              ? `${offsetAccount.code} ${offsetAccount.nameEn}`
              : '4100 Software Service Revenue',
            accountVi: offsetAccount
              ? `${offsetAccount.code} ${offsetAccount.nameVi}`
              : '4100 Doanh thu dịch vụ phần mềm',
            debit: 0,
            credit: inv.totalUsd,
          },
        ]
      : [
          {
            accountEn: offsetAccount
              ? `${offsetAccount.code} ${offsetAccount.nameEn}`
              : '5200 Cloud & SaaS Licenses',
            accountVi: offsetAccount
              ? `${offsetAccount.code} ${offsetAccount.nameVi}`
              : '5200 Chi phí Cloud & SaaS',
            debit: inv.totalUsd,
            credit: 0,
          },
          {
            accountEn: controlAccount
              ? `${controlAccount.code} ${controlAccount.nameEn}`
              : '2100 Accounts Payable',
            accountVi: controlAccount
              ? `${controlAccount.code} ${controlAccount.nameVi}`
              : '2100 Phải trả nhà cung cấp',
            debit: 0,
            credit: inv.totalUsd,
          },
        ],
  };

  return { entry, controlAccount, offsetAccount, isAr };
}
