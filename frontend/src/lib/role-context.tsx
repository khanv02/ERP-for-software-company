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
import { isSupabaseConfigured } from './supabase';

export interface RoleProfile {
  name: string;
  initial: string;
  labelEn: string;
  labelVi: string;
}

// Dev-only persona map; replaced by GET /api/v1/me profile in SPEC.md T15.
export const ROLE_PROFILES: Record<UserRole, RoleProfile> = {
  admin: { name: 'Andrew', initial: 'A', labelEn: 'Admin', labelVi: 'Quản trị' },
  hr: { name: 'Linh Tran', initial: 'L', labelEn: 'HR', labelVi: 'Nhân sự' },
  finance: { name: 'Minh Pham', initial: 'M', labelEn: 'Finance', labelVi: 'Tài chính' },
  pm: { name: 'Hoa Le', initial: 'H', labelEn: 'PM', labelVi: 'Quản lý DA' },
  employee: { name: 'Nam Vu', initial: 'N', labelEn: 'Employee', labelVi: 'Nhân viên' },
};

interface RoleContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
  profile: RoleProfile;
  allowedRoutes: readonly AppRoute[];
  defaultRoute: AppRoute;
  canAccess: (pathname: string) => boolean;
  isDevAuth: boolean;
}

const STORAGE_KEY = 'erp-dev-role';

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<UserRole>('admin');
  const isDevAuth = !isSupabaseConfigured();

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isUserRole(saved)) {
      setRoleState(saved);
    }
  }, []);

  const setRole = (next: UserRole) => {
    setRoleState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  const value = useMemo<RoleContextValue>(() => {
    return {
      role,
      setRole,
      profile: ROLE_PROFILES[role],
      allowedRoutes: ROLE_ROUTES[role],
      defaultRoute: getDefaultRoute(role),
      canAccess: (pathname: string) => canAccessRoute(role, pathname),
      isDevAuth,
    };
  }, [isDevAuth, role]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error('useRole must be used within a RoleProvider');
  }
  return ctx;
}
