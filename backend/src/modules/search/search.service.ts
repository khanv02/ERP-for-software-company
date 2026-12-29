import { Inject, Injectable } from '@nestjs/common';
import type { GlobalSearchQuery, SearchHit } from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { buildIlikePattern } from '../../common/cursor.js';
import { DatabaseService } from '../../common/database.service.js';
import { RedisService } from '../../common/redis.service.js';

const SEARCH_CACHE_TTL_SEC = 30;

@Injectable()
export class SearchService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async search(user: AuthUser, query: GlobalSearchQuery): Promise<SearchHit[]> {
    const version = await this.redis.getReportsVersion();
    const normalizedQ = query.q.trim().toLowerCase();
    const cacheKey = `search:v${version}:${user.role}:${user.id}:${query.limit}:${normalizedQ}`;

    const cached = await this.redis.getJson<SearchHit[]>(cacheKey);
    if (cached) return cached;

    const pattern = buildIlikePattern(query.q);
    const limit = query.limit;
    const hits: SearchHit[] = [];

    if (user.role === 'employee') {
      // Employee only accesses /my-workspace; return own timesheets/leaves via RLS + project directory codes.
      await this.db.withUserTransaction(user.id, async (client) => {
        const [tsRes, leaveRes] = await Promise.all([
          client.query<{ id: string; week_start: string; hours: string | number; note: string | null; status: string }>(
            `SELECT id, week_start::text AS week_start, hours, note, status
             FROM public.timesheets
             WHERE public.immutable_unaccent(lower(coalesce(note, '') || ' ' || status)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
             ORDER BY created_at DESC, id DESC
             LIMIT $2`,
            [pattern, limit],
          ),
          client.query<{ id: string; leave_type: string; start_date: string; reason: string | null; status: string }>(
            `SELECT id, leave_type, start_date::text AS start_date, reason, status
             FROM public.leave_requests
             WHERE public.immutable_unaccent(lower(leave_type || ' ' || coalesce(reason, '') || ' ' || status)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
             ORDER BY created_at DESC, id DESC
             LIMIT $2`,
            [pattern, limit],
          ),
        ]);

        for (const r of tsRes.rows) {
          hits.push({
            entityType: 'timesheet',
            id: r.id,
            title: `${r.week_start} · ${Number(r.hours)}h`,
            subtitle: r.note || 'Timesheet',
            badge: r.status,
            href: `/my-workspace?q=${encodeURIComponent(query.q)}`,
          });
        }
        for (const r of leaveRes.rows) {
          hits.push({
            entityType: 'leave_request',
            id: r.id,
            title: `${r.leave_type} · ${r.start_date}`,
            subtitle: r.reason || 'Leave request',
            badge: r.status,
            href: `/my-workspace?q=${encodeURIComponent(query.q)}`,
          });
        }
      });

      const projRes = await this.db.adminQuery<{ id: string; code: string; name: string; status: string }>(
        `SELECT id, code, name, status
         FROM public.projects
         WHERE public.immutable_unaccent(lower(code || ' ' || name)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [pattern, limit],
      );
      for (const r of projRes.rows) {
        hits.push({
          entityType: 'project',
          id: r.id,
          title: `${r.code} · ${r.name}`,
          subtitle: 'Project',
          badge: r.status,
          href: '/my-workspace',
        });
      }

      await this.redis.setJson(cacheKey, hits, SEARCH_CACHE_TTL_SEC);
      return hits;
    }

    await this.db.withUserTransaction(user.id, async (client) => {
      // Projects (admin, pm, finance, hr) — PM scoped strictly to own projects
      if (user.role === 'pm') {
        const res = await client.query<{ id: string; code: string; name: string; client_name: string; status: string }>(
          `SELECT id, code, name, client_name, status
           FROM public.projects
           WHERE pm_id = $3
             AND public.immutable_unaccent(lower(code || ' ' || name || ' ' || client_name)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit, user.id],
        );
        for (const r of res.rows) {
          hits.push({
            entityType: 'project',
            id: r.id,
            title: `${r.code} · ${r.name}`,
            subtitle: r.client_name,
            badge: r.status,
            href: `/projects?q=${encodeURIComponent(r.code)}`,
          });
        }
      } else {
        const res = await client.query<{ id: string; code: string; name: string; client_name: string; status: string }>(
          `SELECT id, code, name, client_name, status
           FROM public.projects
           WHERE public.immutable_unaccent(lower(code || ' ' || name || ' ' || client_name)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit],
        );
        const projectHref = user.role === 'admin' ? '/projects' : '/reports';
        for (const r of res.rows) {
          hits.push({
            entityType: 'project',
            id: r.id,
            title: `${r.code} · ${r.name}`,
            subtitle: r.client_name,
            badge: r.status,
            href: `${projectHref}?q=${encodeURIComponent(r.code)}`,
          });
        }
      }

      // Invoices & Journal Entries (admin, finance)
      if (user.role === 'admin' || user.role === 'finance') {
        const [invRes, jeRes] = await Promise.all([
          client.query<{ id: string; invoice_no: string; counterparty: string; direction: string; status: string }>(
            `SELECT id, invoice_no, counterparty, direction, status
             FROM public.invoices
             WHERE public.immutable_unaccent(lower(invoice_no || ' ' || counterparty || ' ' || status)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
             ORDER BY created_at DESC, id DESC
             LIMIT $2`,
            [pattern, limit],
          ),
          client.query<{ id: string; reference_no: string; description: string; status: string }>(
            `SELECT id, reference_no, description, status
             FROM public.journal_entries
             WHERE public.immutable_unaccent(lower(reference_no || ' ' || description || ' ' || status)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
             ORDER BY created_at DESC, id DESC
             LIMIT $2`,
            [pattern, limit],
          ),
        ]);

        for (const r of invRes.rows) {
          hits.push({
            entityType: 'invoice',
            id: r.id,
            title: `${r.invoice_no} · ${r.counterparty}`,
            subtitle: r.direction.toUpperCase(),
            badge: r.status,
            href: `/transactions?q=${encodeURIComponent(r.invoice_no)}`,
          });
        }
        for (const r of jeRes.rows) {
          hits.push({
            entityType: 'journal_entry',
            id: r.id,
            title: r.reference_no,
            subtitle: r.description,
            badge: r.status,
            href: `/transactions?q=${encodeURIComponent(r.reference_no)}`,
          });
        }
      }

      // Departments (roles with /master-data access: admin, hr, finance)
      if (user.role === 'admin' || user.role === 'hr' || user.role === 'finance') {
        const deptRes = await client.query<{ id: string; code: string; name: string; is_active: boolean }>(
          `SELECT id, code, name, is_active
           FROM public.departments
           WHERE public.immutable_unaccent(lower(code || ' ' || name)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit],
        );
        for (const r of deptRes.rows) {
          hits.push({
            entityType: 'department',
            id: r.id,
            title: `${r.code} · ${r.name}`,
            subtitle: 'Department',
            badge: r.is_active ? 'active' : 'inactive',
            href: `/master-data?tab=departments&q=${encodeURIComponent(r.code)}`,
          });
        }
      }

      // Accounts (admin, finance, hr)
      if (user.role === 'admin' || user.role === 'finance' || user.role === 'hr') {
        const accRes = await client.query<{ id: string; code: string; name: string; type: string }>(
          `SELECT id, code, name, type
           FROM public.accounts
           WHERE public.immutable_unaccent(lower(code || ' ' || name || ' ' || type)) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit],
        );
        for (const r of accRes.rows) {
          hits.push({
            entityType: 'account',
            id: r.id,
            title: `${r.code} · ${r.name}`,
            subtitle: r.type,
            href: `/master-data?tab=accounts&q=${encodeURIComponent(r.code)}`,
          });
        }
      }

      // Users / Profiles (admin, hr — via RLS)
      if (user.role === 'admin' || user.role === 'hr') {
        const userRes = await client.query<{ id: string; full_name: string; email: string; role: string; status: string }>(
          `SELECT id, full_name, email, role, status
           FROM public.profiles
           WHERE public.immutable_unaccent(lower(full_name || ' ' || email || ' ' || coalesce(position, ''))) LIKE public.immutable_unaccent(lower($1)) ESCAPE '\\'
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit],
        );
        for (const r of userRes.rows) {
          hits.push({
            entityType: 'user',
            id: r.id,
            title: r.full_name,
            subtitle: `${r.email} · ${r.role}`,
            badge: r.status,
            href:
              user.role === 'admin'
                ? `/admin?q=${encodeURIComponent(r.email)}`
                : `/hr?tab=employees&q=${encodeURIComponent(r.email)}`,
          });
        }
      }
    });

    await this.redis.setJson(cacheKey, hits, SEARCH_CACHE_TTL_SEC);
    return hits;
  }
}
