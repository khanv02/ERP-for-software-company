'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getDefaultRoute, loginSchema, type UserRole } from '@erp/shared';
import { ApiClientError, loginApi } from '@/lib/api-client';
import { useCompanySettings } from '@/lib/company-settings';
import { useLanguage } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import styles from './login.module.css';

interface DemoAccount {
  role: UserRole;
  email: string;
  password: string;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: 'admin', email: 'admin@acme.dev', password: 'Password123!' },
  { role: 'hr', email: 'hr@acme.dev', password: 'Password123!' },
  { role: 'finance', email: 'finance@acme.dev', password: 'Password123!' },
  { role: 'pm', email: 'pm@acme.dev', password: 'Password123!' },
  { role: 'employee', email: 'employee@acme.dev', password: 'Password123!' },
];

const DEMO_LOGIN_ENABLED = process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED !== 'false';

export function LoginForm() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { settings } = useCompanySettings();
  const { isDevAuth, setDevMode, refreshSession } = useRole();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeDemoRole, setActiveDemoRole] = useState<UserRole | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'inactive') {
      setError(
        locale === 'vi'
          ? 'Tài khoản này đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.'
          : 'This account has been deactivated. Please contact your Administrator.',
      );
    }
  }, [locale]);

  const roleLabel = (r: UserRole) =>
    locale === 'vi' ? ROLE_PROFILES[r].labelVi : ROLE_PROFILES[r].labelEn;

  const performLogin = async (credEmail: string, credPassword: string, demoRole?: UserRole) => {
    setError(null);

    const parsed = loginSchema.safeParse({ email: credEmail, password: credPassword });
    if (!parsed.success) {
      setError(t.loginPage.invalidInput);
      return;
    }

    if (isDevAuth) {
      setDevMode(false);
    }

    setSubmitting(true);
    setActiveDemoRole(demoRole ?? null);
    try {
      const { data } = await loginApi(parsed.data);
      await refreshSession();

      if (data.requiresPasswordChange || data.user.status === 'invited') {
        router.push('/set-password');
      } else {
        router.push(getDefaultRoute(data.user.role));
      }
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError(
          locale === 'vi'
            ? 'Không thể kết nối máy chủ đăng nhập. Vui lòng thử lại.'
            : 'Unable to reach the authentication server. Please try again.',
        );
      }
    } finally {
      setSubmitting(false);
      setActiveDemoRole(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
  };

  const handleDemoLogin = async (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    await performLogin(account.email, account.password, account.role);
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

        {DEMO_LOGIN_ENABLED && (
          <div className={styles.demoSection}>
            <div className={styles.demoHeader}>
              <span className={styles.demoBadge}>
                {locale === 'vi' ? 'Tài khoản Demo' : 'Demo Accounts'}
              </span>
              <span className={styles.demoHint}>
                {locale === 'vi' ? 'Nhấn để đăng nhập nhanh' : 'One-click sign in'}
              </span>
            </div>
            <div className={styles.demoGrid}>
              {DEMO_ACCOUNTS.map((account) => {
                const active = activeDemoRole === account.role;
                return (
                  <button
                    key={account.role}
                    type="button"
                    className={`${styles.demoPill} ${active ? styles.demoPillActive : ''}`}
                    disabled={submitting}
                    onClick={() => void handleDemoLogin(account)}
                    title={`${account.email} / ${account.password}`}
                  >
                    <span
                      className={styles.roleDot}
                      style={{ background: ROLE_PROFILES[account.role].accent }}
                      aria-hidden
                    />
                    <span className={styles.demoPillText}>
                      <span className={styles.demoPillLabel}>{roleLabel(account.role)}</span>
                      <span className={styles.demoPillEmail}>{account.email}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <p className={styles.footnote}>{t.loginPage.inviteOnly}</p>
      </section>
    </div>
  );
}
