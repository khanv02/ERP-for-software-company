'use client';

import { Download, Printer } from 'lucide-react';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';

export interface PayslipRow {
  periodId: string;
  periodKey: string;
  startDate: string;
  endDate: string;
  lockedHours: number;
  lockedLeaves: number;
  hourlyRateUsd: number;
  grossUsd: number;
}

interface PayslipsPanelProps {
  rows: readonly PayslipRow[];
  onExportCsv: (row: PayslipRow) => void;
  onPrintPdf: (periodKey: string) => void;
}

export function PayslipsPanel({ rows, onExportCsv, onPrintPdf }: PayslipsPanelProps) {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>{t.hrPage.periodKey}</th>
          <th>{locale === 'vi' ? 'Thời gian' : 'Dates'}</th>
          <th className={styles.alignRight}>{locale === 'vi' ? 'Giờ chốt' : 'Hours'}</th>
          <th className={styles.alignRight}>{locale === 'vi' ? 'Ngày phép' : 'Leave'}</th>
          <th className={styles.alignRight}>
            {locale === 'vi' ? 'Đơn giá / giờ' : 'Hourly Rate'}
          </th>
          <th className={styles.alignRight}>{locale === 'vi' ? 'Tạm tính' : 'Est. Gross'}</th>
          <th className={styles.alignRight}>{t.common.actions}</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={7} className={styles.empty}>
              {locale === 'vi' ? 'Chưa có kỳ lương đã khóa.' : 'No locked payslips yet.'}
            </td>
          </tr>
        ) : (
          rows.map((row) => (
            <tr key={row.periodId}>
              <td className={`${styles.strong} ${styles.tabular}`}>{row.periodKey}</td>
              <td className={styles.tabular}>
                {row.startDate} → {row.endDate}
              </td>
              <td className={`${styles.alignRight} ${styles.tabular}`}>{row.lockedHours} h</td>
              <td className={`${styles.alignRight} ${styles.tabular}`}>
                {row.lockedLeaves} {t.myWorkspacePage.daysUnit}
              </td>
              <td className={`${styles.alignRight} ${styles.tabular}`}>
                {formatMoney(row.hourlyRateUsd, true)}/h
              </td>
              <td className={`${styles.alignRight} ${styles.strong} ${styles.tabular}`}>
                {formatMoney(row.grossUsd, true)}
              </td>
              <td className={styles.alignRight}>
                <div className={styles.actionGroup}>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                    onClick={() => onExportCsv(row)}
                    aria-label={`${locale === 'vi' ? 'Tải CSV phiếu lương' : 'Download CSV payslip'} ${row.periodKey}`}
                  >
                    <Download size={13} aria-hidden />
                    CSV
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                    onClick={() => onPrintPdf(row.periodKey)}
                    aria-label={`${locale === 'vi' ? 'In PDF phiếu lương' : 'Print PDF payslip'} ${row.periodKey}`}
                  >
                    <Printer size={13} aria-hidden />
                    PDF
                  </button>
                </div>
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
