'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { DEFAULT_ROLE_PERMISSIONS, getDefaultRouteForPermissions } from '@erp/shared';
import { ApiClientError, changePasswordApi } from '@/lib/api-client';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import styles from './login.module.css';

export function SetPasswordForm() {
  const router = useRouter();
  const { locale } = useLanguage();
  const { me, refreshSession } = useRole();
  const isAlreadyActive = me?.status === 'active';

  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(
        locale === 'vi'
          ? 'Mật khẩu phải có ít nhất 8 ký tự.'
          : 'Password must be at least 8 characters.',
      );
      return;
    }
    if (password !== confirm) {
      setError(
        locale === 'vi'
          ? 'Mật khẩu xác nhận không khớp.'
          : 'Passwords do not match.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await changePasswordApi({
        ...(isAlreadyActive && currentPassword ? { currentPassword } : {}),
        newPassword: password,
      });
      await refreshSession();
      const nextPerms =
        data.user.permissions ?? DEFAULT_ROLE_PERMISSIONS[data.user.role] ?? [];
      router.push(getDefaultRouteForPermissions(nextPerms));
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError(
          locale === 'vi'
            ? 'Không thể cập nhật mật khẩu. Vui lòng thử lại.'
            : 'Failed to update password. Please try again.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="set-pw-title">
        <h1 id="set-pw-title" className={styles.title}>
          {isAlreadyActive
            ? locale === 'vi'
              ? 'Đổi mật khẩu tài khoản'
              : 'Change Account Password'
            : locale === 'vi'
              ? 'Đặt mật khẩu tài khoản'
              : 'Set Account Password'}
        </h1>
        <p className={styles.subtitle}>
          {isAlreadyActive
            ? locale === 'vi'
              ? 'Cập nhật mật khẩu mới cho tài khoản ERP của bạn.'
              : 'Update your password for your ERP account.'
            : locale === 'vi'
              ? 'Tạo mật khẩu đăng nhập mới để kích hoạt tài khoản ERP của bạn.'
              : 'Create your password to activate your invited ERP account.'}
        </p>

        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
          {isAlreadyActive && (
            <label className={styles.field}>
              <span className={styles.label}>
                {locale === 'vi' ? 'Mật khẩu hiện tại' : 'Current Password'}
              </span>
              <input
                type="password"
                className={styles.input}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                maxLength={72}
              />
            </label>
          )}

          <label className={styles.field}>
            <span className={styles.label}>
              {locale === 'vi' ? 'Mật khẩu mới (tối thiểu 8 ký tự)' : 'New Password (min 8 chars)'}
            </span>
            <input
              type="password"
              className={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={72}
              required
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>
              {locale === 'vi' ? 'Nhập lại mật khẩu' : 'Confirm Password'}
            </span>
            <input
              type="password"
              className={styles.input}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={72}
              required
            />
          </label>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting
              ? locale === 'vi'
                ? 'Đang lưu...'
                : 'Saving...'
              : isAlreadyActive
                ? locale === 'vi'
                  ? 'Cập nhật mật khẩu'
                  : 'Update Password'
                : locale === 'vi'
                  ? 'Lưu mật khẩu & Vào hệ thống'
                  : 'Save Password & Enter'}
          </button>
        </form>
      </section>
    </div>
  );
}
