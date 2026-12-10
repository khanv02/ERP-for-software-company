'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ROLES, getDefaultRoute, loginSchema, type UserRole } from '@erp/shared';
import { fetchMe } from '@/features/admin/api';
import { useCompanySettings } from '@/lib/company-settings';
import { useLanguage } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import { createBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import styles from './login.module.css';

export function LoginForm() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { settings } = useCompanySettings();
  const { role, setRole } = useRole();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [devRole, setDevRole] = useState<UserRole>(role);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const supabaseEnabled = isSupabaseConfigured();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(t.loginPage.invalidInput);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setRole(devRole);
      router.push(getDefaultRoute(devRole));
      return;
    }

    setSubmitting(true);
    const { error: authError } = await supabase.auth.signInWithPassword(parsed.data);

    if (authError) {
      setSubmitting(false);
      setError(authError.message);
      return;
    }

    let nextRoute: string = '/dashboard';
    try {
      const { data } = await fetchMe();
      nextRoute = getDefaultRoute(data.role);
    } catch {
      nextRoute = '/dashboard';
    } finally {
      setSubmitting(false);
    }

    router.push(nextRoute);
    router.refresh();
  };

  const handleDevEnter = () => {
    setRole(devRole);
    router.push(getDefaultRoute(devRole));
  };

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.brandRow}>
          <div>
            <h1 id="login-title" className={styles.title}>
              {t.loginPage.title}
            </h1>
            <p className={styles.subtitle}>{t.loginPage.subtitle}</p>
          </div>
        </div>

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <label className={styles.field}>
            <span className={styles.label}>{t.loginPage.email}</span>
            <input
              type="email"
              className={styles.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`name@${settings.emailDomain}`}
              autoComplete="email"
              required
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>{t.loginPage.password}</span>
            <input
              type="password"
              className={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </label>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting ? t.loginPage.signingIn : t.loginPage.signIn}
          </button>
        </form>

        {!supabaseEnabled && (
          <div className={styles.devBox}>
            <span className={styles.devBadge}>DEV MODE</span>
            <p className={styles.devHint}>{t.loginPage.devHint}</p>
            <label className={styles.field}>
              <span className={styles.label}>{t.loginPage.devRole}</span>
              <select
                className={styles.select}
                value={devRole}
                onChange={(e) => setDevRole(e.target.value as UserRole)}
              >
                {ROLES.map((item) => (
                  <option key={item} value={item}>
                    {locale === 'vi'
                      ? `${ROLE_PROFILES[item].name} — ${ROLE_PROFILES[item].labelVi}`
                      : `${ROLE_PROFILES[item].name} — ${ROLE_PROFILES[item].labelEn}`}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={styles.devBtn} onClick={handleDevEnter}>
              {t.loginPage.devEnter}
            </button>
          </div>
        )}

        <p className={styles.footnote}>{t.loginPage.inviteOnly}</p>
      </section>
    </div>
  );
}
