'use client';

import { useEffect } from 'react';
import { StatusScreen } from '@/components/ui/status-screen';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Route error boundary caught:', error);
  }, [error]);

  return <StatusScreen variant="error" onRetry={reset} />;
}
