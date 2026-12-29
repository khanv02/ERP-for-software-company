'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import type { UserRole } from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { downloadCsv } from '@/lib/csv';
import { useCurrency } from '@/lib/currency-context';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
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
  { id: 1, nameEn: 'Profit & Loss Statement', nameVi: 'Báo cáo Kết quả kinh doanh (P&L)', period: 'Q4 2026', scopeEn: 'Company-wide', scopeVi: 'Toàn công ty', totalUsd: 47700, status: 'ready', roles: ['admin', 'finance'] },
  { id: 2, nameEn: 'Monthly Cash Flow', nameVi: 'Báo cáo Lưu chuyển tiền tệ', period: 'Dec 2026', scopeEn: 'Finance', scopeVi: 'Tài chính', totalUsd: 18450, status: 'ready', roles: ['admin', 'finance'] },
  { id: 3, nameEn: 'Project Margin & Utilization', nameVi: 'Biên lợi nhuận & Hiệu suất dự án', period: 'Dec 2026', scopeEn: 'Delivery', scopeVi: 'Dự án', totalUsd: 31200, status: 'ready', roles: ['admin', 'finance', 'pm'] },
  { id: 4, nameEn: 'Payroll & Overtime Summary', nameVi: 'Tổng hợp Bảng lương & OT', period: 'Dec 2026', scopeEn: 'People & HR', scopeVi: 'Nhân sự', totalUsd: 24800, status: 'draft', roles: ['admin', 'finance', 'hr'] },
  { id: 5, nameEn: 'Cloud & SaaS Infrastructure Cost', nameVi: 'Chi phí hạ tầng Cloud & SaaS', period: 'Dec 2026', scopeEn: 'Engineering', scopeVi: 'Kỹ thuật', totalUsd: 6420, status: 'ready', roles: ['admin', 'finance', 'pm'] },
  { id: 6, nameEn: 'Accounts Receivable Aging', nameVi: 'Tuổi nợ Phải thu khách hàng', period: 'Dec 2026', scopeEn: 'Finance', scopeVi: 'Tài chính', totalUsd: 21500, status: 'ready', roles: ['admin', 'finance'] },
  { id: 7, nameEn: 'Department Cost Allocation', nameVi: 'Phân bổ chi phí theo phòng ban', period: 'Q4 2026', scopeEn: 'Operations', scopeVi: 'Vận hành', totalUsd: 64300, status: 'draft', roles: ['admin', 'finance', 'hr'] },
];

const PAGE_SIZE = 5;

export function ReportsView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { role, isDevAuth } = useRole();
  const { accounts } = useErpStore();
  const [page, setPage] = useState(1);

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
    queryKey: ['reports', role],
    queryFn: () => fetchReports(),
    enabled: !isDevAuth,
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

  const canSeeFinanceKpi = role === 'admin' || role === 'finance';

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
