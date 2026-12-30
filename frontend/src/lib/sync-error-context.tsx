'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface SyncErrorContextValue {
  lastSyncError: string | null;
  reportSyncError: (err: unknown) => void;
  clearSyncError: () => void;
}

const SyncErrorContext = createContext<SyncErrorContextValue | null>(null);

export function SyncErrorProvider({ children }: { children: ReactNode }) {
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const clearSyncError = useCallback(() => setLastSyncError(null), []);
  const reportSyncError = useCallback((err: unknown) => {
    setLastSyncError(err instanceof Error ? err.message : 'API sync failed');
  }, []);

  const value = useMemo(
    () => ({ lastSyncError, reportSyncError, clearSyncError }),
    [clearSyncError, lastSyncError, reportSyncError],
  );

  return <SyncErrorContext.Provider value={value}>{children}</SyncErrorContext.Provider>;
}

export function useSyncError(): SyncErrorContextValue {
  const ctx = useContext(SyncErrorContext);
  if (!ctx) {
    throw new Error('useSyncError must be used within a SyncErrorProvider');
  }
  return ctx;
}
