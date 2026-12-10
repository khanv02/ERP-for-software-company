import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CreateProjectInput,
  CreateTimesheetInput,
  CursorQuery,
  Paginated,
  Project,
  RejectInput,
  Timesheet,
  UpdateProjectInput,
  UpdateTimesheetInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { paginateTable } from '../../common/cursor.js';
import {
  AppException,
  assertNonEmptyPatch,
  throwIfSupabaseError,
  throwStatusTransitionError,
} from '../../common/errors.js';
import { SupabaseService } from '../../common/supabase.service.js';

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  client_name: string;
  pm_id: string;
  budget_hours: number;
  budget_usd: number;
  status: Project['status'];
  created_at: string;
}

interface ProjectDirectoryRow {
  id: string;
  code: string;
  name: string;
  status: Project['status'];
  created_at: string;
}

interface TimesheetRow {
  id: string;
  employee_id: string;
  project_id: string;
  week_start: string;
  hours: number;
  note: string | null;
  rejection_reason: string | null;
  status: Timesheet['status'];
  approved_by: string | null;
  payroll_period_id: string | null;
  created_at: string;
}

const PROJECT_SELECT =
  'id, code, name, client_name, pm_id, budget_hours, budget_usd, status, created_at';

const PROJECT_DIRECTORY_SELECT = 'id, code, name, status, created_at';

const TIMESHEET_SELECT =
  'id, employee_id, project_id, week_start, hours, note, rejection_reason, status, approved_by, payroll_period_id, created_at';

function toProject(row: ProjectRow, loggedHours = 0, pmName = ''): Project {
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
    status: row.status,
  };
}

function toTimesheet(
  row: TimesheetRow,
  employeeName = '',
  projectCode = '',
): Timesheet {
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName,
    projectId: row.project_id,
    projectCode,
    weekStart: row.week_start,
    hours: Number(row.hours),
    note: row.note,
    rejectionReason: row.rejection_reason ?? null,
    status: row.status,
    approvedBy: row.approved_by,
    payrollPeriodId: row.payroll_period_id,
    createdAt: row.created_at,
  };
}

@Injectable()
export class ProjectsService {
  constructor(@Inject(SupabaseService) private readonly supabase: SupabaseService) {}

  private async fetchProjectLoggedHours(projectIds: string[]): Promise<Map<string, number>> {
    const hoursMap = new Map<string, number>();
    if (projectIds.length === 0) return hoursMap;

    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('v_project_logged_hours')
      .select('project_id, logged_hours')
      .in('project_id', projectIds);
    throwIfSupabaseError(error);

    for (const row of (data ?? []) as { project_id: string; logged_hours: number }[]) {
      hoursMap.set(row.project_id, Number(row.logged_hours));
    }
    return hoursMap;
  }

  private async fetchProfileNames(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map<string, string>();
    if (unique.length === 0) return map;

    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('profiles')
      .select('id, full_name')
      .in('id', unique);
    throwIfSupabaseError(error);

    for (const row of (data ?? []) as { id: string; full_name: string }[]) {
      map.set(row.id, row.full_name);
    }
    return map;
  }

  private async fetchProjectCodes(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map<string, string>();
    if (unique.length === 0) return map;

    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('projects')
      .select('id, code')
      .in('id', unique);
    throwIfSupabaseError(error);

    for (const row of (data ?? []) as { id: string; code: string }[]) {
      map.set(row.id, row.code);
    }
    return map;
  }

  private async hydrateTimesheet(row: TimesheetRow): Promise<Timesheet> {
    const [names, codes] = await Promise.all([
      this.fetchProfileNames([row.employee_id]),
      this.fetchProjectCodes([row.project_id]),
    ]);
    return toTimesheet(
      row,
      names.get(row.employee_id) ?? '',
      codes.get(row.project_id) ?? '',
    );
  }

