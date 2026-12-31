import type { Project } from '@erp/shared';
import type { DatabaseService } from '../../common/infra/database.service.js';

export interface ProjectRow {
  id: string;
  code: string;
  name: string;
  client_name: string;
  pm_id: string;
  budget_hours: string | number;
  budget_usd: string | number;
  billing_rate_usd: string | number;
  status: Project['status'];
  created_at: string;
}

export function toProject(row: ProjectRow, loggedHours = 0, pmName = ''): Project {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    clientName: row.client_name,
    pmId: row.pm_id,
    pmName,
    budgetHours: Number(row.budget_hours),
    loggedHours: Number(loggedHours.toFixed(2)),
    budgetUsd: Number(row.budget_usd),
    billingRateUsd: Number(row.billing_rate_usd ?? 0),
    status: row.status,
  };
}

export async function fetchProjectLoggedHours(
  db: DatabaseService,
  projectIds: string[],
): Promise<Map<string, number>> {
  const unique = [...new Set(projectIds.filter(Boolean))];
  const hoursMap = new Map<string, number>();
  if (unique.length === 0) return hoursMap;

  const res = await db.adminQuery<{ project_id: string; logged_hours: string | number }>(
    'SELECT project_id, logged_hours FROM public.v_project_logged_hours WHERE project_id = ANY($1::uuid[])',
    [unique],
  );
  for (const row of res.rows) {
    hoursMap.set(row.project_id, Number(row.logged_hours));
  }
  return hoursMap;
}

export async function fetchProfileNames(
  db: DatabaseService,
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const res = await db.adminQuery<{ id: string; full_name: string }>(
    'SELECT id, full_name FROM public.profiles WHERE id = ANY($1::uuid[])',
    [unique],
  );
  for (const row of res.rows) {
    map.set(row.id, row.full_name);
  }
  return map;
}

export async function fetchProjectCodes(
  db: DatabaseService,
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const res = await db.adminQuery<{ id: string; code: string }>(
    'SELECT id, code FROM public.projects WHERE id = ANY($1::uuid[])',
    [unique],
  );
  for (const row of res.rows) {
    map.set(row.id, row.code);
  }
  return map;
}
