'use client';

import type { ReactNode } from 'react';
import type { ProjectProfitabilityReport } from '@erp/shared';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';

interface ProjectProfitabilityCardProps {
  report: ProjectProfitabilityReport;
  titleId: string;
  title: ReactNode;
  subtitle: string;
  headerRight?: ReactNode;
}

export function ProjectProfitabilityCard({
  report,
  titleId,
  title,
  subtitle,
  headerRight,
}: ProjectProfitabilityCardProps) {
  const { locale } = useLanguage();
  const { formatMoney } = useCurrency();

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.header}>
        <div>
          <h2
            id={titleId}
            className={styles.title}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            {title}
          </h2>
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
        {headerRight && <div className={styles.toolbar}>{headerRight}</div>}
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{locale === 'vi' ? 'Mã' : 'Code'}</th>
              <th>{locale === 'vi' ? 'Dự án' : 'Project'}</th>
              <th className={styles.alignRight}>
                {locale === 'vi' ? 'Giờ chưa xuất HĐ' : 'Unbilled Hrs'}
              </th>
              <th className={styles.alignRight}>
                {locale === 'vi' ? 'Doanh thu đã duyệt' : 'Billed Rev.'}
              </th>
              <th className={styles.alignRight}>
                {locale === 'vi' ? 'Chi phí nhân công' : 'Labor Cost'}
              </th>
              <th className={styles.alignRight}>
                {locale === 'vi' ? 'Lãi gộp' : 'Gross Margin'}
              </th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => {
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
                      {row.pendingRevenueUsd > 0
                        ? ` · +${formatMoney(row.pendingRevenueUsd, true)} ${locale === 'vi' ? 'chờ duyệt' : 'pending'}`
                        : ''}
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
  );
}
