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
