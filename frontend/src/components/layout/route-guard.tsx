'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  canAccessRouteWithPermissions,
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultRouteForPermissions,
  type Profile,
} from '@erp/shared';
import { useRole } from '@/lib/role-context';

export function RouteGuard({
  children,
  initialMe,
}: {
  children: ReactNode;
  initialMe?: Profile | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { authLoading, canAccess, defaultRoute } = useRole();

  const isDevRoute =
    process.env.NODE_ENV !== 'production' &&
    (pathname === '/dev-mode' || pathname.startsWith('/dev-mode/'));

  const ssrPerms = initialMe
    ? (Array.isArray(initialMe.permissions)
        ? initialMe.permissions
        : (DEFAULT_ROLE_PERMISSIONS[initialMe.role] ?? []))
    : null;
  const effectiveLoading = authLoading && !ssrPerms;
  const allowed =
    isDevRoute ||
    (authLoading && ssrPerms
      ? canAccessRouteWithPermissions(ssrPerms, pathname)
      : canAccess(pathname));
  const fallbackRoute =
    authLoading && ssrPerms ? getDefaultRouteForPermissions(ssrPerms) : defaultRoute;

  useEffect(() => {
    if (!isDevRoute && !effectiveLoading && !allowed) {
      router.replace(fallbackRoute);
    }
  }, [allowed, effectiveLoading, fallbackRoute, isDevRoute, router]);

  if ((!isDevRoute && effectiveLoading) || !allowed) {
    return null;
  }

  return <>{children}</>;
}
