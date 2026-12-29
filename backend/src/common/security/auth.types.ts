import type { Request } from 'express';
import type { Profile, UserRole } from '@erp/shared';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: Profile['status'];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
