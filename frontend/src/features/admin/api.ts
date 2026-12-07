import type {
  InviteUserInput,
  Paginated,
  Profile,
  UpdateUserInput,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchMe() {
  return apiFetch<{ data: Profile }>('/api/v1/me');
}

export function fetchUsers(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<Profile>>(`/api/v1/users?${qs.toString()}`);
}

export function inviteUser(input: InviteUserInput) {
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
