import { Inject, Injectable } from '@nestjs/common';
import type { GlobalSearchQuery, SearchHit } from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import {
  hasAllProjectsScope,
  hasAnyPermission,
  hasPermission,
} from '../../common/security/permissions.js';
import { buildIlikePattern, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { RedisService } from '../../common/infra/redis.service.js';

const SEARCH_CACHE_TTL_SEC = 30;

@Injectable()
export class SearchService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async search(user: AuthUser, query: GlobalSearchQuery): Promise<SearchHit[]> {
    const version = await this.redis.getReportsVersion('search');
    const normalizedQ = query.q.trim().toLowerCase();
    const cacheKey = `search:v${version}:${user.role}:${user.id}:${query.limit}:${normalizedQ}`;

    const cached = await this.redis.getJson<SearchHit[]>(cacheKey);
    if (cached) return cached;

    const pattern = buildIlikePattern(query.q);
    const limit = query.limit;
    const hits: SearchHit[] = [];

    const canReadAllProjects = hasAllProjectsScope(user);
    const canManageOwnProjects = hasPermission(user, 'projects:manage_own');
    const canReadInvoices = hasPermission(user, 'finance:invoices:read');
    const canReadJournals = hasPermission(user, 'finance:journals:read');
    const canReadDepartments = hasPermission(user, 'master_data:departments:read');
    const canReadAccounts = hasPermission(user, 'master_data:accounts:read');
    const canReadProfiles = hasPermission(user, 'hr:profiles:read');
    const canManageUsers = hasPermission(user, 'admin:users');
    const canManageAllProjects = hasPermission(user, 'projects:manage_all');

    const isSelfServiceOnly =
      !canReadAllProjects &&
      !canManageOwnProjects &&
      !canReadInvoices &&
      !canReadJournals &&
      !canReadDepartments &&
      !canReadAccounts &&
      !canReadProfiles;

    if (isSelfServiceOnly) {
      // Run employee RLS search and public project-code directory search concurrently across separate pools.
      const [, projRes] = await Promise.all([
        this.db.withUserTransaction(user.id, async (client) => {
          const [tsRes, leaveRes, taskRes] = await Promise.all([
            client.query<{ id: string; week_start: string; hours: string | number; note: string | null; status: string }>(
              `SELECT id, week_start::text AS week_start, hours, note, status
               FROM public.timesheets
               WHERE ${unaccentLike("coalesce(note, '') || ' ' || status", 1)}
               ORDER BY created_at DESC, id DESC
               LIMIT $2`,
              [pattern, limit],
            ),
            client.query<{ id: string; leave_type: string; start_date: string; reason: string | null; status: string }>(
              `SELECT id, leave_type, start_date::text AS start_date, reason, status
               FROM public.leave_requests
               WHERE ${unaccentLike("leave_type || ' ' || coalesce(reason, '') || ' ' || status", 1)}
               ORDER BY created_at DESC, id DESC
               LIMIT $2`,
              [pattern, limit],
            ),
            client.query<{ id: string; title: string; status: string; priority: string; due_date: string | null }>(
              `SELECT id, title, status, priority, due_date::text AS due_date
               FROM public.project_tasks
               WHERE assignee_id = $3
                 AND ${unaccentLike("title || ' ' || coalesce(description, '') || ' ' || status || ' ' || priority", 1)}
               ORDER BY created_at DESC, id DESC
               LIMIT $2`,
              [pattern, limit, user.id],
            ),
          ]);

          for (const r of tsRes.rows) {
            hits.push({
              entityType: 'timesheet',
              id: r.id,
              title: `${r.week_start} · ${Number(r.hours)}h`,
              subtitle: r.note || 'Timesheet',
              badge: r.status,
              href: `/my-workspace/timesheets?q=${encodeURIComponent(query.q)}`,
            });
          }
          for (const r of leaveRes.rows) {
            hits.push({
              entityType: 'leave_request',
              id: r.id,
              title: `${r.leave_type} · ${r.start_date}`,
              subtitle: r.reason || 'Leave request',
              badge: r.status,
              href: `/my-workspace/leaves?q=${encodeURIComponent(query.q)}`,
            });
          }
          for (const r of taskRes.rows) {
            hits.push({
              entityType: 'task',
              id: r.id,
              title: r.title,
              subtitle: r.due_date ? `${r.priority} · due ${r.due_date}` : r.priority,
              badge: r.status,
              href: `/my-workspace?q=${encodeURIComponent(r.title)}`,
            });
          }
        }),
        this.db.adminQuery<{ id: string; code: string; name: string; status: string }>(
          `SELECT id, code, name, status
           FROM public.projects
           WHERE ${unaccentLike("code || ' ' || name", 1)}
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit],
        ),
      ]);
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
      // Projects — scoped to own projects when caller lacks full project scope
      if (canManageOwnProjects && !canReadAllProjects) {
        const res = await client.query<{ id: string; code: string; name: string; client_name: string; status: string }>(
          `SELECT id, code, name, client_name, status
           FROM public.projects
           WHERE pm_id = $3
             AND ${unaccentLike("code || ' ' || name || ' ' || client_name", 1)}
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
      } else if (canReadAllProjects) {
        const res = await client.query<{ id: string; code: string; name: string; client_name: string; status: string }>(
          `SELECT id, code, name, client_name, status
           FROM public.projects
           WHERE ${unaccentLike("code || ' ' || name || ' ' || client_name", 1)}
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [pattern, limit],
        );
        const projectHref = canManageAllProjects ? '/projects' : '/reports';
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

      // Project Tasks — scoped strictly to owned projects or self-assigned when lacking full project scope
      if (canManageOwnProjects && !canReadAllProjects) {
        const taskRes = await client.query<{
          id: string;
          title: string;
          status: string;
          priority: string;
          project_code: string | null;
        }>(
          `SELECT t.id, t.title, t.status, t.priority, p.code AS project_code
           FROM public.project_tasks t
           LEFT JOIN public.projects p ON p.id = t.project_id
           WHERE (t.assignee_id = $3 OR p.pm_id = $3)
             AND ${unaccentLike("t.title || ' ' || coalesce(t.description, '') || ' ' || t.status || ' ' || t.priority", 1)}
           ORDER BY t.created_at DESC, t.id DESC
           LIMIT $2`,
          [pattern, limit, user.id],
        );
        for (const r of taskRes.rows) {
          hits.push({
            entityType: 'task',
            id: r.id,
            title: r.title,
            subtitle: r.project_code ? `${r.project_code} · ${r.priority}` : r.priority,
            badge: r.status,
            href: `/projects?tab=kanban&q=${encodeURIComponent(r.title)}`,
          });
        }
      } else if (canReadAllProjects) {
        const taskRes = await client.query<{
          id: string;
          title: string;
          status: string;
          priority: string;
          project_code: string | null;
        }>(
          `SELECT t.id, t.title, t.status, t.priority, p.code AS project_code
           FROM public.project_tasks t
           LEFT JOIN public.projects p ON p.id = t.project_id
           WHERE ${unaccentLike("t.title || ' ' || coalesce(t.description, '') || ' ' || t.status || ' ' || t.priority", 1)}
           ORDER BY t.created_at DESC, t.id DESC
           LIMIT $2`,
          [pattern, limit],
        );
        for (const r of taskRes.rows) {
          hits.push({
            entityType: 'task',
            id: r.id,
            title: r.title,
            subtitle: r.project_code ? `${r.project_code} · ${r.priority}` : r.priority,
            badge: r.status,
            href: canManageAllProjects
              ? `/projects?tab=kanban&q=${encodeURIComponent(r.title)}`
              : `/reports?q=${encodeURIComponent(r.project_code || r.title)}`,
          });
        }
      }

      // Invoices & Journal Entries
      if (hasAnyPermission(user, ['finance:invoices:read', 'finance:journals:read'])) {
        const [invRes, jeRes] = await Promise.all([
          canReadInvoices
            ? client.query<{ id: string; invoice_no: string; counterparty: string; direction: string; status: string }>(
                `SELECT id, invoice_no, counterparty, direction, status
                 FROM public.invoices
                 WHERE ${unaccentLike("invoice_no || ' ' || counterparty || ' ' || status", 1)}
                 ORDER BY created_at DESC, id DESC
                 LIMIT $2`,
                [pattern, limit],
              )
            : Promise.resolve({ rows: [] }),
          canReadJournals
            ? client.query<{ id: string; reference_no: string; description: string; status: string }>(
                `SELECT id, reference_no, description, status
                 FROM public.journal_entries
                 WHERE ${unaccentLike("reference_no || ' ' || description || ' ' || status", 1)}
                 ORDER BY created_at DESC, id DESC
                 LIMIT $2`,
                [pattern, limit],
              )
            : Promise.resolve({ rows: [] }),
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

      // Departments
      if (canReadDepartments && (canReadProfiles || canReadInvoices || canManageAllProjects)) {
        const deptRes = await client.query<{ id: string; code: string; name: string; is_active: boolean }>(
          `SELECT id, code, name, is_active
           FROM public.departments
           WHERE ${unaccentLike("code || ' ' || name", 1)}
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

      // Accounts
      if (canReadAccounts) {
        const accRes = await client.query<{ id: string; code: string; name: string; type: string }>(
          `SELECT id, code, name, type
           FROM public.accounts
           WHERE ${unaccentLike("code || ' ' || name || ' ' || type", 1)}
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

      // Users / Profiles
      if (canReadProfiles) {
        const userRes = await client.query<{ id: string; full_name: string; email: string; role: string; status: string }>(
          `SELECT id, full_name, email, role, status
           FROM public.profiles
           WHERE ${unaccentLike("full_name || ' ' || email || ' ' || coalesce(position, '')", 1)}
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
            href: canManageUsers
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
