'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  Activity,
  Banknote,
  BarChart3,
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
import { createBrowserSupabaseClient } from '@/lib/supabase';
import { useRouteLoading } from './route-loading';
import styles from './app-shell.module.css';

gsap.registerPlugin(useGSAP);

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const { allowedRoutes, defaultRoute, role, isDevAuth, setDevMode } = useRole();
  const { startNavigation } = useRouteLoading();
  const sidebarRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const prevIndexRef = useRef<number | null>(null);

  const allNavItems: { href: AppRoute; label: string; icon: typeof LayoutGrid }[] = [
    { href: '/dashboard', label: t.nav.dashboard, icon: LayoutGrid },
    { href: '/admin', label: t.nav.admin, icon: ShieldCheck },
    { href: '/master-data', label: t.nav.masterData, icon: Database },
    { href: '/hr', label: t.nav.hr, icon: Users },
    { href: '/projects', label: t.nav.projects, icon: FolderKanban },
    { href: '/transactions', label: t.nav.transactions, icon: Banknote },
    { href: '/reports', label: t.nav.reports, icon: BarChart3 },
    { href: '/my-workspace', label: t.nav.myWorkspace, icon: UserCircle },
  ];

  const navItems = allNavItems.filter((item) => allowedRoutes.includes(item.href));
  itemRefs.current.length = navItems.length;

  const activeIndex = navItems.findIndex(
    ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
  );

  // Mount entrance for SVG logo
  const { contextSafe } = useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.logo-ring', {
          scale: 0.85,
          opacity: 0,
          duration: 0.45,
          ease: 'back.out(1.7)',
          transformOrigin: '50% 50%',
        });
        gsap.from('.logo-node', {
          scale: 0,
          opacity: 0,
          duration: 0.35,
          stagger: 0.06,
          delay: 0.15,
          ease: 'back.out(2)',
          transformOrigin: '50% 50%',
        });
      });
    },
    { scope: sidebarRef },
  );

  // Smooth gliding animation for the curved active pill indicator
  useGSAP(
    () => {
      const indicator = indicatorRef.current;
      if (!indicator) return;

      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const prevIndex = prevIndexRef.current;
      prevIndexRef.current = activeIndex;

      if (activeIndex < 0) {
        if (reduceMotion || prevIndex === null) {
          gsap.set(indicator, { autoAlpha: 0, x: 20 });
        } else {
          gsap.to(indicator, {
            autoAlpha: 0,
            x: 24,
            duration: 0.25,
            ease: 'power2.in',
          });
        }
        return;
      }

      const targetItem = itemRefs.current[activeIndex];
      if (!targetItem) return;

      const targetY = targetItem.offsetTop;

      if (reduceMotion) {
        gsap.set(indicator, { y: targetY, x: 0, autoAlpha: 1 });
        return;
      }

      // First render or coming from Home (/): place at targetY then slide in from right
      if (prevIndex === null || prevIndex < 0) {
        gsap.set(indicator, { y: targetY, x: 24, autoAlpha: 0 });
        gsap.to(indicator, {
          x: 0,
          autoAlpha: 1,
          duration: 0.35,
          ease: 'power3.out',
        });
      } else {
        // Switching between two sidebar pages: glide smoothly along Y axis
        gsap.to(indicator, {
          y: targetY,
          x: 0,
          autoAlpha: 1,
          duration: 0.42,
          ease: 'power3.out',
          overwrite: 'auto',
        });
      }
    },
    { scope: sidebarRef, dependencies: [activeIndex, role] },
  );

  const handleLogoEnter = contextSafe(() => {
    gsap.to('.logo-ring', {
      rotation: 60,
      scale: 1.05,
      duration: 0.4,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
    });
    gsap.to('.logo-core', {
      scale: 1.15,
      duration: 0.3,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
    });
  });

  const handleLogoLeave = contextSafe(() => {
    gsap.to('.logo-ring', {
      rotation: 0,
      scale: 1,
      duration: 0.45,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
    });
    gsap.to('.logo-core', {
      scale: 1,
      duration: 0.3,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
    });
  });

  const handleLogoClick = contextSafe(() => {
    gsap.fromTo(
      '.logo-svg',
      { scale: 0.9, rotation: -18 },
      {
        scale: 1,
        rotation: 0,
        duration: 0.5,
        ease: 'elastic.out(1, 0.45)',
        transformOrigin: '50% 50%',
      },
    );
  });

  const logoHref = isDevAuth ? '/dev/health' : defaultRoute;

  return (
    <aside ref={sidebarRef} className={styles.sidebar}>
      <Link
        href={logoHref}
        className={styles.brand}
        aria-label={isDevAuth ? 'Dev Health Check' : t.nav.homeAria}
        onMouseEnter={handleLogoEnter}
        onMouseLeave={handleLogoLeave}
        onClick={(e) => {
          handleLogoClick();
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
            return;
          }
          startNavigation(logoHref);
        }}
      >
        <svg
          className={`logo-svg ${styles.brandSvg}`}
          viewBox="0 0 56 56"
          fill="none"
          aria-hidden
        >
          <defs>
            <linearGradient id="erpLogoGrad" x1="6" y1="6" x2="50" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#67d5f0" />
              <stop offset="50%" stopColor="#9896f1" />
              <stop offset="100%" stopColor="#f7a2e5" />
            </linearGradient>
          </defs>
          <polygon
            className="logo-ring"
            points="28,4 49,16 49,40 28,52 7,40 7,16"
            stroke="url(#erpLogoGrad)"
            strokeWidth="2.6"
            fill="rgba(152, 150, 241, 0.12)"
            strokeLinejoin="round"
          />
          <path
            d="M28 16L39 22.5V35.5L28 42L17 35.5V22.5L28 16Z"
            stroke="#ffffff"
            strokeOpacity="0.85"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M28 16V29M28 29L39 22.5M28 29L17 22.5M28 29V42"
            stroke="url(#erpLogoGrad)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle className="logo-core" cx="28" cy="29" r="3.6" fill="#67d5f0" />
          <circle className="logo-node" cx="28" cy="16" r="2.5" fill="#ffffff" />
          <circle className="logo-node" cx="39" cy="22.5" r="2.5" fill="#9896f1" />
          <circle className="logo-node" cx="17" cy="22.5" r="2.5" fill="#f7a2e5" />
        </svg>
      </Link>

      <nav aria-label="Main" className={styles.navWrap}>
        <div ref={indicatorRef} className={styles.navIndicator} aria-hidden />
        <ul className={styles.nav}>
          {navItems.map(({ href, label, icon: Icon }, index) => {
            const active = index === activeIndex;
            return (
              <li
                key={href}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                className={styles.navItem}
              >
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
                  <Icon size={19} strokeWidth={1.8} aria-hidden />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={styles.sidebarFooter}>
        {isDevAuth && (
          <Link
            href="/dev/health"
            className={styles.logout}
            style={{ textDecoration: 'none', marginBottom: 6 }}
          >
            <Activity size={17} aria-hidden />
            Health Check
          </Link>
        )}
        <button
          type="button"
          className={styles.logout}
          onClick={async () => {
            if (isDevAuth) {
              setDevMode(false);
              router.push('/dev');
              return;
            }
            try {
              const supabase = createBrowserSupabaseClient();
              if (supabase) {
                await supabase.auth.signOut();
              }
            } catch (err) {
              console.error('Sign out failed:', err);
            } finally {
              router.push('/login');
            }
          }}
        >
          <LogOut size={17} aria-hidden />
          {t.nav.logout}
        </button>
      </div>
    </aside>
  );
}
