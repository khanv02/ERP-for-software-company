import type { Account } from '@erp/shared';

export interface DepartmentRecord {
  id: string;
  code: string;
  nameEn: string;
  nameVi: string;
  catEn: string;
  catVi: string;
  balanceUsd: number;
  isActive: boolean;
}

export interface AccountRecord {
  id: string;
  code: string;
  nameEn: string;
  nameVi: string;
  type: Account['type'];
  systemCode: Account['systemCode'];
  catEn: string;
  catVi: string;
  balanceUsd: number;
  isActive: boolean;
}

export const ACCOUNT_TYPE_LABELS: Record<Account['type'], { en: string; vi: string }> = {
  asset: { en: 'Asset', vi: 'Tài sản' },
  liability: { en: 'Liability', vi: 'Nợ phải trả' },
  equity: { en: 'Equity', vi: 'Vốn chủ sở hữu' },
  revenue: { en: 'Revenue', vi: 'Doanh thu' },
  expense: { en: 'Expense', vi: 'Chi phí' },
};

export const INITIAL_DEPARTMENTS: DepartmentRecord[] = [
  { id: '22222222-2222-4222-8222-222222222201', code: 'EXEC', nameEn: 'Executive', nameVi: 'Ban điều hành', catEn: 'Operations', catVi: 'Vận hành', balanceUsd: 18000, isActive: true },
  { id: '22222222-2222-4222-8222-222222222202', code: 'HRM', nameEn: 'Human Resources', nameVi: 'Nhân sự', catEn: 'Operations', catVi: 'Vận hành', balanceUsd: 8400, isActive: true },
  { id: '22222222-2222-4222-8222-222222222203', code: 'FIN', nameEn: 'Finance & Accounting', nameVi: 'Tài chính - Kế toán', catEn: 'Operations', catVi: 'Vận hành', balanceUsd: 9800, isActive: true },
  { id: '22222222-2222-4222-8222-222222222204', code: 'ENG', nameEn: 'Software Engineering', nameVi: 'Kỹ thuật phần mềm', catEn: 'Delivery', catVi: 'Sản xuất', balanceUsd: 42000, isActive: true },
  { id: '22222222-2222-4222-8222-222222222205', code: 'QAT', nameEn: 'QA & Test Automation', nameVi: 'Kiểm thử & Tự động hóa', catEn: 'Delivery', catVi: 'Sản xuất', balanceUsd: 11200, isActive: true },
  { id: '22222222-2222-4222-8222-222222222206', code: 'DES', nameEn: 'Product Design (UI/UX)', nameVi: 'Thiết kế sản phẩm (UI/UX)', catEn: 'Delivery', catVi: 'Sản xuất', balanceUsd: 9600, isActive: true },
  { id: '22222222-2222-4222-8222-222222222207', code: 'PMO', nameEn: 'Project Management', nameVi: 'Quản lý dự án', catEn: 'Delivery', catVi: 'Sản xuất', balanceUsd: 14500, isActive: true },
];

export const INITIAL_ACCOUNTS: AccountRecord[] = [
  { id: '77777777-7777-4777-8777-777777777701', code: '1110', nameEn: 'Cash & Bank', nameVi: 'Tiền mặt & Ngân hàng', type: 'asset', systemCode: 'cash', catEn: 'Asset', catVi: 'Tài sản', balanceUsd: 68450, isActive: true },
  { id: '77777777-7777-4777-8777-777777777702', code: '1200', nameEn: 'Accounts Receivable', nameVi: 'Phải thu khách hàng', type: 'asset', systemCode: 'ar', catEn: 'Asset', catVi: 'Tài sản', balanceUsd: 21500, isActive: true },
  { id: '77777777-7777-4777-8777-777777777703', code: '1500', nameEn: 'IT Equipment & Workstations', nameVi: 'Thiết bị công nghệ & Máy trạm', type: 'asset', systemCode: null, catEn: 'Asset', catVi: 'Tài sản', balanceUsd: 18400, isActive: true },
  { id: '77777777-7777-4777-8777-777777777704', code: '2100', nameEn: 'Accounts Payable', nameVi: 'Phải trả nhà cung cấp', type: 'liability', systemCode: 'ap', catEn: 'Liability', catVi: 'Nợ phải trả', balanceUsd: 8900, isActive: true },
  { id: '77777777-7777-4777-8777-777777777705', code: '3100', nameEn: 'Retained Earnings', nameVi: 'Lợi nhuận giữ lại', type: 'equity', systemCode: null, catEn: 'Equity', catVi: 'Vốn chủ sở hữu', balanceUsd: 54000, isActive: true },
  { id: '77777777-7777-4777-8777-777777777706', code: '4100', nameEn: 'Software Service Revenue', nameVi: 'Doanh thu dịch vụ phần mềm', type: 'revenue', systemCode: null, catEn: 'Revenue', catVi: 'Doanh thu', balanceUsd: 112000, isActive: true },
  { id: '77777777-7777-4777-8777-777777777707', code: '5100', nameEn: 'Engineering Payroll', nameVi: 'Chi phí lương kỹ thuật', type: 'expense', systemCode: null, catEn: 'Expense', catVi: 'Chi phí', balanceUsd: 49600, isActive: true },
  { id: '77777777-7777-4777-8777-777777777708', code: '5200', nameEn: 'Cloud & SaaS Licenses', nameVi: 'Chi phí Cloud & Bản quyền SaaS', type: 'expense', systemCode: null, catEn: 'Expense', catVi: 'Chi phí', balanceUsd: 14700, isActive: true },
];
