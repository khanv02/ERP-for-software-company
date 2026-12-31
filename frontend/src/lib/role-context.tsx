'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  canAccessRouteWithPermissions,
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultRouteForPermissions,
  getRoutesForPermissions,
  isUserRole,
  type AppRoute,
  type PermissionCode,
  type Profile,
  type UserRole,
} from '@erp/shared';
import { fetchMe } from '@/features/admin/api';
import { logoutApi } from './api-client';

export interface RoleProfile {
  profileId: string;
  name: string;
  initial: string;
  accent: string;
  labelEn: string;
  labelVi: string;
}

// Dev-only persona map for the isolated /dev sandbox; replaced by GET /api/v1/me in live mode.
export const ROLE_PROFILES: Record<string, RoleProfile> = {
  admin: {
    profileId: '11111111-1111-4111-8111-111111111101',
    name: 'Khang Pham',
    initial: 'K',
    accent: '#fbbf24',
    labelEn: 'Admin',
    labelVi: 'Quản trị',
  },
  hr: {
    profileId: '11111111-1111-4111-8111-111111111102',
    name: 'Linh Tran',
    initial: 'L',
    accent: '#f7a2e5',
    labelEn: 'HR',
    labelVi: 'Nhân sự',
  },
  finance: {
    profileId: '11111111-1111-4111-8111-111111111103',
    name: 'Minh Pham',
    initial: 'M',
    accent: '#67d5f0',
    labelEn: 'Finance',
    labelVi: 'Tài chính',
  },
  pm: {
    profileId: '11111111-1111-4111-8111-111111111104',
    name: 'Hoa Le',
    initial: 'H',
    accent: '#9896f1',
    labelEn: 'PM',
    labelVi: 'Quản lý DA',
  },
  employee: {
    profileId: '11111111-1111-4111-8111-111111111105',
    name: 'Nam Vu',
    initial: 'N',
    accent: '#4ade80',
    labelEn: 'Employee',
    labelVi: 'Nhân viên',
  },
  executive: {
    profileId: '11111111-1111-4111-8111-111111111108',
    name: 'Elena Sterling',
    initial: 'E',
    accent: '#38bdf8',
    labelEn: 'Executive',
    labelVi: 'Ban điều hành',
  },
};

export function getRoleProfileMeta(role: UserRole): RoleProfile {
  return (
    ROLE_PROFILES[role] ?? {
      profileId: '',
      name: role,
      initial: role.trim().charAt(0).toUpperCase() || 'U',
      accent: '#818cf8',
      labelEn: role
        .split(/[_-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' '),
      labelVi: role,
    }
  );
}

interface RoleContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
  profile: RoleProfile;
  me: Profile | null;
  permissions: readonly PermissionCode[];
  hasPermission: (perm: PermissionCode) => boolean;
  allowedRoutes: readonly AppRoute[];
  defaultRoute: AppRoute;
  canAccess: (pathname: string) => boolean;
  isDevAuth: boolean;
  canToggleDevMode: boolean;
  authLoading: boolean;
  authSessionKey: number;
  setDevMode: (enabled: boolean, initialRole?: UserRole) => void;
  setSessionProfile: (profile: Profile) => void;
  hydrateInitialMe: (profile: Profile) => void;
  refreshSession: () => Promise<Profile | null>;
  logout: () => Promise<void>;
}

const STORAGE_KEY = 'erp-dev-role';
const DEV_MODE_KEY = 'erp-dev-mode';
const DEV_MODE_COOKIE = 'erp-dev-mode';
const IS_DEV_RUNTIME = process.env.NODE_ENV !== 'production';

function hasDevModeCookie(): boolean {
  return document.cookie.split(';').some((part) => part.trim() === `${DEV_MODE_COOKIE}=1`);
}

