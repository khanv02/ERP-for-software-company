import type {
  CreateProjectInput,
  CreateTimesheetInput,
  Paginated,
  Project,
  RejectInput,
  Timesheet,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchProjects(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<Project>>(`/api/v1/projects?${qs.toString()}`);
}

export function createProject(input: CreateProjectInput) {
  return apiFetch<{ data: Project }>('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchTimesheets(cursor?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<Paginated<Timesheet>>(`/api/v1/timesheets?${qs.toString()}`);
}

export function createTimesheet(input: CreateTimesheetInput) {
  return apiFetch<{ data: Timesheet }>('/api/v1/timesheets', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function submitTimesheetApi(id: string) {
  return apiFetch<{ data: Timesheet }>(`/api/v1/timesheets/${id}/submit`, {
    method: 'POST',
  });
}

export function approveTimesheetApi(id: string) {
  return apiFetch<{ data: Timesheet }>(`/api/v1/timesheets/${id}/approve`, {
    method: 'POST',
  });
}

export function rejectTimesheetApi(id: string, body: RejectInput) {
  return apiFetch<{ data: Timesheet }>(`/api/v1/timesheets/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
