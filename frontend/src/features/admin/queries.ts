'use client';

import { useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Profile, UpdateUserInput } from '@erp/shared';
import { useDevMockStore } from '@/lib/dev-mock-store';
import {
  useErpInvalidation,
  useErpResourceList,
  useLiveQueryGate,
} from '@/lib/query-keys';
import { useSyncError } from '@/lib/sync-error-context';
import {
  createUser as createUserApi,
  fetchUsers,
  updateUser as updateUserApi,
} from './api';

export function useProfilesQuery(enabled = true) {
  const { canUsers } = useLiveQueryGate();
  const { profiles } = useDevMockStore();
  return useErpResourceList({
    resource: 'profiles',
    allowed: enabled && canUsers,
    fetcher: fetchUsers,
    devData: profiles,
  });
}

export function useCreateUserMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setProfiles } = useDevMockStore();
  const { invalidateResources, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({
      profile,
      temporaryPassword,
    }: {
      profile: Profile;
      temporaryPassword?: string;
    }) => {
      if (liveMode) {
        await createUserApi({
          email: profile.email,
          fullName: profile.fullName,
          role: profile.role,
          departmentId: profile.departmentId,
          position: profile.position,
          contractType: profile.contractType,
          hourlyRateUsd: profile.hourlyRateUsd,
          annualLeaveBalance: profile.annualLeaveBalance,
          ...(temporaryPassword ? { temporaryPassword } : {}),
        });
        await invalidateResources('profiles');
        invalidateAuditLogs();
        return true;
      }
      setProfiles((prev) => [profile, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (profile: Profile, temporaryPassword?: string): Promise<boolean> => {
      try {
        return await mutateAsync({ profile, temporaryPassword });
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}

export function useUpdateUserMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setProfiles } = useDevMockStore();
  const { invalidateResources, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateUserInput }) => {
      if (liveMode) {
        await updateUserApi(id, input);
        await invalidateResources('profiles');
        invalidateAuditLogs();
        return true;
      }
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(input.role !== undefined ? { role: input.role } : {}),
                ...(input.status !== undefined ? { status: input.status } : {}),
                ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
                ...(input.hourlyRateUsd !== undefined ? { hourlyRateUsd: input.hourlyRateUsd } : {}),
                ...(input.annualLeaveBalance !== undefined
                  ? { annualLeaveBalance: input.annualLeaveBalance }
                  : {}),
              }
            : p,
        ),
      );
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (id: string, input: UpdateUserInput): Promise<boolean> => {
      try {
        return await mutateAsync({ id, input });
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}
