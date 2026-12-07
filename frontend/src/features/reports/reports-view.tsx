'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { KpiGrid } from '@/components/ui/kpi-grid';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { formatCurrencyAmount } from '@/features/dashboard/mock-data';
import { downloadCsv } from '@/lib/csv';
import { useLanguage } from '@/lib/i18n';
import { ReportsCharts } from './reports-charts';

const REPORTS = [
  { id: 1, nameEn: 'Profit & Loss Statement', nameVi: 'Báo cáo Kết quả kinh doanh (P&L)', period: 'Q4 2026', scopeEn: 'Company-wide', scopeVi: 'Toàn công ty', totalUsd: 47700, status: 'ready' as const },
  { id: 2, nameEn: 'Monthly Cash Flow', nameVi: 'Báo cáo Lưu chuyển tiền tệ', period: 'Dec 2026', scopeEn: 'Finance', scopeVi: 'Tài chính', totalUsd: 18450, status: 'ready' as const },
  { id: 3, nameEn: 'Project Margin & Utilization', nameVi: 'Biên lợi nhuận & Hiệu suất dự án', period: 'Dec 2026', scopeEn: 'Delivery', scopeVi: 'Dự án', totalUsd: 31200, status: 'ready' as const },
  { id: 4, nameEn: 'Payroll & Overtime Summary', nameVi: 'Tổng hợp Bảng lương & OT', period: 'Dec 2026', scopeEn: 'People & HR', scopeVi: 'Nhân sự', totalUsd: 24800, status: 'draft' as const },
  { id: 5, nameEn: 'Cloud & SaaS Infrastructure Cost', nameVi: 'Chi phí hạ tầng Cloud & SaaS', period: 'Dec 2026', scopeEn: 'Engineering', scopeVi: 'Kỹ thuật', totalUsd: 6420, status: 'ready' as const },
  { id: 6, nameEn: 'Accounts Receivable Aging', nameVi: 'Tuổi nợ Phải thu khách hàng', period: 'Dec 2026', scopeEn: 'Finance', scopeVi: 'Tài chính', totalUsd: 21500, status: 'ready' as const },
  { id: 7, nameEn: 'Department Cost Allocation', nameVi: 'Phân bổ chi phí theo phòng ban', period: 'Q4 2026', scopeEn: 'Operations', scopeVi: 'Vận hành', totalUsd: 64300, status: 'draft' as const },
];

const PAGE_SIZE = 5;

export function ReportsView() {
  const { locale, t } = useLanguage();
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(REPORTS.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = REPORTS.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  return (
    <div className={styles.page}>
      <KpiGrid>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.reportsPage.revenue}</p>
          <p className={styles.kpiValue}>{formatCurrencyAmount(112000, 'USD', true)}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.reportsPage.operatingCost}</p>
          <p className={styles.kpiValue}>{formatCurrencyAmount(64300, 'USD', true)}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
          <p className={styles.kpiLabel}>{t.reportsPage.netProfit}</p>
          <p className={styles.kpiValue}>{formatCurrencyAmount(47700, 'USD', true)}</p>
        </article>
      </KpiGrid>

      <ReportsCharts />

      <section className={styles.card} aria-labelledby="reports-title">
        <div className={styles.header}>
          <div>
            <h2 id="reports-title" className={styles.title}>
              {t.reportsPage.title}
            </h2>
            <p className={styles.subtitle}>{t.reportsPage.subtitle}</p>
          </div>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() =>
              downloadCsv(
                'erp-reports.csv',
                ['Report', 'Period', 'Scope', 'Amount (USD)', 'Status'],
                REPORTS.map((r) => [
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
              {paginated.map((r) => (
                <tr key={r.id}>
                  <td className={styles.strong}>
                    {locale === 'vi' ? r.nameVi : r.nameEn}
                  </td>
                  <td className={styles.tabular}>{r.period}</td>
                  <td>{locale === 'vi' ? r.scopeVi : r.scopeEn}</td>
                  <td className={`${styles.alignRight} ${styles.tabular}`}>
                    {formatCurrencyAmount(r.totalUsd, 'USD', true)}
                  </td>
                  <td>
                    <span
                      className={`${styles.badge} ${r.status === 'ready' ? styles.badgeGreen : styles.badgeMuted}`}
                    >
                      {r.status === 'ready' ? t.reportsPage.ready : t.reportsPage.draft}
                    </span>
                  </td>
                </tr>
              ))}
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
