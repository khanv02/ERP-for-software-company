'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getDefaultRoute } from '@erp/shared';
import { fetchMe } from '@/features/admin/api';
import styles from '@/features/auth/login.module.css';
import { useLanguage } from '@/lib/i18n';
import { createBrowserSupabaseClient } from '@/lib/supabase';

export default function AuthCallbackPage() {
  const router = useRouter();
  const { locale } = useLanguage();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const handleCallback = async () => {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        if (active) router.replace('/login');
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const code = params.get('code');
      const authType = params.get('type') ?? hashParams.get('type');

      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          if (active) setError(exchangeError.message);
          return;
        }
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        if (active) router.replace('/login');
        return;
      }

      try {
        const { data: profile } = await fetchMe();
        if (!active) return;
        if (authType === 'invite' || authType === 'recovery' || profile.status === 'invited') {
          router.replace('/set-password');
        } else {
          router.replace(getDefaultRoute(profile.role));
        }
        router.refresh();
      } catch {
        if (active) router.replace('/login');
      }
    };

    void handleCallback();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <h1 className={styles.title}>
          {locale === 'vi' ? 'Đang xác thực liên kết...' : 'Verifying link...'}
        </h1>
        <p className={styles.subtitle}>
          {error ??
            (locale === 'vi'
              ? 'Vui lòng chờ trong giây lát để hoàn tất đăng nhập.'
              : 'Please wait while we finish signing you in.')}
        </p>
      </section>
    </div>
  );
}
