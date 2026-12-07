'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export type Locale = 'vi' | 'en';

export const TRANSLATIONS = {
  en: {
    nav: {
      homeAria: 'Back to Home',
      dashboard: 'Dashboard',
      admin: 'Administration',
      masterData: 'Master Data',
      hr: 'HR & People',
      projects: 'Projects',
      transactions: 'Transactions',
      reports: 'Reports',
      myWorkspace: 'My Workspace',
      logout: 'Logout',
    },
    topbar: {
      company: 'Software Company Management',
      searchPlaceholder: 'Search...',
      searchLabel: 'Search',
      messages: 'Messages',
      notifications: 'Notifications',
      role: 'Admin account',
      languageLabel: 'Switch language',
    },
    common: {
      searchPlaceholder: 'Search...',
      downloadCsv: 'Download CSV',
      export: 'Export',
      status: 'Status',
      actions: 'Actions',
      prevPage: 'Previous page',
      nextPage: 'Next page',
      noResults: 'No matching records found.',
    },
    dashboard: {
      wallet: 'Wallet',
      savings: 'Savings',
      totalExpenses: 'Total Expenses',
      totalInvestments: 'Total Investments',
      selectCurrency: 'Select Currency',
      prevCurrency: 'Previous currency',
      nextCurrency: 'Next currency',
      transactionHistory: 'Transaction History',
      recipient: 'Recipient',
      type: 'Category',
      date: 'Date',
      total: 'Total',
      dateRangeFilter: 'Date range filter',
      prevMonth: 'Previous month',
      nextMonth: 'Next month',
      prevYear: 'Previous year',
      nextYear: 'Next year',
      cancel: 'Cancel',
      filter: 'Filter',
      totalDistributions: 'Total Distributions',
      weeklyDistributionAria: 'Weekly distribution chart',
      months: [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
      ],
      weekdays: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
      shortDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      categories: {
        shopping: 'Shopping',
        food: 'Food & Dining',
        sport: 'Sports',
        electronics: 'Electronics',
        travel: 'Travel',
      },
    },
    transactionsPage: {
      generalJournal: 'General Journal',
      searchResults: 'Journal Entries',
      no: 'No.',
      date: 'Date',
      referenceNo: 'Reference No.',
      description: 'Description',
      amount: 'Amount',
      status: 'Status',
      accountName: 'Account Name',
      debit: 'Debit',
      credit: 'Credit',
      expandDetails: 'Toggle journal lines',
      editEntry: 'Edit entry',
      settings: 'Journal settings',
      invoice: 'Invoices',
      paymentsExpenses: 'Payments & Expenses',
      premiumAccount: 'PREMIUM ACCOUNT',
      cardHolder: 'Card holder',
      expireDate: 'Expire date',
      currentBalance: 'Current balance',
      income: 'Income',
      outcome: 'Expenses',
      deactivateCard: 'Deactivate Card',
      cardDeactivated: 'Card Deactivated',
      monthlyLimit: 'Monthly Limit',
      statuses: {
        posted: 'Posted',
        pending: 'Pending',
        draft: 'Draft',
      },
    },
    adminPage: {
      title: 'User & Role Administration',
      subtitle: 'Manage employee accounts, assigned roles, and system access.',
      addUser: 'Add User',
      name: 'Full Name',
      email: 'Email',
      department: 'Department',
      role: 'Role',
      status: 'Status',
      active: 'Active',
      invited: 'Invited',
    },
    masterDataPage: {
      title: 'Master Data',
      subtitle: 'Central chart of accounts, departments, and cost centers.',
      tabAccounts: 'Chart of Accounts',
      tabDepartments: 'Departments',
      code: 'Code',
      name: 'Account / Unit Name',
      category: 'Category',
      balance: 'Balance',
      status: 'Status',
      active: 'Active',
    },
    reportsPage: {
      title: 'Financial & Operations Reports',
      subtitle: 'Real-time overview of revenue, operating costs, and net margin.',
      revenue: 'Total Revenue',
      operatingCost: 'Operating Costs',
      netProfit: 'Net Profit',
      reportName: 'Report',
      period: 'Period',
      department: 'Scope',
      total: 'Amount',
      status: 'Status',
      ready: 'Ready',
      draft: 'Draft',
    },
    loginPage: {
      title: 'Sign In',
      subtitle: 'Use your company account to access the ERP workspace.',
      email: 'Work Email',
      password: 'Password',
      signIn: 'Sign In',
      signingIn: 'Signing in...',
      invalidInput: 'Enter a valid email and a password of at least 6 characters.',
      devHint: 'Supabase env is not configured yet. Pick a role to preview the workspace.',
      devRole: 'Preview Role',
      devEnter: 'Enter Workspace',
      inviteOnly: 'Invite-only access. Contact your Administrator for an account.',
    },
    approvalStatuses: {
      draft: 'Draft',
      submitted: 'Submitted',
      approved: 'Approved',
      rejected: 'Rejected',
      locked: 'Locked',
    },
    hrPage: {
      title: 'HR & People Operations',
      subtitle: 'Approve leave requests, review staff records, and lock monthly payroll periods.',
      totalEmployees: 'Total Employees',
      pendingLeaves: 'Pending Leaves',
      payrollPeriod: 'Current Payroll',
      tabLeaves: 'Leave Requests',
      tabDirectory: 'Employees',
      tabPayroll: 'Payroll Periods',
      employee: 'Employee',
      leaveType: 'Leave Type',
      dates: 'Dates',
      days: 'Days',
      position: 'Position',
      contract: 'Contract',
      leaveBalance: 'Leave Balance',
      hourlyRate: 'Rate / hr',
      periodKey: 'Period',
      open: 'Open',
      locked: 'Locked',
      approve: 'Approve',
      reject: 'Reject',
      lockPeriod: 'Close & Lock',
      lockModalTitle: 'Close Payroll Period',
      lockModalBody:
        'Locking this period freezes all approved timesheets and leave requests inside the date range. Locked records cannot be edited or deleted.',
      confirmLock: 'Confirm Lock',
      insufficientLeave: 'Employee does not have enough annual leave balance.',
      leaveTypes: {
        annual: 'Annual',
        sick: 'Sick',
        unpaid: 'Unpaid',
      },
      contracts: {
        full_time: 'Full-time',
        probation: 'Probation',
        contractor: 'Contractor',
      },
    },
  },
  vi: {
    nav: {
      homeAria: 'Về trang chủ',
      dashboard: 'Tổng quan',
      admin: 'Quản trị',
      masterData: 'Dữ liệu gốc',
      hr: 'Nhân sự (HR)',
      projects: 'Dự án (PM)',
      transactions: 'Giao dịch',
      reports: 'Báo cáo',
      myWorkspace: 'Cá nhân',
      logout: 'Đăng xuất',
    },
    topbar: {
      company: 'Quản trị Công ty Phần mềm',
      searchPlaceholder: 'Tìm kiếm...',
      searchLabel: 'Tìm kiếm',
      messages: 'Tin nhắn',
      notifications: 'Thông báo',
      role: 'Tài khoản quản trị',
      languageLabel: 'Chuyển ngôn ngữ',
    },
    common: {
      searchPlaceholder: 'Tìm kiếm...',
      downloadCsv: 'Tải CSV',
      export: 'Xuất file',
      status: 'Trạng thái',
      actions: 'Thao tác',
      prevPage: 'Trang trước',
      nextPage: 'Trang sau',
      noResults: 'Không có dữ liệu phù hợp.',
    },
    dashboard: {
      wallet: 'Ví tổng quan',
      savings: 'Tiết kiệm',
      totalExpenses: 'Tổng chi tiêu',
      totalInvestments: 'Tổng đầu tư',
      selectCurrency: 'Chọn tiền tệ',
      prevCurrency: 'Tiền tệ trước',
      nextCurrency: 'Tiền tệ sau',
      transactionHistory: 'Lịch sử giao dịch',
      recipient: 'Người nhận',
      type: 'Danh mục',
      date: 'Ngày',
      total: 'Tổng tiền',
      dateRangeFilter: 'Bộ lọc khoảng ngày',
      prevMonth: 'Tháng trước',
      nextMonth: 'Tháng sau',
      prevYear: 'Năm trước',
      nextYear: 'Năm sau',
      cancel: 'Hủy',
      filter: 'Lọc',
      totalDistributions: 'Phân bổ chi tiêu',
      weeklyDistributionAria: 'Biểu đồ phân bổ theo tuần',
      months: [
        'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
        'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
      ],
      weekdays: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
      shortDays: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
      categories: {
        shopping: 'Mua sắm',
        food: 'Ăn uống',
        sport: 'Thể thao',
        electronics: 'Điện tử',
        travel: 'Di chuyển',
      },
    },
    transactionsPage: {
      generalJournal: 'Sổ nhật ký chung',
      searchResults: 'Danh sách bút toán',
      no: 'STT',
      date: 'Ngày',
      referenceNo: 'Số chứng từ',
      description: 'Diễn giải',
      amount: 'Số tiền',
      status: 'Trạng thái',
      accountName: 'Tên tài khoản',
      debit: 'Nợ (Debit)',
      credit: 'Có (Credit)',
      expandDetails: 'Xem chi tiết bút toán',
      editEntry: 'Sửa bút toán',
      settings: 'Cài đặt sổ nhật ký',
      invoice: 'Hóa đơn',
      paymentsExpenses: 'Thanh toán & Chi phí',
      premiumAccount: 'TÀI KHOẢN DOANH NGHIỆP',
      cardHolder: 'Chủ thẻ',
      expireDate: 'Hết hạn',
      currentBalance: 'Số dư hiện tại',
      income: 'Thu nhập',
      outcome: 'Chi phí',
      deactivateCard: 'Tạm khóa thẻ',
      cardDeactivated: 'Thẻ đã khóa',
      monthlyLimit: 'Hạn mức tháng',
      statuses: {
        posted: 'Đã ghi sổ',
        pending: 'Chờ duyệt',
        draft: 'Nháp',
      },
    },
    adminPage: {
      title: 'Quản trị người dùng & Phân quyền',
      subtitle: 'Quản lý tài khoản nhân viên, vai trò và quyền truy cập hệ thống.',
      addUser: 'Thêm nhân sự',
      name: 'Họ và tên',
      email: 'Email',
      department: 'Phòng ban',
      role: 'Vai trò',
      status: 'Trạng thái',
      active: 'Hoạt động',
      invited: 'Đã mời',
    },
    masterDataPage: {
      title: 'Dữ liệu gốc',
      subtitle: 'Hệ thống tài khoản kế toán, phòng ban và trung tâm chi phí.',
      tabAccounts: 'Hệ thống tài khoản',
      tabDepartments: 'Phòng ban',
      code: 'Mã',
      name: 'Tên tài khoản / Đơn vị',
      category: 'Phân loại',
      balance: 'Số dư',
      status: 'Trạng thái',
      active: 'Đang dùng',
    },
    reportsPage: {
      title: 'Báo cáo Tài chính & Vận hành',
      subtitle: 'Tổng hợp doanh thu, chi phí vận hành và lợi nhuận theo thời gian thực.',
      revenue: 'Tổng doanh thu',
      operatingCost: 'Chi phí vận hành',
      netProfit: 'Lợi nhuận ròng',
      reportName: 'Tên báo cáo',
      period: 'Kỳ báo cáo',
      department: 'Phạm vi',
      total: 'Giá trị',
      status: 'Trạng thái',
      ready: 'Sẵn sàng',
      draft: 'Bản nháp',
    },
    loginPage: {
      title: 'Đăng nhập',
      subtitle: 'Sử dụng tài khoản nội bộ công ty để truy cập hệ thống ERP.',
      email: 'Email công ty',
      password: 'Mật khẩu',
      signIn: 'Đăng nhập',
      signingIn: 'Đang đăng nhập...',
      invalidInput: 'Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.',
      devHint: 'Chưa cấu hình biến môi trường Supabase. Chọn vai trò để vào chế độ xem thử.',
      devRole: 'Vai trò xem thử',
      devEnter: 'Vào hệ thống',
      inviteOnly: 'Tài khoản chỉ được cấp bởi Quản trị viên (không hỗ trợ tự đăng ký).',
    },
    approvalStatuses: {
      draft: 'Nháp',
      submitted: 'Chờ duyệt',
      approved: 'Đã duyệt',
      rejected: 'Từ chối',
      locked: 'Đã khóa sổ',
    },
    hrPage: {
      title: 'Quản trị Nhân sự (HR)',
      subtitle: 'Duyệt đơn nghỉ phép, theo dõi hồ sơ nhân viên và chốt khóa kỳ lương tháng.',
      totalEmployees: 'Tổng nhân sự',
      pendingLeaves: 'Đơn nghỉ chờ duyệt',
      payrollPeriod: 'Kỳ lương hiện tại',
      tabLeaves: 'Đơn nghỉ phép',
      tabDirectory: 'Nhân viên',
      tabPayroll: 'Kỳ lương',
      employee: 'Nhân viên',
      leaveType: 'Loại phép',
      dates: 'Thời gian',
      days: 'Số ngày',
      position: 'Chức danh',
      contract: 'Hợp đồng',
      leaveBalance: 'Phép còn lại',
      hourlyRate: 'Đơn giá / giờ',
      periodKey: 'Kỳ lương',
      open: 'Đang mở',
      locked: 'Đã khóa',
      approve: 'Duyệt',
      reject: 'Từ chối',
      lockPeriod: 'Chốt & Khóa',
      lockModalTitle: 'Chốt khóa kỳ lương',
      lockModalBody:
        'Sau khi khóa kỳ lương, toàn bộ timesheet và đơn nghỉ phép đã duyệt trong kỳ sẽ chuyển sang trạng thái khóa sổ và không thể sửa hay xóa.',
      confirmLock: 'Xác nhận khóa',
      insufficientLeave: 'Nhân viên không đủ số ngày phép năm còn lại.',
      leaveTypes: {
        annual: 'Phép năm',
        sick: 'Nghỉ ốm',
        unpaid: 'Không lương',
      },
      contracts: {
        full_time: 'Chính thức',
        probation: 'Thử việc',
        contractor: 'Cộng tác viên',
      },
    },
  },
} as const;

export type Translations = (typeof TRANSLATIONS)[Locale];

interface LanguageContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translations;
}

const STORAGE_KEY = 'erp-locale';

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('vi');

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') {
      setLocaleState(saved);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t: TRANSLATIONS[locale] }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
