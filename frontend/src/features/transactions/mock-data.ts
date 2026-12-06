// Mock data for Transactions page; replace with backend finance API once available.
import type { CategoryKey } from '@/features/dashboard/mock-data';

export type JournalStatus = 'posted' | 'pending' | 'draft';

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
    descriptionEn: 'Software Development Retainer - Q4',
    descriptionVi: 'Doanh thu dịch vụ phát triển phần mềm - Q4',
    amount: 15000,
    status: 'posted',
    lines: [
      { accountEn: 'Accounts Receivable', accountVi: 'Phải thu khách hàng', debit: 15000, credit: 0 },
      { accountEn: 'Service Revenue', accountVi: 'Doanh thu dịch vụ', debit: 0, credit: 15000 },
    ],
  },
  {
    id: 2,
    date: '2026-12-02',
    referenceNo: 'JV-2026-0102',
    descriptionEn: 'Cloud Infrastructure (AWS & Supabase)',
    descriptionVi: 'Chi phí hạ tầng Cloud (AWS & Supabase)',
    amount: 2450,
    status: 'posted',
    lines: [
      { accountEn: 'Cloud Hosting Expense', accountVi: 'Chi phí máy chủ Cloud', debit: 2450, credit: 0 },
      { accountEn: 'Cash & Bank', accountVi: 'Tiền gửi ngân hàng', debit: 0, credit: 2450 },
    ],
  },
  {
    id: 3,
    date: '2026-12-03',
    referenceNo: 'JV-2026-0103',
    descriptionEn: 'Engineering Workstations Procurement',
    descriptionVi: 'Mua sắm thiết bị làm việc đội kỹ thuật',
    amount: 6800,
    status: 'pending',
    lines: [
      { accountEn: 'IT Equipment', accountVi: 'Thiết bị công nghệ', debit: 6800, credit: 0 },
      { accountEn: 'Accounts Payable', accountVi: 'Phải trả nhà cung cấp', debit: 0, credit: 6800 },
    ],
  },
  {
    id: 4,
    date: '2026-12-04',
    referenceNo: 'JV-2026-0104',
    descriptionEn: 'UI/UX Contractor Milestone #2',
    descriptionVi: 'Thanh toán đối tác thiết kế UI/UX đợt 2',
    amount: 3200,
    status: 'posted',
    lines: [
      { accountEn: 'Contractor Expense', accountVi: 'Chi phí thuê ngoài', debit: 3200, credit: 0 },
      { accountEn: 'Cash & Bank', accountVi: 'Tiền gửi ngân hàng', debit: 0, credit: 3200 },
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
];

export const invoiceList: {
  id: number;
  recipient: string;
  category: CategoryKey;
  date: string;
  totalUsd: number;
}[] = [
  { id: 1, recipient: 'Tesco Market', category: 'shopping', date: '2026-12-01', totalUsd: 75.67 },
  { id: 2, recipient: 'ElectroMen Market', category: 'electronics', date: '2026-12-02', totalUsd: 250 },
  { id: 3, recipient: 'Giorgio Restaurant', category: 'food', date: '2026-12-03', totalUsd: 19.5 },
  { id: 4, recipient: 'John Matthew Kayne', category: 'sport', date: '2026-12-04', totalUsd: 350 },
  { id: 5, recipient: 'Ann Marlin', category: 'shopping', date: '2026-12-05', totalUsd: 430 },
];

export const corporateCard = {
  brand: 'cloudcash',
  holder: 'Mike Smith',
  maskedNumber: '5789  ****  ****  2847',
  expiry: '06/28',
  balanceUsd: 15000,
  incomeUsd: 4200,
  expensesUsd: 9850,
  monthlyUsedUsd: 9850,
  monthlyLimitUsd: 15000,
};
