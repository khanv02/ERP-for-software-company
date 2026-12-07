import type {
  Account,
  CreateAccountInput,
  CreateDepartmentInput,
  Department,
  Paginated,
  UpdateAccountInput,
  UpdateDepartmentInput,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchDepartments(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<Department>>(`/api/v1/departments?${qs.toString()}`);
}

export function createDepartment(input: CreateDepartmentInput) {
  return apiFetch<{ data: Department }>('/api/v1/departments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateDepartment(id: string, input: UpdateDepartmentInput) {
  return apiFetch<{ data: Department }>(`/api/v1/departments/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function fetchAccounts(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<Account>>(`/api/v1/accounts?${qs.toString()}`);
}

export function createAccount(input: CreateAccountInput) {
  return apiFetch<{ data: Account }>('/api/v1/accounts', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateAccount(id: string, input: UpdateAccountInput) {
  return apiFetch<{ data: Account }>(`/api/v1/accounts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
