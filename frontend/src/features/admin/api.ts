import type {
  CompanySettings,
  InviteUserInput,
  Paginated,
  Profile,
  UpdateUserInput,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchMe() {
  return apiFetch<{ data: Profile }>('/api/v1/me');
}

export function activateMe() {
  return apiFetch<{ data: Profile }>('/api/v1/me/activate', {
    method: 'POST',
  });
}

export function fetchUsers(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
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
