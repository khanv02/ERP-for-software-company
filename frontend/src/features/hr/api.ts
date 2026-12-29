import type {
  CreateLeaveRequestInput,
  CreatePayrollPeriodInput,
  LeaveRequest,
  Paginated,
  PayrollPeriod,
  RejectInput,
  UpdateLeaveRequestInput,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchLeaveRequests(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<LeaveRequest>>(`/api/v1/leave-requests?${qs.toString()}`);
}

export function createLeaveRequestApi(input: CreateLeaveRequestInput) {
  return apiFetch<{ data: LeaveRequest }>('/api/v1/leave-requests', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateLeaveRequestApi(id: string, input: UpdateLeaveRequestInput) {
  return apiFetch<{ data: LeaveRequest }>(`/api/v1/leave-requests/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteLeaveRequestApi(id: string) {
  return apiFetch<{ data: { id: string; deleted: boolean } }>(`/api/v1/leave-requests/${id}`, {
    method: 'DELETE',
  });
}

export function submitLeaveRequestApi(id: string) {
  return apiFetch<{ data: LeaveRequest }>(`/api/v1/leave-requests/${id}/submit`, {
    method: 'POST',
  });
}

export function approveLeaveRequestApi(id: string) {
  return apiFetch<{ data: LeaveRequest }>(`/api/v1/leave-requests/${id}/approve`, {
    method: 'POST',
  });
}

export function rejectLeaveRequestApi(id: string, body: RejectInput) {
  return apiFetch<{ data: LeaveRequest }>(`/api/v1/leave-requests/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function fetchPayrollPeriods(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<PayrollPeriod>>(`/api/v1/payroll-periods?${qs.toString()}`);
}

export function createPayrollPeriodApi(input: CreatePayrollPeriodInput) {
  return apiFetch<{ data: PayrollPeriod }>('/api/v1/payroll-periods', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function lockPayrollPeriodApi(id: string) {
  return apiFetch<{ data: PayrollPeriod }>(`/api/v1/payroll-periods/${id}/lock`, {
    method: 'POST',
  });
}
