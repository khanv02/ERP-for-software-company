'use client';

import { useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  decideTimesheet as applyTimesheetDecision,
  submitTimesheet as applySubmitTimesheet,
  type GenerateProjectInvoiceInput,
  type GenerateProjectInvoiceResult,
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
  generateProjectInvoiceApi,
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
          billingRateUsd: project.billingRateUsd,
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
          isBillable: entry.isBillable,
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
            ...(input.isBillable !== undefined ? { isBillable: input.isBillable } : {}),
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

export function useGenerateProjectInvoiceMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    projects: devProjects,
    timesheets: devTimesheets,
    setTimesheets,
    setInvoices,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({
      projectId,
      input,
    }: {
      projectId: string;
      input: GenerateProjectInvoiceInput;
    }): Promise<GenerateProjectInvoiceResult> => {
      if (liveMode) {
        const res = await generateProjectInvoiceApi(projectId, input, crypto.randomUUID());
        await invalidateResources('projects', 'timesheets', 'invoices');
        invalidateDashboard();
        invalidateAuditLogs();
        return res.data;
      }

      const project = devProjects.find((p) => p.id === projectId);
      if (!project) {
        throw new Error('Project not found');
      }
      const rate = input.billingRateOverride ?? project.billingRateUsd;
      if (rate <= 0) {
        throw new Error('Project billing rate must be greater than zero');
      }
      const eligible = devTimesheets.filter(
        (ts) =>
          ts.projectId === projectId &&
          (ts.status === 'approved' || ts.status === 'locked') &&
          ts.isBillable &&
          !ts.billedInvoiceId &&
          (!input.weekStartFrom || ts.weekStart >= input.weekStartFrom) &&
          (!input.weekStartTo || ts.weekStart <= input.weekStartTo),
      );
      if (eligible.length === 0) {
        throw new Error('No unbilled approved or locked billable timesheets found');
      }
      const billedHours = Number(eligible.reduce((s, t) => s + t.hours, 0).toFixed(2));
      const totalUsd = Number((billedHours * rate).toFixed(2));
      const invoiceId = crypto.randomUUID();
      const invoiceNo =
        input.invoiceNo?.trim() ||
        `INV-${project.code}-${input.issueDate.replace(/-/g, '')}-${invoiceId.slice(0, 4).toUpperCase()}`;
      const eligibleIds = new Set(eligible.map((t) => t.id));

      setTimesheets((prev) =>
        prev.map((t) => (eligibleIds.has(t.id) ? { ...t, billedInvoiceId: invoiceId } : t)),
      );
      setInvoices((prev) => [
        {
          id: invoiceId,
          apiId: invoiceId,
          projectId,
          direction: 'ar',
          offsetAccountId: input.offsetAccountId,
          recipient: `${project.clientName} (${invoiceNo})`,
          category: 'electronics',
          date: input.issueDate,
          dueDate: input.dueDate,
          totalUsd,
          status: 'submitted',
          paidAt: null,
          paymentJournalEntryId: null,
          reversalJournalEntryId: null,
          reversalReason: null,
        },
        ...prev,
      ]);

      return {
        invoice: {
          id: invoiceId,
          invoiceNo,
          direction: 'ar',
          projectId,
          offsetAccountId: input.offsetAccountId ?? '00000000-0000-4000-8000-000000000000',
          counterparty: project.clientName,
          issueDate: input.issueDate,
          dueDate: input.dueDate,
          totalUsd,
          status: 'submitted',
          journalEntryId: null,
          paidAt: null,
          paymentJournalEntryId: null,
          reversalJournalEntryId: null,
          reversalReason: null,
          createdAt: new Date().toISOString(),
        },
        billedTimesheetCount: eligible.length,
        billedHours,
        billingRateUsd: rate,
        totalUsd,
      };
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (
      projectId: string,
      input: GenerateProjectInvoiceInput,
    ): Promise<
      | { ok: true; data: GenerateProjectInvoiceResult }
      | { ok: false; message: string }
    > => {
      try {
        return { ok: true, data: await mutateAsync({ projectId, input }) };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Failed to generate invoice',
        };
      }
    },
    [mutateAsync],
  );
}
