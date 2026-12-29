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
  CalendarOff,
  CheckSquare,
  Clock,
  Database,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Receipt,
  ShieldCheck,
  UserCircle,
  Users,
} from 'lucide-react';
import { type AppRoute } from '@erp/shared';
import { BrandLogo } from '@/components/ui/brand-logo';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { useRouteLoading } from './route-loading';
import styles from './app-shell.module.css';

gsap.registerPlugin(useGSAP);

type NavGroupKey =
  | 'overview'
  | 'work'
  | 'personal'
  | 'workspace'
  | 'operations'
  | 'finance'
  | 'administration';

interface NavItemDef {
  href: string;
  permissionRoute: AppRoute;
  label: string;
  icon: typeof LayoutGrid;
  exact?: boolean;
}

interface NavGroupDef {
  key: NavGroupKey;
  items: NavItemDef[];
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { role, allowedRoutes, defaultRoute, profile, isDevAuth, setDevMode, logout } = useRole();
  const { startNavigation } = useRouteLoading();
  const sidebarRef = useRef<HTMLElement>(null);

  const visibleGroups = useMemo<NavGroupDef[]>(() => {
    if (role === 'employee') {
      return [
        {
          key: 'work',
          items: [
            {
              href: '/my-workspace',
              permissionRoute: '/my-workspace',
              label: t.nav.myTasks,
              icon: CheckSquare,
              exact: true,
            },
            {
              href: '/my-workspace/timesheets',
              permissionRoute: '/my-workspace',
              label: t.nav.timesheets,
              icon: Clock,
            },
            {
              href: '/my-workspace/leaves',
              permissionRoute: '/my-workspace',
              label: t.nav.leaveRequests,
              icon: CalendarOff,
            },
            {
              href: '/calendar',
              permissionRoute: '/calendar',
              label: t.nav.calendar,
              icon: CalendarDays,
            },
          ],
        },
        {
          key: 'personal',
          items: [
            {
              href: '/my-workspace/payslips',
              permissionRoute: '/my-workspace',
              label: t.nav.myPayslips,
              icon: Receipt,
            },
            {
              href: '/my-workspace/profile',
              permissionRoute: '/my-workspace',
              label: t.nav.myProfile,
              icon: UserCircle,
            },
          ],
        },
      ];
    }

    const groups: NavGroupDef[] = [
      {
        key: 'overview',
        items: [
          {
            href: '/dashboard',
            permissionRoute: '/dashboard',
            label: t.nav.dashboard,
            icon: LayoutGrid,
          },
        ],
      },
      {
        key: 'workspace',
        items: [
          {
            href: '/my-workspace',
            permissionRoute: '/my-workspace',
            label: t.nav.myWorkspace,
            icon: UserCircle,
          },
          {
            href: '/calendar',
            permissionRoute: '/calendar',
            label: t.nav.calendar,
            icon: CalendarDays,
          },
        ],
      },
      {
        key: 'operations',
        items: [
          {
            href: '/projects',
            permissionRoute: '/projects',
            label: t.nav.projects,
            icon: FolderKanban,
          },
          {
            href: '/hr',
            permissionRoute: '/hr',
            label: t.nav.hr,
            icon: Users,
          },
        ],
      },
      {
        key: 'finance',
        items: [
          {
            href: '/transactions',
            permissionRoute: '/transactions',
            label: t.nav.transactions,
            icon: Banknote,
          },
          {
            href: '/reports',
            permissionRoute: '/reports',
            label: t.nav.reports,
            icon: BarChart3,
          },
        ],
      },
      {
        key: 'administration',
        items: [
          {
            href: '/master-data',
            permissionRoute: '/master-data',
            label: t.nav.masterData,
            icon: Database,
          },
          {
            href: '/admin',
            permissionRoute: '/admin',
            label: t.nav.admin,
            icon: ShieldCheck,
          },
        ],
      },
    ];

    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => allowedRoutes.includes(item.permissionRoute)),
      }))
      .filter((group) => group.items.length > 0);
  }, [allowedRoutes, role, t.nav]);

  // Mount entrance for SVG logo
  const { contextSafe } = useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.logo-bracket-left', {
          x: 4,
          opacity: 0,
          duration: 0.3,
          ease: 'power2.out',
          willChange: 'transform, opacity',
          clearProps: 'transform,opacity,willChange',
        });
        gsap.from('.logo-bracket-right', {
          x: -4,
          opacity: 0,
          duration: 0.3,
          ease: 'power2.out',
          willChange: 'transform, opacity',
          clearProps: 'transform,opacity,willChange',
        });
        gsap.from('.logo-slash', {
          scaleY: 0.6,
          opacity: 0,
          duration: 0.3,
          delay: 0.05,
          ease: 'back.out(1.6)',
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
    gsap.to('.logo-bracket-left', {
      x: -2,
      duration: 0.26,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    gsap.to('.logo-bracket-right', {
      x: 2,
      duration: 0.26,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    gsap.to('.logo-slash', {
      scale: 1.06,
      duration: 0.26,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
      overwrite: 'auto',
    });
  });

  const handleLogoLeave = contextSafe(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.to('.logo-bracket-left', {
      x: 0,
      duration: 0.28,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    gsap.to('.logo-bracket-right', {
      x: 0,
      duration: 0.28,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    gsap.to('.logo-slash', {
      scale: 1,
      duration: 0.28,
      ease: 'power2.out',
      transformOrigin: '50% 50%',
      overwrite: 'auto',
    });
  });

  const handleLogoClick = contextSafe(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      '.logo-svg',
      { scale: 0.92 },
      {
        scale: 1,
        duration: 0.34,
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
        <BrandLogo className={styles.brandSvg} />
      </Link>

      <nav aria-label="Main" className={styles.navWrap}>
        <div className={styles.navGroups}>
          {visibleGroups.map((group) => (
            <div key={group.key} className={styles.navGroup}>
              <p className={styles.navGroupLabel} aria-hidden="true">
                {t.nav.groups[group.key]}
              </p>
              <ul className={styles.nav} aria-label={t.nav.groups[group.key]}>
                {group.items.map(({ href, label, icon: Icon, exact }) => {
                  const active = exact
                    ? pathname === href
                    : pathname === href || pathname.startsWith(`${href}/`);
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
