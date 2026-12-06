'use client';

import { Bell, Mail, Search } from 'lucide-react';
import { useLanguage, type Locale } from '@/lib/i18n';
import styles from './app-shell.module.css';

const LOCALES: Locale[] = ['vi', 'en'];

// TODO: replace hardcoded company/user info with session data once auth module is implemented
export function Topbar() {
  const { locale, setLocale, t } = useLanguage();

  return (
    <header className={styles.topbar}>
      <h1 className={styles.company}>{t.topbar.company}</h1>

      <label className={styles.search}>
        <span className="sr-only">{t.topbar.searchLabel}</span>
        <input type="search" placeholder={t.topbar.searchPlaceholder} />
        <Search size={16} aria-hidden />
      </label>

      <div className={styles.actions}>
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
              onClick={() => setLocale(item)}
              aria-pressed={locale === item}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={styles.iconButton}
          aria-label={t.topbar.messages}
        >
          <Mail size={20} aria-hidden />
        </button>
        <button
          type="button"
          className={`${styles.iconButton} ${styles.hasBadge}`}
          aria-label={t.topbar.notifications}
        >
          <Bell size={19} aria-hidden />
        </button>

        <div className={styles.user}>
          <span className={styles.avatar} aria-hidden>
            A
          </span>
          <div className={styles.userMeta}>
            <p className={styles.userName}>Andrew</p>
            <p className={styles.userRole}>{t.topbar.role}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
