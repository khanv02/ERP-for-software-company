import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CookieOptions } from 'express';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import {
  isUserRole,
  type ChangePasswordInput,
  type LoginInput,
  type PermissionCode,
  type Profile,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { AppException } from '../../common/http/errors.js';
import { getJwtSecret, SESSION_COOKIE_NAME } from '../../common/security/jwt-auth.guard.js';
import { hashPassword, verifyPassword } from '../../common/security/password.js';
import { AUTH_FAIL_KEY, RedisService } from '../../common/infra/redis.service.js';

export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export function getSessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    maxAge: SESSION_MAX_AGE_MS,
  };
}

export function getClearSessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
  };
}

interface AuthLookupRow {
  id: string;
  password_hash: string;
  user_is_active: boolean;
  full_name: string;
  email: string;
  role: string;
  role_name?: string;
  permissions?: PermissionCode[];
  department_id: string | null;
  position: string | null;
  contract_type: Profile['contractType'];
  annual_leave_balance: string | number;
  hourly_rate_usd: string | number;
  status: Profile['status'];
  sessions_revoked_at_ms?: number | string | null;
  db_now_ms?: number | string | null;
}

function toProfile(row: AuthLookupRow): Profile {
  if (!isUserRole(row.role)) {
    throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Invalid user role');
  }
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    ...(row.role_name ? { roleName: row.role_name } : {}),
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    departmentId: row.department_id,
    position: row.position,
    contractType: row.contract_type,
    annualLeaveBalance: Number(row.annual_leave_balance),
    hourlyRateUsd: Number(row.hourly_rate_usd),
    status: row.status,
  };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  signSessionToken(
    profile: Pick<Profile, 'id' | 'email' | 'role'>,
    iatMs = Date.now(),
    jti = randomUUID(),
  ): string {
    const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as SignOptions['expiresIn'];
    return jwt.sign(
      { sub: profile.id, email: profile.email, role: profile.role, iatMs, jti },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn },
    );
  }

  getCookieName(): string {
    return SESSION_COOKIE_NAME;
  }

  /**
   * Revoke an incoming session token on logout.
   * Revokes only the token's `jti` when present (single-device logout);
   * falls back to user-wide revocation for legacy tokens without `jti`.
   */
  async revokeToken(token: string | null): Promise<void> {
    if (!token) return;
    try {
      const verified = jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
      }) as (JwtPayload & { jti?: string }) | string;
      if (typeof verified === 'string') return;
      const jti = typeof verified.jti === 'string' && verified.jti.trim().length > 0
        ? verified.jti.trim()
        : null;
      if (jti && typeof this.redis.revokeTokenJti === 'function') {
        const remainingSec =
          typeof verified.exp === 'number'
            ? Math.max(1, Math.ceil(verified.exp - Date.now() / 1000))
            : Math.ceil(SESSION_MAX_AGE_MS / 1000);
        await this.redis.revokeTokenJti(jti, remainingSec);
        return;
      }
      if (typeof verified.sub === 'string' && verified.sub.length > 0) {
        await this.redis.revokeUserSessions(verified.sub);
      }
    } catch {
      // Ignore already-invalid or expired tokens during logout
    }
  }

  /**
   * Revoke every active session across all devices (PostgreSQL-persisted + Redis).
   */
  async logoutAll(authUser: AuthUser): Promise<void> {
    const revokedMs = await this.db.withAdminTransaction(async (client) => {
      const res = await client.query<{ revoked_ms: string }>(
        `UPDATE public.users
         SET sessions_revoked_at = greatest(
           coalesce(sessions_revoked_at, to_timestamp(0)) + interval '1 millisecond',
           clock_timestamp()
         ),
         updated_at = now()
         WHERE id = $1
         RETURNING floor(extract(epoch from sessions_revoked_at) * 1000)::bigint AS revoked_ms`,
        [authUser.id],
      );
      const ms = Number(res.rows[0]?.revoked_ms ?? Date.now());
      await this.audit.record(
        {
          actor: { id: authUser.id, email: authUser.email, role: authUser.role },
          action: 'auth.logout_all',
          entityType: 'auth',
          entityId: authUser.id,
        },
        client,
      );
      return ms;
    });

    await Promise.all([
      this.redis.revokeUserSessions(authUser.id, revokedMs),
      this.redis.invalidateAuthProfile(authUser.id),
    ]);
  }

  async login(
    input: LoginInput,
  ): Promise<{ user: Profile; requiresPasswordChange: boolean; token: string }> {
    const email = input.email.trim().toLowerCase();
    const failKey = AUTH_FAIL_KEY(email);
    const rawFailCount = await this.redis.getString(failKey);
    if (rawFailCount !== null && Number(rawFailCount) >= LOGIN_MAX_ATTEMPTS) {
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        'ACCOUNT_LOCKED',
        'Too many failed login attempts. Please try again later.',
      );
    }

    const res = await this.db.adminQuery<AuthLookupRow>(
      `SELECT
         u.id,
         u.password_hash,
         u.is_active AS user_is_active,
         floor(extract(epoch from u.sessions_revoked_at) * 1000)::bigint AS sessions_revoked_at_ms,
         floor(extract(epoch from clock_timestamp()) * 1000)::bigint AS db_now_ms,
         p.full_name,
         p.email,
         p.role,
         r.name AS role_name,
         coalesce(array_agg(rp.permission_code ORDER BY rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions,
         p.department_id,
         p.position,
         p.contract_type,
         p.annual_leave_balance,
         p.hourly_rate_usd,
         p.status
       FROM public.users u
       JOIN public.profiles p ON p.id = u.id
       LEFT JOIN public.roles r ON r.slug = p.role
       LEFT JOIN public.role_permissions rp ON rp.role_slug = p.role
       WHERE lower(u.email) = $1
       GROUP BY u.id, u.password_hash, u.is_active, u.sessions_revoked_at, p.full_name, p.email, p.role, r.name,
                p.department_id, p.position, p.contract_type, p.annual_leave_balance, p.hourly_rate_usd, p.status
       LIMIT 1`,
      [email],
    );

    const row = res.rows[0];
    if (!row || !(await verifyPassword(input.password, row.password_hash))) {
      await this.redis.incrWithTtl(failKey, LOGIN_LOCKOUT_MS);
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }

    if (!row.user_is_active || row.status === 'inactive') {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_INACTIVE',
        'User account is inactive',
      );
    }

    const user = toProfile(row);
    await this.redis.del(failKey);
    const revokedMs =
      row.sessions_revoked_at_ms !== null && row.sessions_revoked_at_ms !== undefined
        ? Number(row.sessions_revoked_at_ms)
        : 0;
    const dbNowMs =
      row.db_now_ms !== null && row.db_now_ms !== undefined
        ? Number(row.db_now_ms)
        : Date.now();
    const baseMs = Number.isFinite(dbNowMs) ? dbNowMs : Date.now();
    const iatMs =
      Number.isFinite(revokedMs) && revokedMs > 0
        ? Math.max(baseMs, revokedMs + 1)
        : baseMs;
    const token = this.signSessionToken(user, iatMs);
    await this.audit.record({
      actor: { id: user.id, email: user.email, role: user.role },
      action: 'auth.login',
      entityType: 'auth',
      entityId: user.id,
      afterData: { status: user.status, requiresPasswordChange: user.status === 'invited' },
    });
    return {
      user,
      requiresPasswordChange: user.status === 'invited',
      token,
    };
  }

  async changePassword(
    authUser: AuthUser,
    input: ChangePasswordInput,
  ): Promise<{ user: Profile; token: string }> {
    const { user: updatedUser, activated, revokedMs } = await this.db.withAdminTransaction(async (client) => {
      const res = await client.query<AuthLookupRow>(
        `SELECT
           u.id,
           u.password_hash,
           u.is_active AS user_is_active,
           p.full_name,
           p.email,
           p.role,
           r.name AS role_name,
           p.department_id,
           p.position,
           p.contract_type,
           p.annual_leave_balance,
           p.hourly_rate_usd,
           p.status
         FROM public.users u
         JOIN public.profiles p ON p.id = u.id
         LEFT JOIN public.roles r ON r.slug = p.role
         WHERE u.id = $1
         FOR UPDATE OF u, p`,
        [authUser.id],
      );

      const row = res.rows[0];
      if (row) {
        const permRes = await client.query<{ permission_code: PermissionCode }>(
          'SELECT permission_code FROM public.role_permissions WHERE role_slug = $1 ORDER BY permission_code ASC',
          [row.role],
        );
        row.permissions = permRes.rows.map((p) => p.permission_code);
      }
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'User account not found');
      }
      if (!row.user_is_active || row.status === 'inactive') {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'ACCOUNT_INACTIVE',
          'User account is inactive',
        );
      }

      if (row.status === 'active') {
        if (!input.currentPassword) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            'CURRENT_PASSWORD_REQUIRED',
            'Current password is required',
          );
        }
        if (!(await verifyPassword(input.currentPassword, row.password_hash))) {
          throw new AppException(
            HttpStatus.UNAUTHORIZED,
            'INVALID_CREDENTIALS',
            'Current password is incorrect',
          );
        }
      }

      const newHash = await hashPassword(input.newPassword);
      const revRes = await client.query<{ revoked_ms: string }>(
        `UPDATE public.users
         SET password_hash = $1,
             sessions_revoked_at = greatest(
               coalesce(sessions_revoked_at, to_timestamp(0)) + interval '1 millisecond',
               clock_timestamp()
             ),
             updated_at = now()
         WHERE id = $2
         RETURNING floor(extract(epoch from sessions_revoked_at) * 1000)::bigint AS revoked_ms`,
        [newHash, authUser.id],
      );
      const dbRevokedMs = Number(revRes.rows[0]?.revoked_ms ?? Date.now());

      const wasInvited = row.status === 'invited';
      if (wasInvited) {
        await client.query(
          "UPDATE public.profiles SET status = 'active' WHERE id = $1 AND status = 'invited'",
          [authUser.id],
        );
        row.status = 'active';
      }

      const profile = toProfile(row);
      await this.audit.record(
        {
          actor: { id: profile.id, email: profile.email, role: profile.role },
          action: 'auth.change_password',
          entityType: 'auth',
          entityId: profile.id,
          afterData: { status: profile.status },
        },
        client,
      );

      return { user: profile, activated: wasInvited, revokedMs: dbRevokedMs };
    });

    // Invalidate cached profile (e.g. invited -> active), bump reports if headcount changed, and revoke older tokens
    await this.redis.invalidateAuthProfile(authUser.id);
    if (activated) {
      await this.redis.bumpReportsVersion();
    }
    await this.redis.revokeUserSessions(authUser.id, revokedMs);
    const token = this.signSessionToken(updatedUser, revokedMs + 1);

    return { user: updatedUser, token };
  }
}
