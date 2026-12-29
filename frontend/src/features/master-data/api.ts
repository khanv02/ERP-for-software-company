import type {
  Account,
  CreateAccountInput,
  CreateDepartmentInput,
  Department,
  Paginated,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchDepartments(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<Department>>(`/api/v1/departments?${qs.toString()}`);
}

export function createDepartment(input: CreateDepartmentInput) {
  return apiFetch<{ data: Department }>('/api/v1/departments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchAccounts(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<Account>>(`/api/v1/accounts?${qs.toString()}`);
}

export function createAccount(input: CreateAccountInput) {
  return apiFetch<{ data: Account }>('/api/v1/accounts', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
