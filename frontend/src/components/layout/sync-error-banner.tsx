'use client';

import { AlertCircle, X } from 'lucide-react';
import { useSyncError } from '@/lib/sync-error-context';

export function SyncErrorBanner() {
  const { lastSyncError, clearSyncError } = useSyncError();
  if (!lastSyncError) return null;

  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        marginBottom: 16,
        padding: '10px 14px',
        borderRadius: 12,
        border: '1px solid rgba(240, 68, 56, 0.45)',
        background: 'rgba(240, 68, 56, 0.14)',
        color: '#fecaca',
        fontSize: 13,
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AlertCircle size={15} aria-hidden />
        {lastSyncError}
      </span>
      <button
        type="button"
        onClick={clearSyncError}
        aria-label="Dismiss error"
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 24,
          height: 24,
          border: 0,
          borderRadius: 6,
          background: 'transparent',
          color: 'inherit',
          cursor: 'pointer',
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}
