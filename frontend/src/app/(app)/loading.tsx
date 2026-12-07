'use client';

import { useRouteLoading } from '@/components/layout/route-loading';
import { LoadingSpinner } from '@/components/ui/loading-spinner';

export default function AppLoading() {
  const { isNavigating } = useRouteLoading();
  if (isNavigating) return null;
  return <LoadingSpinner />;
}
