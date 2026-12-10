'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useRole } from '@/lib/role-context';

export function RouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { authLoading, canAccess, defaultRoute } = useRole();

  const allowed = canAccess(pathname);

  useEffect(() => {
    if (!authLoading && !allowed) {
      router.replace(defaultRoute);
    }
  }, [allowed, authLoading, defaultRoute, router]);

  if (authLoading || !allowed) {
    return null;
  }

  return <>{children}</>;
}
