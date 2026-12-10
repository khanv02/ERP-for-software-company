'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ROLES, getDefaultRoute, type UserRole } from '@erp/shared';
import styles from '@/features/auth/login.module.css';
import { useLanguage } from '@/lib/i18n';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';

export function DevPortal() {
  const router = useRouter();
  const { locale } = useLanguage();
  const { role, setDevMode } = useRole();
  const [selectedRole, setSelectedRole] = useState<UserRole>(role);

  const handleEnterDev = () => {
    window.localStorage.setItem('erp-dev-role', selectedRole);
    setDevMode(true);
    router.push(getDefaultRoute(selectedRole));
  };

  const handleExitToLogin = () => {
    setDevMode(false);
    router.push('/login');
  };

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="dev-portal-title">
        <span className={styles.devBadge}>DEV SANDBOX · pnpm dev ONLY</span>
        <h1 id="dev-portal-title" className={styles.title}>
          {locale === 'vi' ? 'Môi trường thử nghiệm tách biệt' : 'Isolated Dev Sandbox'}
        </h1>
        <p className={styles.subtitle}>
          {locale === 'vi'
            ? 'Dùng dữ liệu mock trên bộ nhớ trình duyệt. Tách hoàn toàn khỏi Supabase Auth và bị tắt ở bản production.'
            : 'Uses in-memory mock data only. Completely isolated from Supabase Auth and disabled in production.'}
        </p>

        <div className={styles.form}>
          <div className={styles.field}>
            <span className={styles.label}>
              {locale === 'vi' ? 'Chọn vai trò giả lập' : 'Select Mock Persona'}
            </span>
            <div className={styles.roleTabs} role="radiogroup">
              {ROLES.map((item) => {
                const persona = ROLE_PROFILES[item];
                const active = selectedRole === item;
                return (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.roleTab} ${active ? styles.roleTabActive : ''}`}
                    onClick={() => setSelectedRole(item)}
                  >
                    <span
                      className={styles.roleDot}
                      style={{ background: persona.accent }}
                      aria-hidden
                    />
                    <span>{locale === 'vi' ? persona.labelVi : persona.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button type="button" className={styles.submitBtn} onClick={handleEnterDev}>
            {locale === 'vi'
              ? `Vào Dev Mode (${ROLE_PROFILES[selectedRole].name})`
              : `Enter Dev Sandbox (${ROLE_PROFILES[selectedRole].name})`}
          </button>

          <button type="button" className={styles.devBtn} onClick={handleExitToLogin}>
            {locale === 'vi'
              ? 'Thoát Dev Mode → Đăng nhập thật (/login)'
              : 'Exit Dev Mode → Live Login (/login)'}
          </button>

          <Link
            href="/dev/health"
            className={styles.devBtn}
            style={{
              display: 'grid',
              placeItems: 'center',
              textDecoration: 'none',
              background: 'rgba(255, 255, 255, 0.08)',
              color: 'var(--text)',
            }}
          >
            {locale === 'vi' ? 'Kiểm tra Health Check (/dev/health)' : 'Service Health Check (/dev/health)'}
          </Link>
        </div>
      </section>
    </div>
  );
}
