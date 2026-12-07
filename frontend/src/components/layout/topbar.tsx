'use client';

import { Bell, Mail, Search } from 'lucide-react';
import { ROLES, type UserRole } from '@erp/shared';
import { useLanguage, type Locale } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import styles from './app-shell.module.css';

const LOCALES: Locale[] = ['vi', 'en'];

// TODO: replace dev role switcher with Supabase Auth session in SPEC.md T4/T15
export function Topbar() {
  const { locale, setLocale, t } = useLanguage();
  const { role, setRole, profile, isDevAuth } = useRole();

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
            {profile.initial}
          </span>
          <div className={styles.userMeta}>
            <p className={styles.userName}>{profile.name}</p>
            {isDevAuth ? (
              <select
                className={styles.roleSelect}
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                aria-label="Switch dev role"
              >
                {ROLES.map((item) => (
                  <option key={item} value={item}>
                    {locale === 'vi'
                      ? ROLE_PROFILES[item].labelVi
                      : ROLE_PROFILES[item].labelEn}
                  </option>
                ))}
              </select>
            ) : (
              <p className={styles.userRole}>
                {locale === 'vi' ? profile.labelVi : profile.labelEn}
              </p>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
