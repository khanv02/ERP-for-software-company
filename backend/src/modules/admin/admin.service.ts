import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type {
  AuditLog,
  AuditLogQuery,
  CompanySettings,
  CreateRoleInput,
  CursorQuery,
  InviteUserInput,
  Paginated,
  PermissionCode,
  Profile,
  RoleDefinition,
  UpdateRoleInput,
  UpdateUserInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { hasPermission } from '../../common/security/permissions.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { AppException, assertNonEmptyPatch } from '../../common/http/errors.js';
import { OutboxService } from '../../common/infra/outbox.service.js';
import { hashPassword } from '../../common/security/password.js';
import { AUTH_PROFILE_KEY, COMPANY_SETTINGS_KEY, RedisService } from '../../common/infra/redis.service.js';

interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  role: Profile['role'];
  department_id: string | null;
  position: string | null;
  contract_type: Profile['contractType'];
  annual_leave_balance: string | number;
  hourly_rate_usd: string | number;
  status: Profile['status'];
  created_at: string;
}

interface ProfileDirectoryRow {
  id: string;
  full_name: string;
  email: string;
  role: Profile['role'];
  department_id: string | null;
  status: Profile['status'];
  created_at: string;
}

interface CompanySettingsRow {
  company_name: string;
  email_domain: string;
  card_brand: string;
}

interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface RoleRow {
  slug: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permissions: PermissionCode[];
  user_count: string | number;
  created_at: string;
  updated_at: string;
}

function toRoleDefinition(row: RoleRow): RoleDefinition {
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    isSystem: Boolean(row.is_system),
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    userCount: Number(row.user_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const COMPANY_SETTINGS_TTL_SEC = 600;

const DEFAULT_SETTINGS: CompanySettings = {
  companyName: '',
  emailDomain: 'software.com',
  cardBrand: 'Software Corp',
};

const PROFILE_COLUMNS =
  'id, full_name, email, role, department_id, contract_type, annual_leave_balance, hourly_rate_usd, position, status, created_at';

const PROFILE_DIRECTORY_COLUMNS =
  'id, full_name, email, role, department_id, status, created_at';

const AUDIT_LOG_COLUMNS =
  'id, actor_id, actor_email, actor_role, action, entity_type, entity_id, before_data, after_data, metadata, created_at';

const ROLE_AGG_SQL = `SELECT
  r.slug,
  r.name,
  r.description,
  r.is_system,
  r.created_at,
  r.updated_at,
  coalesce(array_agg(DISTINCT rp.permission_code ORDER BY rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions,
  count(DISTINCT p.id)::int AS user_count
FROM public.roles r
LEFT JOIN public.role_permissions rp ON rp.role_slug = r.slug
LEFT JOIN public.profiles p ON p.role = r.slug`;

const ROLE_AGG_GROUP_BY =
  'GROUP BY r.slug, r.name, r.description, r.is_system, r.created_at, r.updated_at';

function toCompanySettings(row: CompanySettingsRow): CompanySettings {
  return {
    companyName: row.company_name,
    emailDomain: row.email_domain,
    cardBrand: row.card_brand,
  };
}

function toDirectoryProfile(row: ProfileDirectoryRow): Profile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    departmentId: row.department_id,
    position: null,
    contractType: 'full_time',
    annualLeaveBalance: 0,
    hourlyRateUsd: 0,
    status: row.status,
  };
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    departmentId: row.department_id,
    position: row.position,
    contractType: row.contract_type,
    annualLeaveBalance: Number(row.annual_leave_balance),
    hourlyRateUsd: Number(row.hourly_rate_usd),
    status: row.status,
  };
}

