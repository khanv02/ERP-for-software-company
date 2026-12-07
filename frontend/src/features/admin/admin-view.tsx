'use client';

import { useMemo, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import type { UserRole } from '@erp/shared';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';

interface MockUser {
  id: number;
  name: string;
  email: string;
  department: string;
  role: UserRole;
  status: 'active' | 'invited';
}

// Mock directory; replace with HR/Admin API once backend auth & profiles are ready.
const MOCK_USERS: MockUser[] = [
  { id: 1, name: 'Andrew Nguyen', email: 'andrew@kapzet.tech', department: 'Executive', role: 'admin', status: 'active' },
  { id: 2, name: 'Linh Tran', email: 'linh.tran@kapzet.tech', department: 'People & HR', role: 'hr', status: 'active' },
  { id: 3, name: 'Minh Pham', email: 'minh.pham@kapzet.tech', department: 'Finance', role: 'finance', status: 'active' },
  { id: 4, name: 'Hoa Le', email: 'hoa.le@kapzet.tech', department: 'Delivery', role: 'pm', status: 'active' },
  { id: 5, name: 'Nam Vu', email: 'nam.vu@kapzet.tech', department: 'Engineering', role: 'employee', status: 'invited' },
];

const PAGE_SIZE = 5;

export function AdminView() {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MOCK_USERS;
    return MOCK_USERS.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q),
    );
  }, [query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-title">
        <div className={styles.header}>
          <div>
            <h2 id="admin-title" className={styles.title}>
              {t.adminPage.title}
            </h2>
            <p className={styles.subtitle}>{t.adminPage.subtitle}</p>
          </div>
          <div className={styles.toolbar}>
            <label className={styles.search}>
              <span className="sr-only">{t.common.searchPlaceholder}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t.common.searchPlaceholder}
              />
              <Search size={15} aria-hidden />
            </label>
            <button type="button" className={styles.primaryBtn}>
              <UserPlus size={15} aria-hidden />
              {t.adminPage.addUser}
            </button>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.adminPage.name}</th>
                <th>{t.adminPage.email}</th>
                <th>{t.adminPage.department}</th>
                <th>{t.adminPage.role}</th>
                <th>{t.adminPage.status}</th>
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
                paginated.map((user) => (
                  <tr key={user.id}>
                    <td className={styles.strong}>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{user.department}</td>
                    <td>
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {user.role.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`${styles.badge} ${user.status === 'active' ? styles.badgeGreen : styles.badgeAmber}`}
                      >
                        {user.status === 'active' ? t.adminPage.active : t.adminPage.invited}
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
