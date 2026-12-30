'use client';

import { useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Account, Department } from '@erp/shared';
import { useDevMockStore } from '@/lib/dev-mock-store';
import {
  useErpInvalidation,
  useErpResourceList,
  useLiveQueryGate,
} from '@/lib/query-keys';
import { useSyncError } from '@/lib/sync-error-context';
import {
  createAccount as createAccountApi,
  createDepartment as createDepartmentApi,
  fetchAccounts,
  fetchDepartments,
} from './api';
import {
  ACCOUNT_TYPE_LABELS,
  type AccountRecord,
  type DepartmentRecord,
} from './mock-data';

export type { AccountRecord, DepartmentRecord };

export function mapApiDepartments(rows: readonly Department[]): DepartmentRecord[] {
  return rows.map((d) => ({
    id: d.id,
    code: d.code,
    nameEn: d.name,
    nameVi: d.name,
    catEn: 'Operations',
    catVi: 'Vận hành',
    balanceUsd: 0,
    isActive: d.isActive,
  }));
}

export function mapApiAccounts(rows: readonly Account[]): AccountRecord[] {
  return rows.map((a) => ({
    id: a.id,
    code: a.code,
    nameEn: a.name,
    nameVi: a.name,
    type: a.type,
    systemCode: a.systemCode,
    catEn: ACCOUNT_TYPE_LABELS[a.type].en,
    catVi: ACCOUNT_TYPE_LABELS[a.type].vi,
    balanceUsd: a.balanceUsd,
    isActive: a.isActive,
  }));
}

export function useDepartmentsQuery(enabled = true) {
  const { canDepartments } = useLiveQueryGate();
  const { departments } = useDevMockStore();
  return useErpResourceList({
    resource: 'departments',
    allowed: enabled && canDepartments,
    fetcher: fetchDepartments,
    devData: departments,
    mapLive: mapApiDepartments,
  });
}

export function useAccountsQuery(enabled = true) {
  const { canAccounts } = useLiveQueryGate();
  const { accounts } = useDevMockStore();
  return useErpResourceList({
    resource: 'accounts',
    allowed: enabled && canAccounts,
    fetcher: fetchAccounts,
    devData: accounts,
    mapLive: mapApiAccounts,
  });
}

export function useCreateDepartmentMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setDepartments } = useDevMockStore();
  const { invalidateResources } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (dept: DepartmentRecord) => {
      if (liveMode) {
        await createDepartmentApi({
          code: dept.code,
          name: dept.nameEn,
          managerId: null,
          isActive: dept.isActive,
        });
        await invalidateResources('departments');
        return true;
      }
      setDepartments((prev) => [dept, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (dept: DepartmentRecord): Promise<boolean> => {
      try {
        return await mutateAsync(dept);
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}

export function useCreateAccountMutation() {
  const { liveMode } = useLiveQueryGate();
  const { setAccounts } = useDevMockStore();
  const { invalidateResources, invalidateAuditLogs } = useErpInvalidation();
  const { reportSyncError } = useSyncError();

  const { mutateAsync } = useMutation({
    mutationFn: async (account: AccountRecord) => {
      if (liveMode) {
        await createAccountApi({
          code: account.code,
          name: account.nameEn,
          type: account.type,
          systemCode: account.systemCode,
          isActive: account.isActive,
          openingBalanceUsd: 0,
        });
        await invalidateResources('accounts');
        invalidateAuditLogs();
        return true;
      }
      setAccounts((prev) => [account, ...prev]);
      return true;
    },
    onError: reportSyncError,
  });

  return useCallback(
    async (account: AccountRecord): Promise<boolean> => {
      try {
        return await mutateAsync(account);
      } catch {
        return false;
      }
    },
    [mutateAsync],
  );
}
