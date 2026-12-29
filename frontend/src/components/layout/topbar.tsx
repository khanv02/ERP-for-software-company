'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Bell, Check, ChevronDown, Mail, Moon, Sun } from 'lucide-react';
import { CURRENCY_CODES, ROLES, type UserRole } from '@erp/shared';
import { useCompanySettings } from '@/lib/company-settings';
import { useCurrency } from '@/lib/currency-context';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage, type Locale } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import { useTheme } from '@/lib/theme-context';
import { GlobalSearch } from './global-search';
import styles from './app-shell.module.css';

gsap.registerPlugin(useGSAP);

const LOCALES: Locale[] = ['vi', 'en'];

type OpenPopover = 'mail' | 'notifications' | 'role' | null;

interface FeedItem {
  id: string;
  title: string;
  meta: string;
  href: string;
}

export function Topbar() {
  const { locale, setLocale, t } = useLanguage();
  const { currency, setCurrency } = useCurrency();
  const { settings } = useCompanySettings();
  const { role, setRole, profile, isDevAuth } = useRole();
  const { leaveRequests, timesheets, invoices, payrollPeriods } = useErpStore();
  const { theme, toggleTheme } = useTheme();

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const actionsRef = useRef<HTMLDivElement>(null);
  const prevLocaleRef = useRef(locale);
  const prevThemeRef = useRef(theme);

  useGSAP(
    () => {
      if (openPopover !== 'mail' && openPopover !== 'notifications') return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '[data-popover-panel]',
          { opacity: 0, y: -8, scale: 0.96, willChange: 'transform, opacity' },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.2,
            ease: 'power2.out',
            clearProps: 'transform,opacity,willChange',
          },
        );
        gsap.fromTo(
          '[data-popover-item]',
          { opacity: 0, y: 6, willChange: 'transform, opacity' },
          {
            opacity: 1,
            y: 0,
            duration: 0.18,
            stagger: 0.03,
            delay: 0.03,
            ease: 'power2.out',
            clearProps: 'transform,opacity,willChange',
          },
        );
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
            duration: 0.28,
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

  const notifications = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];
    const pendingLeaves = leaveRequests.filter((l) => l.status === 'submitted');
    const pendingTs = timesheets.filter((ts) => ts.status === 'submitted');
    const pendingInv = invoices.filter((inv) => inv.status === 'submitted');

    if ((role === 'admin' || role === 'hr') && pendingLeaves.length > 0) {
      items.push({
        id: `notif-leaves-${pendingLeaves.length}`,
        title:
          locale === 'vi'
            ? `${pendingLeaves.length} đơn nghỉ phép chờ duyệt`
            : `${pendingLeaves.length} leave request(s) pending approval`,
        meta: locale === 'vi' ? 'Nhân sự · HR' : 'People & HR',
        href: '/hr',
      });
    }
    if ((role === 'admin' || role === 'pm') && pendingTs.length > 0) {
      items.push({
        id: `notif-ts-${pendingTs.length}`,
        title:
          locale === 'vi'
            ? `${pendingTs.length} timesheet tuần chờ duyệt`
            : `${pendingTs.length} weekly timesheet(s) pending`,
        meta: locale === 'vi' ? 'Dự án · PM' : 'Projects',
        href: '/projects',
      });
    }
    if ((role === 'admin' || role === 'finance') && pendingInv.length > 0) {
      items.push({
        id: `notif-inv-${pendingInv.length}`,
        title:
          locale === 'vi'
            ? `${pendingInv.length} hóa đơn chờ hạch toán`
            : `${pendingInv.length} invoice(s) awaiting approval`,
        meta: locale === 'vi' ? 'Tài chính · Giao dịch' : 'Transactions',
        href: '/transactions',
      });
    }
    if (role === 'employee') {
      const mySubmitted =
        timesheets.filter((ts) => ts.employeeId === profile.profileId && ts.status === 'submitted')
          .length +
        leaveRequests.filter((l) => l.employeeId === profile.profileId && l.status === 'submitted')
          .length;
      if (mySubmitted > 0) {
        items.push({
          id: `notif-my-${mySubmitted}`,
          title:
            locale === 'vi'
              ? `Bạn có ${mySubmitted} yêu cầu đang chờ duyệt`
              : `You have ${mySubmitted} pending submission(s)`,
          meta: locale === 'vi' ? 'Không gian cá nhân' : 'My Workspace',
          href: '/my-workspace',
        });
      }
    }
    return items;
  }, [invoices, leaveRequests, locale, profile.profileId, role, timesheets]);

  const messages = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];
    const latestLocked = payrollPeriods.find((p) => p.status === 'locked');
    if (latestLocked) {
      items.push({
        id: `mail-payroll-${latestLocked.periodKey}`,
        title:
          locale === 'vi'
            ? `Đã chốt kỳ lương ${latestLocked.periodKey}`
            : `Payroll period ${latestLocked.periodKey} locked`,
        meta: locale === 'vi' ? 'Thông báo nội bộ · HR' : 'Internal Memo · HR',
        href: role === 'employee' ? '/my-workspace' : '/hr',
      });
    }
    const latestOpen = payrollPeriods.find((p) => p.status === 'open');
    if (latestOpen) {
      items.push({
        id: `mail-open-${latestOpen.periodKey}`,
        title:
          locale === 'vi'
            ? `Nhắc nộp timesheet cho kỳ ${latestOpen.periodKey}`
            : `Timesheet reminder for period ${latestOpen.periodKey}`,
        meta: locale === 'vi' ? 'PMO · Nhắc việc' : 'PMO · Reminder',
        href: '/my-workspace',
      });
    }
    return items;
  }, [locale, payrollPeriods, role]);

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

  const handleSelectRole = (next: UserRole) => {
    setRole(next);
    setOpenPopover(null);
  };

  const roleMenuOpen = openPopover === 'role';
  const isClassicLight = theme === 'classic-light';
  const themeToggleLabel = isClassicLight
    ? locale === 'vi'
      ? 'Chuyển sang giao diện Tối Indigo'
      : 'Switch to Dark Indigo theme'
    : locale === 'vi'
      ? 'Chuyển sang giao diện Sáng Cổ điển'
      : 'Switch to Classic Light theme';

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

        <div className={styles.popoverWrap}>
          <button
            type="button"
            className={`${styles.iconButton} ${unreadMails > 0 ? styles.hasBadge : ''}`}
            aria-label={t.topbar.messages}
            aria-expanded={openPopover === 'mail'}
            onClick={() => setOpenPopover((cur) => (cur === 'mail' ? null : 'mail'))}
          >
            <Mail size={20} aria-hidden />
          </button>

          {openPopover === 'mail' && (
            <div
              className={styles.popoverPanel}
              data-popover-panel
              role="dialog"
              aria-label={t.topbar.messages}
            >
              <div className={styles.popoverHeader}>
                <span>{t.topbar.messages}</span>
                {unreadMails > 0 && (
                  <button
                    type="button"
                    className={styles.popoverMarkBtn}
                    onClick={() => markAllRead(messages)}
                  >
                    {locale === 'vi' ? 'Đã đọc hết' : 'Mark read'}
                  </button>
                )}
              </div>
              {messages.length === 0 ? (
                <p className={styles.popoverEmpty}>
                  {locale === 'vi' ? 'Không có tin nhắn mới' : 'No messages'}
                </p>
              ) : (
                <ul className={styles.popoverList}>
                  {messages.map((item) => (
                    <li key={item.id} data-popover-item>
                      <Link
                        href={item.href}
                        className={`${styles.popoverItem} ${!readIds.has(item.id) ? styles.popoverItemUnread : ''}`}
                        onClick={() => {
                          setReadIds((prev) => new Set(prev).add(item.id));
                          setOpenPopover(null);
                        }}
                      >
                        <span className={styles.popoverItemTitle}>{item.title}</span>
                        <span className={styles.popoverItemMeta}>{item.meta}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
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

        <div className={styles.popoverWrap}>
          <button
            type="button"
            className={`${styles.iconButton} ${unreadNotifs > 0 ? styles.hasBadge : ''}`}
            aria-label={t.topbar.notifications}
            aria-expanded={openPopover === 'notifications'}
            onClick={() =>
              setOpenPopover((cur) => (cur === 'notifications' ? null : 'notifications'))
            }
          >
            <Bell size={19} aria-hidden />
          </button>

          {openPopover === 'notifications' && (
            <div
              className={styles.popoverPanel}
              data-popover-panel
              role="dialog"
              aria-label={t.topbar.notifications}
            >
              <div className={styles.popoverHeader}>
                <span>{t.topbar.notifications}</span>
                {unreadNotifs > 0 && (
                  <button
                    type="button"
                    className={styles.popoverMarkBtn}
                    onClick={() => markAllRead(notifications)}
                  >
                    {locale === 'vi' ? 'Đã đọc hết' : 'Mark read'}
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <p className={styles.popoverEmpty}>
                  {locale === 'vi' ? 'Không có thông báo mới' : 'All caught up'}
                </p>
              ) : (
                <ul className={styles.popoverList}>
                  {notifications.map((item) => (
                    <li key={item.id} data-popover-item>
                      <Link
                        href={item.href}
                        className={`${styles.popoverItem} ${!readIds.has(item.id) ? styles.popoverItemUnread : ''}`}
                        onClick={() => {
                          setReadIds((prev) => new Set(prev).add(item.id));
                          setOpenPopover(null);
                        }}
                      >
                        <span className={styles.popoverItemTitle}>{item.title}</span>
                        <span className={styles.popoverItemMeta}>{item.meta}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {isDevAuth ? (
          <div className={styles.roleWrap}>
            <button
              type="button"
              className={`${styles.userTrigger} ${roleMenuOpen ? styles.userTriggerOpen : ''}`}
              onClick={() => setOpenPopover((cur) => (cur === 'role' ? null : 'role'))}
              aria-haspopup="listbox"
              aria-expanded={roleMenuOpen}
              aria-label="Switch dev role"
            >
              <span
                key={role}
                className={`${styles.avatar} ${styles.avatarPop}`}
                style={{ background: profile.accent }}
                aria-hidden
              >
                {profile.initial}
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

            <div
              className={`${styles.roleMenu} ${roleMenuOpen ? styles.roleMenuOpen : ''}`}
              role="listbox"
              aria-label="Dev roles"
              aria-hidden={!roleMenuOpen}
            >
              {ROLES.map((item) => {
                const persona = ROLE_PROFILES[item];
                const active = item === role;
                return (
                  <button
                    key={item}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={roleMenuOpen ? 0 : -1}
                    className={`${styles.roleOption} ${active ? styles.roleOptionActive : ''}`}
                    onClick={() => handleSelectRole(item)}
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
                    {active && <Check size={15} className={styles.roleCheck} aria-hidden />}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className={styles.user}>
            <span
              className={styles.avatar}
              style={{ background: profile.accent }}
              aria-hidden
            >
              {profile.initial}
            </span>
            <div className={styles.userMeta}>
              <p className={styles.userName}>{profile.name}</p>
              <p className={styles.userRole}>{roleLabel}</p>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
