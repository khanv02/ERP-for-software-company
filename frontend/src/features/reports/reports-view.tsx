'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import type { UserRole } from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { useAccountsQuery } from '@/features/master-data/queries';
import { useInvoicesQuery } from '@/features/transactions/queries';
import { downloadCsv } from '@/lib/csv';
import { useCurrency } from '@/lib/currency-context';
import {
  computeAgingBuckets,
  toLocalIsoDate,
  type AgingBucket,
} from '@/lib/erp-analytics';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import { fetchReports } from './api';
import { ReportsCharts } from './reports-charts';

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
  const { role, isDevAuth } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const canSeeFinanceKpi = role === 'admin' || role === 'finance';
  const { data: accounts } = useAccountsQuery(canSeeFinanceKpi);
  const {
    data: invoices,
    hasMore: hasMoreInvoices,
    loadingMore: loadingMoreInvoices,
    loadMore: loadMoreInvoices,
  } = useInvoicesQuery(canSeeFinanceKpi);
  const [page, setPage] = useState(1);
  // SSR-safe post-mount current date (V11)
  const [todayIso, setTodayIso] = useState<string | null>(null);
  useEffect(() => {
    setTodayIso(toLocalIsoDate(new Date()));
  }, []);

  // shortcut: computes AR/AP aging from loaded client query rows (50/page); show Load More when hasMoreInvoices is true.
  const aging = useMemo(
    () => computeAgingBuckets(invoices, todayIso ?? ''),
    [invoices, todayIso],
  );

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
                  ? `Hóa đơn chưa thanh toán tính đến ${todayIso ?? '—'}`
                  : `Open invoices by days overdue (${todayIso ?? '—'})`}
              </p>
            </div>
            <div className={styles.toolbar}>
              {hasMoreInvoices && (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={loadingMoreInvoices}
                  onClick={() => void loadMoreInvoices()}
                >
                  {loadingMoreInvoices
                    ? locale === 'vi'
                      ? 'Đang tải...'
                      : 'Loading...'
                    : locale === 'vi'
                      ? 'Tải thêm hóa đơn'
                      : 'Load more invoices'}
                </button>
              )}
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
                      todayIso ?? '',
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
                      todayIso ?? '',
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

          {hasMoreInvoices && (
            <p className={styles.metaSubtext} style={{ margin: '0 0 12px' }}>
              {locale === 'vi'
                ? `Đang tính trên ${invoices.length} hóa đơn đã tải. Bấm "Tải thêm hóa đơn" để đủ dữ liệu.`
                : `Calculated from ${invoices.length} loaded invoices. Load more for full totals.`}
            </p>
          )}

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
