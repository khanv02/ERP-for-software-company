'use client';

import { useCallback, useMemo } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { HrRuleErrorCode, Paginated } from '@erp/shared';
import { ApiClientError } from './api-client';
import { useRole } from './role-context';
import { useSyncError } from './sync-error-context';

export type ErpResourceKey =
  | 'profiles'
  | 'departments'
  | 'accounts'
  | 'projects'
  | 'timesheets'
  | 'leaveRequests'
  | 'payrollPeriods'
  | 'journalEntries'
  | 'invoices';

export type StoreActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; code: HrRuleErrorCode; message?: string };

export interface ErpListResult<T> {
  data: readonly T[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  isLoading: boolean;
}

/** Single source of truth for all TanStack Query keys across the ERP frontend. */
export const erpKeys = {
  list: (resource: ErpResourceKey, sessionKey: number) =>
    ['erp', resource, sessionKey] as const,
  tasksAll: ['projects-tasks'] as const,
  tasks: (sessionKey: number, projectId: string, q: string) =>
    ['projects-tasks', sessionKey, projectId, q] as const,
  searchListAll: ['search-list'] as const,
  searchList: (scope: string, sessionKey: number, q: string) =>
    ['search-list', scope, sessionKey, q] as const,
  auditLogsAll: ['audit-logs'] as const,
  auditLogs: (sessionKey: number, entityType: string, q: string) =>
    ['audit-logs', sessionKey, entityType, q] as const,
  rolesAll: ['admin-roles'] as const,
  roles: (sessionKey: number) => ['admin-roles', sessionKey] as const,
  dashboardAll: ['dashboard'] as const,
  dashboard: (role: string, sessionKey: number) => ['dashboard', role, sessionKey] as const,
  reportsAll: ['reports'] as const,
  reports: (role: string, sessionKey: number, kind?: string) =>
    kind
      ? (['reports', role, sessionKey, kind] as const)
      : (['reports', role, sessionKey] as const),
  agingAll: ['reports-aging'] as const,
  aging: (role: string, sessionKey: number) => ['reports-aging', role, sessionKey] as const,
  utilizationAll: ['reports-utilization'] as const,
  utilization: (role: string, sessionKey: number) =>
    ['reports-utilization', role, sessionKey] as const,
  profitabilityAll: ['reports-profitability'] as const,
  profitability: (role: string, sessionKey: number) =>
    ['reports-profitability', role, sessionKey] as const,
  notificationSummaryAll: ['notifications-summary'] as const,
  notificationSummary: (role: string, sessionKey: number) =>
    ['notifications-summary', role, sessionKey] as const,
  search: (role: string, q: string) => ['global-search', role, q] as const,
  companySettingsAll: ['company-settings'] as const,
  companySettings: (sessionKey: number) => ['company-settings', sessionKey] as const,
  fxRates: ['fx-rates'] as const,
} as const;

const HR_ERROR_CODES = new Set<HrRuleErrorCode>([
  'NOT_FOUND',
  'INVALID_STATUS',
  'PERIOD_LOCKED',
  'INSUFFICIENT_LEAVE',
  'ALREADY_LOCKED',
]);

export function mapHrApiError(err: unknown): HrRuleErrorCode {
  if (err instanceof ApiClientError && HR_ERROR_CODES.has(err.code as HrRuleErrorCode)) {
    return err.code as HrRuleErrorCode;
  }
  return 'INVALID_STATUS';
}

export function toActionError(
  err: unknown,
  fallbackCode?: HrRuleErrorCode,
): StoreActionResult<never> {
  return {
    ok: false,
    code: fallbackCode ?? mapHrApiError(err),
    message: err instanceof Error ? err.message : undefined,
  };
}

export function useLiveQueryGate() {
  const { isDevAuth, role, me, authLoading, authSessionKey, hasPermission } = useRole();
  const liveMode = !isDevAuth;
  const liveReady = liveMode && !authLoading && Boolean(me) && me?.status === 'active';

  return {
    isDevAuth,
    liveMode,
    liveReady,
    role,
    authSessionKey,
    canUsers:
      hasPermission('admin:users') ||
      hasPermission('hr:profiles:read') ||
      hasPermission('hr:directory:read'),
    canDepartments: hasPermission('master_data:departments:read'),
    canAccounts: hasPermission('master_data:accounts:read'),
    canFinance:
      hasPermission('finance:invoices:read') || hasPermission('finance:journals:read'),
  };
}

const NOTIF_RELEVANT_RESOURCES = new Set<ErpResourceKey>([
  'timesheets',
  'leaveRequests',
  'invoices',
  'payrollPeriods',
]);

export interface InvalidateOptions {
  dashboard?: boolean;
  audit?: boolean;
}

export function useErpInvalidation() {
  const queryClient = useQueryClient();
  const { authSessionKey } = useRole();

  const invalidateWithOptions = useCallback(
    (keys: readonly ErpResourceKey[], opts?: InvalidateOptions) => {
      const targetKeys = new Set<readonly unknown[]>();

      for (const k of keys) {
        targetKeys.add(erpKeys.list(k, authSessionKey));
      }
      if (keys.length > 0) {
        targetKeys.add(erpKeys.searchListAll);
      }
      if (keys.includes('invoices') || opts?.dashboard) {
        targetKeys.add(erpKeys.agingAll);
      }
      if (
        opts?.dashboard ||
        keys.includes('timesheets') ||
        keys.includes('leaveRequests') ||
        keys.includes('profiles') ||
        keys.includes('payrollPeriods')
      ) {
        targetKeys.add(erpKeys.utilizationAll);
      }
      if (
        opts?.dashboard ||
        keys.includes('projects') ||
        keys.includes('timesheets') ||
        keys.includes('invoices')
      ) {
        targetKeys.add(erpKeys.profitabilityAll);
      }
      if (opts?.dashboard || keys.some((k) => NOTIF_RELEVANT_RESOURCES.has(k))) {
        targetKeys.add(erpKeys.notificationSummaryAll);
      }
      if (opts?.dashboard) {
        targetKeys.add(erpKeys.dashboardAll);
        targetKeys.add(erpKeys.reportsAll);
      }
      if (opts?.audit) {
        targetKeys.add(erpKeys.auditLogsAll);
      }

      return Promise.all(
        [...targetKeys].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    [authSessionKey, queryClient],
  );

  const invalidateResources = useCallback(
    (...keys: ErpResourceKey[]) => invalidateWithOptions(keys),
    [invalidateWithOptions],
  );

  const invalidateDashboard = useCallback(
    () => invalidateWithOptions([], { dashboard: true }),
    [invalidateWithOptions],
  );

  const invalidateAuditLogs = useCallback(
    () => queryClient.invalidateQueries({ queryKey: erpKeys.auditLogsAll }),
    [queryClient],
  );

  return {
    queryClient,
    authSessionKey,
    invalidateResources,
    invalidateWithOptions,
    invalidateDashboard,
    invalidateAuditLogs,
  };
}

/**
 * Shared TanStack `useInfiniteQuery` wrapper for cursor-paginated ERP lists.
 * Lazily fetches only when mounted by a consumer, shares cache by `erpKeys.list`,
 * and seamlessly returns `devData` when Dev Mode is active.
 */
export function useErpResourceList<TRaw, TMapped = TRaw>(options: {
  resource: ErpResourceKey;
  allowed?: boolean;
  fetcher: (cursor?: string) => Promise<Paginated<TRaw>>;
  devData: readonly TMapped[];
  mapLive?: (rows: readonly TRaw[]) => TMapped[];
}): ErpListResult<TMapped> {
  const { resource, allowed = true, fetcher, devData, mapLive } = options;
  const { isDevAuth, liveMode, liveReady, authSessionKey } = useLiveQueryGate();
  const { reportSyncError } = useSyncError();

  const query = useInfiniteQuery({
    queryKey: erpKeys.list(resource, authSessionKey),
    queryFn: ({ pageParam }) => fetcher(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor ?? undefined,
    enabled: liveReady && allowed,
  });

  const liveData = useMemo<readonly TMapped[]>(() => {
    const flat = query.data?.pages.flatMap((p) => p.data) ?? [];
    if (mapLive) return mapLive(flat);
    return flat as unknown as readonly TMapped[];
  }, [mapLive, query.data]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const loadMore = useCallback(async () => {
    if (!liveMode || !hasNextPage || isFetchingNextPage) return;
    try {
      await fetchNextPage();
    } catch (err) {
      reportSyncError(err);
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, liveMode, reportSyncError]);

  return {
    data: isDevAuth ? devData : liveData,
    hasMore: Boolean(liveMode && query.hasNextPage),
    loadingMore: query.isFetchingNextPage,
    loadMore,
    isLoading: liveMode && query.isLoading,
  };
}
