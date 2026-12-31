'use client';

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type CreateRoleInput,
  type Profile,
  type RoleDefinition,
  type UpdateRoleInput,
  type UpdateUserInput,
} from '@erp/shared';
import { useDevMockStore } from '@/lib/dev-mock-store';
import {
  erpKeys,
  useErpInvalidation,
  useErpResourceList,
  useLiveQueryGate,
} from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import { useSyncError } from '@/lib/sync-error-context';
import {
  createRoleApi,
  createUser as createUserApi,
  deleteRoleApi,
  fetchRoles,
  fetchUsers,
  updateRoleApi,
  updateUser as updateUserApi,
} from './api';

export function useRolesQuery(enabled = true) {
  const { isDevAuth, liveReady, authSessionKey } = useLiveQueryGate();
  const { hasPermission } = useRole();
  const { roles: devRoles, setRoles: setDevRoles } = useDevMockStore();
  const canListRoles = hasPermission('admin:roles') || hasPermission('admin:users');

  const query = useQuery({
    queryKey: erpKeys.roles(authSessionKey),
    queryFn: fetchRoles,
    enabled: liveReady && enabled && canListRoles,
  });

  return {
    data: isDevAuth ? devRoles : (query.data?.data ?? []),
    setDevRoles,
    isLoading: !isDevAuth && query.isLoading,
  };
}

export function useRoleMutations(
  setDevRoles: React.Dispatch<React.SetStateAction<RoleDefinition[]>>,
) {
  const { liveMode } = useLiveQueryGate();
  const queryClient = useQueryClient();
  const { invalidateAuditLogs, invalidateDashboard } = useErpInvalidation();
  const { refreshSession } = useRole();

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: erpKeys.rolesAll });
    invalidateAuditLogs();
    invalidateDashboard();
    await refreshSession();
  }, [invalidateAuditLogs, invalidateDashboard, queryClient, refreshSession]);

  const createRole = useMutation({
    mutationFn: async (input: CreateRoleInput) => {
      if (liveMode) {
        const res = await createRoleApi(input);
        await refresh();
        return res.data;
      }
      const now = new Date().toISOString();
      const created: RoleDefinition = {
        slug: input.slug,
        name: input.name,
        description: input.description ?? null,
        isSystem: false,
        permissions: [...new Set(input.permissions)],
        userCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      setDevRoles((prev) => [...prev, created]);
      return created;
    },
  });

  const updateRole = useMutation({
    mutationFn: async ({ slug, input }: { slug: string; input: UpdateRoleInput }) => {
      if (liveMode) {
        const res = await updateRoleApi(slug, input);
        await refresh();
        return res.data;
      }
      let updated: RoleDefinition | null = null;
      setDevRoles((prev) =>
        prev.map((r) => {
          if (r.slug !== slug) return r;
          updated = {
            ...r,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description ?? null } : {}),
            ...(input.permissions !== undefined
              ? { permissions: [...new Set(input.permissions)] }
              : {}),
            updatedAt: new Date().toISOString(),
          };
          return updated;
        }),
      );
      if (!updated) throw new Error('Role not found');
      return updated as RoleDefinition;
    },
  });

  const deleteRole = useMutation({
    mutationFn: async (slug: string) => {
      if (liveMode) {
        const res = await deleteRoleApi(slug);
        await refresh();
        return res.data;
      }
      setDevRoles((prev) => prev.filter((r) => r.slug !== slug));
      return { slug, deleted: true as const };
    },
  });

  return { createRole, updateRole, deleteRole };
}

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
