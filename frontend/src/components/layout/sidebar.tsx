'use client';

import { useMemo, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  Banknote,
  BarChart3,
  CalendarDays,
  Database,
  FolderKanban,
  LayoutGrid,
  LogOut,
  ShieldCheck,
  UserCircle,
  Users,
} from 'lucide-react';
import { type AppRoute } from '@erp/shared';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { useRouteLoading } from './route-loading';
import styles from './app-shell.module.css';

gsap.registerPlugin(useGSAP);

type NavGroupKey = 'overview' | 'workspace' | 'operations' | 'finance' | 'administration';

interface NavItemDef {
  href: AppRoute;
  label: string;
  icon: typeof LayoutGrid;
}

interface NavGroupDef {
  key: NavGroupKey;
  items: NavItemDef[];
}

function SidebarBrandLogo() {
  return (
    <svg
      className={`logo-svg ${styles.brandSvg}`}
      viewBox="0 0 56 56"
      fill="none"
      aria-hidden
    >
      <defs>
        <linearGradient id="erpLogoGrad" x1="6" y1="6" x2="50" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--logo-stop-1)' }} />
          <stop offset="50%" style={{ stopColor: 'var(--logo-stop-2)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--logo-stop-3)' }} />
        </linearGradient>
      </defs>
      <polygon
        className="logo-ring"
        points="28,4 49,16 49,40 28,52 7,40 7,16"
        stroke="url(#erpLogoGrad)"
        strokeWidth="2.6"
        style={{ fill: 'var(--logo-fill)' }}
        strokeLinejoin="round"
      />
      <path
        d="M28 16L39 22.5V35.5L28 42L17 35.5V22.5L28 16Z"
        stroke="#ffffff"
        strokeOpacity="0.88"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M28 16V29M28 29L39 22.5M28 29L17 22.5M28 29V42"
        stroke="url(#erpLogoGrad)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle className="logo-core" cx="28" cy="29" r="3.6" style={{ fill: 'var(--logo-core)' }} />
      <circle className="logo-node" cx="28" cy="16" r="2.5" fill="#ffffff" />
      <circle className="logo-node" cx="39" cy="22.5" r="2.5" style={{ fill: 'var(--logo-stop-2)' }} />
      <circle className="logo-node" cx="17" cy="22.5" r="2.5" style={{ fill: 'var(--logo-stop-3)' }} />
    </svg>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { allowedRoutes, defaultRoute, profile, isDevAuth, setDevMode, logout } = useRole();
  const { startNavigation } = useRouteLoading();
  const sidebarRef = useRef<HTMLElement>(null);

  const visibleGroups = useMemo<NavGroupDef[]>(() => {
    const groups: NavGroupDef[] = [
      {
        key: 'overview',
        items: [{ href: '/dashboard', label: t.nav.dashboard, icon: LayoutGrid }],
      },
      {
        key: 'workspace',
        items: [
          { href: '/my-workspace', label: t.nav.myWorkspace, icon: UserCircle },
          { href: '/calendar', label: t.nav.calendar, icon: CalendarDays },
        ],
      },
      {
        key: 'operations',
        items: [
          { href: '/projects', label: t.nav.projects, icon: FolderKanban },
          { href: '/hr', label: t.nav.hr, icon: Users },
        ],
      },
      {
        key: 'finance',
        items: [
          { href: '/transactions', label: t.nav.transactions, icon: Banknote },
          { href: '/reports', label: t.nav.reports, icon: BarChart3 },
        ],
      },
      {
        key: 'administration',
        items: [
          { href: '/master-data', label: t.nav.masterData, icon: Database },
          { href: '/admin', label: t.nav.admin, icon: ShieldCheck },
        ],
      },
    ];

    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => allowedRoutes.includes(item.href)),
      }))
      .filter((group) => group.items.length > 0);
  }, [allowedRoutes, t.nav]);

  // Mount entrance for SVG logo
  const { contextSafe } = useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.logo-ring', {
          scale: 0.88,
          opacity: 0,
          duration: 0.36,
          ease: 'back.out(1.6)',
          transformOrigin: '50% 50%',
          willChange: 'transform, opacity',
          clearProps: 'transform,opacity,willChange',
        });
        gsap.from('.logo-node', {
          scale: 0,
          opacity: 0,
          duration: 0.28,
          stagger: 0.045,
          delay: 0.1,
          ease: 'back.out(1.8)',
          transformOrigin: '50% 50%',
          willChange: 'transform, opacity',
          clearProps: 'transform,opacity,willChange',
        });
      });
    },
    { scope: sidebarRef },
  );

  const handleLogoEnter = contextSafe(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.to('.logo-ring', {
      rotation: 60,
      scale: 1.05,
      duration: 0.32,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
      overwrite: 'auto',
    });
    gsap.to('.logo-core', {
      scale: 1.15,
      duration: 0.24,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
      overwrite: 'auto',
    });
  });

  const handleLogoLeave = contextSafe(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.to('.logo-ring', {
      rotation: 0,
      scale: 1,
      duration: 0.34,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
      overwrite: 'auto',
    });
    gsap.to('.logo-core', {
      scale: 1,
      duration: 0.24,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
      overwrite: 'auto',
    });
  });

  const handleLogoClick = contextSafe(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      '.logo-svg',
      { scale: 0.92, rotation: -14 },
      {
        scale: 1,
        rotation: 0,
        duration: 0.38,
        ease: 'back.out(2)',
        transformOrigin: '50% 50%',
        clearProps: 'transform',
      },
    );
  });

  return (
    <aside ref={sidebarRef} className={styles.sidebar}>
      <Link
        href={defaultRoute}
        className={styles.brand}
        aria-label={t.nav.homeAria}
        onMouseEnter={handleLogoEnter}
        onMouseLeave={handleLogoLeave}
        onClick={(e) => {
          handleLogoClick();
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
            return;
          }
          startNavigation(defaultRoute);
        }}
      >
        <SidebarBrandLogo />
      </Link>

      <nav aria-label="Main" className={styles.navWrap}>
        <div className={styles.navGroups}>
          {visibleGroups.map((group) => (
            <div key={group.key} className={styles.navGroup}>
              <p className={styles.navGroupLabel} aria-hidden="true">
                {t.nav.groups[group.key]}
              </p>
              <ul className={styles.nav} aria-label={t.nav.groups[group.key]}>
                {group.items.map(({ href, label, icon: Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <li key={href} className={styles.navItem}>
                      <Link
                        href={href}
                        className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                            return;
                          }
                          startNavigation(href);
                        }}
                      >
                        <Icon size={18} strokeWidth={1.85} aria-hidden />
                        <span>{label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <div className={styles.sidebarFooter}>
        <div className={styles.sidebarAccountCard}>
          <span
            className={styles.sidebarAccountAvatar}
            style={{ background: profile.accent }}
            aria-hidden
          >
            {profile.initial}
          </span>
          <div className={styles.sidebarAccountMeta}>
            <p className={styles.sidebarAccountName}>{profile.name}</p>
            <p className={styles.sidebarAccountRole}>
              {locale === 'vi' ? profile.labelVi : profile.labelEn}
            </p>
          </div>
          <button
            type="button"
            className={styles.sidebarLogoutBtn}
            aria-label={t.nav.logout}
            title={t.nav.logout}
            onClick={async () => {
              if (isDevAuth) {
                setDevMode(false);
                router.push('/dev-mode');
                return;
              }
              await logout();
            }}
          >
            <LogOut size={16} aria-hidden />
          </button>
        </div>
      </div>
    </aside>
  );
}
