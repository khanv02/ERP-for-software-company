'use client';

import { useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  decideTimesheet as applyTimesheetDecision,
  submitTimesheet as applySubmitTimesheet,
  type Project,
  type Timesheet,
  type UpdateTimesheetInput,
} from '@erp/shared';
import { useDevMockStore } from '@/lib/dev-mock-store';
import {
  toActionError,
  useErpInvalidation,
  useErpResourceList,
  useLiveQueryGate,
  type StoreActionResult,
} from '@/lib/query-keys';
import { useSyncError } from '@/lib/sync-error-context';
import {
  approveTimesheetApi,
  createProject as createProjectApi,
  createTimesheet as createTimesheetApi,
  deleteTimesheetApi,
  fetchProjects,
  fetchTimesheets,
  rejectTimesheetApi,
  submitTimesheetApi,
  updateTimesheetApi,
} from './api';

export function useProjectsQuery(enabled = true) {
  const { projects } = useDevMockStore();
  return useErpResourceList({
    resource: 'projects',
    allowed: enabled,
    fetcher: fetchProjects,
    devData: projects,
  });
}

export function useTimesheetsQuery(enabled = true) {
  const { timesheets } = useDevMockStore();
  return useErpResourceList({
    resource: 'timesheets',
    allowed: enabled,
    fetcher: fetchTimesheets,
    devData: timesheets,
  });
}

export function useCreateProjectMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setProjects } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (project: Project) => {
      if (liveMode) {
        await createProjectApi({
          code: project.code,
          name: project.name,
          clientName: project.clientName,
          pmId: project.pmId,
          budgetHours: project.budgetHours,
          budgetUsd: project.budgetUsd,
          status: project.status,
        });
        await invalidateResources('projects');
        return true;
      }
      setProjects((prev) => [project, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (project: Project): Promise<boolean> => {
      try {
        return await mutateAsync(project);
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}

export function useCreateTimesheetMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setTimesheets } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (entry: Timesheet) => {
      if (liveMode) {
        await createTimesheetApi({
          projectId: entry.projectId,
          weekStart: entry.weekStart,
          hours: entry.hours,
          note: entry.note,
        });
        await invalidateResources('timesheets');
        return true;
      }
      setTimesheets((prev) => [entry, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (entry: Timesheet): Promise<boolean> => {
      try {
        return await mutateAsync(entry);
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}

export function useUpdateTimesheetMutation() {
  const { liveMode } = useLiveQueryGate();
  const { projects: devProjects, setTimesheets } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateTimesheetInput }) => {
      if (liveMode) {
        await updateTimesheetApi(id, input);
        await invalidateResources('timesheets');
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }
      setTimesheets((prev) =>
        prev.map((ts) => {
          if (ts.id !== id) return ts;
          const nextProj = input.projectId
            ? devProjects.find((p) => p.id === input.projectId)
            : undefined;
          return {
            ...ts,
            ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
            ...(nextProj ? { projectCode: nextProj.code } : {}),
            ...(input.weekStart !== undefined ? { weekStart: input.weekStart } : {}),
            ...(input.hours !== undefined ? { hours: input.hours } : {}),
            ...(input.note !== undefined ? { note: input.note } : {}),
            status: 'draft',
            rejectionReason: null,
          };
        }),
      );
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (id: string, input: UpdateTimesheetInput): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync({ id, input });
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useDeleteTimesheetMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setTimesheets } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (id: string) => {
      if (liveMode) {
        await deleteTimesheetApi(id);
        await invalidateResources('timesheets', 'projects');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }
      setTimesheets((prev) => prev.filter((ts) => ts.id !== id));
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (id: string): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync(id);
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useSubmitTimesheetMutation() {
  const { liveMode } = useLiveQueryGate();
  const { timesheets: devTimesheets, payrollPeriods: devPeriods, setTimesheets } =
    useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (timesheetId: string) => {
      if (liveMode) {
        await submitTimesheetApi(timesheetId);
        await invalidateResources('timesheets');
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const existingTs = devTimesheets.find((t) => t.id === timesheetId);
      if (existingTs?.status === 'rejected') {
        setTimesheets((prev) =>
          prev.map((t) =>
            t.id === timesheetId ? { ...t, status: 'submitted', rejectionReason: null } : t,
          ),
        );
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const result = applySubmitTimesheet({
        timesheetId,
        timesheets: devTimesheets,
        periods: devPeriods,
      });
      if (!result.ok) return result;
      setTimesheets(result.data.timesheets);
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (timesheetId: string): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync(timesheetId);
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useDecideTimesheetMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    timesheets: devTimesheets,
    payrollPeriods: devPeriods,
    setTimesheets,
    setProjects,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({
      timesheetId,
      decision,
      approvedBy,
      reason = 'Rejected by manager',
    }: {
      timesheetId: string;
      decision: 'approved' | 'rejected';
      approvedBy: string;
      reason?: string;
    }) => {
      if (liveMode) {
        if (decision === 'approved') {
          await approveTimesheetApi(timesheetId);
          invalidateDashboard();
        } else {
          await rejectTimesheetApi(timesheetId, { reason });
        }
        await invalidateResources('timesheets', 'projects');
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const target = devTimesheets.find((ts) => ts.id === timesheetId);
      const result = applyTimesheetDecision({
        timesheetId,
        decision,
        timesheets: devTimesheets,
        periods: devPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      setTimesheets(result.data.timesheets);
      if (decision === 'approved' && target) {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === target.projectId
              ? { ...p, loggedHours: Number((p.loggedHours + target.hours).toFixed(1)) }
              : p,
          ),
        );
      }
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (
      timesheetId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
      reason?: string,
    ): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync({ timesheetId, decision, approvedBy, reason });
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}