function toAuditLog(row: AuditLogRow): AuditLog {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeData: row.before_data,
    afterData: row.after_data,
    metadata: row.metadata,
    createdAt: row.created_at,
  };
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  async getMe(user: AuthUser): Promise<Profile> {
    // Reuse permissions already cached by JwtAuthGuard; join public.roles in the same query (1 pool).
    const res = await this.db.withUserTransaction(user.id, (client) =>
      client.query<ProfileRow & { role_name: string | null }>(
        `SELECT p.id, p.full_name, p.email, p.role, p.department_id, p.contract_type,
                p.annual_leave_balance, p.hourly_rate_usd, p.position, p.status, p.created_at,
                r.name AS role_name
         FROM public.profiles p
         LEFT JOIN public.roles r ON r.slug = p.role
         WHERE p.id = $1`,
        [user.id],
      ),
    );
    const row = res.rows[0];
    if (!row) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'User profile not found');
    }
    return {
      ...toProfile(row),
      ...(row.role_name ? { roleName: row.role_name } : {}),
      permissions: Array.isArray(user.permissions) ? [...user.permissions] : [],
    };
  }

  async listUsers(user: AuthUser, query: CursorQuery): Promise<Paginated<Profile>> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.q) {
      params.push(buildIlikePattern(query.q));
      where.push(
        unaccentLike("full_name || ' ' || email || ' ' || coalesce(position, '')", params.length),
      );
    }

    if (!hasPermission(user, 'hr:profiles:read')) {
      // Least-privilege projection: callers without hr:profiles:read get only directory fields,
      // never hourly_rate_usd or annual_leave_balance.
      return this.db.withAdminTransaction(async (client) => {
        const { items, meta } = await paginateQuery<ProfileDirectoryRow>(client, {
          baseSql: `SELECT ${PROFILE_DIRECTORY_COLUMNS} FROM public.profiles`,
          where,
          params,
          query,
        });
        return { data: items.map(toDirectoryProfile), meta };
      });
    }

    return this.db.withUserTransaction(user.id, async (client) => {
      const { items, meta } = await paginateQuery<ProfileRow>(client, {
        baseSql: `SELECT ${PROFILE_COLUMNS} FROM public.profiles`,
        where,
        params,
        query,
      });
      return { data: items.map(toProfile), meta };
    });
  }

  async inviteUser(
    actor: AuthUser,
    input: InviteUserInput,
  ): Promise<{ user: Profile; temporaryPassword?: string }> {
    const email = input.email.trim().toLowerCase();
    const autoGenerated = !input.temporaryPassword && !input.password;
    const initialPassword =
      input.temporaryPassword ?? input.password ?? randomBytes(24).toString('base64url');
    const initialStatus: Profile['status'] =
      input.temporaryPassword || !input.password ? 'invited' : 'active';
    const passwordHash = await hashPassword(initialPassword);
    const hourlyRateUsd = input.hourlyRateUsd ?? 0;
    const annualLeaveBalance = input.annualLeaveBalance ?? 12;

    const created = await this.db.withAdminTransaction(async (client) => {
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO public.users (email, password_hash, is_active)
         VALUES ($1, $2, true)
         RETURNING id`,
        [email, passwordHash],
      );
      const userId = userRes.rows[0].id;

      const profileRes = await client.query<ProfileRow>(
        `INSERT INTO public.profiles (
           id, email, full_name, role, department_id, position, contract_type,
           hourly_rate_usd, annual_leave_balance, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING ${PROFILE_COLUMNS}`,
        [
          userId,
          email,
          input.fullName,
          input.role,
          input.departmentId,
          input.position,
          input.contractType,
          hourlyRateUsd,
          annualLeaveBalance,
          initialStatus,
        ],
      );

      const profile = toProfile(profileRes.rows[0]);
      await this.audit.record(
        {
          actor,
          action: 'user.create',
          entityType: 'user',
          entityId: profile.id,
          afterData: profile as unknown as Record<string, unknown>,
        },
        client,
      );
      // Zero plaintext passwords persisted in outbox_events JSONB
      await this.outbox.enqueue(
        'email.invite',
        {
          to: profile.email,
          fullName: profile.fullName,
          role: profile.role,
        },
        client,
      );

      return profile;
    });

    this.outbox.nudge();
    await this.redis.bumpReportsVersion();

    return {
      user: created,
      ...(initialStatus === 'invited' && autoGenerated ? { temporaryPassword: initialPassword } : {}),
    };
  }

  async updateUser(user: AuthUser, id: string, input: UpdateUserInput): Promise<Profile> {
    const patch: Record<string, unknown> = {};
    if (input.fullName !== undefined) patch.full_name = input.fullName;
    if (input.role !== undefined) patch.role = input.role;
    if (input.departmentId !== undefined) patch.department_id = input.departmentId;
    if (input.position !== undefined) patch.position = input.position;
    if (input.contractType !== undefined) patch.contract_type = input.contractType;
    if (input.hourlyRateUsd !== undefined) patch.hourly_rate_usd = input.hourlyRateUsd;
    if (input.annualLeaveBalance !== undefined) {
      patch.annual_leave_balance = input.annualLeaveBalance;
    }
    if (input.status !== undefined) patch.status = input.status;

    assertNonEmptyPatch(patch);

    // Prevent self role downgrade or self deactivation (Audit #3)
    if (id === user.id && (input.role !== undefined || input.status !== undefined)) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'SELF_MODIFICATION_FORBIDDEN',
        'Administrators cannot change their own role or account status',
      );
    }

    const { before, after, shouldRevoke, revokedMs } = await this.db.withAdminTransaction(async (client) => {
      const existingRes = await client.query<ProfileRow>(
        `SELECT ${PROFILE_COLUMNS} FROM public.profiles WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'User not found');
      }

      const nextRole = input.role ?? existing.role;
      const nextStatus = input.status ?? existing.status;

      // Guarantee at least one active administrator remains (lock all active admins to block write-skew)
      if (
        existing.role === 'admin' &&
        existing.status === 'active' &&
        (nextRole !== 'admin' || nextStatus !== 'active')
      ) {
        const adminsRes = await client.query<{ id: string }>(
          `SELECT id
           FROM public.profiles
           WHERE role = 'admin' AND status = 'active'
           ORDER BY id
           FOR UPDATE`,
        );
        if (adminsRes.rows.length < 2) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'LAST_ADMIN_PROTECTED',
            'Cannot demote or deactivate the last active administrator',
          );
        }
      }

      const keys = Object.keys(patch);
      const setSql = keys.map((col, idx) => `${col} = $${idx + 1}`).join(', ');
      const values = keys.map((col) => patch[col]);
      values.push(id);

      const updatedRes = await client.query<ProfileRow>(
        `UPDATE public.profiles SET ${setSql} WHERE id = $${values.length} RETURNING ${PROFILE_COLUMNS}`,
        values,
      );

      const revoke =
        input.status === 'inactive' ||
        (existing.status === 'active' && input.status === 'invited') ||
        (input.role !== undefined && input.role !== existing.role);

      let dbRevokedMs: number | null = null;
      if (input.status !== undefined && revoke) {
        const revRes = await client.query<{ revoked_ms: string }>(
          `UPDATE public.users
           SET is_active = $1,
               sessions_revoked_at = greatest(
                 coalesce(sessions_revoked_at, to_timestamp(0)) + interval '1 millisecond',
                 clock_timestamp()
               ),
               updated_at = now()
           WHERE id = $2
           RETURNING floor(extract(epoch from sessions_revoked_at) * 1000)::bigint AS revoked_ms`,
          [input.status !== 'inactive', id],
        );
        dbRevokedMs = Number(revRes.rows[0]?.revoked_ms ?? Date.now());
      } else if (input.status !== undefined) {
        await client.query(
          'UPDATE public.users SET is_active = $1, updated_at = now() WHERE id = $2',
          [input.status !== 'inactive', id],
        );
      } else if (revoke) {
        const revRes = await client.query<{ revoked_ms: string }>(
          `UPDATE public.users
           SET sessions_revoked_at = greatest(
             coalesce(sessions_revoked_at, to_timestamp(0)) + interval '1 millisecond',
             clock_timestamp()
           ),
           updated_at = now()
           WHERE id = $1
           RETURNING floor(extract(epoch from sessions_revoked_at) * 1000)::bigint AS revoked_ms`,
          [id],
        );
        dbRevokedMs = Number(revRes.rows[0]?.revoked_ms ?? Date.now());
      }

      const beforeProfile = toProfile(existing);
      const afterProfile = toProfile(updatedRes.rows[0]);

      await this.audit.record(
        {
          actor: user,
          action: 'user.update',
          entityType: 'user',
          entityId: id,
          beforeData: beforeProfile as unknown as Record<string, unknown>,
          afterData: afterProfile as unknown as Record<string, unknown>,
          metadata: revoke ? { sessionsRevoked: true } : null,
        },
        client,
      );

      return { before: beforeProfile, after: afterProfile, shouldRevoke: revoke, revokedMs: dbRevokedMs };
    });

    if (shouldRevoke) {
      await this.redis.revokeUserSessions(id, revokedMs ?? Date.now());
    }
    await Promise.all([
      this.redis.invalidateAuthProfile(id),
      this.redis.bumpReportsVersion(),
    ]);

    return after;
  }

  async getCompanySettings(user: AuthUser): Promise<CompanySettings> {
    const cached = await this.redis.getJson<CompanySettings>(COMPANY_SETTINGS_KEY);
    if (cached) return cached;

    const settings = await this.db.withUserTransaction(user.id, async (client) => {
      const res = await client.query<CompanySettingsRow>(
        'SELECT company_name, email_domain, card_brand FROM public.company_settings WHERE id = true',
      );
      return res.rows[0] ? toCompanySettings(res.rows[0]) : DEFAULT_SETTINGS;
    });

    await this.redis.setJson(COMPANY_SETTINGS_KEY, settings, COMPANY_SETTINGS_TTL_SEC);
    return settings;
  }

  async replaceCompanySettings(
    user: AuthUser,
    input: CompanySettings,
  ): Promise<CompanySettings> {
    const normalizedDomain = input.emailDomain.trim().replace(/^@+/, '').toLowerCase();
    const { before, after } = await this.db.withUserTransaction(user.id, async (client) => {
      const prevRes = await client.query<CompanySettingsRow>(
        'SELECT company_name, email_domain, card_brand FROM public.company_settings WHERE id = true',
      );
      const beforeSettings = prevRes.rows[0] ? toCompanySettings(prevRes.rows[0]) : DEFAULT_SETTINGS;

      const res = await client.query<CompanySettingsRow>(
        `INSERT INTO public.company_settings (
           id, company_name, email_domain, card_brand, updated_at, updated_by
         )
         VALUES (true, $1, $2, $3, now(), $4)
         ON CONFLICT (id) DO UPDATE SET
           company_name = EXCLUDED.company_name,
           email_domain = EXCLUDED.email_domain,
           card_brand = EXCLUDED.card_brand,
           updated_at = EXCLUDED.updated_at,
           updated_by = EXCLUDED.updated_by
         RETURNING company_name, email_domain, card_brand`,
        [
          input.companyName.trim(),
          normalizedDomain || DEFAULT_SETTINGS.emailDomain,
          input.cardBrand.trim() || DEFAULT_SETTINGS.cardBrand,
          user.id,
        ],
      );
      const updatedSettings = toCompanySettings(res.rows[0]);
      await this.audit.record(
        {
          actor: user,
          action: 'company_settings.update',
          entityType: 'company_settings',
          beforeData: beforeSettings as unknown as Record<string, unknown>,
          afterData: updatedSettings as unknown as Record<string, unknown>,
        },
        client,
      );
      return { before: beforeSettings, after: updatedSettings };
    });

    await this.redis.del(COMPANY_SETTINGS_KEY);

    return after;
  }

  private async fetchRoleBySlug(client: PoolClient, slug: string): Promise<RoleRow | null> {
    const res = await client.query<RoleRow>(
      `${ROLE_AGG_SQL} WHERE r.slug = $1 ${ROLE_AGG_GROUP_BY}`,
      [slug],
    );
    return res.rows[0] ?? null;
  }

  async listRoles(): Promise<RoleDefinition[]> {
    const res = await this.db.adminQuery<RoleRow>(
      `${ROLE_AGG_SQL} ${ROLE_AGG_GROUP_BY} ORDER BY r.is_system DESC, r.slug ASC`,
    );
    return res.rows.map(toRoleDefinition);
  }

  async createRole(actor: AuthUser, input: CreateRoleInput): Promise<RoleDefinition> {
    const uniquePerms = [...new Set(input.permissions)];
    const created = await this.db.withAdminTransaction(async (client) => {
      await client.query(
        `INSERT INTO public.roles (slug, name, description, is_system)
         VALUES ($1, $2, $3, false)`,
        [input.slug, input.name.trim(), input.description?.trim() || null],
      );
      if (uniquePerms.length > 0) {
        await client.query(
          `INSERT INTO public.role_permissions (role_slug, permission_code)
           SELECT $1, unnest($2::text[])
           ON CONFLICT DO NOTHING`,
          [input.slug, uniquePerms],
        );
      }
      const row = await this.fetchRoleBySlug(client, input.slug);
      const roleDef = toRoleDefinition(row!);
      await this.audit.record(
        {
          actor,
          action: 'role.create',
          entityType: 'role',
          afterData: roleDef as unknown as Record<string, unknown>,
        },
        client,
      );
      return roleDef;
    });

    return created;
  }

  async updateRole(
    actor: AuthUser,
    slug: string,
    input: UpdateRoleInput,
  ): Promise<RoleDefinition> {
    assertNonEmptyPatch(input as Record<string, unknown>);

    const { before, after, affectedUserIds } = await this.db.withAdminTransaction(async (client) => {
      const existing = await this.fetchRoleBySlug(client, slug);
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Role not found');
      }

      if (slug === 'admin' && input.permissions !== undefined) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SYSTEM_ROLE_PROTECTED',
          'Permissions on the built-in admin role cannot be modified',
        );
      }

      const nextName = input.name !== undefined ? input.name.trim() : existing.name;
      const nextDesc =
        input.description !== undefined
          ? (input.description?.trim() || null)
          : existing.description;

      await client.query(
        `UPDATE public.roles
         SET name = $1, description = $2, updated_at = now()
         WHERE slug = $3`,
        [nextName, nextDesc, slug],
      );

      if (input.permissions !== undefined) {
        const uniquePerms = [...new Set(input.permissions)];
        await client.query('DELETE FROM public.role_permissions WHERE role_slug = $1', [slug]);
        if (uniquePerms.length > 0) {
          await client.query(
            `INSERT INTO public.role_permissions (role_slug, permission_code)
             SELECT $1, unnest($2::text[])
             ON CONFLICT DO NOTHING`,
            [slug, uniquePerms],
          );
        }
      }

      const usersRes = await client.query<{ id: string }>(
        'SELECT id FROM public.profiles WHERE role = $1',
        [slug],
      );

      const updated = await this.fetchRoleBySlug(client, slug);
      const beforeDef = toRoleDefinition(existing);
      const afterDef = toRoleDefinition(updated!);
      const affectedIds = usersRes.rows.map((u) => u.id);

      await this.audit.record(
        {
          actor,
          action: 'role.update',
          entityType: 'role',
          beforeData: beforeDef as unknown as Record<string, unknown>,
          afterData: afterDef as unknown as Record<string, unknown>,
          metadata: { invalidatedUsers: affectedIds.length },
        },
        client,
      );

      return {
        before: beforeDef,
        after: afterDef,
        affectedUserIds: affectedIds,
      };
    });

    // Immediately invalidate cached permission sets for every user assigned this role in 1 DEL RTT
    await Promise.all([
      this.redis.delMany(affectedUserIds.map((uid) => AUTH_PROFILE_KEY(uid))),
      this.redis.bumpReportsVersion(),
    ]);

    return after;
  }

  async deleteRole(actor: AuthUser, slug: string): Promise<{ slug: string; deleted: true }> {
    const before = await this.db.withAdminTransaction(async (client) => {
      const existing = await this.fetchRoleBySlug(client, slug);
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Role not found');
      }
      if (existing.is_system) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SYSTEM_ROLE_PROTECTED',
          'Built-in system roles cannot be deleted',
        );
      }
      if (Number(existing.user_count) > 0) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'ROLE_IN_USE',
          `Cannot delete role "${slug}" while ${existing.user_count} user(s) are assigned to it`,
        );
      }

      await client.query('DELETE FROM public.roles WHERE slug = $1', [slug]);
      const roleDef = toRoleDefinition(existing);
      await this.audit.record(
        {
          actor,
          action: 'role.delete',
          entityType: 'role',
          beforeData: roleDef as unknown as Record<string, unknown>,
        },
        client,
      );
      return roleDef;
    });

    return { slug, deleted: true };
  }

  async listAuditLogs(user: AuthUser, query: AuditLogQuery): Promise<Paginated<AuditLog>> {
    return this.db.withUserTransaction(user.id, async (client) => {
      const where: string[] = [];
      const params: unknown[] = [];

      if (query.entityType) {
        params.push(query.entityType);
        where.push(`entity_type = $${params.length}`);
      }
      if (query.action) {
        params.push(query.action);
        where.push(`action = $${params.length}`);
      }

      const { items, meta } = await paginateQuery<AuditLogRow>(client, {
        baseSql: `SELECT ${AUDIT_LOG_COLUMNS} FROM public.audit_logs`,
        where,
        params,
        query,
      });

      return { data: items.map(toAuditLog), meta };
    });
  }
}
