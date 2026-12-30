'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import {
  ACCOUNT_TYPES,
  createAccountSchema,
  createDepartmentSchema,
  type Account,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import { Pagination } from '@/components/ui/pagination';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { useServerSearch } from '@/lib/use-query-search';
import { fetchAccounts, fetchDepartments } from './api';
import { ACCOUNT_TYPE_LABELS } from './mock-data';
import {
  mapApiAccounts,
  mapApiDepartments,
  useAccountsQuery,
  useCreateAccountMutation,
  useCreateDepartmentMutation,
  useDepartmentsQuery,
} from './queries';

const PAGE_SIZE = 5;

export function MasterDataView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { isDevAuth, hasPermission } = useRole();
  const accountsQuery = useAccountsQuery();
  const departmentsQuery = useDepartmentsQuery();
  const createAccount = useCreateAccountMutation();
  const createDepartment = useCreateDepartmentMutation();
  const accounts = accountsQuery.data;
  const departments = departmentsQuery.data;
  const [tab, setTab] = useState<'accounts' | 'departments'>('accounts');
  const activeQuery = tab === 'accounts' ? accountsQuery : departmentsQuery;
  const { query, setQuery, serverData: searchedRows } = useServerSearch({
    queryKey: `master-data-${tab}`,
    enabled: !isDevAuth,
    onTabParam: (nextTab) => {
      if (nextTab === 'accounts' || nextTab === 'departments') {
        setTab(nextTab);
        setPage(1);
      }
    },
    fetcher: async (q) =>
      tab === 'accounts'
        ? mapApiAccounts((await fetchAccounts(undefined, 50, q)).data)
        : mapApiDepartments((await fetchDepartments(undefined, 50, q)).data),
  });
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<Account['type']>('expense');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canCreate =
    (tab === 'accounts' && hasPermission('master_data:accounts:write')) ||
    (tab === 'departments' && hasPermission('master_data:departments:write'));

  const rows = tab === 'accounts' ? accounts : departments;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    if (!isDevAuth && searchedRows) return searchedRows;
    return rows.filter((r) => {
      const displayName = locale === 'vi' ? r.nameVi : r.nameEn;
      return r.code.toLowerCase().includes(q) || displayName.toLowerCase().includes(q);
    });
  }, [isDevAuth, locale, query, rows, searchedRows]);

  const { items: paginated, page: currentPage, totalPages } = paginate(
    filtered,
    page,
    PAGE_SIZE,
  );

  const openModal = () => {
    setCode('');
    setName('');
    setAccountType('expense');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (tab === 'accounts') {
      const parsed = createAccountSchema.safeParse({
        code: code.trim(),
        name: name.trim(),
        type: accountType,
        systemCode: null,
        isActive: true,
        openingBalanceUsd: 0,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? 'Invalid account');
        return;
      }
      if (accounts.some((a) => a.code === parsed.data.code)) {
        setFormError(locale === 'vi' ? 'Mã tài khoản đã tồn tại' : 'Account code already exists');
        return;
      }
      setSubmitting(true);
      try {
        const ok = await createAccount({
          id: crypto.randomUUID(),
          code: parsed.data.code,
          nameEn: parsed.data.name,
          nameVi: parsed.data.name,
          type: parsed.data.type,
          systemCode: null,
          catEn: ACCOUNT_TYPE_LABELS[parsed.data.type].en,
          catVi: ACCOUNT_TYPE_LABELS[parsed.data.type].vi,
          balanceUsd: parsed.data.openingBalanceUsd,
          isActive: true,
        });
        if (!ok) {
          setFormError(
            locale === 'vi' ? 'Không thể lưu tài khoản.' : 'Failed to create account.',
          );
          return;
        }
      } finally {
        setSubmitting(false);
      }
    } else {
      const parsed = createDepartmentSchema.safeParse({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        managerId: null,
        isActive: true,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? 'Invalid department');
        return;
      }
      if (departments.some((d) => d.code.toUpperCase() === parsed.data.code)) {
        setFormError(locale === 'vi' ? 'Mã phòng ban đã tồn tại' : 'Department code already exists');
        return;
      }
      setSubmitting(true);
      try {
        const ok = await createDepartment({
          id: crypto.randomUUID(),
          code: parsed.data.code,
          nameEn: parsed.data.name,
          nameVi: parsed.data.name,
          catEn: 'Operations',
          catVi: 'Vận hành',
          balanceUsd: 0,
          isActive: true,
        });
        if (!ok) {
          setFormError(
            locale === 'vi' ? 'Không thể lưu phòng ban.' : 'Failed to create department.',
          );
          return;
        }
      } finally {
        setSubmitting(false);
      }
    }

    setPage(1);
    setModalOpen(false);
  };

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
            {canCreate && (
              <button type="button" className={styles.primaryBtn} onClick={openModal}>
                <Plus size={15} aria-hidden />
                {tab === 'accounts'
                  ? locale === 'vi'
                    ? 'Thêm tài khoản'
                    : 'New Account'
                  : locale === 'vi'
                    ? 'Thêm phòng ban'
                    : 'New Department'}
              </button>
            )}
          </div>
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
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                paginated.map((item) => (
                  <tr key={item.id}>
                    <td className={`${styles.strong} ${styles.tabular}`}>{item.code}</td>
                    <td>{locale === 'vi' ? item.nameVi : item.nameEn}</td>
                    <td>{locale === 'vi' ? item.catVi : item.catEn}</td>
                    <td className={`${styles.alignRight} ${styles.tabular}`}>
                      {formatMoney(item.balanceUsd, true)}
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

        {(totalPages > 1 || activeQuery.hasMore) && (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            onChange={setPage}
            hasMore={activeQuery.hasMore}
            loadingMore={activeQuery.loadingMore}
            onLoadMore={() => void activeQuery.loadMore()}
          />
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel={tab === 'accounts' ? 'New Account' : 'New Department'}
      >
        <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
          <h3 className={styles.modalTitle}>
            {tab === 'accounts'
              ? locale === 'vi'
                ? 'Tạo tài khoản kế toán'
                : 'Create Account'
              : locale === 'vi'
                ? 'Tạo phòng ban mới'
                : 'Create Department'}
          </h3>

          <div className={styles.formGrid}>
            <label className={styles.formField}>
              <span className={styles.formLabel}>{t.masterDataPage.code}</span>
              <input
                type="text"
                className={styles.formInput}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={tab === 'accounts' ? '5300' : 'DATA'}
                required
              />
            </label>

            <label className={styles.formField}>
              <span className={styles.formLabel}>{t.masterDataPage.name}</span>
              <input
                type="text"
                className={styles.formInput}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tab === 'accounts' ? 'AI API & Compute' : 'Data Platform'}
                required
              />
            </label>

            {tab === 'accounts' && (
              <>
                <label className={`${styles.formField} ${styles.formFieldFull}`}>
                  <span className={styles.formLabel}>{t.masterDataPage.category}</span>
                  <select
                    className={styles.formInput}
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as Account['type'])}
                  >
                    {ACCOUNT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {locale === 'vi'
                          ? ACCOUNT_TYPE_LABELS[type].vi
                          : ACCOUNT_TYPE_LABELS[type].en}
                      </option>
                    ))}
                  </select>
                </label>

                <p className={`${styles.metaSubtext} ${styles.formFieldFull}`} style={{ margin: 0 }}>
                  {locale === 'vi'
                    ? 'Tài khoản mới bắt đầu với số dư $0.00. Mọi số dư đầu kỳ được hạch toán qua Bút toán kép cân bằng (Nợ = Có).'
                    : 'New accounts open at $0.00. Record opening balances via balanced Journal Entries to keep the Trial Balance in sync.'}
                </p>
              </>
            )}
          </div>

          {formError && (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          )}

          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setModalOpen(false)}
            >
              {t.dashboard.cancel}
            </button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>
              {locale === 'vi' ? 'Lưu' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
