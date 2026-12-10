'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ROLES, getDefaultRoute, loginSchema, type UserRole } from '@erp/shared';
import { fetchMe } from '@/features/admin/api';
import { useCompanySettings } from '@/lib/company-settings';
import { useLanguage } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import { createBrowserSupabaseClient } from '@/lib/supabase';
import styles from './login.module.css';

export function LoginForm() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { settings } = useCompanySettings();
  const { isDevAuth, setDevMode } = useRole();

  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const roleLabel = (r: UserRole) =>
    locale === 'vi' ? ROLE_PROFILES[r].labelVi : ROLE_PROFILES[r].labelEn;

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
      setError(
        locale === 'vi'
          ? 'Supabase Auth chưa được cấu hình (.env).'
          : 'Supabase Auth is not configured (.env).',
      );
      return;
    }

    if (isDevAuth) {
      setDevMode(false);
    }

    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword(parsed.data);
      if (authError) {
        setError(authError.message);
        return;
      }

      const { data } = await fetchMe();
      if (data.role !== selectedRole) {
        await supabase.auth.signOut();
        setError(
          locale === 'vi'
            ? `Tài khoản này thuộc vai trò ${roleLabel(data.role)}, không thể đăng nhập qua cổng ${roleLabel(selectedRole)}.`
            : `This account belongs to ${roleLabel(data.role)}, not the ${roleLabel(selectedRole)} portal.`,
        );
        return;
      }

      router.push(getDefaultRoute(data.role));
      router.refresh();
    } catch {
      await supabase.auth.signOut();
      setError(
        locale === 'vi'
          ? 'Không thể xác thực hồ sơ quyền trên máy chủ.'
          : 'Unable to verify server role profile.',
      );
    } finally {
      setSubmitting(false);
    }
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

        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className={styles.field}>
            <span className={styles.label}>
              {locale === 'vi' ? 'Cổng vai trò' : 'Sign-in Role Portal'}
            </span>
            <div
              className={styles.roleTabs}
              role="radiogroup"
              aria-label={locale === 'vi' ? 'Cổng vai trò' : 'Role portal'}
            >
              {ROLES.map((item) => {
                const active = selectedRole === item;
                return (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.roleTab} ${active ? styles.roleTabActive : ''}`}
                    onClick={() => {
                      setSelectedRole(item);
                      setError(null);
                    }}
                  >
                    <span
                      className={styles.roleDot}
                      style={{ background: ROLE_PROFILES[item].accent }}
                      aria-hidden
                    />
                    <span>{roleLabel(item)}</span>
                  </button>
                );
              })}
            </div>
          </div>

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

        <p className={styles.footnote}>{t.loginPage.inviteOnly}</p>
      </section>
    </div>
  );
}
