'use client';

import { Fragment, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  ArrowUpDown,
  Banknote,
  Check,
  Download,
  List,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings,
} from 'lucide-react';
import { Pagination } from '@/components/ui/pagination';
import { invoiceStatusTone } from '@/components/ui/status-badge';
import dataStyles from '@/components/ui/data-page.module.css';
import { useAccountsQuery } from '@/features/master-data/queries';
import { useCompanySettings } from '@/lib/company-settings';
import { downloadCsv } from '@/lib/csv';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { useServerSearch } from '@/lib/use-query-search';
import { fetchInvoices, fetchJournalEntries } from './api';
import { corporateCard } from './mock-data';
import {
  mapApiInvoices,
  mapApiJournalEntries,
  useApproveInvoiceMutation,
  useCreateInvoiceMutation,
  useCreateJournalEntryMutation,
  useInvoicesQuery,
  useJournalEntriesQuery,
  usePayInvoiceMutation,
  useReverseInvoiceMutation,
  type StoreInvoice,
} from './queries';
import { CreditNoteModal, InvoiceModal, JournalEntryModal } from './transaction-modals';
import styles from './transactions.module.css';

const PAGE_SIZE = 5;

gsap.registerPlugin(useGSAP);

type ModalKind = 'journal' | 'invoice' | null;

