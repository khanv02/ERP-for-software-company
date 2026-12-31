'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  AlertCircle,
  Banknote,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  FileText,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  BUILTIN_ROLES,
  CURRENCY_CODES,
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultRouteForPermissions,
  type NotificationSummary,
  type UserRole,
} from '@erp/shared';
import { fetchNotificationSummary } from '@/features/reports/api';
import { ApiClientError, loginApi } from '@/lib/api-client';
import { useCompanySettings } from '@/lib/company-settings';
import { useCurrency } from '@/lib/currency-context';
import { useDevMockStore } from '@/lib/dev-mock-store';
import { useLanguage, type Locale } from '@/lib/i18n';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { getRoleProfileMeta, useRole } from '@/lib/role-context';
import { useTheme } from '@/lib/theme-context';
import { GlobalSearch } from './global-search';
import styles from './app-shell.module.css';

gsap.registerPlugin(useGSAP);

const LOCALES: Locale[] = ['vi', 'en'];
const DEMO_LOGIN_ENABLED =
  process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED === 'true' ||
  (process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED !== 'false');
const DEMO_PASSWORD = 'Password123!';

interface DemoSwitchAccount {
  role: UserRole;
  email: string;
}

const DEMO_SWITCH_ACCOUNTS: readonly DemoSwitchAccount[] = [
  { role: 'admin', email: 'admin@acme.dev' },
  { role: 'executive', email: 'executive@acme.dev' },
  { role: 'hr', email: 'hr@acme.dev' },
  { role: 'finance', email: 'finance@acme.dev' },
  { role: 'pm', email: 'pm@acme.dev' },
  { role: 'employee', email: 'employee@acme.dev' },
];

type OpenPopover = 'mail' | 'notifications' | 'role' | null;
type FeedTone = 'amber' | 'blue' | 'emerald' | 'red' | 'indigo';

interface FeedItem {
  id: string;
  title: string;
  meta: string;
  href: string;
  tone: FeedTone;
  icon: LucideIcon;
}

const TONE_CLASS: Record<FeedTone, string> = {
  amber: styles.feedIconAmber,
  blue: styles.feedIconBlue,
  emerald: styles.feedIconEmerald,
  red: styles.feedIconRed,
  indigo: styles.feedIconIndigo,
};

