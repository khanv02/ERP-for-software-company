import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { UserRole } from '@erp/shared';
import type { AuthenticatedRequest, AuthUser } from './auth.types.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

/** Bypass JwtAuthGuard for public endpoints such as GET /health. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restrict route to specific roles enforced by RolesGuard (V2). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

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
