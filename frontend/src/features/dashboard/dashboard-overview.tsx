'use client';

import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { fetchDashboard } from '@/features/reports/api';
import { formatCurrencyAmount, type CurrencyCode } from '@/lib/currency';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { CurrencySelector } from './currency-selector';
import { DateRangeCalendar } from './date-range-calendar';
import { DistributionChart } from './distribution-chart';
import { HrDashboardView, PmDashboardView } from './role-dashboard-views';
import { categoryShares, transactions, walletSummary } from './mock-data';
import styles from './dashboard.module.css';

gsap.registerPlugin(useGSAP);

const toneClass = {
  savings: styles.tileSavings,
  expense: styles.tileExpense,
  investment: styles.tileInvestment,
};

export function DashboardOverview() {
  const { locale, t } = useLanguage();
  const { role, isDevAuth } = useRole();
  const { accounts, journalEntries } = useErpStore();
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const walletRef = useRef<HTMLDivElement>(null);
  const sharesRef = useRef<HTMLUListElement>(null);
  const prevCurrencyRef = useRef<CurrencyCode>(currency);

  const { data: liveDashboard } = useQuery({
    queryKey: ['dashboard', role],
    queryFn: () => fetchDashboard(),
    enabled: !isDevAuth && (role === 'admin' || role === 'finance'),
  });

  const liveWallet = useMemo(() => {
    const fin = liveDashboard?.data.finance;
    if (fin) {
      return [
        { ...walletSummary[0], amountUsd: fin.cashUsd },
        { ...walletSummary[1], amountUsd: fin.monthExpensesUsd },
        { ...walletSummary[2], amountUsd: fin.receivableUsd },
      ];
    }
    const cash = accounts.find((a) => a.systemCode === 'cash')?.balanceUsd;
    const ar = accounts.find((a) => a.systemCode === 'ar')?.balanceUsd;
    const expenses = accounts
      .filter((a) => a.type === 'expense')
      .reduce((sum, a) => sum + a.balanceUsd, 0);
    return [
      { ...walletSummary[0], amountUsd: cash ?? walletSummary[0].amountUsd },
      { ...walletSummary[1], amountUsd: expenses || walletSummary[1].amountUsd },
      { ...walletSummary[2], amountUsd: ar ?? walletSummary[2].amountUsd },
    ];
  }, [accounts, liveDashboard]);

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
          {liveWallet.map((item) => (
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
                {formatCurrencyAmount(item.amountUsd, currency, true, locale)}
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
        <div className={styles.tableWrap}>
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
              {isDevAuth ? (
                transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className={styles.recipient}>{tx.recipient}</td>
                    <td>{t.dashboard.categories[tx.category]}</td>
                    <td className={styles.tabular}>{dateFormat.format(new Date(tx.date))}</td>
                    <td className={`${styles.alignRight} ${styles.amount} ${styles.tabular}`}>
                      {formatCurrencyAmount(tx.totalUsd, currency, false, locale)}
                    </td>
                  </tr>
                ))
              ) : journalEntries.length === 0 ? (
                <tr>
                  <td colSpan={4} className={styles.tabular} style={{ textAlign: 'center', opacity: 0.7 }}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                journalEntries.slice(0, 5).map((entry) => (
                  <tr key={entry.id}>
                    <td className={styles.recipient}>
                      {entry.referenceNo} · {locale === 'vi' ? entry.descriptionVi : entry.descriptionEn}
                    </td>
                    <td>{t.transactionsPage.statuses[entry.status]}</td>
                    <td className={styles.tabular}>{dateFormat.format(new Date(entry.date))}</td>
                    <td className={`${styles.alignRight} ${styles.amount} ${styles.tabular}`}>
                      {formatCurrencyAmount(entry.amount, currency, false, locale)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <DateRangeCalendar />

      {isDevAuth && (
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
      )}
    </div>
  );
}
