import type { DashboardSummary, ReportRow } from '@erp/shared';
import { apiFetch } from '@/lib/api-client';

export function fetchDashboard() {
  return apiFetch<{ data: DashboardSummary }>('/api/v1/dashboard');
}

export function fetchReports(kind?: ReportRow['kind']) {
  const qs = kind ? `?kind=${encodeURIComponent(kind)}` : '';
  return apiFetch<{ data: ReportRow[] }>(`/api/v1/reports${qs}`);
}
