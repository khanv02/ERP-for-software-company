'use client';

import { useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ClipboardCheck, FolderKanban, Users, Wallet } from 'lucide-react';
import { useProfilesQuery } from '@/features/admin/queries';
import { useLeaveRequestsQuery } from '@/features/hr/queries';
import { useAccountsQuery } from '@/features/master-data/queries';
import { useProjectsQuery, useTimesheetsQuery } from '@/features/projects/queries';
import { fetchDashboard, fetchNotificationSummary } from '@/features/reports/api';
import { useInvoicesQuery, useJournalEntriesQuery } from '@/features/transactions/queries';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import { CurrencySelector } from './currency-selector';
import { DateRangeCalendar } from './date-range-calendar';
import { DistributionChart } from './distribution-chart';
import { RevenueReportCard } from './revenue-report-card';
import { HrDashboardView, PmDashboardView } from './role-dashboard-views';
import { categoryShares, transactions, walletSummary } from './mock-data';
import styles from './dashboard.module.css';

gsap.registerPlugin(useGSAP);

const toneClass = {
  savings: styles.tileSavings,
  expense: styles.tileExpense,
  investment: styles.tileInvestment,
};

const journalStatusClass: Record<'draft' | 'posted' | 'locked', string> = {
  draft: styles.statusDraft,
  posted: styles.statusPosted,
  locked: styles.statusLocked,
};

function formatJournalLabel(referenceNo: string, description: string): string {
  const cleanRef = referenceNo.replace(/^([A-Z]+)-\1-/i, '$1-').trim();
  const cleanDesc = description.replace(/\b([A-Z]+)-\1-/gi, '$1-').trim();
  if (!cleanDesc) return cleanRef;
  if (!cleanRef) return cleanDesc;
  if (cleanDesc.toLowerCase().includes(cleanRef.toLowerCase())) {
    return cleanDesc;
  }
  return `${cleanRef} · ${cleanDesc}`;
}

