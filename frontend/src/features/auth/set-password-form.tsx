'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getDefaultRoute } from '@erp/shared';
import { activateMe } from '@/features/admin/api';
import { useLanguage } from '@/lib/i18n';
import { createBrowserSupabaseClient } from '@/lib/supabase';
import styles from './login.module.css';

export function SetPasswordForm() {
  const router = useRouter();
  const { locale } = useLanguage();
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

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError('Supabase Auth is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      const { data: profile } = await activateMe();
      router.push(getDefaultRoute(profile.role));
      router.refresh();
    } catch {
      setError(
        locale === 'vi'
          ? 'Không thể kích hoạt tài khoản. Vui lòng thử lại.'
          : 'Failed to activate account. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="set-pw-title">
        <h1 id="set-pw-title" className={styles.title}>
          {locale === 'vi' ? 'Đặt mật khẩu tài khoản' : 'Set Account Password'}
        </h1>
        <p className={styles.subtitle}>
          {locale === 'vi'
            ? 'Tạo mật khẩu đăng nhập mới để kích hoạt tài khoản ERP của bạn.'
            : 'Create your password to activate your invited ERP account.'}
        </p>

        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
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
                ? 'Đang kích hoạt...'
                : 'Activating...'
              : locale === 'vi'
                ? 'Lưu mật khẩu & Vào hệ thống'
                : 'Save Password & Enter'}
          </button>
        </form>
      </section>
    </div>
  );
}
