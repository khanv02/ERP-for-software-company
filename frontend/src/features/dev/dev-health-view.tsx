'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Activity, ArrowRight, RefreshCw, Server, ShieldCheck } from 'lucide-react';
import type { FxRates } from '@erp/shared';
import dataStyles from '@/components/ui/data-page.module.css';
import { formatCurrencyAmount } from '@/lib/currency';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { isSupabaseConfigured } from '@/lib/supabase';
import styles from './dev-ui.module.css';

gsap.registerPlugin(useGSAP);

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const RING_RADIUS = 58;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface ProbeState {
  apiOk: boolean;
  apiStatus: string;
  apiLatency: number | null;
  apiService: string;
  fxOk: boolean;
  fxSource: string;
  fxLatency: number | null;
  fxSummary: string;
  supabaseOk: boolean;
  supabaseHost: string;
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
  const router = useRouter();
  const { locale } = useLanguage();
  const { isDevAuth, canToggleDevMode, setDevMode } = useRole();
  const rootRef = useRef<HTMLDivElement>(null);
  const [checking, setChecking] = useState(true);
  const [state, setState] = useState<ProbeState>({
    apiOk: false,
    apiStatus: 'Checking...',
    apiLatency: null,
    apiService: 'erp-backend',
    fxOk: false,
    fxSource: 'Checking...',
    fxLatency: null,
    fxSummary: '—',
    supabaseOk: isSupabaseConfigured(),
    supabaseHost: getSupabaseHost(),
  });

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.health-enter', {
          y: 12,
          opacity: 0,
          duration: 0.42,
          stagger: 0.06,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
      });
    },
    { scope: rootRef },
  );

  const runChecks = useCallback(async () => {
    setChecking(true);
    let apiOk = false;
    let apiStatus = 'Offline';
    let apiLatency: number | null = null;
    let apiService = 'erp-backend';

    const hStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
      apiLatency = Math.round(performance.now() - hStart);
      if (res.ok) {
        const json = (await res.json()) as { status?: string; service?: string };
        apiOk = json.status === 'ok';
        apiStatus = `HTTP ${res.status}`;
        apiService = json.service ?? 'erp-backend';
      } else {
        apiStatus = `HTTP ${res.status}`;
      }
    } catch {
      apiLatency = Math.round(performance.now() - hStart);
      apiStatus = 'Offline';
    }

    let fxOk = false;
    let fxSource = 'Offline';
    let fxLatency: number | null = null;
    let fxSummary = 'Backend unreachable';

    const fxStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/api/v1/fx-rates`, { cache: 'no-store' });
      fxLatency = Math.round(performance.now() - fxStart);
      if (res.ok) {
        const json = (await res.json()) as { data?: FxRates };
        const fx = json.data;
        fxOk = Boolean(fx?.rates?.VND);
        fxSource = fx?.source ?? `HTTP ${res.status}`;
        fxSummary = fx
          ? `${formatCurrencyAmount(1, 'VND', false, locale, fx.rates)} · ${formatCurrencyAmount(1, 'EUR', false, locale, fx.rates)}`
          : 'Invalid payload';
      } else {
        fxSource = `HTTP ${res.status}`;
        fxSummary = res.statusText || 'Error';
      }
    } catch {
      fxLatency = Math.round(performance.now() - fxStart);
    }

    setState({
      apiOk,
      apiStatus,
      apiLatency,
      apiService,
      fxOk,
      fxSource,
      fxLatency,
      fxSummary,
      supabaseOk: isSupabaseConfigured(),
      supabaseHost: getSupabaseHost(),
    });
    setChecking(false);
  }, [locale]);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const passedCount = [state.apiOk, state.fxOk, state.supabaseOk].filter(Boolean).length;
  const healthPct = Math.round((passedCount / 3) * 100);
  const ringOffset = RING_CIRCUMFERENCE * (1 - healthPct / 100);

  return (
    <div ref={rootRef} className={styles.sandboxShell}>
      <div className={styles.sandboxWrap}>
        <div className={`health-enter ${styles.kpiGrid}`}>
        <article className={`${styles.tile} ${styles.tileLavender}`}>
          <div className={styles.tileHeader}>
            <span>NestJS API (:4000)</span>
            <Server size={16} aria-hidden />
          </div>
          <p className={styles.tileValue}>
            {state.apiOk
              ? `${state.apiLatency ?? 0} ms`
              : state.apiStatus}
          </p>
          <p className={styles.tileMeta}>
            {state.apiOk ? `${state.apiService} · Online` : `${API_BASE}/health`}
          </p>
        </article>

        <article className={`${styles.tile} ${styles.tileLight}`}>
          <div className={styles.tileHeader}>
            <span>FX Live Feed</span>
            <Activity size={16} aria-hidden />
          </div>
          <p className={styles.tileValue}>{state.fxSource}</p>
          <p className={styles.tileMeta}>
            {state.fxOk ? `1 USD = ${state.fxSummary}` : state.fxSummary}
          </p>
        </article>

        <article className={`${styles.tile} ${styles.tilePink}`}>
          <div className={styles.tileHeader}>
            <span>Supabase Cloud</span>
            <ShieldCheck size={16} aria-hidden />
          </div>
          <p className={styles.tileValue}>
            {state.supabaseOk ? 'Configured' : 'Missing .env'}
          </p>
          <p className={styles.tileMeta}>{state.supabaseHost}</p>
        </article>
      </div>

      <div className={styles.mainGrid}>
        <section className={`health-enter ${styles.card}`} aria-labelledby="arch-health-title">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="arch-health-title" className={styles.cardTitle}>
                {locale === 'vi' ? 'Kiến trúc & Kết nối dịch vụ' : 'Service Topology & Health'}
              </h2>
              <p className={styles.subtitle}>
                {locale === 'vi'
                  ? 'Kiểm tra luồng sống giữa Frontend, NestJS BFF, Coinbase FX và Supabase.'
                  : 'Live connectivity across Frontend, NestJS BFF, Coinbase FX, and Supabase.'}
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

          <svg
            className={styles.flowSvg}
            viewBox="0 0 560 170"
            role="img"
            aria-label="ERP live architecture status diagram"
          >
            <defs>
              <linearGradient id="healthFlowGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#67d5f0" />
                <stop offset="100%" stopColor="#9896f1" />
              </linearGradient>
            </defs>

            <path
              d="M148 85 H220"
              stroke={state.apiOk ? 'url(#healthFlowGrad)' : '#f87171'}
              strokeWidth="2.5"
              fill="none"
              className={styles.flowLine}
            />
            <path
              d="M342 74 C382 74 382 44 414 44"
              stroke={state.supabaseOk ? '#34d399' : '#fbbf24'}
              strokeWidth="2.5"
              fill="none"
              className={styles.flowLine}
            />
            <path
              d="M342 96 C382 96 382 126 414 126"
              stroke={state.fxOk ? '#67d5f0' : '#f87171'}
              strokeWidth="2.5"
              fill="none"
              className={styles.flowLine}
            />

            <rect
              x="16"
              y="54"
              width="132"
              height="62"
              rx="14"
              fill="#2b2a46"
              stroke="#9896f1"
              strokeWidth="1.5"
            />
            <text x="82" y="81" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="600">
              Next.js App
            </text>
            <text x="82" y="99" textAnchor="middle" fill="#9ea3c4" fontSize="11">
              {isDevAuth ? 'Dev Sandbox' : 'Live Shell'}
            </text>

            <rect
              x="220"
              y="54"
              width="122"
              height="62"
              rx="14"
              fill="#2b2a46"
              stroke={state.apiOk ? '#34d399' : '#f87171'}
              strokeWidth="1.6"
            />
            <text x="281" y="81" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="600">
              NestJS BFF
            </text>
            <text
              x="281"
              y="99"
              textAnchor="middle"
              fill={state.apiOk ? '#6ee7b7' : '#fca5a5'}
              fontSize="11"
            >
              {state.apiStatus}
            </text>

            <rect
              x="414"
              y="14"
              width="132"
              height="58"
              rx="14"
              fill="#2b2a46"
              stroke={state.supabaseOk ? '#34d399' : '#fbbf24'}
              strokeWidth="1.5"
            />
            <text x="480" y="39" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="600">
              Supabase Cloud
            </text>
            <text x="480" y="56" textAnchor="middle" fill="#9ea3c4" fontSize="10.5">
              {state.supabaseOk ? 'Postgres + RLS' : 'Missing .env'}
            </text>

            <rect
              x="414"
              y="96"
              width="132"
              height="58"
              rx="14"
              fill="#2b2a46"
              stroke={state.fxOk ? '#67d5f0' : '#f87171'}
              strokeWidth="1.5"
            />
            <text x="480" y="121" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="600">
              Coinbase FX
            </text>
            <text x="480" y="138" textAnchor="middle" fill="#9ea3c4" fontSize="10.5">
              {state.fxSource}
            </text>
          </svg>

          <div className={dataStyles.tableWrap} style={{ marginTop: 14 }}>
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
                <tr>
                  <td className={dataStyles.strong}>NestJS /health</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        state.apiOk ? dataStyles.badgeGreen : dataStyles.badgeRed
                      }`}
                    >
                      {state.apiStatus}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>
                    {state.apiLatency === null ? '—' : `${state.apiLatency} ms`}
                  </td>
                  <td style={{ fontSize: 12 }}>{state.apiService}</td>
                </tr>
                <tr>
                  <td className={dataStyles.strong}>FX /api/v1/fx-rates</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        state.fxOk ? dataStyles.badgeGreen : dataStyles.badgeRed
                      }`}
                    >
                      {state.fxSource}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>
                    {state.fxLatency === null ? '—' : `${state.fxLatency} ms`}
                  </td>
                  <td style={{ fontSize: 12 }}>{state.fxSummary}</td>
                </tr>
                <tr>
                  <td className={dataStyles.strong}>Supabase Config</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        state.supabaseOk ? dataStyles.badgeGreen : dataStyles.badgeAmber
                      }`}
                    >
                      {state.supabaseOk ? 'Configured' : 'Missing .env'}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>—</td>
                  <td style={{ fontSize: 12 }}>{state.supabaseHost}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className={`health-enter ${styles.card}`} aria-labelledby="pulse-title">
          <div className={styles.cardHeader}>
            <h2 id="pulse-title" className={styles.cardTitle}>
              {locale === 'vi' ? 'Điểm sức khỏe hệ thống' : 'System Readiness'}
            </h2>
            <span className={styles.devPill}>
              <span className={styles.devDot} aria-hidden />
              {isDevAuth ? 'Dev mode: On' : 'System Status'}
            </span>
          </div>

          <div className={styles.gaugeWrap}>
            <svg className={styles.gaugeSvg} viewBox="0 0 144 144" role="img" aria-label={`Health ${healthPct}%`}>
              <defs>
                <linearGradient id="healthRingGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#67d5f0" />
                  <stop offset="50%" stopColor="#9896f1" />
                  <stop offset="100%" stopColor="#34d399" />
                </linearGradient>
              </defs>
              <circle
                cx="72"
                cy="72"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255, 255, 255, 0.08)"
                strokeWidth="12"
              />
              <circle
                cx="72"
                cy="72"
                r={RING_RADIUS}
                fill="none"
                stroke="url(#healthRingGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 72 72)"
                className={styles.gaugeProgress}
              />
              <text
                x="72"
                y="69"
                textAnchor="middle"
                fill="#fff"
                fontSize="26"
                fontWeight="700"
              >
                {healthPct}%
              </text>
              <text x="72" y="88" textAnchor="middle" fill="#9ea3c4" fontSize="11">
                {passedCount}/3 online
              </text>
            </svg>

            <svg className={styles.ecgSvg} viewBox="0 0 220 46" aria-hidden>
              <path
                d="M4 26 H54 L66 10 L78 40 L90 16 L100 26 H148 L158 14 L168 34 L178 26 H216"
                fill="none"
                stroke={passedCount === 3 ? '#34d399' : '#67d5f0'}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={styles.ecgPath}
              />
            </svg>

            <div className={styles.actionRow}>
              {canToggleDevMode && (
                <Link href="/dev-mode" className={dataStyles.primaryBtn} style={{ textDecoration: 'none' }}>
                  {locale === 'vi' ? 'Chọn vai trò Dev (/dev-mode)' : 'Dev Mode (/dev-mode)'}
                  <ArrowRight size={14} aria-hidden />
                </Link>
              )}
              {isDevAuth ? (
                <button
                  type="button"
                  className={dataStyles.secondaryBtn}
                  onClick={() => {
                    setDevMode(false);
                    router.push('/login');
                  }}
                >
                  {locale === 'vi' ? 'Thoát Dev Mode' : 'Exit Dev Mode'}
                </button>
              ) : (
                <Link href="/login" className={dataStyles.secondaryBtn} style={{ textDecoration: 'none' }}>
                  {locale === 'vi' ? 'Đăng nhập (/login)' : 'Login (/login)'}
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>
      </div>
    </div>
  );
}
