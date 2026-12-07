'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ROLES, ROLE_ROUTES, type AppRoute, type UserRole } from '@erp/shared';

export interface RoleProfile {
  name: string;
  initial: string;
  labelEn: string;
  labelVi: string;
}

// Dev-only persona map; replace with Supabase Auth profile session in SPEC.md T4/T15.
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
}

const STORAGE_KEY = 'erp-dev-role';

const RoleContext = createContext<RoleContextValue | null>(null);

function isUserRole(value: string | null): value is UserRole {
  return value !== null && (ROLES as readonly string[]).includes(value);
}

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<UserRole>('admin');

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
    const allowedRoutes = ROLE_ROUTES[role];
    const defaultRoute: AppRoute =
      role === 'employee' ? '/my-workspace' : '/dashboard';

    const canAccess = (pathname: string) => {
      if (pathname === '/') {
        return role !== 'employee';
      }
      return allowedRoutes.some(
        (route) => pathname === route || pathname.startsWith(`${route}/`),
      );
    };

    return {
      role,
      setRole,
      profile: ROLE_PROFILES[role],
      allowedRoutes,
      defaultRoute,
      canAccess,
    };
  }, [role]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error('useRole must be used within a RoleProvider');
  }
  return ctx;
}