function writeDevModeCookie(enabled: boolean): void {
  document.cookie = enabled
    ? `${DEV_MODE_COOKIE}=1; path=/; SameSite=Lax`
    : `${DEV_MODE_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}

function toRoleProfile(data: Profile): RoleProfile {
  const base = getRoleProfileMeta(data.role);
  return {
    ...base,
    profileId: data.id,
    name: data.fullName,
    initial: data.fullName.trim().charAt(0).toUpperCase() || base.initial,
    ...(data.roleName ? { labelEn: data.roleName, labelVi: data.roleName } : {}),
  };
}

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [devMode, setDevModeState] = useState(false);
  const [role, setRoleState] = useState<UserRole>('employee');
  const [liveProfile, setLiveProfile] = useState<RoleProfile | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authSessionKey, setAuthSessionKey] = useState(0);
  const lastUserIdRef = useRef<string | null>(null);
  const authReqSeqRef = useRef(0);
  const hydratedFromSsrRef = useRef(false);

  const setSessionProfile = useCallback(
    (data: Profile) => {
      authReqSeqRef.current += 1;
      const userChanged = lastUserIdRef.current !== null && lastUserIdRef.current !== data.id;
      lastUserIdRef.current = data.id;
      setMe(data);
      setRoleState(data.role);
      setLiveProfile(toRoleProfile(data));
      setAuthLoading(false);
      if (userChanged) {
        setAuthSessionKey((k) => k + 1);
        queryClient.clear();
      }
    },
    [queryClient],
  );

  const hydrateInitialMe = useCallback((data: Profile) => {
    if (hydratedFromSsrRef.current || lastUserIdRef.current === data.id) return;
    hydratedFromSsrRef.current = true;
    lastUserIdRef.current = data.id;
    setMe(data);
    setRoleState(data.role);
    setLiveProfile(toRoleProfile(data));
    setAuthLoading(false);
  }, []);

  const applyUnauthenticated = useCallback(() => {
    const hadSession = lastUserIdRef.current !== null;
    lastUserIdRef.current = null;
    setMe(null);
    setLiveProfile(null);
    setRoleState('employee');
    setAuthLoading(false);
    if (hadSession) {
      setAuthSessionKey((k) => k + 1);
      queryClient.clear();
    }
  }, [queryClient]);

  const refreshSession = useCallback(async (): Promise<Profile | null> => {
    const reqId = ++authReqSeqRef.current;
    setAuthLoading(true);
    try {
      const { data } = await fetchMe();
      if (reqId !== authReqSeqRef.current) return null;
      const userChanged = lastUserIdRef.current !== data.id;
      lastUserIdRef.current = data.id;
      setMe(data);
      setRoleState(data.role);
      setLiveProfile(toRoleProfile(data));
      setAuthLoading(false);
      if (userChanged) {
        setAuthSessionKey((k) => k + 1);
        queryClient.clear();
      }
      return data;
    } catch {
      if (reqId !== authReqSeqRef.current) return null;
      applyUnauthenticated();
      return null;
    }
  }, [applyUnauthenticated, queryClient]);

  const logout = useCallback(async () => {
    authReqSeqRef.current += 1;
    if (devMode) {
      writeDevModeCookie(false);
      window.localStorage.removeItem(DEV_MODE_KEY);
      setDevModeState(false);
    } else {
      try {
        await logoutApi();
      } catch {
        // Clear local session state even if network call fails.
      }
    }
    lastUserIdRef.current = null;
    setMe(null);
    setLiveProfile(null);
    setRoleState('employee');
    setAuthLoading(false);
    setAuthSessionKey((k) => k + 1);
    queryClient.clear();
    router.push('/login');
    router.refresh();
  }, [devMode, queryClient, router]);

  const setDevMode = useCallback(
    (enabled: boolean, initialRole?: UserRole) => {
      if (enabled && !IS_DEV_RUNTIME) return;
      authReqSeqRef.current += 1;
      hydratedFromSsrRef.current = false;
      writeDevModeCookie(enabled);
      if (enabled) {
        window.localStorage.setItem(DEV_MODE_KEY, 'true');
        if (initialRole) {
          window.localStorage.setItem(STORAGE_KEY, initialRole);
        }
        void logoutApi().catch(() => undefined);
      } else {
        window.localStorage.removeItem(DEV_MODE_KEY);
      }

      lastUserIdRef.current = null;
      setMe(null);
      setLiveProfile(null);
      setDevModeState(enabled);

      if (enabled) {
        const saved = initialRole ?? window.localStorage.getItem(STORAGE_KEY);
        setRoleState(isUserRole(saved) ? saved : 'admin');
        setAuthLoading(false);
      } else {
        setRoleState('employee');
        setAuthLoading(false);
      }
      setAuthSessionKey((k) => k + 1);
      queryClient.clear();
    },
    [queryClient],
  );

  // Single mount bootstrap: avoids firing a wasted /api/v1/me in Dev Mode or on /health.
  useEffect(() => {
    if (!IS_DEV_RUNTIME) {
      writeDevModeCookie(false);
      window.localStorage.removeItem(DEV_MODE_KEY);
    } else if (
      hasDevModeCookie() &&
      window.localStorage.getItem(DEV_MODE_KEY) === 'true'
    ) {
      setDevModeState(true);
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isUserRole(saved)) {
        setRoleState(saved);
      }
      setAuthLoading(false);
      return;
    }

    if (hydratedFromSsrRef.current && lastUserIdRef.current !== null) {
      setAuthLoading(false);
      return;
    }

    const pathname = window.location.pathname;
    if (pathname === '/health' || pathname === '/dev-mode' || pathname.startsWith('/dev-mode/')) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    const reqId = ++authReqSeqRef.current;
    const loadMe = async () => {
      setAuthLoading(true);
      try {
        const { data } = await fetchMe();
        if (!active || reqId !== authReqSeqRef.current) return;
        lastUserIdRef.current = data.id;
        setMe(data);
        setRoleState(data.role);
        setLiveProfile(toRoleProfile(data));
      } catch {
        if (!active || reqId !== authReqSeqRef.current) return;
        lastUserIdRef.current = null;
        setMe(null);
        setLiveProfile(null);
        setRoleState('employee');
      } finally {
        if (active && reqId === authReqSeqRef.current) setAuthLoading(false);
      }
    };

    void loadMe();

    return () => {
      active = false;
    };
  }, []);

  const setRole = useCallback(
    (next: UserRole) => {
      if (!devMode || !IS_DEV_RUNTIME) return;
      setRoleState(next);
      window.localStorage.setItem(STORAGE_KEY, next);
    },
    [devMode],
  );

  const permissions = useMemo<readonly PermissionCode[]>(() => {
    if (!devMode && me && Array.isArray(me.permissions)) {
      return me.permissions;
    }
    return DEFAULT_ROLE_PERMISSIONS[role] ?? [];
  }, [devMode, me, role]);

  const hasPermission = useCallback(
    (perm: PermissionCode) => permissions.includes(perm),
    [permissions],
  );

  const value = useMemo<RoleContextValue>(() => {
    return {
      role,
      setRole,
      profile: liveProfile ?? getRoleProfileMeta(role),
      me,
      permissions,
      hasPermission,
      allowedRoutes: getRoutesForPermissions(permissions),
      defaultRoute: getDefaultRouteForPermissions(permissions),
      canAccess: (pathname: string) => canAccessRouteWithPermissions(permissions, pathname),
      isDevAuth: devMode,
      canToggleDevMode: IS_DEV_RUNTIME,
      authLoading,
      authSessionKey,
      setDevMode,
      setSessionProfile,
      hydrateInitialMe,
      refreshSession,
      logout,
    };
  }, [
    authLoading,
    authSessionKey,
    devMode,
    hasPermission,
    hydrateInitialMe,
    liveProfile,
    logout,
    me,
    permissions,
    refreshSession,
    role,
    setDevMode,
    setRole,
    setSessionProfile,
  ]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error('useRole must be used within a RoleProvider');
  }
  return ctx;
}
