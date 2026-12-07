'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useRole } from '@/lib/role-context';

export function RouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { canAccess, defaultRoute } = useRole();

  const allowed = canAccess(pathname);

  useEffect(() => {
    if (!allowed) {
      router.replace(defaultRoute);
    }
  }, [allowed, defaultRoute, router]);

  if (!allowed) {
    return null;
  }

  return <>{children}</>;
}
