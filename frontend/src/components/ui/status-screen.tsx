'use client';

import { useId } from 'react';
import Link from 'next/link';
import { Home, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import styles from './status-screen.module.css';

interface StatusScreenProps {
  variant: 'error' | 'not-found';
  fullPage?: boolean;
  onRetry?: () => void;
}

export function StatusScreen({
  variant,
  fullPage = false,
  onRetry,
}: StatusScreenProps) {
  const { t } = useLanguage();
  const { defaultRoute } = useRole();
  const gradId = useId();
  const isError = variant === 'error';

  return (
    <div className={`${styles.container} ${fullPage ? styles.fullPage : ''}`}>
      <section className={styles.card} aria-labelledby="status-screen-title">
        <svg className={styles.illustration} viewBox="0 0 120 120" fill="none" aria-hidden>
          <defs>
            <linearGradient id={gradId} x1="16" y1="16" x2="104" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isError ? '#f04438' : '#67d5f0'} />
              <stop offset="55%" stopColor="#9896f1" />
              <stop offset="100%" stopColor="#f7a2e5" />
            </linearGradient>
          </defs>
          <polygon
            points="60,10 104,35 104,85 60,110 16,85 16,35"
            stroke={`url(#${gradId})`}
            strokeWidth="3"
            strokeDasharray={isError ? '10 6' : 'none'}
            fill="rgba(152, 150, 241, 0.1)"
            strokeLinejoin="round"
          />
          {isError ? (
            <>
              <path
                d="M60 38V66"
                stroke="#f7a2e5"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <circle cx="60" cy="80" r="4" fill="#f04438" />
            </>
          ) : (
            <>
              <circle
                cx="56"
                cy="56"
                r="18"
                stroke="#67d5f0"
                strokeWidth="4"
              />
              <path
                d="M69 69L82 82"
                stroke="#f7a2e5"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </>
          )}
        </svg>

        <span
          className={`${styles.codeBadge} ${isError ? styles.codeBadgeError : ''}`}
        >
          {isError ? 'ERROR · 500' : '404 · NOT FOUND'}
        </span>

        <h1 id="status-screen-title" className={styles.title}>
          {isError ? t.statusPages.errorTitle : t.statusPages.notFoundTitle}
        </h1>
        <p className={styles.message}>
          {isError ? t.statusPages.errorSubtitle : t.statusPages.notFoundSubtitle}
        </p>

        <div className={styles.actions}>
          {onRetry && (
            <button type="button" className={styles.primaryBtn} onClick={onRetry}>
              <RotateCcw size={15} aria-hidden />
              {t.statusPages.retry}
            </button>
          )}
          <Link
            href={defaultRoute}
            className={onRetry ? styles.secondaryBtn : styles.primaryBtn}
          >
            <Home size={15} aria-hidden />
            {t.statusPages.backHome}
          </Link>
        </div>
      </section>
    </div>
  );
}
