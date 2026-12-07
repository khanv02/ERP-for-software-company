'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, Check, ChevronDown, Mail, Search } from 'lucide-react';
import { ROLES, type UserRole } from '@erp/shared';
import { useCompanySettings } from '@/lib/company-settings';
import { useLanguage, type Locale } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import styles from './app-shell.module.css';

const LOCALES: Locale[] = ['vi', 'en'];

// TODO: replace dev role switcher with Supabase Auth session in SPEC.md T15
export function Topbar() {
  const { locale, setLocale, t } = useLanguage();
  const { settings } = useCompanySettings();
  const { role, setRole, profile, isDevAuth } = useRole();
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!roleMenuOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setRoleMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRoleMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [roleMenuOpen]);

  const roleLabel = locale === 'vi' ? profile.labelVi : profile.labelEn;

  const handleSelectRole = (next: UserRole) => {
    setRole(next);
    setRoleMenuOpen(false);
  };

  return (
    <header className={styles.topbar}>
      <h1 className={styles.company}>{settings.companyName || t.topbar.company}</h1>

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

        {isDevAuth ? (
          <div ref={menuRef} className={styles.roleWrap}>
            <button
              type="button"
              className={`${styles.userTrigger} ${roleMenuOpen ? styles.userTriggerOpen : ''}`}
              onClick={() => setRoleMenuOpen((open) => !open)}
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
