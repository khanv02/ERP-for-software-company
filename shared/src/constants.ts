export const SYSTEM_ROLES = [
  'admin',
  'hr',
  'finance',
  'pm',
  'employee',
] as const;

export type SystemRole = (typeof SYSTEM_ROLES)[number];

/** Backward-compatible alias for the 5 built-in system roles. */
export const ROLES = SYSTEM_ROLES;

/** Dynamic role slug — includes the 5 system roles, `executive`, and admin-created custom roles. */
export type UserRole = string;

export const ROLE_SLUG_RE = /^[a-z][a-z0-9_-]{1,31}$/;

export function isSystemRole(value: unknown): value is SystemRole {
  return typeof value === 'string' && (SYSTEM_ROLES as readonly string[]).includes(value);
}

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && ROLE_SLUG_RE.test(value);
}

/** Orthogonal permission catalog enforced identically in NestJS, PostgreSQL RLS, and Next.js. */
export const PERMISSIONS = [
  // Admin
  'admin:users',
  'admin:roles',
  'admin:settings',
  'admin:audit_logs',
  // Master Data
  'master_data:departments:read',
  'master_data:departments:write',
  'master_data:accounts:read',
  'master_data:accounts:write',
  // HR & Payroll
  'hr:directory:read',
  'hr:profiles:read',
  'hr:leaves:approve',
  'hr:payroll:manage',
  // Projects (PSA)
  'projects:read_all',
  'projects:manage_own',
  'projects:manage_all',
  'projects:bill',
  // Finance & GL
  'finance:invoices:read',
  'finance:invoices:write',
  'finance:invoices:approve',
  'finance:journals:read',
  'finance:journals:write',
  // Reports & BI
  'reports:dashboard',
  'reports:finance',
  'reports:hr',
  'reports:projects',
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number];

export type PermissionDomain =
  | 'admin'
  | 'master_data'
  | 'hr'
  | 'projects'
  | 'finance'
  | 'reports';

export interface PermissionCatalogItem {
  code: PermissionCode;
  domain: PermissionDomain;
  labelEn: string;
  labelVi: string;
}

export const PERMISSION_CATALOG: readonly PermissionCatalogItem[] = [
  { code: 'admin:users', domain: 'admin', labelEn: 'Manage Users & Provisioning', labelVi: 'Quản lý & cấp phát tài khoản' },
  { code: 'admin:roles', domain: 'admin', labelEn: 'Manage Roles & Permissions', labelVi: 'Quản lý vai trò & phân quyền' },
  { code: 'admin:settings', domain: 'admin', labelEn: 'Edit Company Settings', labelVi: 'Cập nhật cấu hình công ty' },
  { code: 'admin:audit_logs', domain: 'admin', labelEn: 'View Audit Logs', labelVi: 'Xem nhật ký Audit Logs' },

  { code: 'master_data:departments:read', domain: 'master_data', labelEn: 'Read Departments', labelVi: 'Xem phòng ban' },
  { code: 'master_data:departments:write', domain: 'master_data', labelEn: 'Manage Departments', labelVi: 'Thêm/sửa phòng ban' },
  { code: 'master_data:accounts:read', domain: 'master_data', labelEn: 'Read Chart of Accounts', labelVi: 'Xem hệ thống tài khoản (CoA)' },
  { code: 'master_data:accounts:write', domain: 'master_data', labelEn: 'Manage Chart of Accounts', labelVi: 'Thêm/sửa tài khoản kế toán' },

  { code: 'hr:directory:read', domain: 'hr', labelEn: 'Read Staff Directory', labelVi: 'Xem danh bạ nhân sự' },
  { code: 'hr:profiles:read', domain: 'hr', labelEn: 'Read Full HR Profiles & Rates', labelVi: 'Xem hồ sơ lương & phép đầy đủ' },
  { code: 'hr:leaves:approve', domain: 'hr', labelEn: 'Approve / Reject Leaves', labelVi: 'Duyệt / từ chối nghỉ phép' },
  { code: 'hr:payroll:manage', domain: 'hr', labelEn: 'Manage & Lock Payroll Periods', labelVi: 'Quản lý & khóa kỳ lương' },

  { code: 'projects:read_all', domain: 'projects', labelEn: 'View All Projects & Tasks', labelVi: 'Xem toàn bộ dự án & công việc' },
  { code: 'projects:manage_own', domain: 'projects', labelEn: 'Manage Own Projects & Approve TS', labelVi: 'Quản lý dự án phụ trách & duyệt TS' },
  { code: 'projects:manage_all', domain: 'projects', labelEn: 'Manage All Projects & Approve TS', labelVi: 'Quản lý mọi dự án & duyệt TS' },
  { code: 'projects:bill', domain: 'projects', labelEn: 'Generate AR Invoices from Hours', labelVi: 'Xuất hóa đơn AR từ timesheet' },

  { code: 'finance:invoices:read', domain: 'finance', labelEn: 'View AR / AP Invoices', labelVi: 'Xem hóa đơn AR / AP' },
  { code: 'finance:invoices:write', domain: 'finance', labelEn: 'Create & Edit Draft Invoices', labelVi: 'Tạo & sửa hóa đơn nháp' },
  { code: 'finance:invoices:approve', domain: 'finance', labelEn: 'Approve, Pay & Credit-Note Invoices', labelVi: 'Duyệt, thanh toán & hoàn hóa đơn' },
  { code: 'finance:journals:read', domain: 'finance', labelEn: 'View General Ledger Journals', labelVi: 'Xem sổ cái bút toán kép' },
  { code: 'finance:journals:write', domain: 'finance', labelEn: 'Post Manual Journal Entries', labelVi: 'Ghi bút toán kép thủ công' },

  { code: 'reports:dashboard', domain: 'reports', labelEn: 'Access Role Dashboard', labelVi: 'Truy cập Dashboard tổng quan' },
  { code: 'reports:finance', domain: 'reports', labelEn: 'View P&L, Aging & Margin Reports', labelVi: 'Xem P&L, tuổi nợ & lãi gộp' },
  { code: 'reports:hr', domain: 'reports', labelEn: 'View Department Cost & HR Utilization', labelVi: 'Xem chi phí phòng ban & tải HR' },
  { code: 'reports:projects', domain: 'reports', labelEn: 'View Project Hours & Profitability', labelVi: 'Xem giờ dự án & biên lợi nhuận' },
];

