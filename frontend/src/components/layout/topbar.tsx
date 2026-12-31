'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Moon, Sun } from 'lucide-react';
import { CURRENCY_CODES } from '@erp/shared';
import { useCompanySettings } from '@/lib/company-settings';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage, type Locale } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { useTheme } from '@/lib/theme-context';
import { AccountMenu } from './account-menu';
import { GlobalSearch } from './global-search';
import { TopbarFeeds } from './topbar-feeds';
import styles from './app-shell.module.css';

gsap.registerPlugin(useGSAP);

const LOCALES: Locale[] = ['vi', 'en'];

type OpenPopover = 'mail' | 'notifications' | 'role' | null;

export function Topbar() {
  const { locale, setLocale, t } = useLanguage();
  const { currency, setCurrency } = useCurrency();
  const { settings } = useCompanySettings();
  const { isDevAuth } = useRole();
  const { theme, toggleTheme } = useTheme();

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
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

  const isClassicLight = theme === 'classic-light';
  const themeToggleLabel = isClassicLight
    ? locale === 'vi'
      ? 'Giao diện Tối'
      : 'Switch to Dark'
    : locale === 'vi'
      ? 'Giao diện Sáng'
      : 'Switch to Light';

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
          aria-label={locale === 'vi' ? 'Tiền tệ' : 'Currency'}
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
          aria-label={locale === 'vi' ? 'Ngôn ngữ' : 'Language'}
        >
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              data-lang-active={locale === code ? 'true' : 'false'}
              className={`${styles.langBtn} ${locale === code ? styles.langBtnActive : ''}`}
              onClick={() => setLocale(code)}
              aria-pressed={locale === code}
            >
              {code.toUpperCase()}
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

        <TopbarFeeds openPopover={openPopover} setOpenPopover={setOpenPopover} />
        <AccountMenu openPopover={openPopover} setOpenPopover={setOpenPopover} />
      </div>
    </header>
  );
}
