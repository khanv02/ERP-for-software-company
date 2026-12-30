'use client';

import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_ROLE_PERMISSIONS,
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

const INITIAL_DEV_ROLES: RoleDefinition[] = [
  {
    slug: 'admin',
    name: 'Administrator',
    description: 'Full system access, user provisioning, RBAC builder, settings & audit logs.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.admin],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'hr',
    name: 'HR & Payroll',
    description: 'Employee directory, leave approvals, utilization analytics & payroll period lock.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.hr],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'finance',
    name: 'Finance & Accounting',
    description: 'Chart of Accounts, AR/AP invoices, double-entry ledger, aging & P&L reports.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.finance],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'pm',
    name: 'Project Manager',
    description: 'Owned projects, Kanban tasks, budget burn, timesheet approvals & PSA billing.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.pm],
    userCount: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'employee',
    name: 'Employee',
    description: 'Self-service workspace: assigned tasks, timesheets, leaves, payslips & profile.',
    isSystem: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.employee],
    userCount: 2,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    slug: 'executive',
    name: 'Executive (Read-Only)',
    description: 'CFO / Leadership read-only visibility across dashboards, reports & audit logs.',
    isSystem: false,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.executive],
    userCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

export function useRolesQuery(enabled = true) {
  const { isDevAuth, liveReady, authSessionKey } = useLiveQueryGate();
  const { hasPermission } = useRole();
  const canListRoles = hasPermission('admin:roles') || hasPermission('admin:users');
  const [devRoles, setDevRoles] = useState<RoleDefinition[]>(INITIAL_DEV_ROLES);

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