export const DEFAULT_ROLE_PERMISSIONS: Readonly<Record<string, readonly PermissionCode[]>> = {
  admin: [...PERMISSIONS],
  hr: [
    'master_data:departments:read',
    'master_data:departments:write',
    'master_data:accounts:read',
    'hr:directory:read',
    'hr:profiles:read',
    'hr:leaves:approve',
    'hr:payroll:manage',
    'projects:read_all',
    'reports:dashboard',
    'reports:hr',
    'reports:projects',
  ],
  finance: [
    'master_data:departments:read',
    'master_data:accounts:read',
    'master_data:accounts:write',
    'projects:read_all',
    'projects:bill',
    'finance:invoices:read',
    'finance:invoices:write',
    'finance:invoices:approve',
    'finance:journals:read',
    'finance:journals:write',
    'reports:dashboard',
    'reports:finance',
    'reports:projects',
  ],
  pm: [
    'master_data:departments:read',
    'hr:directory:read',
    'projects:manage_own',
    'projects:bill',
    'reports:dashboard',
    'reports:projects',
  ],
  employee: [],
  executive: [
    'admin:audit_logs',
    'master_data:departments:read',
    'master_data:accounts:read',
    'hr:directory:read',
    'hr:profiles:read',
    'projects:read_all',
    'finance:invoices:read',
    'finance:journals:read',
    'reports:dashboard',
    'reports:finance',
    'reports:hr',
    'reports:projects',
  ],
};

export const APPROVAL_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'locked',
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const INVOICE_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'locked',
  'paid',
  'reversed',
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const APP_ROUTES = [
  '/dashboard',
  '/calendar',
  '/admin',
  '/master-data',
  '/hr',
  '/projects',
  '/transactions',
  '/reports',
  '/my-workspace',
] as const;

export type AppRoute = (typeof APP_ROUTES)[number];

function hasAny(perms: readonly PermissionCode[], required: readonly PermissionCode[]): boolean {
  return required.some((p) => perms.includes(p));
}

export function getRoutesForPermissions(permissions: readonly PermissionCode[]): AppRoute[] {
  const routes: AppRoute[] = [];
  if (permissions.includes('reports:dashboard')) {
    routes.push('/dashboard');
  }
  routes.push('/calendar');
  if (hasAny(permissions, ['admin:users', 'admin:roles', 'admin:settings', 'admin:audit_logs'])) {
    routes.push('/admin');
  }
  if (hasAny(permissions, ['master_data:departments:read', 'master_data:accounts:read'])) {
    routes.push('/master-data');
  }
  if (hasAny(permissions, ['hr:profiles:read', 'hr:leaves:approve', 'hr:payroll:manage'])) {
    routes.push('/hr');
  }
  if (hasAny(permissions, ['projects:read_all', 'projects:manage_own', 'projects:manage_all'])) {
    routes.push('/projects');
  }
  if (hasAny(permissions, ['finance:invoices:read', 'finance:journals:read'])) {
    routes.push('/transactions');
  }
  if (hasAny(permissions, ['reports:finance', 'reports:hr', 'reports:projects'])) {
    routes.push('/reports');
  }
  routes.push('/my-workspace');
  return routes;
}

export function getDefaultRouteForPermissions(permissions: readonly PermissionCode[]): AppRoute {
  return permissions.includes('reports:dashboard') ? '/dashboard' : '/my-workspace';
}

export function canAccessRouteWithPermissions(
  permissions: readonly PermissionCode[],
  pathname: string,
): boolean {
  if (pathname === '/') return permissions.includes('reports:dashboard');
  return getRoutesForPermissions(permissions).some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/** Static route map retained for built-in defaults & Dev Mode convenience. */
export const ROLE_ROUTES: Record<string, readonly AppRoute[]> = {
  admin: getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.admin),
  hr: getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.hr),
  finance: getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.finance),
  pm: getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.pm),
  employee: getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.employee),
  executive: getRoutesForPermissions(DEFAULT_ROLE_PERMISSIONS.executive),
};

export function getDefaultRoute(role: UserRole): AppRoute {
  return getDefaultRouteForPermissions(DEFAULT_ROLE_PERMISSIONS[role] ?? []);
}

/** `/` is the role landing page; every other path must be permitted by role permissions (V2). */
export function canAccessRoute(role: UserRole, pathname: string): boolean {
  return canAccessRouteWithPermissions(DEFAULT_ROLE_PERMISSIONS[role] ?? [], pathname);
}