export function Topbar() {
  const router = useRouter();
  const { locale, setLocale, t } = useLanguage();
  const { currency, setCurrency } = useCurrency();
  const { settings } = useCompanySettings();
  const { role, setRole, profile, me, isDevAuth, hasPermission, refreshSession, logout } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const devStore = useDevMockStore();
  const { data: liveNotifSummary } = useQuery({
    queryKey: erpKeys.notificationSummary(role, authSessionKey),
    queryFn: fetchNotificationSummary,
    enabled: liveReady,
  });
  const { theme, toggleTheme } = useTheme();

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const prevLocaleRef = useRef(locale);
  const prevThemeRef = useRef(theme);

  useGSAP(
    () => {
      if (!openPopover) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '[data-popover-panel]',
          { opacity: 0, y: -6, scale: 0.98, willChange: 'transform, opacity' },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.14,
            ease: 'power2.out',
            clearProps: 'transform,opacity,willChange',
          },
        );
        if (openPopover !== 'role') {
          gsap.fromTo(
            '[data-popover-item]',
            { opacity: 0, y: 4, willChange: 'transform, opacity' },
            {
              opacity: 1,
              y: 0,
              duration: 0.12,
              stagger: 0.02,
              delay: 0.01,
              ease: 'power2.out',
              clearProps: 'transform,opacity,willChange',
            },
          );
        }
      });
    },
    { scope: actionsRef, dependencies: [openPopover] },
  );

  useGSAP(
    () => {
      if (prevLocaleRef.current === locale) return;
      prevLocaleRef.current = locale;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '[data-lang-active="true"]',
          { scale: 0.88, opacity: 0.7, willChange: 'transform, opacity' },
          {
            scale: 1,
            opacity: 1,
            duration: 0.2,
            ease: 'back.out(2)',
            clearProps: 'transform,opacity,willChange',
          },
        );
      });
    },
    { scope: actionsRef, dependencies: [locale] },
  );

  useGSAP(
    () => {
      if (prevThemeRef.current === theme) return;
      prevThemeRef.current = theme;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '[data-theme-icon]',
          { rotate: -70, scale: 0.65, opacity: 0.4, willChange: 'transform, opacity' },
          {
            rotate: 0,
            scale: 1,
            opacity: 1,
            duration: 0.24,
            ease: 'back.out(1.8)',
            clearProps: 'transform,opacity,willChange',
          },
        );
      });
    },
    { scope: actionsRef, dependencies: [theme] },
  );

  useEffect(() => {
    if (!openPopover) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPopover(null);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPopover]);

  const summary = useMemo<NotificationSummary>(() => {
    if (!isDevAuth) {
      return (
        liveNotifSummary?.data ?? {
          pendingLeaves: 0,
          pendingTimesheets: 0,
          pendingInvoices: 0,
          myRejectedCount: 0,
          mySubmittedCount: 0,
          latestLockedPeriodKey: null,
          latestOpenPeriodKey: null,
        }
      );
    }
    return {
      pendingLeaves: devStore.leaveRequests.filter((l) => l.status === 'submitted').length,
      pendingTimesheets: devStore.timesheets.filter((ts) => ts.status === 'submitted').length,
      pendingInvoices: devStore.invoices.filter((inv) => inv.status === 'submitted').length,
      myRejectedCount:
        devStore.leaveRequests.filter(
          (l) => l.employeeId === profile.profileId && l.status === 'rejected',
        ).length +
        devStore.timesheets.filter(
          (ts) => ts.employeeId === profile.profileId && ts.status === 'rejected',
        ).length,
      mySubmittedCount:
        devStore.leaveRequests.filter(
          (l) => l.employeeId === profile.profileId && l.status === 'submitted',
        ).length +
        devStore.timesheets.filter(
          (ts) => ts.employeeId === profile.profileId && ts.status === 'submitted',
        ).length,
      latestLockedPeriodKey:
        devStore.payrollPeriods.find((p) => p.status === 'locked')?.periodKey ?? null,
      latestOpenPeriodKey:
        devStore.payrollPeriods.find((p) => p.status === 'open')?.periodKey ?? null,
    };
  }, [
    devStore.invoices,
    devStore.leaveRequests,
    devStore.payrollPeriods,
    devStore.timesheets,
    isDevAuth,
    liveNotifSummary,
    profile.profileId,
  ]);

  const notifications = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];

    if (summary.myRejectedCount > 0) {
      items.push({
        id: `notif-rejected-${summary.myRejectedCount}`,
        title:
          locale === 'vi'
            ? `${summary.myRejectedCount} mục bị từ chối`
            : `${summary.myRejectedCount} rejected item(s)`,
        meta: locale === 'vi' ? 'Cá nhân · Cần xử lý' : 'Workspace · Action needed',
        href: '/my-workspace',
        tone: 'red',
        icon: AlertCircle,
      });
    }

    if (hasPermission('hr:leaves:approve') && summary.pendingLeaves > 0) {
      items.push({
        id: `notif-leaves-${summary.pendingLeaves}`,
        title:
          locale === 'vi'
            ? `${summary.pendingLeaves} đơn phép chờ duyệt`
            : `${summary.pendingLeaves} leave request(s) pending`,
        meta: locale === 'vi' ? 'Nhân sự · HR' : 'HR',
        href: '/hr',
        tone: 'amber',
        icon: CalendarDays,
      });
    }

    if (
      (hasPermission('projects:manage_all') || hasPermission('projects:manage_own')) &&
      summary.pendingTimesheets > 0
    ) {
      items.push({
        id: `notif-ts-${summary.pendingTimesheets}`,
        title:
          locale === 'vi'
            ? `${summary.pendingTimesheets} timesheet chờ duyệt`
            : `${summary.pendingTimesheets} timesheet(s) pending`,
        meta: locale === 'vi' ? 'Dự án · PM' : 'Projects',
        href: '/projects',
        tone: 'blue',
        icon: Clock,
      });
    }

    if (
      (hasPermission('finance:invoices:approve') || hasPermission('finance:invoices:read')) &&
      summary.pendingInvoices > 0
    ) {
      items.push({
        id: `notif-inv-${summary.pendingInvoices}`,
        title:
          locale === 'vi'
            ? `${summary.pendingInvoices} hóa đơn chờ duyệt`
            : `${summary.pendingInvoices} invoice(s) pending`,
        meta: locale === 'vi' ? 'Tài chính · Giao dịch' : 'Transactions',
        href: '/transactions',
        tone: 'emerald',
        icon: FileText,
      });
    }

    if (!hasPermission('reports:dashboard') && summary.mySubmittedCount > 0) {
      items.push({
        id: `notif-my-${summary.mySubmittedCount}`,
        title:
          locale === 'vi'
            ? `${summary.mySubmittedCount} yêu cầu chờ duyệt`
            : `${summary.mySubmittedCount} pending submission(s)`,
        meta: locale === 'vi' ? 'Cá nhân' : 'Workspace',
        href: '/my-workspace',
        tone: 'indigo',
        icon: Clock,
      });
    }

    return items;
  }, [hasPermission, locale, summary]);

  const messages = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];
    if (summary.latestLockedPeriodKey) {
      items.push({
        id: `mail-payroll-${summary.latestLockedPeriodKey}`,
        title:
          locale === 'vi'
            ? `Đã chốt kỳ lương ${summary.latestLockedPeriodKey}`
            : `Payroll ${summary.latestLockedPeriodKey} locked`,
        meta: 'HR',
        href:
          hasPermission('hr:payroll:manage') || hasPermission('hr:profiles:read')
            ? '/hr'
            : '/my-workspace/payslips',
        tone: 'emerald',
        icon: Banknote,
      });
    }
    if (summary.latestOpenPeriodKey) {
      items.push({
        id: `mail-open-${summary.latestOpenPeriodKey}`,
        title:
          locale === 'vi'
            ? `Nộp timesheet kỳ ${summary.latestOpenPeriodKey}`
            : `Timesheet due · ${summary.latestOpenPeriodKey}`,
        meta: locale === 'vi' ? 'PMO · Nhắc việc' : 'PMO · Reminder',
        href: !hasPermission('reports:dashboard') ? '/my-workspace/timesheets' : '/my-workspace',
        tone: 'indigo',
        icon: CalendarDays,
      });
    }
    return items;
  }, [hasPermission, locale, summary.latestLockedPeriodKey, summary.latestOpenPeriodKey]);

  const unreadNotifs = notifications.filter((item) => !readIds.has(item.id)).length;
  const unreadMails = messages.filter((item) => !readIds.has(item.id)).length;

  const markAllRead = (items: FeedItem[]) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const item of items) next.add(item.id);
      return next;
    });
  };

  const roleLabel = locale === 'vi' ? profile.labelVi : profile.labelEn;
  const accountEmail = me?.email ?? '';

  const handleSelectDevRole = (next: UserRole) => {
    setRole(next);
    setOpenPopover(null);
  };

  const handleLiveAccountSwitch = async (account: DemoSwitchAccount) => {
    if (switchingRole !== null) return;
    const isCurrent =
      me?.email?.toLowerCase() === account.email.toLowerCase() ||
      (!me?.email && account.role === role);
    if (isCurrent) {
      setOpenPopover(null);
      return;
    }

    setSwitchError(null);
    setSwitchingRole(account.role);
    try {
      const res = await loginApi({ email: account.email, password: DEMO_PASSWORD });
      await refreshSession();
      setOpenPopover(null);
      const nextPerms =
        res.data.user.permissions ?? DEFAULT_ROLE_PERMISSIONS[res.data.user.role] ?? [];
      router.push(getDefaultRouteForPermissions(nextPerms));
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSwitchError(err.message);
      } else {
        setSwitchError(
          locale === 'vi'
            ? 'Không thể chuyển tài khoản.'
            : 'Unable to switch account.',
        );
      }
    } finally {
      setSwitchingRole(null);
    }
  };

  const handleLogout = async () => {
    setOpenPopover(null);
    await logout();
  };

  const roleMenuOpen = openPopover === 'role';
  const isClassicLight = theme === 'classic-light';
  const themeToggleLabel = isClassicLight
    ? locale === 'vi'
      ? 'Giao diện Tối'
      : 'Switch to Dark'
    : locale === 'vi'
      ? 'Giao diện Sáng'
      : 'Switch to Light';

  const hasDashboard = hasPermission('reports:dashboard');
  const notifFooterHref = hasDashboard ? '/reports' : '/my-workspace';
  const notifFooterLabel = hasDashboard
    ? locale === 'vi'
      ? 'Mở Báo cáo'
      : 'Open Reports'
    : locale === 'vi'
      ? 'Mở Cá nhân'
      : 'Open Workspace';

  return (
    <header className={styles.topbar}>
      <h1 className={styles.company}>{settings.companyName || t.topbar.company}</h1>

      <GlobalSearch />

      <div ref={actionsRef} className={styles.actions}>
        {isDevAuth && (
          <Link href="/dev-mode" className={styles.devModePill}>
            <span className={styles.devModeDot} aria-hidden />
            Dev mode: On
          </Link>
        )}

        <div
          className={styles.langSwitch}
          role="group"
          aria-label={t.dashboard.selectCurrency}
        >
          {CURRENCY_CODES.map((code) => (
            <button
              key={code}
              type="button"
              className={`${styles.langBtn} ${currency === code ? styles.langBtnActive : ''}`}
              onClick={() => setCurrency(code)}
              aria-pressed={currency === code}
            >
              {code}
            </button>
          ))}
        </div>

        <div
          className={styles.langSwitch}
          role="group"
          aria-label={t.topbar.languageLabel}
        >
          {LOCALES.map((item) => (
            <button
              key={item}
              type="button"
              className={`${styles.langBtn} ${locale === item ? styles.langBtnActive : ''}`}
              data-lang-active={locale === item ? 'true' : 'false'}
              onClick={() => setLocale(item)}
              aria-pressed={locale === item}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={styles.themeToggleBtn}
          onClick={toggleTheme}
          aria-label={themeToggleLabel}
          title={themeToggleLabel}
          aria-pressed={!isClassicLight}
        >
          <span className={styles.themeIconWrap} data-theme-icon>
            {isClassicLight ? <Moon size={17} aria-hidden /> : <Sun size={17} aria-hidden />}
          </span>
        </button>

        {/* Messages / Mail Popover */}
        <div className={styles.popoverWrap}>
          <button
            type="button"
            className={styles.iconButton}
            aria-label={
              unreadMails > 0 ? `${t.topbar.messages} (${unreadMails})` : t.topbar.messages
            }
            aria-expanded={openPopover === 'mail'}
            onClick={() => setOpenPopover((cur) => (cur === 'mail' ? null : 'mail'))}
          >
            <Mail size={19} aria-hidden />
            {unreadMails > 0 && (
              <span className={styles.badgeCount} aria-hidden>
                {unreadMails > 99 ? '99+' : unreadMails}
              </span>
            )}
          </button>

          {openPopover === 'mail' && (
            <div
              className={styles.popoverPanel}
              data-popover-panel
              role="dialog"
              aria-label={t.topbar.messages}
            >
              <div className={styles.popoverHeader}>
                <div className={styles.popoverHeaderTitle}>
                  <span>{t.topbar.messages}</span>
                  {unreadMails > 0 && (
                    <span className={styles.popoverCountPill}>
                      {unreadMails} {locale === 'vi' ? 'mới' : 'New'}
                    </span>
                  )}
                </div>
                {unreadMails > 0 && (
                  <button
                    type="button"
                    className={styles.popoverMarkBtn}
                    onClick={() => markAllRead(messages)}
                    title={locale === 'vi' ? 'Đánh dấu tất cả đã đọc' : 'Mark all as read'}
                  >
                    <CheckCheck size={14} aria-hidden />
                    <span>{locale === 'vi' ? 'Đọc hết' : 'Mark all'}</span>
                  </button>
                )}
              </div>

              {messages.length === 0 ? (
                <p className={styles.popoverEmpty}>
                  {locale === 'vi' ? 'Không có tin nhắn mới' : 'No new messages'}
                </p>
              ) : (
                <ul className={styles.popoverList}>
                  {messages.map((item) => {
                    const Icon = item.icon;
                    const unread = !readIds.has(item.id);
                    return (
                      <li key={item.id} data-popover-item>
                        <Link
                          href={item.href}
                          className={`${styles.popoverItem} ${unread ? styles.popoverItemUnread : ''}`}
                          onClick={() => {
                            setReadIds((prev) => new Set(prev).add(item.id));
                            setOpenPopover(null);
                          }}
                        >
                          <span
                            className={`${styles.feedIcon} ${TONE_CLASS[item.tone]}`}
                            aria-hidden
                          >
                            <Icon size={15} />
                          </span>
                          <span className={styles.popoverItemBody}>
                            <span className={styles.popoverItemTitle}>{item.title}</span>
                            <span className={styles.popoverItemMeta}>{item.meta}</span>
                          </span>
                          {unread && <span className={styles.unreadItemDot} aria-hidden />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className={styles.popoverFooter}>
                <Link
                  href="/calendar"
                  className={styles.popoverFooterLink}
                  onClick={() => setOpenPopover(null)}
                >
                  {locale === 'vi' ? 'Mở Lịch công ty' : 'Open Calendar'}
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Notifications / Bell Popover */}
        <div className={styles.popoverWrap}>
          <button
            type="button"
            className={styles.iconButton}
            aria-label={
              unreadNotifs > 0
                ? `${t.topbar.notifications} (${unreadNotifs})`
                : t.topbar.notifications
            }
            aria-expanded={openPopover === 'notifications'}
            onClick={() =>
              setOpenPopover((cur) => (cur === 'notifications' ? null : 'notifications'))
            }
          >
            <Bell size={19} aria-hidden />
            {unreadNotifs > 0 && (
              <span className={styles.badgeCount} aria-hidden>
                {unreadNotifs > 99 ? '99+' : unreadNotifs}
              </span>
            )}
          </button>

          {openPopover === 'notifications' && (
            <div
              className={styles.popoverPanel}
              data-popover-panel
              role="dialog"
              aria-label={t.topbar.notifications}
            >
              <div className={styles.popoverHeader}>
                <div className={styles.popoverHeaderTitle}>
                  <span>{t.topbar.notifications}</span>
                  {unreadNotifs > 0 && (
                    <span className={styles.popoverCountPill}>
                      {unreadNotifs} {locale === 'vi' ? 'mới' : 'New'}
                    </span>
                  )}
                </div>
                {unreadNotifs > 0 && (
                  <button
                    type="button"
                    className={styles.popoverMarkBtn}
                    onClick={() => markAllRead(notifications)}
                    title={locale === 'vi' ? 'Đánh dấu tất cả đã đọc' : 'Mark all as read'}
                  >
                    <CheckCheck size={14} aria-hidden />
                    <span>{locale === 'vi' ? 'Đọc hết' : 'Mark all'}</span>
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <p className={styles.popoverEmpty}>
                  {locale === 'vi' ? 'Không có thông báo mới' : 'All caught up'}
                </p>
              ) : (
                <ul className={styles.popoverList}>
                  {notifications.map((item) => {
                    const Icon = item.icon;
                    const unread = !readIds.has(item.id);
                    return (
                      <li key={item.id} data-popover-item>
                        <Link
                          href={item.href}
                          className={`${styles.popoverItem} ${unread ? styles.popoverItemUnread : ''}`}
                          onClick={() => {
                            setReadIds((prev) => new Set(prev).add(item.id));
                            setOpenPopover(null);
                          }}
                        >
                          <span
                            className={`${styles.feedIcon} ${TONE_CLASS[item.tone]}`}
                            aria-hidden
                          >
                            <Icon size={15} />
                          </span>
                          <span className={styles.popoverItemBody}>
                            <span className={styles.popoverItemTitle}>{item.title}</span>
                            <span className={styles.popoverItemMeta}>{item.meta}</span>
                          </span>
                          {unread && <span className={styles.unreadItemDot} aria-hidden />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className={styles.popoverFooter}>
                <Link
                  href={notifFooterHref}
                  className={styles.popoverFooterLink}
                  onClick={() => setOpenPopover(null)}
                >
                  {notifFooterLabel}
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* User Account PFP Menu (Both Live Mode & Dev Mode) */}
        <div className={styles.roleWrap}>
          <button
            type="button"
            className={`${styles.userTrigger} ${roleMenuOpen ? styles.userTriggerOpen : ''}`}
            onClick={() => {
              setSwitchError(null);
              setOpenPopover((cur) => (cur === 'role' ? null : 'role'));
            }}
            aria-haspopup="menu"
            aria-expanded={roleMenuOpen}
            aria-label={locale === 'vi' ? 'Menu tài khoản người dùng' : 'User account menu'}
          >
            <span className={styles.avatarWrap}>
              <span
                key={role}
                className={`${styles.avatar} ${styles.avatarPop}`}
                style={{ background: profile.accent }}
                aria-hidden
              >
                {profile.initial}
              </span>
              <span className={styles.avatarOnlineDot} aria-hidden />
            </span>
            <div className={styles.userMeta}>
              <p className={styles.userName}>{profile.name}</p>
              <p className={styles.userRole}>{roleLabel}</p>
            </div>
            <ChevronDown
              size={15}
              className={`${styles.roleChevron} ${roleMenuOpen ? styles.roleChevronOpen : ''}`}
              aria-hidden
            />
          </button>

          {roleMenuOpen && (
            <div
              className={styles.accountMenu}
              data-popover-panel
              role="menu"
              aria-label={locale === 'vi' ? 'Tài khoản' : 'Account'}
            >
              {/* Profile Header */}
              <div className={styles.accountHeader}>
                <span className={styles.avatarWrap}>
                  <span
                    className={styles.accountHeaderAvatar}
                    style={{ background: profile.accent }}
                    aria-hidden
                  >
                    {profile.initial}
                  </span>
                  <span className={styles.avatarOnlineDot} aria-hidden />
                </span>
                <div className={styles.accountHeaderMeta}>
                  <div className={styles.accountHeaderRow}>
                    <p className={styles.accountHeaderName}>{profile.name}</p>
                    <span className={styles.accountRoleBadge}>{roleLabel}</span>
                  </div>
                  {accountEmail && <p className={styles.accountHeaderEmail}>{accountEmail}</p>}
                  {isDevAuth && !accountEmail && (
                    <p className={styles.accountHeaderEmail}>{`${role}@acme.dev (Dev)`}</p>
                  )}
                </div>
              </div>

              <div className={styles.accountDivider} />

              {/* Quick Links */}
              <div className={styles.accountSection}>
                <Link
                  href="/my-workspace"
                  role="menuitem"
                  className={styles.accountLink}
                  onClick={() => setOpenPopover(null)}
                >
                  <UserCircle size={16} aria-hidden />
                  <span>{t.nav.myWorkspace}</span>
                </Link>
                <Link
                  href="/calendar"
                  role="menuitem"
                  className={styles.accountLink}
                  onClick={() => setOpenPopover(null)}
                >
                  <CalendarDays size={16} aria-hidden />
                  <span>{locale === 'vi' ? 'Lịch công ty' : 'Company Calendar'}</span>
                </Link>
                {!isDevAuth && (
                  <Link
                    href="/set-password"
                    role="menuitem"
                    className={styles.accountLink}
                    onClick={() => setOpenPopover(null)}
                  >
                    <KeyRound size={16} aria-hidden />
                    <span>{locale === 'vi' ? 'Đổi mật khẩu' : 'Change Password'}</span>
                  </Link>
                )}
                {(hasPermission('admin:roles') || hasPermission('admin:users')) && (
                  <Link
                    href="/admin"
                    role="menuitem"
                    className={styles.accountLink}
                    onClick={() => setOpenPopover(null)}
                  >
                    <ShieldCheck size={16} aria-hidden />
                    <span>{locale === 'vi' ? 'Vai trò & Phân quyền' : 'Roles & Permissions'}</span>
                  </Link>
                )}
              </div>

              <div className={styles.accountDivider} />

              {/* Switch Account Section */}
              <div className={styles.accountSection}>
                <p className={styles.accountSectionLabel}>
                  {isDevAuth
                    ? locale === 'vi'
                      ? 'Chuyển vai trò (Dev)'
                      : 'Switch Role (Dev)'
                    : locale === 'vi'
                      ? 'Chuyển tài khoản'
                      : 'Switch Account'}
                </p>

                {isDevAuth ? (
                  <div className={styles.switchList}>
                    {BUILTIN_ROLES.map((item) => {
                      const persona = getRoleProfileMeta(item);
                      const active = item === role;
                      return (
                        <button
                          key={item}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`${styles.roleOption} ${active ? styles.roleOptionActive : ''}`}
                          onClick={() => handleSelectDevRole(item)}
                        >
                          <span
                            className={styles.roleOptionAvatar}
                            style={{ background: persona.accent }}
                            aria-hidden
                          >
                            {persona.initial}
                          </span>
                          <span className={styles.roleOptionMeta}>
                            <span className={styles.roleOptionName}>{persona.name}</span>
                            <span className={styles.roleOptionLabel}>
                              {locale === 'vi' ? persona.labelVi : persona.labelEn}
                            </span>
                          </span>
                          {active && <Check size={14} className={styles.roleCheck} aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {DEMO_LOGIN_ENABLED && (
                      <div className={styles.switchList}>
                        {DEMO_SWITCH_ACCOUNTS.map((account) => {
                          const persona = getRoleProfileMeta(account.role);
                          const isCurrent =
                            me?.email?.toLowerCase() === account.email.toLowerCase() ||
                            (!me?.email && account.role === role);
                          const isSwitchingThis = switchingRole === account.role;
                          return (
                            <button
                              key={account.role}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isCurrent}
                              disabled={switchingRole !== null}
                              className={`${styles.roleOption} ${isCurrent ? styles.roleOptionActive : ''}`}
                              onClick={() => void handleLiveAccountSwitch(account)}
                            >
                              <span
                                className={styles.roleOptionAvatar}
                                style={{ background: persona.accent }}
                                aria-hidden
                              >
                                {persona.initial}
                              </span>
                              <span className={styles.roleOptionMeta}>
                                <span className={styles.roleOptionName}>
                                  {locale === 'vi' ? persona.labelVi : persona.labelEn}
                                </span>
                                <span className={styles.roleOptionLabel}>{account.email}</span>
                              </span>
                              {isSwitchingThis ? (
                                <Loader2 size={14} className={styles.spinIcon} aria-hidden />
                              ) : isCurrent ? (
                                <Check size={14} className={styles.roleCheck} aria-hidden />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {switchError && (
                      <p className={styles.accountError} role="alert">
                        {switchError}
                      </p>
                    )}

                    <Link
                      href="/login"
                      role="menuitem"
                      className={styles.accountLink}
                      onClick={() => setOpenPopover(null)}
                    >
                      <LogIn size={15} aria-hidden />
                      <span>
                        {locale === 'vi' ? 'Tài khoản khác' : 'Another account'}
                      </span>
                    </Link>
                  </>
                )}
              </div>

              <div className={styles.accountDivider} />

              {/* Footer Actions: Quick Theme Toggle & Logout */}
              <div className={styles.accountSection}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.accountThemeRow}
                  onClick={toggleTheme}
                >
                  <span className={styles.accountThemeLeft}>
                    {isClassicLight ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
                    <span>{locale === 'vi' ? 'Giao diện' : 'Theme'}</span>
                  </span>
                  <span className={styles.accountThemePill}>
                    {isClassicLight ? 'Classic Light' : 'Dark Indigo'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className={styles.accountLogoutBtn}
                  onClick={() => void handleLogout()}
                >
                  <LogOut size={15} aria-hidden />
                  <span>
                    {isDevAuth
                      ? locale === 'vi'
                        ? 'Thoát Dev Mode'
                        : 'Exit Dev Mode'
                      : t.nav.logout}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