export function TransactionsView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { isDevAuth, hasPermission } = useRole();
  const { settings } = useCompanySettings();
  const { data: accounts } = useAccountsQuery();
  const {
    data: entries,
    hasMore: hasMoreJournalEntries,
    loadingMore: loadingMoreJournalEntries,
    loadMore: loadMoreJournalEntries,
  } = useJournalEntriesQuery();
  const {
    data: invoices,
    hasMore: hasMoreInvoices,
    loadingMore: loadingMoreInvoices,
    loadMore: loadMoreInvoices,
  } = useInvoicesQuery();
  const createJournalEntry = useCreateJournalEntryMutation();
  const createInvoice = useCreateInvoiceMutation();
  const approveInvoice = useApproveInvoiceMutation();
  const payInvoice = usePayInvoiceMutation();
  const reverseInvoice = useReverseInvoiceMutation();
  const paymentRef = useRef<HTMLElement>(null);
  const { query, setQuery, serverData: searchedData } = useServerSearch({
    queryKey: 'transactions',
    enabled: !isDevAuth,
    fetcher: async (q) => {
      const [journalsRes, invoicesRes] = await Promise.all([
        fetchJournalEntries(undefined, 50, q),
        fetchInvoices(undefined, 50, q),
      ]);
      return { journals: journalsRes.data, invoices: invoicesRes.data };
    },
  });
  const [expandedId, setExpandedId] = useState<string | number | null>(isDevAuth ? 1 : null);
  const [journalPage, setJournalPage] = useState(1);
  const [invoicePage, setInvoicePage] = useState(1);
  const [modal, setModal] = useState<ModalKind>(null);
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | number | null>(null);
  const [reversingInvoice, setReversingInvoice] = useState<StoreInvoice | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  const canManageInvoices = hasPermission('finance:invoices:approve');
  const canWriteInvoices = hasPermission('finance:invoices:write');
  const canWriteJournals = hasPermission('finance:journals:write');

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

  const accountLabelMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, { code: a.code, name: a.nameEn }])),
    [accounts],
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    if (!isDevAuth && searchedData) {
      return mapApiJournalEntries(searchedData.journals, accountLabelMap);
    }
    return entries.filter((entry) => {
      const desc = locale === 'vi' ? entry.descriptionVi : entry.descriptionEn;
      return (
        entry.referenceNo.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q) ||
        entry.status.toLowerCase().includes(q)
      );
    });
  }, [accountLabelMap, entries, isDevAuth, locale, query, searchedData]);

  const filteredInvoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return invoices;
    if (!isDevAuth && searchedData) {
      return mapApiInvoices(searchedData.invoices);
    }
    return invoices.filter(
      (inv) =>
        inv.recipient.toLowerCase().includes(q) ||
        (inv.direction ?? '').toLowerCase().includes(q) ||
        inv.status.toLowerCase().includes(q),
    );
  }, [invoices, isDevAuth, query, searchedData]);

  const {
    items: paginatedEntries,
    page: currentJournalPage,
    totalPages: journalTotalPages,
    offset: journalOffset,
  } = paginate(filteredEntries, journalPage, PAGE_SIZE);

  const {
    items: paginatedInvoices,
    page: currentInvoicePage,
    totalPages: invoiceTotalPages,
  } = paginate(filteredInvoices, invoicePage, PAGE_SIZE);

  const limitPercent = Math.min(
    100,
    Math.round((corporateCard.monthlyUsedUsd / corporateCard.monthlyLimitUsd) * 100),
  );

  useGSAP(
    () => {
      if (!isDevAuth || !paymentRef.current) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.corp-card', {
          scale: 0.96,
          opacity: 0,
          duration: 0.45,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
        gsap.from('.limit-bar-fill', {
          scaleX: 0,
          duration: 0.7,
          delay: 0.15,
          ease: 'power2.out',
          transformOrigin: 'left center',
          clearProps: 'transform',
        });
      });
    },
    { scope: paymentRef },
  );

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="journal-title">
        <div className={styles.journalHeader}>
          <h2 id="journal-title" className={styles.cardTitle}>
            {t.transactionsPage.generalJournal}
          </h2>

          <div className={styles.toolbar}>
            {canWriteJournals && (
              <button
                type="button"
                className={styles.cyanBtn}
                onClick={() => setModal('journal')}
              >
                <Plus size={15} aria-hidden />
                <span>{locale === 'vi' ? 'Bút toán mới' : 'New Entry'}</span>
              </button>
            )}
            <button
              type="button"
              className={styles.cyanIconBtn}
              aria-label={t.transactionsPage.settings}
              disabled
              title={t.common.comingSoon}
            >
              <Settings size={16} aria-hidden />
            </button>
            <button
              type="button"
              className={styles.cyanBtn}
              onClick={() =>
                downloadCsv(
                  'general-journal.csv',
                  ['Reference No.', 'Date', 'Description', 'Amount (USD)', 'Status'],
                  filteredEntries.map((entry) => [
                    entry.referenceNo,
                    entry.date,
                    locale === 'vi' ? entry.descriptionVi : entry.descriptionEn,
                    entry.amount,
                    entry.status,
                  ]),
                )
              }
            >
              <span>{t.common.downloadCsv}</span>
              <Download size={15} aria-hidden />
            </button>
            <button
              type="button"
              className={styles.cyanBtn}
              onClick={() => window.print()}
            >
              <span>{locale === 'vi' ? 'In / PDF' : 'Print / PDF'}</span>
              <Printer size={15} aria-hidden />
            </button>
            <label className={styles.search}>
              <span className="sr-only">{t.common.searchPlaceholder}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setJournalPage(1);
                  setInvoicePage(1);
                }}
                placeholder={t.common.searchPlaceholder}
              />
              <Search size={15} aria-hidden />
            </label>
          </div>
        </div>

        <p className={styles.subTitle}>{t.transactionsPage.searchResults}</p>

        <div className={styles.tableWrap}>
          <table className={styles.journalTable}>
            <thead>
              <tr>
                <th className={styles.colNo}>{t.transactionsPage.no}</th>
                <th>
                  <span className={styles.thInner}>
                    {t.transactionsPage.date}
                    <ArrowUpDown size={12} aria-hidden />
                  </span>
                </th>
                <th>
                  <span className={styles.thInner}>
                    {t.transactionsPage.referenceNo}
                    <ArrowUpDown size={12} aria-hidden />
                  </span>
                </th>
                <th>
                  <span className={styles.thInner}>
                    {t.transactionsPage.description}
                    <ArrowUpDown size={12} aria-hidden />
                  </span>
                </th>
                <th className={styles.alignRight}>
                  <span className={`${styles.thInner} ${styles.thRight}`}>
                    {t.transactionsPage.amount}
                    <ArrowUpDown size={12} aria-hidden />
                  </span>
                </th>
                <th>
                  <span className={styles.thInner}>
                    {t.transactionsPage.status}
                    <ArrowUpDown size={12} aria-hidden />
                  </span>
                </th>
                <th className={styles.colActions}>
                  <span className="sr-only">{t.common.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className={styles.empty}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                paginatedEntries.map((entry, idx) => {
                  const rowNum = journalOffset + idx + 1;
                  const isOpen = expandedId === entry.id;
                  const desc = locale === 'vi' ? entry.descriptionVi : entry.descriptionEn;
                  return (
                    <Fragment key={entry.id}>
                      <tr
                        className={styles.entryRow}
                        style={{ cursor: 'pointer' }}
                        tabIndex={0}
                        aria-expanded={isOpen}
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedId(isOpen ? null : entry.id);
                          }
                        }}
                      >
                        <td className={styles.tabular}>{rowNum}.</td>
                        <td className={styles.tabular}>
                          {dateFormat.format(new Date(entry.date))}
                        </td>
                        <td className={styles.refCode}>
                          {entry.referenceNo}
                          {entry.sourceType && (
                            <span
                              className={`${dataStyles.badge} ${
                                entry.sourceType === 'payment'
                                  ? dataStyles.badgeGreen
                                  : entry.sourceType === 'credit_note'
                                    ? dataStyles.badgeRed
                                    : dataStyles.badgeIndigo
                              }`}
                              style={{ marginLeft: 8, fontSize: 10.5, padding: '1px 7px' }}
                            >
                              {t.transactionsPage.sourceTypes[entry.sourceType]}
                            </span>
                          )}
                        </td>
                        <td>{desc}</td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {formatMoney(entry.amount, false)}
                        </td>
                        <td>
                          <span className={`${styles.badge} ${styles[`badge_${entry.status}`]}`}>
                            {t.transactionsPage.statuses[entry.status]}
                          </span>
                        </td>
                        <td className={styles.rowActions} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={`${styles.rowActionBtn} ${isOpen ? styles.rowActionBtnActive : ''}`}
                            onClick={() => setExpandedId(isOpen ? null : entry.id)}
                            aria-label={t.transactionsPage.expandDetails}
                            aria-expanded={isOpen}
                          >
                            <List size={16} aria-hidden />
                          </button>
                          <button
                            type="button"
                            className={styles.rowActionBtn}
                            aria-label={t.transactionsPage.editEntry}
                            disabled
                            title={t.common.comingSoon}
                          >
                            <Pencil size={15} aria-hidden />
                          </button>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className={styles.detailRow}>
                          <td colSpan={7}>
                            <div className={styles.detailBox}>
                              <table className={styles.detailTable}>
                                <thead>
                                  <tr>
                                    <th>{t.transactionsPage.accountName}</th>
                                    <th className={styles.alignRight}>
                                      {t.transactionsPage.debit}
                                    </th>
                                    <th className={styles.alignRight}>
                                      {t.transactionsPage.credit}
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {entry.lines.map((line, lineIdx) => (
                                    <tr key={`${line.accountId ?? line.accountEn}-${lineIdx}`}>
                                      <td>
                                        {locale === 'vi' ? line.accountVi : line.accountEn}
                                      </td>
                                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                                        {formatMoney(line.debit, false)}
                                      </td>
                                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                                        {formatMoney(line.credit, false)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {(journalTotalPages > 1 || hasMoreJournalEntries) && (
          <Pagination
            page={currentJournalPage}
            totalPages={journalTotalPages}
            onChange={setJournalPage}
            hasMore={hasMoreJournalEntries}
            loadingMore={loadingMoreJournalEntries}
            onLoadMore={() => void loadMoreJournalEntries()}
          />
        )}
      </section>

      <div
        className={styles.bottomGrid}
        style={!isDevAuth ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}
      >
        <section className={styles.card} aria-labelledby="invoice-title">
          <div className={styles.journalHeader}>
            <h2 id="invoice-title" className={styles.cardTitle}>
              {t.transactionsPage.invoice}
            </h2>
            {canWriteInvoices && (
              <button
                type="button"
                className={styles.cyanBtn}
                onClick={() => setModal('invoice')}
              >
                <Plus size={14} aria-hidden />
                <span>{locale === 'vi' ? 'Tạo hóa đơn' : 'New Invoice'}</span>
              </button>
            )}
          </div>
          {invoiceError && (
            <p className={dataStyles.formError} role="alert" style={{ marginBottom: 10 }}>
              {invoiceError}
            </p>
          )}
          <div className={styles.tableWrap}>
            <table className={styles.invoiceTable}>
              <thead>
                <tr>
                  <th>{t.dashboard.recipient}</th>
                  <th>{t.dashboard.type}</th>
                  <th>{t.dashboard.date}</th>
                  <th className={styles.alignRight}>{t.dashboard.total}</th>
                  <th>{t.common.status}</th>
                  <th className={styles.alignRight}>{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedInvoices.map((inv) => {
                  const isBusy = busyInvoiceId === inv.id;
                  return (
                    <tr key={inv.id}>
                      <td className={styles.recipient}>{inv.recipient}</td>
                      <td>
                        {inv.direction
                          ? inv.direction === 'ar'
                            ? locale === 'vi'
                              ? 'AR · Phải thu'
                              : 'AR · Receivable'
                            : locale === 'vi'
                              ? 'AP · Phải trả'
                              : 'AP · Payable'
                          : t.dashboard.categories[inv.category]}
                      </td>
                      <td className={styles.tabular}>
                        {dateFormat.format(new Date(inv.date))}
                      </td>
                      <td className={`${styles.alignRight} ${styles.amount} ${styles.tabular}`}>
                        {formatMoney(inv.totalUsd, false)}
                      </td>
                      <td>
                        <span
                          className={`${dataStyles.badge} ${invoiceStatusTone[inv.status]}`}
                          title={inv.reversalReason ?? undefined}
                        >
                          {t.transactionsPage.invoiceStatuses[inv.status]}
                        </span>
                        {inv.status === 'paid' && inv.paidAt && (
                          <div className={`${dataStyles.metaSubtext} ${styles.tabular}`}>
                            {t.transactionsPage.paidOn}: {dateFormat.format(new Date(inv.paidAt))}
                          </div>
                        )}
                        {inv.status === 'reversed' && inv.reversalReason && (
                          <div className={dataStyles.reasonNote} title={inv.reversalReason}>
                            {t.transactionsPage.reversedReason}: {inv.reversalReason}
                          </div>
                        )}
                      </td>
                      <td className={styles.alignRight}>
                        {inv.status === 'submitted' && canManageInvoices ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            className={`${dataStyles.actionBtn} ${dataStyles.approveBtn}`}
                            onClick={async () => {
                              setInvoiceError(null);
                              setBusyInvoiceId(inv.id);
                              try {
                                const res = await approveInvoice(inv.id);
                                if (!res.ok && res.message) {
                                  setInvoiceError(res.message);
                                }
                              } finally {
                                setBusyInvoiceId(null);
                              }
                            }}
                          >
                            <Check size={13} aria-hidden />{' '}
                            {locale === 'vi' ? 'Duyệt' : 'Approve'}
                          </button>
                        ) : inv.status === 'approved' && canManageInvoices ? (
                          <div className={dataStyles.actionGroup}>
                            <button
                              type="button"
                              disabled={isBusy}
                              className={`${dataStyles.actionBtn} ${dataStyles.approveBtn}`}
                              onClick={async () => {
                                setInvoiceError(null);
                                setBusyInvoiceId(inv.id);
                                try {
                                  const res = await payInvoice(inv.id);
                                  if (!res.ok && res.message) {
                                    setInvoiceError(res.message);
                                  }
                                } finally {
                                  setBusyInvoiceId(null);
                                }
                              }}
                            >
                              <Banknote size={13} aria-hidden />{' '}
                              {t.transactionsPage.markPaid}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              className={`${dataStyles.actionBtn} ${dataStyles.rejectBtn}`}
                              onClick={() => {
                                setInvoiceError(null);
                                setReversingInvoice(inv);
                              }}
                            >
                              <RotateCcw size={13} aria-hidden />{' '}
                              {t.transactionsPage.creditNote}
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(invoiceTotalPages > 1 || hasMoreInvoices) && (
            <Pagination
              page={currentInvoicePage}
              totalPages={invoiceTotalPages}
              onChange={setInvoicePage}
              hasMore={hasMoreInvoices}
              loadingMore={loadingMoreInvoices}
              onLoadMore={() => void loadMoreInvoices()}
            />
          )}
        </section>

        {isDevAuth && (
          <section ref={paymentRef} className={styles.card} aria-labelledby="payments-title">
            <h2 id="payments-title" className={styles.cardTitle}>
              {t.transactionsPage.paymentsExpenses}
            </h2>

            <div className={styles.paymentBody}>
              <div className={`corp-card ${styles.virtualCard}`}>
                <div className={styles.cardTop}>
                  <span className={styles.cardBrand}>{settings.cardBrand}</span>
                  <span className={styles.cardTier}>{t.transactionsPage.premiumAccount}</span>
                </div>
                <p className={`${styles.cardNumber} ${styles.tabular}`}>
                  {corporateCard.maskedNumber}
                </p>
                <div className={styles.cardBottom}>
                  <div>
                    <span className={styles.cardMetaLabel}>{t.transactionsPage.cardHolder}</span>
                    <p className={styles.cardMetaValue}>{corporateCard.holder}</p>
                  </div>
                  <div>
                    <span className={styles.cardMetaLabel}>{t.transactionsPage.expireDate}</span>
                    <p className={`${styles.cardMetaValue} ${styles.tabular}`}>
                      {corporateCard.expiry}
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.metrics}>
                <div className={styles.metric}>
                  <p className={`${styles.metricValue} ${styles.metricBlue} ${styles.tabular}`}>
                    {formatMoney(corporateCard.balanceUsd, true)}
                  </p>
                  <p className={styles.metricLabel}>{t.transactionsPage.currentBalance}</p>
                </div>

                <div className={styles.metric}>
                  <p className={`${styles.metricValue} ${styles.metricGreen} ${styles.tabular}`}>
                    {formatMoney(corporateCard.incomeUsd, true)}
                  </p>
                  <p className={styles.metricLabel}>{t.transactionsPage.income}</p>
                </div>

                <div className={styles.metric}>
                  <p className={`${styles.metricValue} ${styles.metricRed} ${styles.tabular}`}>
                    {formatMoney(corporateCard.expensesUsd, true)}
                  </p>
                  <p className={styles.metricLabel}>{t.transactionsPage.outcome}</p>
                </div>

                <label
                  className={styles.toggleRow}
                  title={t.common.comingSoon}
                  style={{ opacity: 0.55, cursor: 'not-allowed' }}
                >
                  <input
                    type="checkbox"
                    checked={false}
                    disabled
                    className={styles.toggleInput}
                  />
                  <span className={styles.toggleTrack} aria-hidden />
                  <span className={styles.toggleLabel}>
                    {t.transactionsPage.deactivateCard} ({t.common.comingSoon})
                  </span>
                </label>
              </div>
            </div>

            <div className={styles.limitWrap}>
              <div className={styles.limitTrack}>
                <div
                  className={`limit-bar-fill ${styles.limitFill}`}
                  style={{ width: `${limitPercent}%` }}
                />
              </div>
              <div className={styles.limitMeta}>
                <span>{t.transactionsPage.monthlyLimit}</span>
                <span className={styles.tabular}>
                  {formatMoney(corporateCard.monthlyUsedUsd, true)} /{' '}
                  {formatMoney(corporateCard.monthlyLimitUsd, true)}
                </span>
              </div>
            </div>
          </section>
        )}
      </div>

      {modal === 'journal' && (
        <JournalEntryModal
          accounts={accounts}
          onClose={() => setModal(null)}
          onCreated={async (input) => {
            const res = await createJournalEntry(input);
            if (res.ok) {
              setExpandedId(res.data);
              setJournalPage(1);
            }
            return res;
          }}
        />
      )}

      {modal === 'invoice' && (
        <InvoiceModal
          accounts={accounts}
          onClose={() => setModal(null)}
          onCreated={async (input) => {
            const res = await createInvoice(input);
            if (res.ok) {
              setInvoicePage(1);
            }
            return res;
          }}
        />
      )}

      {reversingInvoice && (
        <CreditNoteModal
          invoiceLabel={reversingInvoice.recipient}
          amountFormatted={formatMoney(reversingInvoice.totalUsd, false)}
          onClose={() => setReversingInvoice(null)}
          onConfirm={(reason) => reverseInvoice(reversingInvoice.id, reason)}
        />
      )}
    </div>
  );
}
