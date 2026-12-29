// Mock data for Transactions page; replace with backend finance API in SPEC.md T15.
import type { JOURNAL_STATUSES } from '@erp/shared';
import type { CategoryKey } from '@/features/dashboard/mock-data';

export type JournalStatus = (typeof JOURNAL_STATUSES)[number];

export interface JournalLine {
  accountEn: string;
  accountVi: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: number;
  date: string;
  referenceNo: string;
  descriptionEn: string;
  descriptionVi: string;
  amount: number;
  status: JournalStatus;
  lines: JournalLine[];
}

export const journalEntries: JournalEntry[] = [
  {
    id: 1,
    date: '2026-12-01',
    referenceNo: 'JV-2026-0101',
    descriptionEn: 'Apex Financial SG — Retainer Milestone Q4',
    descriptionVi: 'Apex Financial SG — Doanh thu phát triển phần mềm Q4',
    amount: 18500,
    status: 'posted',
    lines: [
      { accountEn: 'Accounts Receivable', accountVi: 'Phải thu khách hàng', debit: 18500, credit: 0 },
      { accountEn: 'Software Service Revenue', accountVi: 'Doanh thu dịch vụ phần mềm', debit: 0, credit: 18500 },
    ],
  },
  {
    id: 2,
    date: '2026-12-02',
    referenceNo: 'JV-2026-0102',
    descriptionEn: 'Cloud Infrastructure (AWS & PostgreSQL)',
    descriptionVi: 'Chi phí hạ tầng Cloud (AWS & PostgreSQL)',
    amount: 2270.5,
    status: 'posted',
    lines: [
      { accountEn: 'Cloud & SaaS Licenses', accountVi: 'Chi phí Cloud & Bản quyền SaaS', debit: 2270.5, credit: 0 },
      { accountEn: 'Cash & Bank', accountVi: 'Tiền mặt & Ngân hàng', debit: 0, credit: 2270.5 },
    ],
  },
  {
    id: 3,
    date: '2026-12-03',
    referenceNo: 'JV-2026-0103',
    descriptionEn: 'Engineering Workstations Procurement (MacBook Pro)',
    descriptionVi: 'Mua sắm máy trạm kỹ thuật (MacBook Pro)',
    amount: 6800,
    status: 'draft',
    lines: [
      { accountEn: 'IT Equipment', accountVi: 'Thiết bị công nghệ', debit: 6800, credit: 0 },
      { accountEn: 'Accounts Payable', accountVi: 'Phải trả nhà cung cấp', debit: 0, credit: 6800 },
    ],
  },
  {
    id: 4,
    date: '2026-12-04',
    referenceNo: 'JV-2026-0104',
    descriptionEn: 'Nordic Health AB — AI Assistant Sprint #4',
    descriptionVi: 'Nordic Health AB — Thanh toán AI Assistant đợt 4',
    amount: 12400,
    status: 'posted',
    lines: [
      { accountEn: 'Cash & Bank', accountVi: 'Tiền mặt & Ngân hàng', debit: 12400, credit: 0 },
      { accountEn: 'Accounts Receivable', accountVi: 'Phải thu khách hàng', debit: 0, credit: 12400 },
    ],
  },
  {
    id: 5,
    date: '2026-12-05',
    referenceNo: 'JV-2026-0105',
    descriptionEn: 'Monthly Office Lease & Utilities',
    descriptionVi: 'Chi phí thuê văn phòng & điện nước tháng 12',
    amount: 4100,
    status: 'draft',
    lines: [
      { accountEn: 'Office Rent Expense', accountVi: 'Chi phí thuê văn phòng', debit: 4100, credit: 0 },
      { accountEn: 'Accounts Payable', accountVi: 'Phải trả nhà cung cấp', debit: 0, credit: 4100 },
    ],
  },
  {
    id: 6,
    date: '2026-12-06',
    referenceNo: 'JV-2026-0106',
    descriptionEn: 'UI/UX Design Contractor — Milestone #2',
    descriptionVi: 'Thanh toán đối tác thiết kế UI/UX đợt 2',
    amount: 3200,
    status: 'posted',
    lines: [
      { accountEn: 'Contractor Expense', accountVi: 'Chi phí thuê ngoài', debit: 3200, credit: 0 },
      { accountEn: 'Cash & Bank', accountVi: 'Tiền mặt & Ngân hàng', debit: 0, credit: 3200 },
    ],
  },
  {
    id: 7,
    date: '2026-12-06',
    referenceNo: 'JV-2026-0107',
    descriptionEn: 'JetBrains & Figma Organization Annual Renewal',
    descriptionVi: 'Gia hạn bản quyền JetBrains & Figma hàng năm',
    amount: 1920,
    status: 'draft',
    lines: [
      { accountEn: 'Cloud & SaaS Licenses', accountVi: 'Chi phí Cloud & Bản quyền SaaS', debit: 1920, credit: 0 },
      { accountEn: 'Accounts Payable', accountVi: 'Phải trả nhà cung cấp', debit: 0, credit: 1920 },
    ],
  },
  {
    id: 8,
    date: '2026-12-07',
    referenceNo: 'JV-2026-0108',
    descriptionEn: 'November 2026 Engineering Payroll Disbursement',
    descriptionVi: 'Chi trả bảng lương kỹ thuật tháng 11/2026',
    amount: 24800,
    status: 'locked',
    lines: [
      { accountEn: 'Engineering Payroll', accountVi: 'Chi phí lương kỹ thuật', debit: 24800, credit: 0 },
      { accountEn: 'Cash & Bank', accountVi: 'Tiền mặt & Ngân hàng', debit: 0, credit: 24800 },
    ],
  },
];

export const invoiceList: {
  id: number;
  recipient: string;
  category: CategoryKey;
  date: string;
  totalUsd: number;
}[] = [
  { id: 1, recipient: 'Apex Financial SG', category: 'electronics', date: '2026-12-01', totalUsd: 18500 },
  { id: 2, recipient: 'Amazon Web Services', category: 'electronics', date: '2026-12-02', totalUsd: 1850 },
  { id: 3, recipient: 'Nordic Health AB', category: 'electronics', date: '2026-12-03', totalUsd: 12400 },
  { id: 4, recipient: 'GitHub Enterprise', category: 'shopping', date: '2026-12-04', totalUsd: 640 },
  { id: 5, recipient: 'Figma Organization', category: 'shopping', date: '2026-12-05', totalUsd: 540 },
  { id: 6, recipient: 'VinaCargo JSC', category: 'travel', date: '2026-12-05', totalUsd: 8900 },
  { id: 7, recipient: 'CloudDB Managed Postgres', category: 'electronics', date: '2026-12-06', totalUsd: 420.5 },
  { id: 8, recipient: 'Vercel Pro Hosting', category: 'electronics', date: '2026-12-07', totalUsd: 260 },
];

export const corporateCard = {
  brand: 'Software Corp',
  holder: 'Khang Pham',
  maskedNumber: '5789  ****  ****  2847',
  expiry: '06/28',
  balanceUsd: 15000,
  incomeUsd: 4200,
  expensesUsd: 9850,
  monthlyUsedUsd: 9850,
  monthlyLimitUsd: 15000,
};
