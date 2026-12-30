import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionCode, UserRole } from '@erp/shared';
import type { AuthenticatedRequest, AuthUser } from './auth.types.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';
export const PERMISSIONS_KEY = 'permissions';
export const ALLOW_INVITED_KEY = 'allowInvited';

/** Bypass JwtAuthGuard for public endpoints such as GET /health and POST /api/v1/auth/login. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Allow `status = 'invited'` users to access activation / password-change endpoints. */
export const AllowInvited = () => SetMetadata(ALLOW_INVITED_KEY, true);

/** Restrict route to specific roles enforced by RolesGuard (backward compatibility). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** Restrict route to users holding ANY of the specified dynamic permissions (PBAC). */
export const RequirePermission = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** Inject authenticated user from request context. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new Error('CurrentUser used on an unauthenticated route');
    }
    return req.user;
  },
);