  async listProjects(user: AuthUser, query: CursorQuery): Promise<Paginated<Project>> {
    if (user.role === 'employee') {
      // Least-privilege projection: employees only need project code & name for timesheet selection.
      const admin = this.supabase.getAdminClient();
      const { items, meta } = await paginateTable<ProjectDirectoryRow>(
        admin,
        'projects',
        PROJECT_DIRECTORY_SELECT,
        query,
      );
      return {
        data: items.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          clientName: '',
          pmId: user.id,
          pmName: '',
          budgetHours: 0,
          loggedHours: 0,
          budgetUsd: 0,
          status: row.status,
        })),
        meta,
      };
    }

    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<ProjectRow>(client, 'projects', PROJECT_SELECT, query);
    const [hoursMap, pmNames] = await Promise.all([
      this.fetchProjectLoggedHours(items.map((p) => p.id)),
      this.fetchProfileNames(items.map((p) => p.pm_id)),
    ]);

    return {
      data: items.map((row) =>
        toProject(row, hoursMap.get(row.id) ?? 0, pmNames.get(row.pm_id) ?? ''),
      ),
      meta,
    };
  }

  async createProject(user: AuthUser, input: CreateProjectInput): Promise<Project> {
    if (user.role === 'pm' && input.pmId !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'PM can only create projects assigned to themselves',
      );
    }

    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('projects')
      .insert({
        code: input.code,
        name: input.name,
        client_name: input.clientName,
        pm_id: input.pmId,
        budget_hours: input.budgetHours,
        budget_usd: input.budgetUsd,
        status: input.status,
      })
      .select(PROJECT_SELECT)
      .single();

    throwIfSupabaseError(error);
    const row = data as ProjectRow;
    const pmNames = await this.fetchProfileNames([row.pm_id]);
    return toProject(row, 0, pmNames.get(row.pm_id) ?? '');
  }

  async updateProject(
    user: AuthUser,
    id: string,
    input: UpdateProjectInput,
  ): Promise<Project> {
    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = input.name;
    if (input.clientName !== undefined) patch.client_name = input.clientName;
    if (input.pmId !== undefined) patch.pm_id = input.pmId;
    if (input.budgetHours !== undefined) patch.budget_hours = input.budgetHours;
    if (input.budgetUsd !== undefined) patch.budget_usd = input.budgetUsd;
    if (input.status !== undefined) patch.status = input.status;
    assertNonEmptyPatch(patch);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('projects')
      .update(patch)
      .eq('id', id)
      .select(PROJECT_SELECT)
      .single();

    throwIfSupabaseError(error);
    const row = data as ProjectRow;
    const [hoursMap, pmNames] = await Promise.all([
      this.fetchProjectLoggedHours([id]),
      this.fetchProfileNames([row.pm_id]),
    ]);
    return toProject(row, hoursMap.get(id) ?? 0, pmNames.get(row.pm_id) ?? '');
  }

  async listTimesheets(user: AuthUser, query: CursorQuery): Promise<Paginated<Timesheet>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<TimesheetRow>(
      client,
      'timesheets',
      TIMESHEET_SELECT,
      query,
    );
    const [names, codes] = await Promise.all([
      this.fetchProfileNames(items.map((t) => t.employee_id)),
      this.fetchProjectCodes(items.map((t) => t.project_id)),
    ]);
    return {
      data: items.map((row) =>
        toTimesheet(row, names.get(row.employee_id) ?? '', codes.get(row.project_id) ?? ''),
      ),
      meta,
    };
  }

  async createTimesheet(user: AuthUser, input: CreateTimesheetInput): Promise<Timesheet> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('timesheets')
      .insert({
        employee_id: user.id,
        project_id: input.projectId,
        week_start: input.weekStart,
        hours: input.hours,
        note: input.note,
        status: 'draft',
      })
      .select(TIMESHEET_SELECT)
      .single();

    throwIfSupabaseError(error);
    return this.hydrateTimesheet(data as TimesheetRow);
  }

  async updateTimesheet(
    user: AuthUser,
    id: string,
    input: UpdateTimesheetInput,
  ): Promise<Timesheet> {
    const patch: Record<string, unknown> = {};
    if (input.projectId !== undefined) patch.project_id = input.projectId;
    if (input.weekStart !== undefined) patch.week_start = input.weekStart;
    if (input.hours !== undefined) patch.hours = input.hours;
    if (input.note !== undefined) patch.note = input.note;
    assertNonEmptyPatch(patch);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('timesheets')
      .update(patch)
      .eq('id', id)
      .eq('employee_id', user.id)
      .eq('status', 'draft')
      .select(TIMESHEET_SELECT)
      .maybeSingle();

    throwIfSupabaseError(error);
    if (!data) {
      await throwStatusTransitionError(client, 'timesheets', 'Timesheet', id, 'draft');
    }
    return this.hydrateTimesheet(data as TimesheetRow);
  }

  async submitTimesheet(user: AuthUser, id: string): Promise<Timesheet> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('timesheets')
      .update({ status: 'submitted' })
      .eq('id', id)
      .eq('employee_id', user.id)
      .eq('status', 'draft')
      .select(TIMESHEET_SELECT)
      .maybeSingle();

    throwIfSupabaseError(error);
    if (!data) {
      await throwStatusTransitionError(client, 'timesheets', 'Timesheet', id, 'draft');
    }
    return this.hydrateTimesheet(data as TimesheetRow);
  }

  async decideTimesheet(
    user: AuthUser,
    id: string,
    decision: 'approved' | 'rejected',
    rejectBody?: RejectInput,
  ): Promise<Timesheet> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('timesheets')
      .update({
        status: decision,
        approved_by: user.id,
        rejection_reason: decision === 'rejected' ? (rejectBody?.reason ?? null) : null,
      })
      .eq('id', id)
      .eq('status', 'submitted')
      .select(TIMESHEET_SELECT)
      .maybeSingle();

    throwIfSupabaseError(error);
    if (!data) {
      await throwStatusTransitionError(client, 'timesheets', 'Timesheet', id, 'submitted');
    }
    return this.hydrateTimesheet(data as TimesheetRow);
  }
}
