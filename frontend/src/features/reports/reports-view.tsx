'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import type { AgingBucket, AgingSideSummary, UserRole } from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { useProfilesQuery } from '@/features/admin/queries';
import { useAccountsQuery } from '@/features/master-data/queries';
import { computeDevProjectProfitability } from '@/features/projects/profitability-helpers';
import { useProjectsQuery, useTimesheetsQuery } from '@/features/projects/queries';
import { useInvoicesQuery } from '@/features/transactions/queries';
import { downloadCsv } from '@/lib/csv';
import { useCurrency } from '@/lib/currency-context';
import { useDevMockStore } from '@/lib/dev-mock-store';
import { computeAgingBuckets, toLocalIsoDate } from '@/lib/erp-analytics';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import { fetchAgingReport, fetchProjectProfitability, fetchReports } from './api';
import { ReportsCharts } from './reports-charts';

const EMPTY_AGING_BUCKET: AgingBucket = { count: 0, amountUsd: 0 };
const EMPTY_AGING_SIDE: AgingSideSummary = {
  current: EMPTY_AGING_BUCKET,
  d1_30: EMPTY_AGING_BUCKET,
  d31_60: EMPTY_AGING_BUCKET,
  d60_plus: EMPTY_AGING_BUCKET,
  total: EMPTY_AGING_BUCKET,
};

const REPORTS: Array<{
  id: number;
  nameEn: string;
  nameVi: string;
  period: string;
  scopeEn: string;
  scopeVi: string;
  totalUsd: number;
  status: 'ready' | 'draft';
  roles: readonly UserRole[];
}> = [
  { id: 1, nameEn: 'Profit & Loss (P&L)', nameVi: 'Kết quả kinh doanh (P&L)', period: 'Q4 2026', scopeEn: 'Company-wide', scopeVi: 'Toàn công ty', totalUsd: 47700, status: 'ready', roles: ['admin', 'finance'] },
  { id: 2, nameEn: 'Monthly Cash Flow', nameVi: 'Lưu chuyển tiền tệ', period: 'Dec 2026', scopeEn: 'Finance', scopeVi: 'Tài chính', totalUsd: 18450, status: 'ready', roles: ['admin', 'finance'] },
  { id: 3, nameEn: 'Project Margin & Utilization', nameVi: 'Biên lợi nhuận dự án', period: 'Dec 2026', scopeEn: 'Delivery', scopeVi: 'Dự án', totalUsd: 31200, status: 'ready', roles: ['admin', 'finance', 'pm'] },
  { id: 4, nameEn: 'Payroll & Overtime', nameVi: 'Bảng lương & OT', period: 'Dec 2026', scopeEn: 'HR', scopeVi: 'Nhân sự', totalUsd: 24800, status: 'draft', roles: ['admin', 'finance', 'hr'] },
  { id: 5, nameEn: 'Cloud & SaaS Costs', nameVi: 'Chi phí Cloud & SaaS', period: 'Dec 2026', scopeEn: 'Engineering', scopeVi: 'Kỹ thuật', totalUsd: 6420, status: 'ready', roles: ['admin', 'finance', 'pm'] },
  { id: 6, nameEn: 'AR Aging', nameVi: 'Tuổi nợ Phải thu (AR)', period: 'Dec 2026', scopeEn: 'Finance', scopeVi: 'Tài chính', totalUsd: 21500, status: 'ready', roles: ['admin', 'finance'] },
  { id: 7, nameEn: 'Department Cost Allocation', nameVi: 'Chi phí theo phòng ban', period: 'Q4 2026', scopeEn: 'Operations', scopeVi: 'Vận hành', totalUsd: 64300, status: 'draft', roles: ['admin', 'finance', 'hr'] },
];

const PAGE_SIZE = 5;

