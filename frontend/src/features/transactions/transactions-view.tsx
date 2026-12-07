'use client';

import { Fragment, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  ArrowUpDown,
  Download,
  List,
  Pencil,
  Search,
  Settings,
  Upload,
} from 'lucide-react';
import { Pagination } from '@/components/ui/pagination';
import { formatCurrencyAmount } from '@/features/dashboard/mock-data';
import { downloadCsv } from '@/lib/csv';
import { useLanguage } from '@/lib/i18n';
import { corporateCard, invoiceList, journalEntries } from './mock-data';
import styles from './transactions.module.css';

const PAGE_SIZE = 5;

gsap.registerPlugin(useGSAP);

export function TransactionsView() {
  const { locale, t } = useLanguage();
  const paymentRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(1);
  const [journalPage, setJournalPage] = useState(1);
  const [invoicePage, setInvoicePage] = useState(1);
  const [cardDisabled, setCardDisabled] = useState(false);

  const dateFormat = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return journalEntries;
    return journalEntries.filter((entry) => {
      const desc = locale === 'vi' ? entry.descriptionVi : entry.descriptionEn;
      return (
        entry.referenceNo.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q) ||
        entry.status.toLowerCase().includes(q)
      );
    });
  }, [locale, query]);

  const journalTotalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const currentJournalPage = Math.min(journalPage, journalTotalPages);
  const paginatedEntries = filteredEntries.slice(
    (currentJournalPage - 1) * PAGE_SIZE,
    currentJournalPage * PAGE_SIZE,
  );

  const invoiceTotalPages = Math.max(1, Math.ceil(invoiceList.length / PAGE_SIZE));
  const currentInvoicePage = Math.min(invoicePage, invoiceTotalPages);
  const paginatedInvoices = invoiceList.slice(
    (currentInvoicePage - 1) * PAGE_SIZE,
    currentInvoicePage * PAGE_SIZE,
  );

  const limitPercent = Math.min(
    100,
    Math.round((corporateCard.monthlyUsedUsd / corporateCard.monthlyLimitUsd) * 100),
  );

  useGSAP(
    () => {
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
            <button
              type="button"
              className={styles.cyanIconBtn}
              aria-label={t.transactionsPage.settings}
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
            <button type="button" className={styles.cyanBtn}>
              <span>{t.common.export}</span>
              <Upload size={15} aria-hidden />
            </button>
            <label className={styles.search}>
              <span className="sr-only">{t.common.searchPlaceholder}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setJournalPage(1);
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
                  const rowNum = (currentJournalPage - 1) * PAGE_SIZE + idx + 1;
                  const isOpen = expandedId === entry.id;
                  const desc =
                    locale === 'vi' ? entry.descriptionVi : entry.descriptionEn;
                  return (
                    <Fragment key={entry.id}>
                      <tr className={styles.entryRow}>
                        <td className={styles.tabular}>{rowNum}.</td>
                        <td className={styles.tabular}>
                          {dateFormat.format(new Date(entry.date))}
                        </td>
                        <td className={styles.refCode}>{entry.referenceNo}</td>
                        <td>{desc}</td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {formatCurrencyAmount(entry.amount, 'USD')}
                        </td>
                        <td>
                          <span
                            className={`${styles.badge} ${styles[`badge_${entry.status}`]}`}
                          >
                            {t.transactionsPage.statuses[entry.status]}
                          </span>
                        </td>
                        <td className={styles.rowActions}>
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
                                  {entry.lines.map((line) => (
                                    <tr key={line.accountEn}>
                                      <td>
                                        {locale === 'vi'
                                          ? line.accountVi
                                          : line.accountEn}
                                      </td>
                                      <td
                                        className={`${styles.alignRight} ${styles.tabular}`}
                                      >
                                        {formatCurrencyAmount(line.debit, 'USD')}
                                      </td>
                                      <td
                                        className={`${styles.alignRight} ${styles.tabular}`}
                                      >
                                        {formatCurrencyAmount(line.credit, 'USD')}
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

        {journalTotalPages > 1 && (
          <Pagination
            page={currentJournalPage}
            totalPages={journalTotalPages}
            onChange={setJournalPage}
          />
        )}
      </section>

      <div className={styles.bottomGrid}>
        <section className={styles.card} aria-labelledby="invoice-title">
          <h2 id="invoice-title" className={styles.cardTitle}>
            {t.transactionsPage.invoice}
          </h2>
          <table className={styles.invoiceTable}>
            <thead>
              <tr>
                <th>{t.dashboard.recipient}</th>
                <th>{t.dashboard.type}</th>
                <th>{t.dashboard.date}</th>
                <th className={styles.alignRight}>{t.dashboard.total}</th>
              </tr>
            </thead>
            <tbody>
              {paginatedInvoices.map((inv) => (
                <tr key={inv.id}>
                  <td className={styles.recipient}>{inv.recipient}</td>
                  <td>{t.dashboard.categories[inv.category]}</td>
                  <td className={styles.tabular}>
                    {dateFormat.format(new Date(inv.date))}
                  </td>
                  <td
                    className={`${styles.alignRight} ${styles.amount} ${styles.tabular}`}
                  >
                    {formatCurrencyAmount(inv.totalUsd, 'USD')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {invoiceTotalPages > 1 && (
            <Pagination
              page={currentInvoicePage}
              totalPages={invoiceTotalPages}
              onChange={setInvoicePage}
            />
          )}
        </section>

        <section ref={paymentRef} className={styles.card} aria-labelledby="payments-title">
          <h2 id="payments-title" className={styles.cardTitle}>
            {t.transactionsPage.paymentsExpenses}
          </h2>

          <div className={styles.paymentBody}>
            <div
              className={`corp-card ${styles.virtualCard} ${cardDisabled ? styles.virtualCardDisabled : ''}`}
            >
              <div className={styles.cardTop}>
                <span className={styles.cardBrand}>{corporateCard.brand}</span>
                <span className={styles.cardTier}>
                  {t.transactionsPage.premiumAccount}
                </span>
              </div>
              <p className={`${styles.cardNumber} ${styles.tabular}`}>
                {corporateCard.maskedNumber}
              </p>
              <div className={styles.cardBottom}>
                <div>
                  <span className={styles.cardMetaLabel}>
                    {t.transactionsPage.cardHolder}
                  </span>
                  <p className={styles.cardMetaValue}>{corporateCard.holder}</p>
                </div>
                <div>
                  <span className={styles.cardMetaLabel}>
                    {t.transactionsPage.expireDate}
                  </span>
                  <p className={`${styles.cardMetaValue} ${styles.tabular}`}>
                    {corporateCard.expiry}
                  </p>
                </div>
              </div>
            </div>

            <div className={styles.metrics}>
              <div className={styles.metric}>
                <p className={`${styles.metricValue} ${styles.metricBlue} ${styles.tabular}`}>
                  {formatCurrencyAmount(corporateCard.balanceUsd, 'USD', true)}
                </p>
                <p className={styles.metricLabel}>
                  {t.transactionsPage.currentBalance}
                </p>
              </div>

              <div className={styles.metric}>
                <p className={`${styles.metricValue} ${styles.metricGreen} ${styles.tabular}`}>
                  {formatCurrencyAmount(corporateCard.incomeUsd, 'USD', true)}
                </p>
                <p className={styles.metricLabel}>{t.transactionsPage.income}</p>
              </div>

              <div className={styles.metric}>
                <p className={`${styles.metricValue} ${styles.metricRed} ${styles.tabular}`}>
                  {formatCurrencyAmount(corporateCard.expensesUsd, 'USD', true)}
                </p>
                <p className={styles.metricLabel}>{t.transactionsPage.outcome}</p>
              </div>

              <label className={styles.toggleRow}>
                <input
                  type="checkbox"
                  checked={cardDisabled}
                  onChange={(e) => setCardDisabled(e.target.checked)}
                  className={styles.toggleInput}
                />
                <span className={styles.toggleTrack} aria-hidden />
                <span className={styles.toggleLabel}>
                  {cardDisabled
                    ? t.transactionsPage.cardDeactivated
                    : t.transactionsPage.deactivateCard}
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
                {formatCurrencyAmount(corporateCard.monthlyUsedUsd, 'USD', true)} /{' '}
                {formatCurrencyAmount(corporateCard.monthlyLimitUsd, 'USD', true)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
