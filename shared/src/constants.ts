export const ROLES = [
  'admin',
  'hr',
  'finance',
  'pm',
  'employee',
] as const;

export type UserRole = (typeof ROLES)[number];

export const APPROVAL_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'locked',
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APP_ROUTES = [
  '/dashboard',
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
    '/admin',
    '/master-data',
    '/hr',
    '/projects',
    '/transactions',
    '/reports',
    '/my-workspace',
  ],
  hr: ['/dashboard', '/master-data', '/hr', '/reports', '/my-workspace'],
  finance: [
    '/dashboard',
    '/master-data',
    '/transactions',
    '/reports',
    '/my-workspace',
  ],
  pm: ['/dashboard', '/projects', '/reports', '/my-workspace'],
  employee: ['/my-workspace'],
};
