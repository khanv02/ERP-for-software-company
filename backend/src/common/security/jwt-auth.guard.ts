import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { isUserRole, type PermissionCode, type Profile } from '@erp/shared';
import type { AuthenticatedRequest } from './auth.types.js';
import { DatabaseService } from '../infra/database.service.js';
import { ALLOW_INVITED_KEY, IS_PUBLIC_KEY } from './decorators.js';
import { AppException } from '../http/errors.js';
import { AUTH_PROFILE_KEY, RedisService } from '../infra/redis.service.js';

export const SESSION_COOKIE_NAME = 'erp_session';

const AUTH_PROFILE_TTL_SEC = 180;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WEAK_JWT_SECRETS = new Set([
  'dev-erp-jwt-secret-change-me-in-production',
  'change-me',
  'secret',
]);

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('Missing or insecure JWT_SECRET environment variable');
  }
  if (process.env.NODE_ENV === 'production' && WEAK_JWT_SECRETS.has(secret)) {
    throw new Error('Refusing to start in production with a default/placeholder JWT_SECRET');
  }
  return secret;
}

interface AuthProfileRow {
  id: string;
  email: string;
  role: string;
  status: Profile['status'];
  user_is_active: boolean;
  permissions?: PermissionCode[];
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(req);
    if (!token) {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Authentication required');
    }

    let userId: string;
    let tokenIssuedAtMs: number | undefined;
    try {
      const verified = jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
      }) as (JwtPayload & { iatMs?: number }) | string;

      if (
        typeof verified === 'string' ||
        typeof verified.sub !== 'string' ||
        !UUID_RE.test(verified.sub)
      ) {
        throw new Error('Invalid subject');
      }
      userId = verified.sub;
      tokenIssuedAtMs =
        typeof verified.iatMs === 'number'
          ? verified.iatMs
          : typeof verified.iat === 'number'
            ? verified.iat * 1000
            : undefined;
    } catch {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Invalid or expired session');
    }

    const profileKey = AUTH_PROFILE_KEY(userId);
    const [revokedBefore, cachedProfile] = await Promise.all([
      this.redis.getUserRevokedBefore(userId),
      this.redis.getJson<AuthProfileRow>(profileKey),
    ]);
    if (
      revokedBefore !== null &&
      tokenIssuedAtMs !== undefined &&
      tokenIssuedAtMs < revokedBefore
    ) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'SESSION_REVOKED',
        'Session has been revoked; please sign in again',
      );
    }

    let profile = cachedProfile;
    // Treat pre-Phase-2 cached entries without `permissions[]` as stale cache misses
    if (!profile || !Array.isArray(profile.permissions)) {
      const res = await this.db.adminQuery<AuthProfileRow>(
        `SELECT
           p.id,
           p.email,
           p.role,
           p.status,
           u.is_active AS user_is_active,
           coalesce(array_agg(rp.permission_code ORDER BY rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions
         FROM public.profiles p
         JOIN public.users u ON u.id = p.id
         LEFT JOIN public.role_permissions rp ON rp.role_slug = p.role
         WHERE p.id = $1
         GROUP BY p.id, p.email, p.role, p.status, u.is_active`,
        [userId],
      );
      profile = res.rows[0] ?? null;
      if (profile && isUserRole(profile.role)) {
        await this.redis.setJson(profileKey, profile, AUTH_PROFILE_TTL_SEC);
      }
    }

    if (!profile || !isUserRole(profile.role)) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'User profile not provisioned');
    }

    if (profile.status === 'inactive' || !profile.user_is_active) {
      throw new AppException(HttpStatus.FORBIDDEN, 'ACCOUNT_INACTIVE', 'User account is inactive');
    }

    const allowInvited = this.reflector.getAllAndOverride<boolean>(ALLOW_INVITED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (profile.status === 'invited' && !allowInvited) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_NOT_ACTIVATED',
        'Account must be activated by setting a new password before accessing this resource',
      );
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      status: profile.status,
      permissions: Array.isArray(profile.permissions) ? profile.permissions : [],
    };

    return true;
  }

  private extractToken(req: AuthenticatedRequest): string | null {
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
      return cookieToken.trim();
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const bearer = authHeader.slice(7).trim();
      if (bearer.length > 0) return bearer;
    }

    return null;
  }
}
