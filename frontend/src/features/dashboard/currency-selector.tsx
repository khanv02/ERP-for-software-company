'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currencies, formatCurrencyAmount, type CurrencyCode } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import styles from './dashboard.module.css';

function CurrencyCoinIcon({ code }: { code: CurrencyCode }) {
  return (
    <svg
      className={styles.currencyIcon}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden
    >
      <circle
        cx="14"
        cy="14"
        r="12.5"
        fill="rgba(255, 255, 255, 0.1)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="14"
        cy="14"
        r="9.5"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      {code === 'USD' && (
        <path
          d="M14 7.5v13M17 10.5c0-1.2-1.3-2-3-2s-3 .8-3 2 1.2 1.8 3 2.2 3 1 3 2.3-1.3 2.2-3 2.2-3-.9-3-2.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {code === 'VND' && (
        <>
          <path
            d="M16 8.5v9M16 14.5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0ZM13.5 10.5h4.5M10.5 19.5h7"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {code === 'EUR' && (
        <path
          d="M17.5 10.2a4.6 4.6 0 1 0 0 7.6M9.5 12.6h5.8M9.5 15.4h5.8"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

interface CurrencySelectorProps {
  value: CurrencyCode;
  onChange: (code: CurrencyCode) => void;
}

export function CurrencySelector({ value, onChange }: CurrencySelectorProps) {
  const { locale, t } = useLanguage();
  const { rates, updatedAt, source } = useCurrency();
  const activeIndex = currencies.findIndex((c) => c.code === value);
  const shift = (delta: number) => {
    const nextIndex = (activeIndex + delta + currencies.length) % currencies.length;
    onChange(currencies[nextIndex].code);
  };
  const rateText =
    value !== 'USD'
      ? `1 USD = ${formatCurrencyAmount(1, value, false, locale, rates)} · ${source} (${updatedAt.slice(0, 10)})`
      : null;

  return (
    <section
      className={`${styles.card} ${styles.currency}`}
      aria-labelledby="currency-title"
    >
      <h2 id="currency-title" className={styles.currencyTitle}>
        {t.dashboard.selectCurrency}
        {rateText && (
          <span
            style={{
              display: 'block',
              fontSize: 11,
              fontWeight: 400,
              color: 'var(--text-muted)',
              marginTop: 2,
            }}
          >
            {rateText}
          </span>
        )}
      </h2>
      <div className={styles.currencyRow}>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => shift(-1)}
          aria-label={t.dashboard.prevCurrency}
        >
          <ChevronLeft size={16} />
        </button>
        {currencies.map((currency) => {
          const isActive = currency.code === value;
          return (
            <button
              key={currency.code}
              type="button"
              className={`${styles.currencyChip} ${isActive ? styles.currencyChipActive : ''}`}
              onClick={() => onChange(currency.code)}
              aria-pressed={isActive}
            >
              <CurrencyCoinIcon code={currency.code} />
              <span className={styles.currencyCode}>{currency.code}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => shift(1)}
          aria-label={t.dashboard.nextCurrency}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}
