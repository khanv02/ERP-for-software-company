'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Activity, ArrowRight, LogIn } from 'lucide-react';
import { ROLE_ROUTES, ROLES, getDefaultRoute, type UserRole } from '@erp/shared';
import dataStyles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import styles from './dev-ui.module.css';

gsap.registerPlugin(useGSAP);

export function DevPortal() {
  const router = useRouter();
  const { locale } = useLanguage();
  const { isDevAuth, setDevMode } = useRole();
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.dev-portal-enter', {
          y: 14,
          opacity: 0,
          duration: 0.42,
          stagger: 0.05,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
      });
    },
    { scope: rootRef },
  );

  const handleSelectPersona = (role: UserRole) => {
    window.localStorage.setItem('erp-dev-role', role);
    setDevMode(true);
    router.push(getDefaultRoute(role));
  };

  return (
    <div ref={rootRef} className={styles.sandboxShell}>
      <div className={styles.sandboxWrap}>
        <section className={`dev-portal-enter ${styles.heroCard}`} aria-labelledby="dev-portal-title">
          <div>
            <div className={styles.heroTitleRow}>
              <span className={styles.devPill}>
                <span className={styles.devDot} aria-hidden />
                Dev mode: {isDevAuth ? 'On' : 'Ready (pnpm dev)'}
              </span>
            </div>
            <h1 id="dev-portal-title" className={styles.title}>
              {locale === 'vi'
                ? 'Dev Sandbox — Chế độ thử nghiệm tách biệt'
                : 'Isolated Dev Sandbox'}
            </h1>
            <p className={styles.subtitle}>
              {locale === 'vi'
                ? 'Dữ liệu mock hoàn toàn tách khỏi Supabase Live Auth và tự tắt ở bản production. Bấm Logo trong Dev Mode để xem Health Check.'
                : 'In-memory mock sandbox completely isolated from Supabase Live Auth and disabled in production. Click the Sidebar Logo for Health Check.'}
            </p>
            <div className={styles.actionRow} style={{ marginTop: 14 }}>
              <Link
                href="/dev/health"
                className={dataStyles.primaryBtn}
                style={{ textDecoration: 'none' }}
              >
                <Activity size={14} aria-hidden />
                Health Check (/dev/health)
              </Link>
              <button
                type="button"
                className={dataStyles.secondaryBtn}
                onClick={() => {
                  setDevMode(false);
                  router.push('/login');
                }}
              >
                <LogIn size={14} aria-hidden />
                {locale === 'vi' ? 'Thoát Dev Mode → /login' : 'Exit Dev Mode → /login'}
              </button>
            </div>
          </div>

          <svg width="96" height="96" viewBox="0 0 96 96" fill="none" aria-hidden>
            <defs>
              <linearGradient id="devOrbGrad" x1="12" y1="12" x2="84" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#67d5f0" />
                <stop offset="50%" stopColor="#9896f1" />
                <stop offset="100%" stopColor="#f7a2e5" />
              </linearGradient>
            </defs>
            <g className={styles.orbitSlow}>
              <circle
                cx="48"
                cy="48"
                r="40"
                stroke="url(#devOrbGrad)"
                strokeWidth="1.6"
                strokeDasharray="6 6"
                strokeOpacity="0.65"
              />
              <circle cx="48" cy="8" r="3.5" fill="#67d5f0" />
              <circle cx="88" cy="48" r="3" fill="#f7a2e5" />
            </g>
            <polygon
              points="48,20 72,34 72,62 48,76 24,62 24,34"
              stroke="url(#devOrbGrad)"
              strokeWidth="2.4"
              fill="rgba(152, 150, 241, 0.14)"
              strokeLinejoin="round"
            />
            <circle cx="48" cy="48" r="6" fill="#34d399" />
          </svg>
        </section>

        <section className={`dev-portal-enter ${styles.card}`} aria-label="Mock Personas">
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              {locale === 'vi' ? 'Chọn vai trò vào Dashboard thử nghiệm' : 'Choose Mock Role'}
            </h2>
          </div>

          <div className={styles.personaGrid}>
            {ROLES.map((item) => {
              const persona = ROLE_PROFILES[item];
              const routeCount = ROLE_ROUTES[item].length;
              return (
                <button
                  key={item}
                  type="button"
                  className={styles.personaCard}
                  onClick={() => handleSelectPersona(item)}
                >
                  <div className={styles.personaTop}>
                    <span
                      className={styles.personaAvatar}
                      style={{ background: persona.accent }}
                      aria-hidden
                    >
                      {persona.initial}
                    </span>
                    <div>
                      <p className={styles.personaName}>{persona.name}</p>
                      <p className={styles.personaRole}>
                        {locale === 'vi' ? persona.labelVi : persona.labelEn}
                      </p>
                    </div>
                  </div>
                  <div className={styles.personaAction}>
                    <span>
                      {locale === 'vi' ? `${routeCount} màn hình` : `${routeCount} routes`}
                    </span>
                    <ArrowRight size={14} aria-hidden />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
