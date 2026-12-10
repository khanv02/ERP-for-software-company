'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowLeft, RefreshCw } from 'lucide-react';
import type { FxRates } from '@erp/shared';
import dataStyles from '@/components/ui/data-page.module.css';
import loginStyles from '@/features/auth/login.module.css';
import { formatCurrencyAmount } from '@/lib/currency';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { isSupabaseConfigured } from '@/lib/supabase';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

interface ProbeRow {
  service: string;
  ok: boolean;
  statusLabel: string;
  latencyMs: number | null;
  detail: string;
}

function getSupabaseHost(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return '—';
  try {
    return new URL(raw).host;
  } catch {
    return 'invalid-url';
  }
}

export function DevHealthView() {
  const { locale } = useLanguage();
  const { isDevAuth } = useRole();
  const [probes, setProbes] = useState<ProbeRow[]>([]);
  const [checking, setChecking] = useState(true);

  const runChecks = useCallback(async () => {
    setChecking(true);
    const next: ProbeRow[] = [];

    // 1. NestJS /health probe
    const hStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
      const ms = Math.round(performance.now() - hStart);
      if (res.ok) {
        const json = (await res.json()) as { status?: string; service?: string };
        next.push({
          service: 'NestJS API (/health)',
          ok: json.status === 'ok',
          statusLabel: `HTTP ${res.status}`,
          latencyMs: ms,
          detail: json.service ?? 'erp-backend',
        });
      } else {
        next.push({
          service: 'NestJS API (/health)',
          ok: false,
          statusLabel: `HTTP ${res.status}`,
          latencyMs: ms,
          detail: res.statusText || 'Error',
        });
      }
    } catch {
      next.push({
        service: 'NestJS API (/health)',
        ok: false,
        statusLabel: 'Offline',
        latencyMs: Math.round(performance.now() - hStart),
        detail: `${API_BASE}/health unreachable`,
      });
    }

    // 2. Live FX Rates probe (/api/v1/fx-rates)
    const fxStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/api/v1/fx-rates`, { cache: 'no-store' });
      const ms = Math.round(performance.now() - fxStart);
      if (res.ok) {
        const json = (await res.json()) as { data?: FxRates };
        const fx = json.data;
        next.push({
          service: 'FX Rates (/api/v1/fx-rates)',
          ok: Boolean(fx?.rates?.VND),
          statusLabel: fx?.source ?? `HTTP ${res.status}`,
          latencyMs: ms,
          detail: fx
            ? `1 USD = ${formatCurrencyAmount(1, 'VND', false, locale, fx.rates)} · ${formatCurrencyAmount(1, 'EUR', false, locale, fx.rates)}`
            : 'Invalid payload',
        });
      } else {
        next.push({
          service: 'FX Rates (/api/v1/fx-rates)',
          ok: false,
          statusLabel: `HTTP ${res.status}`,
          latencyMs: ms,
          detail: res.statusText || 'Error',
        });
      }
    } catch {
      next.push({
        service: 'FX Rates (/api/v1/fx-rates)',
        ok: false,
        statusLabel: 'Offline',
        latencyMs: Math.round(performance.now() - fxStart),
        detail: 'Backend unreachable',
      });
    }

    // 3. Public Supabase endpoint config (never exposes keys)
    const supabaseOk = isSupabaseConfigured();
    next.push({
      service: 'Supabase Auth / DB Config',
      ok: supabaseOk,
      statusLabel: supabaseOk ? 'Configured' : 'Missing .env',
      latencyMs: null,
      detail: `Host: ${getSupabaseHost()}`,
    });

    setProbes(next);
    setChecking(false);
  }, [locale]);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  return (
    <div className={loginStyles.page}>
      <section
        className={loginStyles.card}
        style={{ maxWidth: 680 }}
        aria-labelledby="dev-health-title"
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <span className={loginStyles.devBadge}>DEV HEALTH CHECK · pnpm dev ONLY</span>
            <h1 id="dev-health-title" className={loginStyles.title}>
              <Activity
                size={18}
                aria-hidden
                style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
              />
              {locale === 'vi' ? 'Kiểm tra dịch vụ (Dev Mode)' : 'Service Health Check'}
            </h1>
            <p className={loginStyles.subtitle}>
              {locale === 'vi'
                ? `Chế độ hiện tại: ${isDevAuth ? 'DEV SANDBOX (Mock)' : 'Live Mode'} · API: ${API_BASE}`
                : `Active mode: ${isDevAuth ? 'DEV SANDBOX (Mock)' : 'Live Mode'} · API: ${API_BASE}`}
            </p>
          </div>
          <button
            type="button"
            className={dataStyles.secondaryBtn}
            disabled={checking}
            onClick={() => void runChecks()}
          >
            <RefreshCw size={14} aria-hidden />
            {locale === 'vi' ? 'Kiểm tra lại' : 'Re-check'}
          </button>
        </div>

        <div className={dataStyles.tableWrap} style={{ marginTop: 18 }}>
          <table className={dataStyles.table}>
            <thead>
              <tr>
                <th>{locale === 'vi' ? 'Dịch vụ' : 'Service'}</th>
                <th>{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
                <th className={dataStyles.alignRight}>Latency</th>
                <th>{locale === 'vi' ? 'Chi tiết' : 'Details'}</th>
              </tr>
            </thead>
            <tbody>
              {probes.map((row) => (
                <tr key={row.service}>
                  <td className={dataStyles.strong}>{row.service}</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        row.ok ? dataStyles.badgeGreen : dataStyles.badgeRed
                      }`}
                    >
                      {row.statusLabel}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>
                    {row.latencyMs === null ? '—' : `${row.latencyMs} ms`}
                  </td>
                  <td style={{ fontSize: 12 }}>{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 10,
            marginTop: 18,
            flexWrap: 'wrap',
          }}
        >
          <Link href="/dev" className={dataStyles.secondaryBtn}>
            <ArrowLeft size={14} aria-hidden />
            {locale === 'vi' ? 'Về Dev Sandbox (/dev)' : 'Back to /dev'}
          </Link>
          <Link href="/login" className={dataStyles.primaryBtn}>
            {locale === 'vi' ? 'Đăng nhập thật (/login)' : 'Go to /login'}
          </Link>
        </div>
      </section>
    </div>
  );
}
