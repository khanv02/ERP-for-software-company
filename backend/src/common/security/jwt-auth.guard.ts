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
import { setRequestActor } from '../observability/request-context.js';
import { extractSessionToken, SESSION_COOKIE_NAME } from './token.js';

export { SESSION_COOKIE_NAME };

const AUTH_PROFILE_TTL_SEC = 180;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WEAK_JWT_SECRETS = new Set([
  'dev-erp-jwt-secret-change-me-in-production',
  'replace-with-a-secure-random-64-char-hex-secret',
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
  sessions_revoked_at_ms?: number | string | null;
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
    const token = extractSessionToken(req);
    if (!token) {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Authentication required');
    }

    let userId: string;
    let tokenIssuedAtMs: number | undefined;
    let jti: string | undefined;
    try {
      const verified = jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
      }) as (JwtPayload & { iatMs?: number; jti?: string }) | string;

      if (
        typeof verified === 'string' ||
        typeof verified.sub !== 'string' ||
        !UUID_RE.test(verified.sub)
      ) {
        throw new Error('Invalid subject');
      }
      userId = verified.sub;
      jti =
        typeof verified.jti === 'string' && verified.jti.trim().length > 0
          ? verified.jti.trim()
          : undefined;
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
    const [revokedBefore, jtiRevoked, cachedProfile] = await Promise.all([
      this.redis.getUserRevokedBefore(userId),
      jti && typeof this.redis.isTokenJtiRevoked === 'function'
        ? this.redis.isTokenJtiRevoked(jti)
        : Promise.resolve(false),
      this.redis.getJson<AuthProfileRow>(profileKey),
    ]);
    if (jtiRevoked) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'SESSION_REVOKED',
        'Session has been revoked; please sign in again',
      );
    }
    if (
      revokedBefore !== null &&
      tokenIssuedAtMs !== undefined &&
      tokenIssuedAtMs <= revokedBefore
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
           floor(extract(epoch from u.sessions_revoked_at) * 1000)::bigint AS sessions_revoked_at_ms,
           coalesce(array_agg(rp.permission_code ORDER BY rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions
         FROM public.profiles p
         JOIN public.users u ON u.id = p.id
         LEFT JOIN public.role_permissions rp ON rp.role_slug = p.role
         WHERE p.id = $1
         GROUP BY p.id, p.email, p.role, p.status, u.is_active, u.sessions_revoked_at`,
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

    const dbRevokedMs =
      profile.sessions_revoked_at_ms !== null && profile.sessions_revoked_at_ms !== undefined
        ? Number(profile.sessions_revoked_at_ms)
        : null;
    const validDbRevokedMs = dbRevokedMs !== null && Number.isFinite(dbRevokedMs) ? dbRevokedMs : null;
    const effectiveRevokedBefore = Math.max(revokedBefore ?? -1, validDbRevokedMs ?? -1);
    if (
      effectiveRevokedBefore >= 0 &&
      tokenIssuedAtMs !== undefined &&
      tokenIssuedAtMs <= effectiveRevokedBefore
    ) {
      if (revokedBefore === null && validDbRevokedMs !== null) {
        await this.redis.revokeUserSessions(userId, validDbRevokedMs);
      }
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'SESSION_REVOKED',
        'Session has been revoked; please sign in again',
      );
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
    setRequestActor(profile.id, profile.role);

    return true;
  }
}