export function ReportsView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { role, profile, isDevAuth, hasPermission } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const canSeeFinanceKpi = hasPermission('reports:finance');
  const canSeeProfitability =
    hasPermission('reports:projects') || hasPermission('reports:finance');
  const canReadAllProjects =
    hasPermission('projects:read_all') || hasPermission('projects:manage_all');
  const { data: accounts } = useAccountsQuery(
    canSeeFinanceKpi && hasPermission('master_data:accounts:read'),
  );
  const { data: invoices } = useInvoicesQuery(isDevAuth && canSeeFinanceKpi);
  const { data: devProjects } = useProjectsQuery(isDevAuth && canSeeProfitability);
  const { data: devTimesheets } = useTimesheetsQuery(isDevAuth && canSeeProfitability);
  const { data: devProfiles } = useProfilesQuery(isDevAuth && canSeeProfitability);
  const { invoices: devStoreInvoices } = useDevMockStore();
  const [page, setPage] = useState(1);
  // SSR-safe post-mount current date (V11)
  const [todayIso, setTodayIso] = useState<string | null>(null);
  useEffect(() => {
    setTodayIso(toLocalIsoDate(new Date()));
  }, []);

  const { data: liveAging } = useQuery({
    queryKey: erpKeys.aging(role, authSessionKey),
    queryFn: fetchAgingReport,
    enabled: liveReady && canSeeFinanceKpi,
  });

  const aging = useMemo(() => {
    if (!isDevAuth) {
      return (
        liveAging?.data ?? {
          asOf: todayIso ?? '',
          ar: EMPTY_AGING_SIDE,
          ap: EMPTY_AGING_SIDE,
        }
      );
    }
    return {
      asOf: todayIso ?? '',
      ...computeAgingBuckets(invoices, todayIso ?? ''),
    };
  }, [invoices, isDevAuth, liveAging, todayIso]);
  const agingAsOf = aging.asOf || todayIso || '—';

  const financeKpi = useMemo(() => {
    const revenue = accounts
      .filter((a) => a.type === 'revenue')
      .reduce((sum, a) => sum + a.balanceUsd, 0);
    const operatingCost = accounts
      .filter((a) => a.type === 'expense')
      .reduce((sum, a) => sum + a.balanceUsd, 0);
    return { revenue, operatingCost, netProfit: revenue - operatingCost };
  }, [accounts]);

  const { data: liveReports } = useQuery({
    queryKey: erpKeys.reports(role, authSessionKey),
    queryFn: () => fetchReports(),
    enabled: liveReady,
  });

  const { data: liveProfitability } = useQuery({
    queryKey: erpKeys.profitability(role, authSessionKey),
    queryFn: fetchProjectProfitability,
    enabled: liveReady && canSeeProfitability,
  });

  const profitability = useMemo(() => {
    if (!canSeeProfitability) return null;
    if (!isDevAuth) return liveProfitability?.data ?? null;
    return computeDevProjectProfitability(
      devProjects,
      devTimesheets,
      devProfiles,
      devStoreInvoices,
      !canReadAllProjects ? profile.profileId : null,
    );
  }, [
    canReadAllProjects,
    canSeeProfitability,
    devProfiles,
    devProjects,
    devStoreInvoices,
    devTimesheets,
    isDevAuth,
    liveProfitability,
    profile.profileId,
  ]);

  const visibleReports = useMemo<
    Array<{
      id: number;
      nameEn: string;
      nameVi: string;
      period: string;
      scopeEn: string;
      scopeVi: string;
      totalUsd: number;
      unit: 'usd' | 'hours';
      status: 'ready' | 'draft';
    }>
  >(() => {
    if (!isDevAuth) {
      return (liveReports?.data ?? []).map((r, idx) => ({
        id: idx + 1,
        nameEn: r.label,
        nameVi: r.label,
        period: r.period,
        scopeEn: r.kind,
        scopeVi: r.kind,
        totalUsd: r.amountUsd,
        unit: r.unit ?? (r.kind === 'project_hours' ? 'hours' : 'usd'),
        status: 'ready' as const,
      }));
    }
    return REPORTS.filter((r) => r.roles.includes(role)).map((r) => ({
      ...r,
      unit: 'usd' as const,
    }));
  }, [isDevAuth, liveReports, role]);

  const { items: paginated, page: currentPage, totalPages } = paginate(
    visibleReports,
    page,
    PAGE_SIZE,
  );

  return (
    <div className={styles.page}>
      {canSeeFinanceKpi && (
        <div className={styles.kpiGrid}>
          <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
            <p className={styles.kpiLabel}>{t.reportsPage.revenue}</p>
            <p className={styles.kpiValue}>
              {formatMoney(financeKpi.revenue, true)}
            </p>
          </article>
          <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
            <p className={styles.kpiLabel}>{t.reportsPage.operatingCost}</p>
            <p className={styles.kpiValue}>
              {formatMoney(financeKpi.operatingCost, true)}
            </p>
          </article>
          <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
            <p className={styles.kpiLabel}>{t.reportsPage.netProfit}</p>
            <p className={styles.kpiValue}>
              {formatMoney(financeKpi.netProfit, true)}
            </p>
          </article>
        </div>
      )}

      <ReportsCharts rows={liveReports?.data ?? []} isLive={!isDevAuth} />

      {canSeeFinanceKpi && (
        <section className={styles.card} aria-labelledby="aging-title">
          <div className={styles.header}>
            <div>
              <h2 id="aging-title" className={styles.title}>
                {locale === 'vi' ? 'Tuổi nợ AR / AP' : 'AR / AP Aging'}
              </h2>
              <p className={styles.subtitle}>
                {locale === 'vi'
                  ? `Hóa đơn chưa thanh toán tính đến ${agingAsOf}`
                  : `Open invoices by days overdue (${agingAsOf})`}
              </p>
            </div>
            <div className={styles.toolbar}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() =>
                downloadCsv(
                  'ar-ap-aging.csv',
                  [
                    'Category',
                    'Current (USD)',
                    'Current Count',
                    '1-30 Days (USD)',
                    '1-30 Count',
                    '31-60 Days (USD)',
                    '31-60 Count',
                    '60+ Days Overdue (USD)',
                    '60+ Count',
                    'Total Open (USD)',
                    'Total Count',
                    'As Of',
                  ],
                  [
                    [
                      'Accounts Receivable (AR)',
                      aging.ar.current.amountUsd,
                      aging.ar.current.count,
                      aging.ar.d1_30.amountUsd,
                      aging.ar.d1_30.count,
                      aging.ar.d31_60.amountUsd,
                      aging.ar.d31_60.count,
                      aging.ar.d60_plus.amountUsd,
                      aging.ar.d60_plus.count,
                      aging.ar.total.amountUsd,
                      aging.ar.total.count,
                      aging.asOf || todayIso || '',
                    ],
                    [
                      'Accounts Payable (AP)',
                      aging.ap.current.amountUsd,
                      aging.ap.current.count,
                      aging.ap.d1_30.amountUsd,
                      aging.ap.d1_30.count,
                      aging.ap.d31_60.amountUsd,
                      aging.ap.d31_60.count,
                      aging.ap.d60_plus.amountUsd,
                      aging.ap.d60_plus.count,
                      aging.ap.total.amountUsd,
                      aging.ap.total.count,
                      aging.asOf || todayIso || '',
                    ],
                  ],
                )
              }
            >
              <Download size={15} aria-hidden />
              {locale === 'vi' ? 'Tải CSV' : 'Export CSV'}
            </button>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{locale === 'vi' ? 'Loại' : 'Category'}</th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Trong hạn' : 'Current'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? '1–30 ngày' : '1–30 Days'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? '31–60 ngày' : '31–60 Days'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? '>60 ngày' : '60+ Days'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Tổng mở' : 'Total Open'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    {
                      key: 'ar',
                      tag: 'AR',
                      badgeClass: styles.badgeBlue,
                      label: locale === 'vi' ? 'Phải thu' : 'Accounts Receivable',
                      summary: aging.ar,
                    },
                    {
                      key: 'ap',
                      tag: 'AP',
                      badgeClass: styles.badgeAmber,
                      label: locale === 'vi' ? 'Phải trả' : 'Accounts Payable',
                      summary: aging.ap,
                    },
                  ] as const
                ).map((row) => {
                  const renderBucketCell = (
                    bucket: AgingBucket,
                    emphasis?: 'warn' | 'danger' | 'total',
                  ) => {
                    const color =
                      emphasis === 'danger' && bucket.amountUsd > 0
                        ? 'var(--metric-red)'
                        : emphasis === 'warn' && bucket.amountUsd > 0
                          ? 'var(--btn-lock-bg)'
                          : undefined;
                    return (
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        <div
                          className={emphasis === 'total' ? styles.strong : undefined}
                          style={color ? { color, fontWeight: 600 } : undefined}
                        >
                          {formatMoney(bucket.amountUsd, true)}
                        </div>
                        <div className={styles.metaSubtext}>
                          {bucket.count}{' '}
                          {locale === 'vi'
                            ? 'HĐ'
                            : bucket.count === 1
                              ? 'invoice'
                              : 'invoices'}
                        </div>
                      </td>
                    );
                  };
                  return (
                    <tr key={row.key}>
                      <td className={styles.strong}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className={`${styles.badge} ${row.badgeClass}`}
                            style={{ padding: '2px 8px', fontSize: 11 }}
                          >
                            {row.tag}
                          </span>
                          <span>{row.label}</span>
                        </span>
                      </td>
                      {renderBucketCell(row.summary.current)}
                      {renderBucketCell(row.summary.d1_30)}
                      {renderBucketCell(row.summary.d31_60, 'warn')}
                      {renderBucketCell(row.summary.d60_plus, 'danger')}
                      {renderBucketCell(row.summary.total, 'total')}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {canSeeProfitability && profitability && profitability.rows.length > 0 && (
        <section className={styles.card} aria-labelledby="reports-profitability-title">
          <div className={styles.header}>
            <div>
              <h2 id="reports-profitability-title" className={styles.title}>
                {locale === 'vi'
                  ? 'Biên lợi nhuận dự án (PSA)'
                  : 'Project Profitability & Gross Margin'}
              </h2>
              <p className={styles.subtitle}>
                {locale === 'vi'
                  ? `Đã xuất HĐ ${formatMoney(profitability.totalBilledRevenueUsd, true)} · Chi phí nhân công ${formatMoney(profitability.totalLaborCostUsd, true)} · Lãi gộp ${formatMoney(profitability.totalGrossMarginUsd, true)}`
                  : `Billed ${formatMoney(profitability.totalBilledRevenueUsd, true)} · Labor ${formatMoney(profitability.totalLaborCostUsd, true)} · Gross Margin ${formatMoney(profitability.totalGrossMarginUsd, true)}`}
              </p>
            </div>
            <div className={styles.toolbar}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() =>
                  downloadCsv(
                    'project-profitability.csv',
                    [
                      'Code',
                      'Project',
                      'Client',
                      'Rate (USD/h)',
                      'Logged Hours',
                      'Billable Hours',
                      'Unbilled Hours',
                      'Unbilled Amount (USD)',
                      'Billed Revenue (USD)',
                      'Pending Revenue (USD)',
                      'Labor Cost (USD)',
                      'Gross Margin (USD)',
                      'Gross Margin (%)',
                    ],
                    profitability.rows.map((r) => [
                      r.code,
                      r.name,
                      r.clientName,
                      r.billingRateUsd,
                      r.loggedHours,
                      r.billableHours,
                      r.unbilledHours,
                      r.unbilledAmountUsd,
                      r.billedRevenueUsd,
                      r.pendingRevenueUsd,
                      r.laborCostUsd,
                      r.grossMarginUsd,
                      r.grossMarginPct ?? '',
                    ]),
                  )
                }
              >
                <Download size={15} aria-hidden />
                {locale === 'vi' ? 'Tải CSV' : 'Export CSV'}
              </button>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{locale === 'vi' ? 'Mã' : 'Code'}</th>
                  <th>{locale === 'vi' ? 'Dự án' : 'Project'}</th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Chưa xuất HĐ' : 'Unbilled'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Doanh thu' : 'Billed Rev.'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Chi phí' : 'Labor Cost'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Lãi gộp' : 'Gross Margin'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {profitability.rows.map((row) => {
                  const marginClass =
                    row.grossMarginPct === null
                      ? styles.badgeMuted
                      : row.grossMarginPct >= 30
                        ? styles.badgeGreen
                        : row.grossMarginPct >= 0
                          ? styles.badgeAmber
                          : styles.badgeRed;
                  return (
                    <tr key={row.projectId}>
                      <td className={`${styles.strong} ${styles.tabular}`}>{row.code}</td>
                      <td>
                        <div className={styles.strong}>{row.name}</div>
                        <div className={styles.metaSubtext} style={{ marginTop: 0 }}>
                          {row.clientName}
                        </div>
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {row.unbilledHours} h
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {formatMoney(row.billedRevenueUsd, true)}
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {formatMoney(row.laborCostUsd, true)}
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        <span className={styles.strong}>
                          {formatMoney(row.grossMarginUsd, true)}
                        </span>{' '}
                        <span
                          className={`${styles.badge} ${marginClass}`}
                          style={{ fontSize: 11, padding: '1px 8px' }}
                        >
                          {row.grossMarginPct === null ? '—' : `${row.grossMarginPct}%`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={styles.card} aria-labelledby="reports-title">
        <div className={styles.header}>
          <div>
            <h2 id="reports-title" className={styles.title}>
              {t.reportsPage.title}
            </h2>
            <p className={styles.subtitle}>{t.reportsPage.subtitle}</p>
          </div>
          <div className={styles.toolbar}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => window.print()}
            >
              <Printer size={15} aria-hidden />
              {locale === 'vi' ? 'In / PDF' : 'Print / PDF'}
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() =>
                downloadCsv(
                  'erp-reports.csv',
                  ['Report', 'Period', 'Scope', 'Amount (USD)', 'Status'],
                  visibleReports.map((r) => [
                    locale === 'vi' ? r.nameVi : r.nameEn,
                    r.period,
                    locale === 'vi' ? r.scopeVi : r.scopeEn,
                    r.totalUsd,
                    r.status,
                  ]),
                )
              }
            >
              <Download size={15} aria-hidden />
              {t.common.downloadCsv}
            </button>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.reportsPage.reportName}</th>
                <th>{t.reportsPage.period}</th>
                <th>{t.reportsPage.department}</th>
                <th className={styles.alignRight}>{t.reportsPage.total}</th>
                <th>{t.reportsPage.status}</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                paginated.map((r) => (
                  <tr key={r.id}>
                    <td className={styles.strong}>
                      {locale === 'vi' ? r.nameVi : r.nameEn}
                    </td>
                    <td className={styles.tabular}>{r.period}</td>
                    <td>{locale === 'vi' ? r.scopeVi : r.scopeEn}</td>
                    <td className={`${styles.alignRight} ${styles.tabular}`}>
                      {r.unit === 'hours'
                        ? `${r.totalUsd} h`
                        : formatMoney(r.totalUsd, true)}
                    </td>
                    <td>
                      <span
                        className={`${styles.badge} ${r.status === 'ready' ? styles.badgeGreen : styles.badgeMuted}`}
                      >
                        {r.status === 'ready' ? t.reportsPage.ready : t.reportsPage.draft}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} />
        )}
      </section>
    </div>
  );
}
