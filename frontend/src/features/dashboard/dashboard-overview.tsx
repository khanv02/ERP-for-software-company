'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { CurrencySelector } from './currency-selector';
import { DateRangeCalendar } from './date-range-calendar';
import { DistributionChart } from './distribution-chart';
import { HrDashboardView, PmDashboardView } from './role-dashboard-views';
import {
  categoryShares,
  formatCurrencyAmount,
  transactions,
  walletSummary,
  type CurrencyCode,
} from './mock-data';
import styles from './dashboard.module.css';

gsap.registerPlugin(useGSAP);

const toneClass = {
  savings: styles.tileSavings,
  expense: styles.tileExpense,
  investment: styles.tileInvestment,
};

export function DashboardOverview() {
  const { locale, t } = useLanguage();
  const { role } = useRole();
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const walletRef = useRef<HTMLDivElement>(null);
  const sharesRef = useRef<HTMLUListElement>(null);
  const prevCurrencyRef = useRef<CurrencyCode>(currency);

  useGSAP(
    () => {
      if (role !== 'admin' && role !== 'finance') return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.wallet-tile', {
          y: 12,
          opacity: 0,
          duration: 0.42,
          stagger: 0.07,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });
      });
    },
    { scope: walletRef, dependencies: [role] },
  );

  useGSAP(
    () => {
      if (prevCurrencyRef.current === currency) return;
      prevCurrencyRef.current = currency;
      if (role !== 'admin' && role !== 'finance') return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '.wallet-amount',
          { y: 6, opacity: 0.35 },
          {
            y: 0,
            opacity: 1,
            duration: 0.28,
            stagger: 0.04,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
        );
      });
    },
    { scope: walletRef, dependencies: [currency] },
  );

  useGSAP(
    () => {
      if (role !== 'admin' && role !== 'finance') return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.share-bar-fill', {
          scaleX: 0,
          duration: 0.65,
          stagger: 0.1,
          delay: 0.18,
          ease: 'power2.out',
          transformOrigin: 'left center',
          clearProps: 'transform',
        });
      });
    },
    { scope: sharesRef, dependencies: [role] },
  );

  // Role-scoped dashboard (V2): hide sensitive Finance Wallet from HR & PM
  if (role === 'hr') {
    return <HrDashboardView />;
  }
  if (role === 'pm') {
    return <PmDashboardView />;
  }

  const dateFormat = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return (
    <div className={styles.grid}>
      <section className={`${styles.card} ${styles.wallet}`} aria-labelledby="wallet-title">
        <h2 id="wallet-title" className={styles.cardTitle}>
          {t.dashboard.wallet}
        </h2>
        <div ref={walletRef} className={styles.walletTiles}>
          {walletSummary.map((item) => (
            <article
              key={item.key}
              className={`wallet-tile ${styles.tile} ${toneClass[item.tone]}`}
            >
              <div className={styles.tileHeader}>
                <p className={styles.tileLabel}>{t.dashboard[item.key]}</p>
                <span className={styles.tileCurrency}>{currency}</span>
              </div>
              <p
                className={`wallet-amount ${styles.tileAmount} ${currency === 'VND' ? styles.tileAmountCompact : ''}`}
              >
                {formatCurrencyAmount(item.amountUsd, currency, true)}
              </p>
            </article>
          ))}
        </div>
      </section>

      <CurrencySelector value={currency} onChange={setCurrency} />

      <section className={`${styles.card} ${styles.history}`} aria-labelledby="history-title">
        <h2 id="history-title" className={styles.cardTitle}>
          {t.dashboard.transactionHistory}
        </h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t.dashboard.recipient}</th>
              <th>{t.dashboard.type}</th>
              <th>{t.dashboard.date}</th>
              <th className={styles.alignRight}>{t.dashboard.total}</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.id}>
                <td className={styles.recipient}>{tx.recipient}</td>
                <td>{t.dashboard.categories[tx.category]}</td>
                <td className={styles.tabular}>{dateFormat.format(new Date(tx.date))}</td>
                <td className={`${styles.alignRight} ${styles.amount} ${styles.tabular}`}>
                  {formatCurrencyAmount(tx.totalUsd, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <DateRangeCalendar />

      <div className={styles.bottomRow}>
        <DistributionChart currency={currency} />
        <ul ref={sharesRef} className={styles.shares}>
          {categoryShares.map((share) => (
            <li key={share.category} className={styles.share} data-animate>
              <span
                className={styles.shareSwatch}
                style={{ background: share.color }}
                aria-hidden
              />
              <div>
                <div className={styles.shareTrack}>
                  <div
                    className={`share-bar-fill ${styles.shareFill}`}
                    style={{ width: `${share.percent}%` }}
                  />
                </div>
                <p className={styles.shareLabel}>
                  {t.dashboard.categories[share.category]}
                </p>
              </div>
              <span className={`${styles.sharePercent} ${styles.tabular}`}>
                {share.percent}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
