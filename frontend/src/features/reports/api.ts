import type {
  AgingReport,
  DashboardSummary,
  NotificationSummary,
  ReportRow,
  UtilizationReport,
} from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchDashboard() {
  return apiFetch<{ data: DashboardSummary }>('/api/v1/dashboard');
}

export function fetchReports(kind?: ReportRow['kind']) {
  const qs = kind ? `?kind=${encodeURIComponent(kind)}` : '';
  return apiFetch<{ data: ReportRow[] }>(`/api/v1/reports${qs}`);
}

export function fetchAgingReport() {
  return apiFetch<{ data: AgingReport }>('/api/v1/reports/aging');
}

export function fetchUtilizationReport() {
  return apiFetch<{ data: UtilizationReport }>('/api/v1/reports/utilization');
}

export function fetchNotificationSummary() {
  return apiFetch<{ data: NotificationSummary }>('/api/v1/notifications/summary');
}
