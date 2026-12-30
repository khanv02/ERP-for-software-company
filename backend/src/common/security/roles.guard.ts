import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionCode, UserRole } from '@erp/shared';
import type { AuthenticatedRequest } from './auth.types.js';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY, ROLES_KEY } from './decorators.js';
import { hasAnyPermission } from './permissions.js';
import { AppException } from '../http/errors.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const requiredPermissions = this.reflector.getAllAndOverride<PermissionCode[] | undefined>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (requiredPermissions && requiredPermissions.length > 0) {
      if (!req.user || !hasAnyPermission(req.user, requiredPermissions)) {
        throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Insufficient permissions');
      }
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    if (!req.user || !requiredRoles.includes(req.user.role)) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Insufficient role permissions');
    }
    return true;
  }
}
