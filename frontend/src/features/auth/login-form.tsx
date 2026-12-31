'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  Eye,
  EyeOff,
  FolderKanban,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import {
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultRoute,
  getDefaultRouteForPermissions,
  loginSchema,
  type UserRole,
} from '@erp/shared';
import { BrandLogo } from '@/components/ui/brand-logo';
import { ApiClientError, loginApi } from '@/lib/api-client';
import { useLanguage } from '@/lib/i18n';
import { getRoleProfileMeta, useRole } from '@/lib/role-context';
import { useTheme } from '@/lib/theme-context';
import styles from './login.module.css';

interface DemoAccount {
  role: UserRole;
  email: string;
  password: string;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: 'admin', email: 'admin@acme.dev', password: 'Password123!' },
  { role: 'executive', email: 'executive@acme.dev', password: 'Password123!' },
  { role: 'hr', email: 'hr@acme.dev', password: 'Password123!' },
  { role: 'finance', email: 'finance@acme.dev', password: 'Password123!' },
  { role: 'pm', email: 'pm@acme.dev', password: 'Password123!' },
  { role: 'employee', email: 'employee@acme.dev', password: 'Password123!' },
];

const DEMO_LOGIN_ENABLED =
  process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED === 'true' ||
  (process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED !== 'false');
type QuickMode = 'live' | 'dev';

interface LoginFormProps {
  devModeAvailable?: boolean;
}

