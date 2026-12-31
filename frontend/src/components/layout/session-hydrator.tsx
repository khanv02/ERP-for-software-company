'use client';

import { useEffect } from 'react';
import type { Profile } from '@erp/shared';
import { useRole } from '@/lib/role-context';

/**
 * Seeds `RoleContext` from the middleware-verified SSR profile header so the
 * browser skips a redundant initial `GET /api/v1/me` on authenticated routes.
 */
export function SessionHydrator({ initialMe }: { initialMe?: Profile | null }) {
  const { hydrateInitialMe } = useRole();

  useEffect(() => {
    if (initialMe) {
      hydrateInitialMe(initialMe);
    }
  }, [hydrateInitialMe, initialMe]);

  return null;
}
