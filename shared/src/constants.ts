export const ROLES = [
  'admin',
  'hr',
  'finance',
  'pm',
  'employee',
] as const;

export type UserRole = (typeof ROLES)[number];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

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

export const ROLE_ROUTES: Record<UserRole, readonly AppRoute[]> = {
  admin: [
    '/dashboard',
    '/calendar',
    '/admin',
    '/master-data',
    '/hr',
    '/projects',
    '/transactions',
    '/reports',
    '/my-workspace',
  ],
  hr: ['/dashboard', '/calendar', '/master-data', '/hr', '/reports', '/my-workspace'],
  finance: [
    '/dashboard',
    '/calendar',
    '/master-data',
    '/transactions',
    '/reports',
    '/my-workspace',
  ],
  pm: ['/dashboard', '/calendar', '/projects', '/reports', '/my-workspace'],
  employee: ['/my-workspace', '/calendar'],
};

export function getDefaultRoute(role: UserRole): AppRoute {
  return role === 'employee' ? '/my-workspace' : '/dashboard';
}

/** `/` is the role landing page; every other path must be listed in ROLE_ROUTES (V2). */
export function canAccessRoute(role: UserRole, pathname: string): boolean {
  if (pathname === '/') return role !== 'employee';
  return ROLE_ROUTES[role].some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}