export function DashboardOverview() {
  const { locale, t } = useLanguage();
  const { role, isDevAuth, hasPermission } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const isExecutive = hasPermission('reports:finance');
  const canHr = hasPermission('reports:hr');
  const canProjects = hasPermission('reports:projects');
  const { data: accounts } = useAccountsQuery(isExecutive && hasPermission('master_data:accounts:read'));
  const { data: journalEntries } = useJournalEntriesQuery(isExecutive && hasPermission('finance:journals:read'));
  const { data: projects } = useProjectsQuery(isDevAuth && isExecutive && (hasPermission('projects:read_all') || hasPermission('projects:manage_all')));
  const { data: profiles } = useProfilesQuery(isDevAuth && isExecutive && hasPermission('hr:profiles:read'));
  const { data: leaveRequests } = useLeaveRequestsQuery(isDevAuth && isExecutive && hasPermission('hr:profiles:read'));
  const { data: timesheets } = useTimesheetsQuery(isDevAuth && isExecutive && (hasPermission('projects:read_all') || hasPermission('projects:manage_all')));
  const { data: invoices } = useInvoicesQuery(isDevAuth && isExecutive && hasPermission('finance:invoices:read'));
  const { currency, setCurrency, formatMoney } = useCurrency();
  const walletRef = useRef<HTMLDivElement>(null);
  const sharesRef = useRef<HTMLUListElement>(null);
  const prevCurrencyRef = useRef(currency);

  const { data: liveDashboard } = useQuery({
    queryKey: erpKeys.dashboard(role, authSessionKey),
    queryFn: () => fetchDashboard(),
    enabled: liveReady && isExecutive,
  });

  // Shares cache with Topbar (zero extra requests in Live Mode).
  const { data: liveNotifSummary } = useQuery({
    queryKey: erpKeys.notificationSummary(role, authSessionKey),
    queryFn: fetchNotificationSummary,
    enabled: liveReady && isExecutive,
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

  const executiveStats = useMemo(() => {
    const cashUsd =
      liveDashboard?.data.finance?.cashUsd ??
      accounts.find((a) => a.systemCode === 'cash')?.balanceUsd ??
      walletSummary[0].amountUsd;

    const activeProjects =
      liveDashboard?.data.pm?.activeProjects ??
      projects.filter((p) => p.status === 'active').length;

    const headcount =
      liveDashboard?.data.hr?.headcount ??
      (profiles.length > 0
        ? profiles.filter((p) => p.status !== 'inactive').length
        : null);

    const pendingLeaves =
      liveDashboard?.data.hr?.pendingLeaves ??
      leaveRequests.filter((l) => l.status === 'submitted').length;
    const pendingTimesheets =
      liveDashboard?.data.pm?.pendingTimesheets ??
      timesheets.filter((ts) => ts.status === 'submitted').length;
    const submittedInvoices = isDevAuth
      ? invoices.filter((inv) => inv.status === 'submitted').length
      : (liveNotifSummary?.data.pendingInvoices ?? 0);

    return {
      cashUsd,
      activeProjects,
      headcount,
      pendingApprovals: pendingLeaves + pendingTimesheets + submittedInvoices,
    };
  }, [accounts, invoices, isDevAuth, leaveRequests, liveDashboard, liveNotifSummary, profiles, projects, timesheets]);

  useGSAP(
    () => {
      if (prevCurrencyRef.current === currency) return;
      prevCurrencyRef.current = currency;
      if (!isExecutive) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '.wallet-amount',
          { y: 6, opacity: 0.35 },
          {
            y: 0,
            opacity: 1,
            duration: 0.28,
            stagger: 0.03,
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
      if (!isExecutive) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.share-bar-fill', {
          scaleX: 0,
          duration: 0.32,
          stagger: 0.04,
          delay: 0.04,
          ease: 'power2.out',
          transformOrigin: 'left center',
          clearProps: 'transform',
        });
      });
    },
    { scope: sharesRef, dependencies: [role] },
  );

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    [locale],
  );

  // Role-scoped dashboard (V2): hide sensitive Finance Wallet from non-finance roles
  if (!isExecutive) {
    if (canHr) return <HrDashboardView />;
    if (canProjects) return <PmDashboardView />;
    return <HrDashboardView />;
  }

  const statItems = [
    {
      key: 'cash',
      label: t.dashboard.statCashBalance,
      value: formatMoney(executiveStats.cashUsd, true),
      icon: Wallet,
      iconClass: styles.statIconIndigo,
      compact: currency === 'VND',
    },
    {
      key: 'projects',
      label: t.dashboard.statActiveProjects,
      value: String(executiveStats.activeProjects),
      icon: FolderKanban,
      iconClass: styles.statIconCyan,
      compact: false,
    },
    {
      key: 'headcount',
      label: t.dashboard.statHeadcount,
      value: executiveStats.headcount === null ? '—' : String(executiveStats.headcount),
      icon: Users,
      iconClass: styles.statIconGreen,
      compact: false,
    },
    {
      key: 'approvals',
      label: t.dashboard.statPendingApprovals,
      value: String(executiveStats.pendingApprovals),
      icon: ClipboardCheck,
      iconClass: styles.statIconAmber,
      compact: false,
    },
  ];

  return (
    <div className={styles.grid}>
      <section
        className={`${styles.card} ${styles.statsBanner}`}
        aria-labelledby="executive-stats-title"
      >
        <div className={styles.statsHeader}>
          <h2 id="executive-stats-title" className={styles.statsTitle}>
            {t.dashboard.statsTitle}
          </h2>
          <span className={styles.statsMeta}>{t.dashboard.statsUpdated}</span>
        </div>
        <div className={styles.statsRow}>
          {statItems.map(({ key, label, value, icon: Icon, iconClass, compact }) => (
            <div key={key} className={styles.statItem}>
              <span className={`${styles.statIcon} ${iconClass}`} aria-hidden>
                <Icon size={20} strokeWidth={2} />
              </span>
              <div className={styles.statText}>
                <p
                  className={`${styles.statValue} ${styles.tabular} ${compact ? styles.statValueCompact : ''}`}
                >
                  {value}
                </p>
                <p className={styles.statLabel}>{label}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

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
                {formatMoney(item.amountUsd, true)}
              </p>
            </article>
          ))}
        </div>
      </section>

      <CurrencySelector value={currency} onChange={setCurrency} />

      <RevenueReportCard />

      <section className={`${styles.card} ${styles.history}`} aria-labelledby="history-title">
        <h2 id="history-title" className={styles.cardTitle}>
          {t.dashboard.transactionHistory}
        </h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.dashboard.recipient}</th>
                <th>{isDevAuth ? t.dashboard.type : t.common.status}</th>
                <th>{t.dashboard.date}</th>
                <th className={styles.alignRight}>{t.dashboard.total}</th>
              </tr>
            </thead>
            <tbody>
              {isDevAuth ? (
                transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className={styles.recipient} title={tx.recipient}>
                      {tx.recipient}
                    </td>
                    <td className={styles.nowrapCell}>
                      <span className={`${styles.statusBadge} ${styles.statusCategory}`}>
                        {t.dashboard.categories[tx.category]}
                      </span>
                    </td>
                    <td className={`${styles.nowrapCell} ${styles.tabular}`}>
                      {dateFormat.format(new Date(tx.date))}
                    </td>
                    <td
                      className={`${styles.nowrapCell} ${styles.alignRight} ${styles.amount} ${styles.tabular}`}
                    >
                      {formatMoney(tx.totalUsd, false)}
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
                journalEntries.slice(0, 5).map((entry) => {
                  const label = formatJournalLabel(
                    entry.referenceNo,
                    locale === 'vi' ? entry.descriptionVi : entry.descriptionEn,
                  );
                  return (
                    <tr key={entry.id}>
                      <td className={styles.recipient} title={label}>
                        {label}
                      </td>
                      <td className={styles.nowrapCell}>
                        <span
                          className={`${styles.statusBadge} ${journalStatusClass[entry.status]}`}
                        >
                          {t.transactionsPage.statuses[entry.status]}
                        </span>
                      </td>
                      <td className={`${styles.nowrapCell} ${styles.tabular}`}>
                        {dateFormat.format(new Date(entry.date))}
                      </td>
                      <td
                        className={`${styles.nowrapCell} ${styles.alignRight} ${styles.amount} ${styles.tabular}`}
                      >
                        {formatMoney(entry.amount, false)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <DateRangeCalendar />

      {isDevAuth && (
        <div className={styles.bottomRow}>
          <DistributionChart />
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
