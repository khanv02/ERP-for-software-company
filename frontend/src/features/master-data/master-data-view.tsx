'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { formatCurrencyAmount } from '@/features/dashboard/mock-data';
import { useLanguage } from '@/lib/i18n';

const ACCOUNTS = [
  { code: '1110', nameEn: 'Cash & Bank', nameVi: 'Tiền mặt & Ngân hàng', catEn: 'Asset', catVi: 'Tài sản', balanceUsd: 48200 },
  { code: '1200', nameEn: 'Accounts Receivable', nameVi: 'Phải thu khách hàng', catEn: 'Asset', catVi: 'Tài sản', balanceUsd: 21500 },
  { code: '2100', nameEn: 'Accounts Payable', nameVi: 'Phải trả nhà cung cấp', catEn: 'Liability', catVi: 'Nợ phải trả', balanceUsd: 8900 },
  { code: '4100', nameEn: 'Software Service Revenue', nameVi: 'Doanh thu dịch vụ phần mềm', catEn: 'Revenue', catVi: 'Doanh thu', balanceUsd: 112000 },
  { code: '5100', nameEn: 'Payroll & Cloud Expenses', nameVi: 'Chi phí lương & hạ tầng Cloud', catEn: 'Expense', catVi: 'Chi phí', balanceUsd: 64300 },
];

const DEPARTMENTS = [
  { code: 'ENG', nameEn: 'Software Engineering', nameVi: 'Kỹ thuật phần mềm', catEn: 'Delivery', catVi: 'Sản xuất', balanceUsd: 42000 },
  { code: 'PMO', nameEn: 'Project Management', nameVi: 'Quản lý dự án', catEn: 'Delivery', catVi: 'Sản xuất', balanceUsd: 14500 },
  { code: 'FIN', nameEn: 'Finance & Accounting', nameVi: 'Tài chính - Kế toán', catEn: 'Operations', catVi: 'Vận hành', balanceUsd: 9800 },
  { code: 'HRM', nameEn: 'Human Resources', nameVi: 'Nhân sự', catEn: 'Operations', catVi: 'Vận hành', balanceUsd: 8400 },
];

export function MasterDataView() {
  const { locale, t } = useLanguage();
  const [tab, setTab] = useState<'accounts' | 'departments'>('accounts');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const rows = tab === 'accounts' ? ACCOUNTS : DEPARTMENTS;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const name = locale === 'vi' ? r.nameVi : r.nameEn;
      return r.code.toLowerCase().includes(q) || name.toLowerCase().includes(q);
    });
  }, [locale, query, rows]);

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="master-title">
        <div className={styles.header}>
          <div>
            <h2 id="master-title" className={styles.title}>
              {t.masterDataPage.title}
            </h2>
            <p className={styles.subtitle}>{t.masterDataPage.subtitle}</p>
          </div>
          <label className={styles.search}>
            <span className="sr-only">{t.common.searchPlaceholder}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.searchPlaceholder}
            />
            <Search size={15} aria-hidden />
          </label>
        </div>

        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'accounts'}
            className={`${styles.tab} ${tab === 'accounts' ? styles.tabActive : ''}`}
            onClick={() => {
              setTab('accounts');
              setPage(1);
            }}
          >
            {t.masterDataPage.tabAccounts}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'departments'}
            className={`${styles.tab} ${tab === 'departments' ? styles.tabActive : ''}`}
            onClick={() => {
              setTab('departments');
              setPage(1);
            }}
          >
            {t.masterDataPage.tabDepartments}
          </button>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.masterDataPage.code}</th>
                <th>{t.masterDataPage.name}</th>
                <th>{t.masterDataPage.category}</th>
                <th className={styles.alignRight}>{t.masterDataPage.balance}</th>
                <th>{t.masterDataPage.status}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.code}>
                    <td className={`${styles.strong} ${styles.tabular}`}>{item.code}</td>
                    <td>{locale === 'vi' ? item.nameVi : item.nameEn}</td>
                    <td>{locale === 'vi' ? item.catVi : item.catEn}</td>
                    <td className={`${styles.alignRight} ${styles.tabular}`}>
                      {formatCurrencyAmount(item.balanceUsd, 'USD', true)}
                    </td>
                    <td>
                      <span className={`${styles.badge} ${styles.badgeGreen}`}>
                        {t.masterDataPage.active}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination page={page} totalPages={4} onChange={setPage} />
      </section>
    </div>
  );
}
