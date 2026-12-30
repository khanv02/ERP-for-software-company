import type { Request } from 'express';
import type { PermissionCode, Profile, UserRole } from '@erp/shared';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: Profile['status'];
  permissions?: readonly PermissionCode[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
