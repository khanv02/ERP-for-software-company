'use client';

import { useId } from 'react';
import { useLanguage } from '@/lib/i18n';
import styles from './loading-spinner.module.css';

interface LoadingSpinnerProps {
  overlay?: boolean;
  label?: string;
}

export function LoadingSpinner({ overlay = false, label }: LoadingSpinnerProps) {
  const { t } = useLanguage();
  const gradId = useId();
  const text = label ?? t.statusPages.loading;

  return (
    <div
      className={overlay ? styles.overlay : styles.wrapper}
      role="status"
      aria-live="polite"
    >
      <svg className={styles.svg} viewBox="0 0 64 64" fill="none" aria-hidden>
        <defs>
          <linearGradient id={gradId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#67d5f0" />
            <stop offset="50%" stopColor="#9896f1" />
            <stop offset="100%" stopColor="#f7a2e5" />
          </linearGradient>
        </defs>

        <circle
          cx="32"
          cy="32"
          r="25"
          stroke="rgba(255, 255, 255, 0.1)"
          strokeWidth="4"
        />
        <circle
          className={styles.outerRing}
          cx="32"
          cy="32"
          r="25"
          stroke={`url(#${gradId})`}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="88 158"
        />
        <circle
          className={styles.innerRing}
          cx="32"
          cy="32"
          r="15"
          stroke="#67d5f0"
          strokeOpacity="0.65"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="34 95"
        />
        <circle className={styles.core} cx="32" cy="32" r="4" fill="#f7a2e5" />
      </svg>
      <p className={styles.label}>{text}</p>
    </div>
  );
}
