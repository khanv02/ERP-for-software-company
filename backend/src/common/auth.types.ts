import type { Request } from 'express';
import type { UserRole } from '@erp/shared';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: string;
  accessToken: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
