import type {
  CompanySettings,
  InviteUserInput,
  Paginated,
  Profile,
  UpdateUserInput,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ListAuditLogsParams {
  cursor?: string;
  limit?: number;
  entityType?: string;
  action?: string;
}

export function fetchMe() {
  return apiFetch<{ data: Profile }>('/api/v1/me');
}

export function fetchUsers(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<Profile>>(`/api/v1/users?${qs.toString()}`);
}

export function createUser(input: InviteUserInput) {
  return apiFetch<{ data: Profile }>('/api/v1/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateUser(id: string, input: UpdateUserInput) {
  return apiFetch<{ data: Profile }>(`/api/v1/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function fetchCompanySettings() {
  return apiFetch<{ data: CompanySettings }>('/api/v1/company-settings');
}

export function replaceCompanySettings(input: CompanySettings) {
  return apiFetch<{ data: CompanySettings }>('/api/v1/company-settings', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function listAuditLogsApi(params: ListAuditLogsParams = {}) {
  const qs = new URLSearchParams({ limit: String(params.limit ?? 25) });
  if (params.cursor) qs.set('cursor', params.cursor);
  if (params.entityType) qs.set('entityType', params.entityType);
  if (params.action) qs.set('action', params.action);
  return apiFetch<Paginated<AuditLogRecord>>(`/api/v1/audit-logs?${qs.toString()}`);
}
