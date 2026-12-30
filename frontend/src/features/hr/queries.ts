'use client';

import { useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  decideLeaveRequest as applyLeaveDecision,
  lockPayrollPeriod as applyLockPeriod,
  submitLeaveRequest as applySubmitLeave,
  type LeaveRequest,
  type PayrollPeriod,
  type UpdateLeaveRequestInput,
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
  approveLeaveRequestApi,
  createLeaveRequestApi,
  createPayrollPeriodApi,
  deleteLeaveRequestApi,
  fetchLeaveRequests,
  fetchPayrollPeriods,
  lockPayrollPeriodApi,
  rejectLeaveRequestApi,
  submitLeaveRequestApi,
  updateLeaveRequestApi,
} from './api';

export function useLeaveRequestsQuery(enabled = true) {
  const { leaveRequests } = useDevMockStore();
  return useErpResourceList({
    resource: 'leaveRequests',
    allowed: enabled,
    fetcher: fetchLeaveRequests,
    devData: leaveRequests,
  });
}

export function usePayrollPeriodsQuery(enabled = true) {
  const { payrollPeriods } = useDevMockStore();
  return useErpResourceList({
    resource: 'payrollPeriods',
    allowed: enabled,
    fetcher: fetchPayrollPeriods,
    devData: payrollPeriods,
  });
}

export function useCreatePayrollPeriodMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setPayrollPeriods } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (period: PayrollPeriod) => {
      if (liveMode) {
        await createPayrollPeriodApi({
          periodKey: period.periodKey,
          startDate: period.startDate,
          endDate: period.endDate,
        });
        await invalidateResources('payrollPeriods');
        return true;
      }
      setPayrollPeriods((prev) => [period, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (period: PayrollPeriod): Promise<boolean> => {
      try {
        return await mutateAsync(period);
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}

export function useCreateLeaveRequestMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setLeaveRequests } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (entry: LeaveRequest) => {
      if (liveMode) {
        await createLeaveRequestApi({
          leaveType: entry.leaveType,
          startDate: entry.startDate,
          endDate: entry.endDate,
          days: entry.days,
          reason: entry.reason,
        });
        await invalidateResources('leaveRequests');
        return true;
      }
      setLeaveRequests((prev) => [entry, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (entry: LeaveRequest): Promise<boolean> => {
      try {
        return await mutateAsync(entry);
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}

export function useUpdateLeaveRequestMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setLeaveRequests } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateLeaveRequestInput }) => {
      if (liveMode) {
        await updateLeaveRequestApi(id, input);
        await invalidateResources('leaveRequests');
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }
      setLeaveRequests((prev) =>
        prev.map((l) =>
          l.id === id
            ? {
                ...l,
                ...(input.leaveType !== undefined ? { leaveType: input.leaveType } : {}),
                ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
                ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
                ...(input.days !== undefined ? { days: input.days } : {}),
                ...(input.reason !== undefined ? { reason: input.reason } : {}),
                status: 'draft',
                rejectionReason: null,
              }
            : l,
        ),
      );
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (id: string, input: UpdateLeaveRequestInput): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync({ id, input });
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useDeleteLeaveRequestMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setLeaveRequests } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (id: string) => {
      if (liveMode) {
        await deleteLeaveRequestApi(id);
        await invalidateResources('leaveRequests', 'profiles');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }
      setLeaveRequests((prev) => prev.filter((l) => l.id !== id));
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

export function useSubmitLeaveRequestMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    leaveRequests: devLeaves,
    payrollPeriods: devPeriods,
    setLeaveRequests,
  } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (leaveId: string) => {
      if (liveMode) {
        await submitLeaveRequestApi(leaveId);
        await invalidateResources('leaveRequests');
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const existingLeave = devLeaves.find((l) => l.id === leaveId);
      if (existingLeave?.status === 'rejected') {
        setLeaveRequests((prev) =>
          prev.map((l) =>
            l.id === leaveId ? { ...l, status: 'submitted', rejectionReason: null } : l,
          ),
        );
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const result = applySubmitLeave({
        leaveId,
        leaves: devLeaves,
        periods: devPeriods,
      });
      if (!result.ok) return result;
      setLeaveRequests(result.data.leaves);
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (leaveId: string): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync(leaveId);
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useDecideLeaveRequestMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    profiles: devProfiles,
    leaveRequests: devLeaves,
    payrollPeriods: devPeriods,
    setProfiles,
    setLeaveRequests,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({
      leaveId,
      decision,
      approvedBy,
      reason = 'Rejected by HR',
    }: {
      leaveId: string;
      decision: 'approved' | 'rejected';
      approvedBy: string;
      reason?: string;
    }) => {
      if (liveMode) {
        if (decision === 'approved') {
          await approveLeaveRequestApi(leaveId);
          invalidateDashboard();
        } else {
          await rejectLeaveRequestApi(leaveId, { reason });
        }
        await invalidateResources('leaveRequests', 'profiles');
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const result = applyLeaveDecision({
        leaveId,
        decision,
        profiles: devProfiles,
        leaves: devLeaves,
        periods: devPeriods,
        approvedBy,
      });
      if (!result.ok) return result;

      setProfiles(result.data.profiles);
      setLeaveRequests(result.data.leaves);
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (
      leaveId: string,
      decision: 'approved' | 'rejected',
      approvedBy: string,
      reason?: string,
    ): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync({ leaveId, decision, approvedBy, reason });
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}

export function useLockPeriodMutation() {
  const { liveMode } = useLiveQueryGate();
  const {
    payrollPeriods: devPeriods,
    leaveRequests: devLeaves,
    timesheets: devTimesheets,
    setPayrollPeriods,
    setLeaveRequests,
    setTimesheets,
  } = useDevMockStore();
  const { invalidateResources, invalidateDashboard, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({ periodId, lockedBy }: { periodId: string; lockedBy: string }) => {
      if (liveMode) {
        await lockPayrollPeriodApi(periodId);
        await invalidateResources('payrollPeriods', 'leaveRequests', 'timesheets');
        invalidateDashboard();
        invalidateAuditLogs();
        return { ok: true, data: undefined } as StoreActionResult<void>;
      }

      const result = applyLockPeriod({
        periodId,
        periods: devPeriods,
        leaves: devLeaves,
        timesheets: devTimesheets,
        lockedAt: new Date().toISOString(),
        lockedBy,
      });
      if (!result.ok) return result;

      setPayrollPeriods(result.data.periods);
      setLeaveRequests(result.data.leaves);
      setTimesheets(result.data.timesheets);
      return { ok: true, data: undefined } as StoreActionResult<void>;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (periodId: string, lockedBy: string): Promise<StoreActionResult<void>> => {
      try {
        return await mutateAsync({ periodId, lockedBy });
      } catch (err) {
        return toActionError(err);
      }
    },
    [mutateAsync],
  );
}
