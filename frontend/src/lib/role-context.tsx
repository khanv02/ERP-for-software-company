'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ROLE_ROUTES,
  canAccessRoute,
  getDefaultRoute,
  isUserRole,
  type AppRoute,
  type UserRole,
} from '@erp/shared';
import { fetchMe } from '@/features/admin/api';
import { isSupabaseConfigured } from './supabase';

export interface RoleProfile {
  profileId: string;
  name: string;
  initial: string;
  accent: string;
  labelEn: string;
  labelVi: string;
}

// Dev-only persona map; replaced by GET /api/v1/me profile in SPEC.md T15.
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
  allowedRoutes: readonly AppRoute[];
  defaultRoute: AppRoute;
  canAccess: (pathname: string) => boolean;
  isDevAuth: boolean;
  setDevMode: (enabled: boolean) => void;
}

const STORAGE_KEY = 'erp-dev-role';
const DEV_MODE_KEY = 'erp-dev-mode';

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<UserRole>('admin');
  const [liveProfile, setLiveProfile] = useState<RoleProfile | null>(null);
  const [devMode, setDevModeState] = useState<boolean>(() => !isSupabaseConfigured());

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setDevModeState(true);
      return;
    }
    const savedMode = window.localStorage.getItem(DEV_MODE_KEY);
    if (savedMode === 'true' || savedMode === 'false') {
      setDevModeState(savedMode === 'true');
    }
  }, []);

  const setDevMode = (enabled: boolean) => {
    if (!enabled && !isSupabaseConfigured()) return;
    setDevModeState(enabled);
    window.localStorage.setItem(DEV_MODE_KEY, String(enabled));
    if (enabled) {
      setLiveProfile(null);
    }
  };

  useEffect(() => {
    if (devMode) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isUserRole(saved)) {
        setRoleState(saved);
      }
      return;
    }

    let cancelled = false;
    void fetchMe()
      .then(({ data }) => {
        if (cancelled) return;
        const base = ROLE_PROFILES[data.role];
        setRoleState(data.role);
        setLiveProfile({
          ...base,
          profileId: data.id,
          name: data.fullName,
          initial: data.fullName.trim().charAt(0).toUpperCase() || base.initial,
        });
      })
      .catch(() => {
        // Backend offline or session not signed in yet
      });
    return () => {
      cancelled = true;
    };
  }, [devMode]);

  const setRole = (next: UserRole) => {
    setRoleState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  const value = useMemo<RoleContextValue>(() => {
    return {
      role,
      setRole,
      profile: liveProfile ?? ROLE_PROFILES[role],
      allowedRoutes: ROLE_ROUTES[role],
      defaultRoute: getDefaultRoute(role),
      canAccess: (pathname: string) => canAccessRoute(role, pathname),
      isDevAuth: devMode,
      setDevMode,
    };
  }, [devMode, liveProfile, role]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error('useRole must be used within a RoleProvider');
  }
  return ctx;
}
