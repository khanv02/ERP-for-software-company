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
import { useQueryClient } from '@tanstack/react-query';
import {
  ROLE_ROUTES,
  canAccessRoute,
  getDefaultRoute,
  isUserRole,
  type AppRoute,
  type Profile,
  type UserRole,
} from '@erp/shared';
import { fetchMe } from '@/features/admin/api';
import { createBrowserSupabaseClient, isSupabaseConfigured } from './supabase';

export interface RoleProfile {
  profileId: string;
  name: string;
  initial: string;
  accent: string;
  labelEn: string;
  labelVi: string;
}

// Dev-only persona map for the isolated /dev sandbox; replaced by GET /api/v1/me in live mode.
export const ROLE_PROFILES: Record<UserRole, RoleProfile> = {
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
};

interface RoleContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
  profile: RoleProfile;
  me: Profile | null;
  allowedRoutes: readonly AppRoute[];
  defaultRoute: AppRoute;
  canAccess: (pathname: string) => boolean;
  isDevAuth: boolean;
  canToggleDevMode: boolean;
  authLoading: boolean;
  authSessionKey: number;
  setDevMode: (enabled: boolean) => void;
}

const STORAGE_KEY = 'erp-dev-role';
const DEV_MODE_KEY = 'erp-dev-mode';
const DEV_MODE_COOKIE = 'erp-dev-mode';
const SUPABASE_READY = isSupabaseConfigured();
const IS_DEV_RUNTIME = process.env.NODE_ENV !== 'production';

function hasDevModeCookie(): boolean {
  return document.cookie.split(';').some((part) => part.trim() === `${DEV_MODE_COOKIE}=1`);
}

function writeDevModeCookie(enabled: boolean): void {
  document.cookie = enabled
    ? `${DEV_MODE_COOKIE}=1; path=/; SameSite=Lax`
    : `${DEV_MODE_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [devMode, setDevModeState] = useState(false);
  const [role, setRoleState] = useState<UserRole>('employee');
  const [liveProfile, setLiveProfile] = useState<RoleProfile | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => SUPABASE_READY);
  const [authSessionKey, setAuthSessionKey] = useState(0);
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!IS_DEV_RUNTIME) {
      writeDevModeCookie(false);
      window.localStorage.removeItem(DEV_MODE_KEY);
      setDevModeState(false);
      return;
    }
    const enabled =
      hasDevModeCookie() && window.localStorage.getItem(DEV_MODE_KEY) === 'true';
    setDevModeState(enabled);
    setAuthLoading(enabled ? false : SUPABASE_READY);
  }, []);

  const setDevMode = useCallback(
    (enabled: boolean) => {
      if (enabled && !IS_DEV_RUNTIME) return;
      writeDevModeCookie(enabled);
      if (enabled) {
        window.localStorage.setItem(DEV_MODE_KEY, 'true');
        void createBrowserSupabaseClient()?.auth.signOut();
      } else {
        window.localStorage.removeItem(DEV_MODE_KEY);
      }

      lastUserIdRef.current = null;
      setMe(null);
      setLiveProfile(null);
      setDevModeState(enabled);

      if (enabled) {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        setRoleState(isUserRole(saved) ? saved : 'admin');
        setAuthLoading(false);
      } else {
        setRoleState('employee');
        setAuthLoading(SUPABASE_READY);
      }
      setAuthSessionKey((k) => k + 1);
      queryClient.clear();
    },
    [queryClient],
  );

  useEffect(() => {
    if (devMode) {
      if (!IS_DEV_RUNTIME) {
        setDevModeState(false);
        return;
      }
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isUserRole(saved)) {
        setRoleState(saved);
      }
      setAuthLoading(false);
      return;
    }

    if (!SUPABASE_READY) {
      setLiveProfile(null);
      setMe(null);
      setRoleState('employee');
      setAuthLoading(false);
      return;
    }

    let active = true;
    const loadMe = async () => {
      try {
        const { data } = await fetchMe();
        if (!active) return;
        const base = ROLE_PROFILES[data.role];
        lastUserIdRef.current = data.id;
        setMe(data);
        setRoleState(data.role);
        setLiveProfile({
          ...base,
          profileId: data.id,
          name: data.fullName,
          initial: data.fullName.trim().charAt(0).toUpperCase() || base.initial,
        });
      } catch {
        if (!active) return;
        lastUserIdRef.current = null;
        setMe(null);
        setLiveProfile(null);
        setRoleState('employee');
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    setAuthLoading(true);
    void loadMe();

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        lastUserIdRef.current = null;
        setMe(null);
        setLiveProfile(null);
        setRoleState('employee');
        setAuthLoading(false);
        setAuthSessionKey((k) => k + 1);
        queryClient.clear();
      } else if (event === 'SIGNED_IN') {
        const nextUserId = session?.user?.id ?? null;
        if (nextUserId && nextUserId === lastUserIdRef.current) return;
        lastUserIdRef.current = nextUserId;
        setAuthSessionKey((k) => k + 1);
        setAuthLoading(true);
        void loadMe();
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [devMode, queryClient]);

  const setRole = useCallback(
    (next: UserRole) => {
      if (!devMode || !IS_DEV_RUNTIME) return;
      setRoleState(next);
      window.localStorage.setItem(STORAGE_KEY, next);
    },
    [devMode],
  );

  const value = useMemo<RoleContextValue>(() => {
    return {
      role,
      setRole,
      profile: liveProfile ?? ROLE_PROFILES[role],
      me,
      allowedRoutes: ROLE_ROUTES[role],
      defaultRoute: getDefaultRoute(role),
      canAccess: (pathname: string) => canAccessRoute(role, pathname),
      isDevAuth: devMode,
      canToggleDevMode: IS_DEV_RUNTIME,
      authLoading,
      authSessionKey,
      setDevMode,
    };
  }, [authLoading, authSessionKey, devMode, liveProfile, me, role, setDevMode, setRole]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error('useRole must be used within a RoleProvider');
  }
  return ctx;
}
