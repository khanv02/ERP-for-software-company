import type {
  CreateProjectInput,
  CreateProjectTaskInput,
  CreateTimesheetInput,
  GenerateProjectInvoiceInput,
  GenerateProjectInvoiceResult,
  Paginated,
  Project,
  ProjectTask,
  RejectInput,
  TaskStatus,
  Timesheet,
  UpdateProjectTaskInput,
  UpdateTimesheetInput,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchProjects(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<Project>>(`/api/v1/projects?${qs.toString()}`);
}

export function createProject(input: CreateProjectInput) {
  return apiFetch<{ data: Project }>('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function generateProjectInvoiceApi(
  projectId: string,
  input: GenerateProjectInvoiceInput,
  idempotencyKey: string,
) {
  return apiFetch<{ data: GenerateProjectInvoiceResult }>(
    `/api/v1/projects/${projectId}/generate-invoice`,
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(input),
    },
  );
}

export function fetchTimesheets(cursor?: string, limit = 50, q?: string) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (q) qs.set('q', q);
  return apiFetch<Paginated<Timesheet>>(`/api/v1/timesheets?${qs.toString()}`);
}

export function createTimesheet(input: CreateTimesheetInput) {
  return apiFetch<{ data: Timesheet }>('/api/v1/timesheets', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTimesheetApi(id: string, input: UpdateTimesheetInput) {
  return apiFetch<{ data: Timesheet }>(`/api/v1/timesheets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteTimesheetApi(id: string) {
  return apiFetch<{ data: { id: string; deleted: boolean } }>(`/api/v1/timesheets/${id}`, {
    method: 'DELETE',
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

export function fetchTasks(
  cursor?: string,
  limit = 100,
  filters?: { projectId?: string; status?: TaskStatus; q?: string },
) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (filters?.projectId) qs.set('projectId', filters.projectId);
  if (filters?.status) qs.set('status', filters.status);
  if (filters?.q) qs.set('q', filters.q);
  return apiFetch<Paginated<ProjectTask>>(`/api/v1/tasks?${qs.toString()}`);
}

export function createTaskApi(input: CreateProjectTaskInput) {
  return apiFetch<{ data: ProjectTask }>('/api/v1/tasks', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTaskApi(id: string, input: UpdateProjectTaskInput) {
  return apiFetch<{ data: ProjectTask }>(`/api/v1/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteTaskApi(id: string) {
  return apiFetch<{ data: { id: string; deleted: true } }>(`/api/v1/tasks/${id}`, {
    method: 'DELETE',
  });
}
