'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Activity, ArrowRight, BookOpen, Database, ExternalLink, RefreshCw, Server } from 'lucide-react';
import type { FxRates, Profile } from '@erp/shared';
import dataStyles from '@/components/ui/data-page.module.css';
import { API_BASE } from '@/lib/api-client';
import { formatCurrencyAmount } from '@/lib/currency';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import styles from './dev-ui.module.css';

gsap.registerPlugin(useGSAP);

const RING_RADIUS = 58;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface ProbeState {
  apiOk: boolean;
  apiStatus: string;
  apiLatency: number | null;
  apiService: string;
  postgresStatus: string;
  redisStatus: string;
  fxOk: boolean;
  fxSource: string;
  fxLatency: number | null;
  fxSummary: string;
  authOk: boolean;
  authStatus: string;
  authLatency: number | null;
  authDetail: string;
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
    postgresStatus: 'checking',
    redisStatus: 'checking',
    fxOk: false,
    fxSource: 'Checking...',
    fxLatency: null,
    fxSummary: '—',
    authOk: false,
    authStatus: 'Checking...',
    authLatency: null,
    authDetail: '—',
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
    let postgresStatus = 'down';
    let redisStatus = 'down';

    const hStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
      apiLatency = Math.round(performance.now() - hStart);
      const json = (await res.json().catch(() => null)) as {
        status?: string;
        service?: string;
        database?: string;
        checks?: { postgres?: string; redis?: string };
      } | null;
      if (json) {
        apiOk = res.ok && (json.status === 'ok' || json.status === 'degraded');
        apiStatus = `HTTP ${res.status}`;
        postgresStatus = json.checks?.postgres ?? json.database ?? (apiOk ? 'up' : 'down');
        redisStatus = json.checks?.redis ?? 'disabled';
        const statusSuffix = json.status && json.status !== 'ok' ? ` · ${json.status}` : '';
        apiService = `${json.service ?? 'erp-backend'} · PG:${postgresStatus} · Redis:${redisStatus}${statusSuffix}`;
      } else {
        apiStatus = `HTTP ${res.status}`;
        apiService = '';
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

    let authOk = false;
    let authStatus = 'Offline';
    let authLatency: number | null = null;
    let authDetail = `${API_BASE}/api/v1/me`;

    const authStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/api/v1/me`, {
        cache: 'no-store',
        credentials: 'include',
      });
      authLatency = Math.round(performance.now() - authStart);
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as { data?: Profile } | null;
        authOk = Boolean(json?.data?.id);
        authStatus = authOk ? 'Authenticated' : `HTTP ${res.status}`;
        authDetail = json?.data
          ? `${json.data.email} (${json.data.role})`
          : 'Invalid profile payload';
      } else if (res.status === 401) {
        authOk = postgresStatus === 'up';
        authStatus = authOk ? 'Ready (401)' : 'PG Down (401)';
        authDetail = authOk
          ? 'PostgreSQL + Cookie Auth active'
          : 'Auth guard active, PostgreSQL unreachable';
      } else {
        authStatus = `HTTP ${res.status}`;
        authDetail = res.statusText || 'Auth check failed';
      }
    } catch {
      authLatency = Math.round(performance.now() - authStart);
      authStatus = 'Offline';
    }

    setState({
      apiOk,
      apiStatus,
      apiLatency,
      apiService,
      postgresStatus,
      redisStatus,
      fxOk,
      fxSource,
      fxLatency,
      fxSummary,
      authOk,
      authStatus,
      authLatency,
      authDetail,
    });
    setChecking(false);
  }, [locale]);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const passedCount = [state.apiOk, state.fxOk, state.authOk].filter(Boolean).length;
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
            {state.apiService
              ? `${state.apiService}${state.apiOk ? ' · Online' : ''}`
              : `${API_BASE}/health`}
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
            <span>PostgreSQL &amp; Auth</span>
            <Database size={16} aria-hidden />
          </div>
          <p className={styles.tileValue}>{state.authStatus}</p>
          <p className={styles.tileMeta}>{state.authDetail}</p>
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
                  ? 'Kiểm tra luồng sống giữa Frontend, NestJS API, PostgreSQL và Coinbase FX.'
                  : 'Live connectivity across Frontend, NestJS API, PostgreSQL, and Coinbase FX.'}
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
              stroke={state.authOk ? '#34d399' : '#f87171'}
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
              NestJS API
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
              stroke={state.postgresStatus === 'up' ? '#34d399' : '#f87171'}
              strokeWidth="1.5"
            />
            <text x="480" y="39" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="600">
              PostgreSQL + Redis
            </text>
            <text x="480" y="56" textAnchor="middle" fill="#9ea3c4" fontSize="10.5">
              PG: {state.postgresStatus} · Redis: {state.redisStatus}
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
                  <td className={dataStyles.strong}>PostgreSQL 16</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        state.postgresStatus === 'up' ? dataStyles.badgeGreen : dataStyles.badgeRed
                      }`}
                    >
                      {state.postgresStatus}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>
                    {state.apiLatency === null ? '—' : `${state.apiLatency} ms`}
                  </td>
                  <td style={{ fontSize: 12 }}>RLS + ACID Transactions</td>
                </tr>
                <tr>
                  <td className={dataStyles.strong}>Redis 7 Cache</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        state.redisStatus === 'up'
                          ? dataStyles.badgeGreen
                          : state.redisStatus === 'disabled'
                            ? dataStyles.badgeAmber
                            : dataStyles.badgeRed
                      }`}
                    >
                      {state.redisStatus}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>—</td>
                  <td style={{ fontSize: 12 }}>FX Cache &amp; Session Revocation</td>
                </tr>
                <tr>
                  <td className={dataStyles.strong}>Auth /api/v1/me</td>
                  <td>
                    <span
                      className={`${dataStyles.badge} ${
                        state.authOk ? dataStyles.badgeGreen : dataStyles.badgeRed
                      }`}
                    >
                      {state.authStatus}
                    </span>
                  </td>
                  <td className={`${dataStyles.alignRight} ${dataStyles.tabular}`}>
                    {state.authLatency === null ? '—' : `${state.authLatency} ms`}
                  </td>
                  <td style={{ fontSize: 12 }}>{state.authDetail}</td>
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
              <a
                href={`${API_BASE}/api/docs`}
                target="_blank"
                rel="noopener noreferrer"
                className={dataStyles.secondaryBtn}
                style={{ textDecoration: 'none' }}
              >
                <BookOpen size={14} aria-hidden />
                Swagger API Docs
                <ExternalLink size={12} aria-hidden />
              </a>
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
