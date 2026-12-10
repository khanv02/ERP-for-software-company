'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useRole } from '@/lib/role-context';

export function RouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { authLoading, canAccess, defaultRoute } = useRole();

  const isDevRoute =
    process.env.NODE_ENV !== 'production' &&
    (pathname === '/dev-mode' || pathname.startsWith('/dev-mode/'));
  const allowed = isDevRoute || canAccess(pathname);

  useEffect(() => {
    if (!isDevRoute && !authLoading && !allowed) {
      router.replace(defaultRoute);
    }
  }, [allowed, authLoading, defaultRoute, isDevRoute, router]);

  if ((!isDevRoute && authLoading) || !allowed) {
    return null;
  }

  return <>{children}</>;
}