export function LoginForm({ devModeAvailable = false }: LoginFormProps) {
  const router = useRouter();
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { isDevAuth, setDevMode, refreshSession } = useRole();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeDemoRole, setActiveDemoRole] = useState<UserRole | null>(null);
  const [quickMode, setQuickMode] = useState<QuickMode>(
    !DEMO_LOGIN_ENABLED && devModeAvailable ? 'dev' : 'live',
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'inactive') {
      setError(
        locale === 'vi'
          ? 'Tài khoản đã bị vô hiệu hóa. Liên hệ Quản trị viên.'
          : 'This account is deactivated. Contact your Administrator.',
      );
    }
  }, [locale]);

  const roleLabel = (r: UserRole) => {
    const meta = getRoleProfileMeta(r);
    return locale === 'vi' ? meta.labelVi : meta.labelEn;
  };

  const performLogin = async (credEmail: string, credPassword: string, demoRole?: UserRole) => {
    setError(null);

    const parsed = loginSchema.safeParse({ email: credEmail, password: credPassword });
    if (!parsed.success) {
      setError(t.loginPage.invalidInput);
      return;
    }

    setSubmitting(true);
    setActiveDemoRole(demoRole ?? null);
    try {
      const { data } = await loginApi(parsed.data);
      if (isDevAuth) {
        setDevMode(false);
      }
      await refreshSession();

      if (data.requiresPasswordChange || data.user.status === 'invited') {
        router.push('/set-password');
      } else {
        const nextPerms =
          data.user.permissions ?? DEFAULT_ROLE_PERMISSIONS[data.user.role] ?? [];
        router.push(getDefaultRouteForPermissions(nextPerms));
      }
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError(
          devModeAvailable
            ? locale === 'vi'
              ? 'Không thể kết nối máy chủ. Bạn có thể chuyển sang Dev Mode.'
              : 'Auth server unreachable. Switch to Dev Mode to preview offline.'
            : locale === 'vi'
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

  const handleQuickRole = async (account: DemoAccount) => {
    if (quickMode === 'dev' && devModeAvailable) {
      setError(null);
      setDevMode(true, account.role);
      router.push(getDefaultRoute(account.role));
      router.refresh();
      return;
    }
    setEmail(account.email);
    setPassword(account.password);
    await performLogin(account.email, account.password, account.role);
  };

  const showQuickAccess = DEMO_LOGIN_ENABLED || devModeAvailable;
  const highlights = [
    {
      icon: ShieldCheck,
      title: locale === 'vi' ? 'Bảo mật nhiều lớp' : 'Defense-in-Depth',
      desc: locale === 'vi' ? 'PostgreSQL RLS · JWT HttpOnly · Redis' : 'PostgreSQL RLS · HttpOnly JWT · Redis',
    },
    {
      icon: FolderKanban,
      title: locale === 'vi' ? 'Dự án & Kanban' : 'Projects & Kanban',
      desc: locale === 'vi' ? 'Ngân sách giờ, tải đội ngũ & bảng việc' : 'Budget burn, team load & task boards',
    },
    {
      icon: Users,
      title: locale === 'vi' ? 'Nhân sự & Kỳ lương' : 'HR & Payroll Lock',
      desc: locale === 'vi' ? 'Nghỉ phép, chấm công & khóa sổ nguyên tử' : 'Leaves, timesheets & atomic payroll lock',
    },
    {
      icon: BarChart3,
      title: locale === 'vi' ? 'Kế toán kép & Tuổi nợ' : 'Double-Entry & Aging',
      desc: locale === 'vi' ? 'Hóa đơn AR/AP, Credit Note & P&L trực tiếp' : 'AR/AP invoices, credit notes & live P&L',
    },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.topControls}>
        <button
          type="button"
          className={styles.controlBtn}
          onClick={() => setLocale(locale === 'vi' ? 'en' : 'vi')}
          aria-label={t.topbar.languageLabel}
        >
          {locale === 'vi' ? 'VI' : 'EN'}
        </button>
        <button
          type="button"
          className={styles.controlBtn}
          onClick={toggleTheme}
          aria-label={locale === 'vi' ? 'Đổi giao diện' : 'Toggle theme'}
        >
          {theme === 'classic-light' ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
        </button>
      </div>

      <div className={styles.shell}>
        <aside className={styles.showcase} aria-hidden={false}>
          <div className={styles.showcaseTop}>
            <div className={styles.showcaseBrand}>
              <BrandLogo className={styles.showcaseLogo} size={40} />
              <span className={styles.showcaseTag}>Software ERP</span>
            </div>
            <h2 className={styles.showcaseHeading}>
              {locale === 'vi'
                ? 'Một nguồn dữ liệu cho toàn công ty phần mềm.'
                : 'One source of truth for your software company.'}
            </h2>
            <p className={styles.showcaseSub}>
              {locale === 'vi'
                ? 'Hợp nhất Quản trị, Nhân sự, Dự án, Kế toán kép và Báo cáo trên PostgreSQL 16 + Redis 7.'
                : 'Unify Admin, HR, Projects, Double-Entry Finance, and Reports on PostgreSQL 16 + Redis 7.'}
            </p>
          </div>

          <ul className={styles.featureList}>
            {highlights.map(({ icon: Icon, title, desc }) => (
              <li key={title} className={styles.featureItem}>
                <span className={styles.featureIcon}>
                  <Icon size={16} aria-hidden />
                </span>
                <div>
                  <p className={styles.featureTitle}>{title}</p>
                  <p className={styles.featureDesc}>{desc}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className={styles.stackStrip}>
            <span>Next.js 15</span>
            <span>NestJS 12</span>
            <span>PostgreSQL 16</span>
            <span>Redis 7</span>
          </div>
        </aside>

        <section className={styles.card} aria-labelledby="login-title">
          <div className={styles.brandRow}>
            <BrandLogo className={styles.brandLogo} size={36} />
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
                placeholder="name@acme.dev"
                autoComplete="email"
                required
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>{t.loginPage.password}</span>
              <div className={styles.passwordWrap}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className={`${styles.input} ${styles.passwordInput}`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? locale === 'vi'
                        ? 'Ẩn mật khẩu'
                        : 'Hide password'
                      : locale === 'vi'
                        ? 'Hiện mật khẩu'
                        : 'Show password'
                  }
                >
                  {showPassword ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                </button>
              </div>
            </label>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              <span>{submitting ? t.loginPage.signingIn : t.loginPage.signIn}</span>
              {!submitting && <ArrowRight size={15} aria-hidden />}
            </button>
          </form>

          {showQuickAccess && (
            <div className={styles.demoSection}>
              <div className={styles.demoHeader}>
                <span className={styles.demoTitle}>
                  <Sparkles size={13} aria-hidden />
                  {locale === 'vi' ? 'Vào nhanh 5 vai trò' : 'Quick Role Access'}
                </span>

                {DEMO_LOGIN_ENABLED && devModeAvailable ? (
                  <div className={styles.modeSwitch} role="group" aria-label="Access mode">
                    <button
                      type="button"
                      className={`${styles.modeBtn} ${quickMode === 'live' ? styles.modeBtnActive : ''}`}
                      onClick={() => setQuickMode('live')}
                    >
                      Live Demo
                    </button>
                    <button
                      type="button"
                      className={`${styles.modeBtn} ${quickMode === 'dev' ? styles.modeBtnActive : ''}`}
                      onClick={() => setQuickMode('dev')}
                    >
                      Dev Mode
                    </button>
                  </div>
                ) : (
                  <span className={styles.demoBadge}>
                    {quickMode === 'dev' ? 'Dev Mode' : 'Live Demo'}
                  </span>
                )}
              </div>

              <p className={styles.demoHint}>
                {quickMode === 'dev'
                  ? locale === 'vi'
                    ? 'Dữ liệu mock tại trình duyệt — không cần Backend.'
                    : 'Offline mock sandbox — no backend required.'
                  : locale === 'vi'
                    ? 'Đăng nhập thật qua NestJS + PostgreSQL 16.'
                    : 'Real auth via NestJS + PostgreSQL 16.'}
              </p>

              <div className={styles.demoGrid}>
                {DEMO_ACCOUNTS.map((account) => {
                  const active = activeDemoRole === account.role;
                  const meta = getRoleProfileMeta(account.role);
                  return (
                    <button
                      key={account.role}
                      type="button"
                      className={`${styles.demoPill} ${active ? styles.demoPillActive : ''}`}
                      disabled={submitting}
                      onClick={() => void handleQuickRole(account)}
                      title={
                        quickMode === 'dev'
                          ? `${roleLabel(account.role)} (Dev Mode)`
                          : `${account.email} / ${account.password}`
                      }
                    >
                      <span
                        className={styles.roleDot}
                        style={{ background: meta.accent }}
                        aria-hidden
                      />
                      <span className={styles.demoPillText}>
                        <span className={styles.demoPillLabel}>{roleLabel(account.role)}</span>
                        <span className={styles.demoPillEmail}>
                          {quickMode === 'dev' ? meta.name : account.email}
                        </span>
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
    </div>
  );
}
