'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { isSupabaseConfigured } from '@/lib/supabase';
import styles from './service-status-bar.module.css';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

interface HealthResult {
  online: boolean;
  service: string;
  latencyMs: number;
}

async function checkBackendHealth(): Promise<HealthResult> {
  const start = performance.now();
  try {
    const res = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      return { online: false, service: 'erp-backend', latencyMs };
    }
    const json = (await res.json()) as { status?: string; service?: string };
    return {
      online: json.status === 'ok',
      service: json.service ?? 'erp-backend',
      latencyMs,
    };
  } catch {
    return { online: false, service: 'erp-backend', latencyMs: Math.round(performance.now() - start) };
  }
}

export function ServiceStatusBar() {
  const { locale } = useLanguage();
  const { isDevAuth, canToggleDevMode, setDevMode } = useRole();
  const { lastSyncError, clearSyncError } = useErpStore();
  const queryClient = useQueryClient();
  const supabaseReady = isSupabaseConfigured();

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['service-health'],
    queryFn: checkBackendHealth,
    staleTime: 15_000,
  });

  const handleToggleMode = () => {
    const next = !isDevAuth;
    setDevMode(next);
    void queryClient.invalidateQueries();
  };

  return (
    <section className={styles.bar} aria-label="System service status">
      <div className={styles.left}>
        <span className={styles.title}>
          <Activity size={15} aria-hidden />
          {locale === 'vi' ? 'Trạng thái dịch vụ' : 'Services'}
        </span>

        <span className={styles.pill}>
          <span
            className={`${styles.dot} ${
              data?.online ? styles.dotOk : isFetching ? styles.dotWarn : styles.dotErr
            }`}
          />
          NestJS API:{' '}
          {data?.online
            ? `${locale === 'vi' ? 'Hoạt động' : 'Online'} (${data.latencyMs}ms)`
            : isFetching
              ? locale === 'vi'
                ? 'Đang kiểm tra...'
                : 'Checking...'
              : locale === 'vi'
                ? 'Chưa kết nối (:4000)'
                : 'Offline (:4000)'}
        </span>

        <span className={styles.pill}>
          <span className={`${styles.dot} ${supabaseReady ? styles.dotOk : styles.dotWarn}`} />
          Supabase:{' '}
          {supabaseReady
            ? locale === 'vi'
              ? 'Đã cấu hình'
              : 'Configured'
            : locale === 'vi'
              ? 'Chưa cấu hình (.env)'
              : 'Not configured'}
        </span>
        {lastSyncError && (
          <button
            type="button"
            className={styles.pill}
            onClick={clearSyncError}
            title={locale === 'vi' ? 'Bấm để ẩn' : 'Click to dismiss'}
          >
            <span className={`${styles.dot} ${styles.dotErr}`} />
            {lastSyncError}
          </button>
        )}
      </div>

      <div className={styles.right}>
        {canToggleDevMode && (
          <span
            className={styles.switchLabel}
            title={
              !supabaseReady
                ? locale === 'vi'
                  ? 'Cần cấu hình Supabase (.env) để bật Live API'
                  : 'Configure Supabase (.env) to enable Live API'
                : undefined
            }
          >
            <span>
              {isDevAuth ? 'Dev Mode (Mock)' : 'Live API'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isDevAuth}
              aria-label="Toggle Dev Mode"
              disabled={!supabaseReady && isDevAuth}
              className={`${styles.switchBtn} ${isDevAuth ? styles.switchBtnActive : ''}`}
              onClick={handleToggleMode}
            >
              <span className={styles.switchThumb} />
            </button>
          </span>
        )}

        <button
          type="button"
          className={styles.pingBtn}
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          <RefreshCw size={13} aria-hidden />
          {locale === 'vi' ? 'Kiểm tra' : 'Ping'}
        </button>
      </div>
    </section>
  );
}
