'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import type { GlobalSearchResponse, SearchEntityType, SearchHit } from '@erp/shared';
import { apiFetch } from '@/lib/api-client';
import { useDevMockStore } from '@/lib/dev-mock-store';
import { useLanguage } from '@/lib/i18n';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import { ERP_SEARCH_NAV_EVENT, type ErpSearchNavDetail } from '@/lib/use-query-search';
import styles from './app-shell.module.css';

const ENTITY_LABELS: Record<SearchEntityType, { en: string; vi: string }> = {
  project: { en: 'Projects', vi: 'Dự án' },
  task: { en: 'Tasks', vi: 'Công việc' },
  invoice: { en: 'Invoices', vi: 'Hóa đơn' },
  journal_entry: { en: 'Journal Entries', vi: 'Bút toán' },
  department: { en: 'Departments', vi: 'Phòng ban' },
  account: { en: 'Accounts', vi: 'Tài khoản' },
  user: { en: 'Users', vi: 'Nhân sự' },
  timesheet: { en: 'Timesheets', vi: 'Chấm công' },
  leave_request: { en: 'Leave Requests', vi: 'Nghỉ phép' },
};

function fetchGlobalSearch(q: string): Promise<GlobalSearchResponse> {
  const qs = new URLSearchParams({ q, limit: '5' });
  return apiFetch<GlobalSearchResponse>(`/api/v1/search?${qs.toString()}`);
}

export function GlobalSearch() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { role, isDevAuth, hasPermission } = useRole();
  const { projects, invoices, journalEntries, departments, accounts, profiles } = useDevMockStore();

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  const { liveReady } = useLiveQueryGate();
  const liveQuery = useQuery({
    queryKey: erpKeys.search(role, debounced),
    queryFn: () => fetchGlobalSearch(debounced),
    enabled: liveReady && debounced.length > 0,
    staleTime: 20_000,
  });

  const hits = useMemo<SearchHit[]>(() => {
    if (!debounced) return [];
    if (!isDevAuth) return liveQuery.data?.data ?? [];

    const q = debounced.toLowerCase();
    const local: SearchHit[] = [];

    const canViewProjects =
      hasPermission('projects:read_all') ||
      hasPermission('projects:manage_all') ||
      hasPermission('projects:manage_own');
    for (const p of projects) {
      if (`${p.code} ${p.name} ${p.clientName}`.toLowerCase().includes(q)) {
        local.push({
          entityType: 'project',
          id: p.id,
          title: `${p.code} · ${p.name}`,
          subtitle: p.clientName || 'Project',
          badge: p.status,
          href: canViewProjects ? `/projects?q=${encodeURIComponent(p.code)}` : '/my-workspace',
        });
      }
    }
    if (hasPermission('finance:invoices:read')) {
      for (const inv of invoices) {
        if (`${inv.recipient} ${inv.direction ?? ''} ${inv.status}`.toLowerCase().includes(q)) {
          local.push({
            entityType: 'invoice',
            id: String(inv.id),
            title: inv.recipient,
            subtitle: (inv.direction ?? 'invoice').toUpperCase(),
            badge: inv.status,
            href: `/transactions?q=${encodeURIComponent(inv.recipient)}`,
          });
        }
      }
    }
    if (hasPermission('finance:journals:read')) {
      for (const je of journalEntries) {
        const desc = locale === 'vi' ? je.descriptionVi : je.descriptionEn;
        if (`${je.referenceNo} ${desc} ${je.status}`.toLowerCase().includes(q)) {
          local.push({
            entityType: 'journal_entry',
            id: String(je.id),
            title: je.referenceNo,
            subtitle: desc,
            badge: je.status,
            href: `/transactions?q=${encodeURIComponent(je.referenceNo)}`,
          });
        }
      }
    }
    if (hasPermission('master_data:departments:read')) {
      for (const d of departments) {
        const deptName = locale === 'vi' ? d.nameVi : d.nameEn;
        if (`${d.code} ${d.nameEn} ${d.nameVi}`.toLowerCase().includes(q)) {
          local.push({
            entityType: 'department',
            id: d.id,
            title: `${d.code} · ${deptName}`,
            subtitle: 'Department',
            badge: d.isActive ? 'active' : 'inactive',
            href: `/master-data?tab=departments&q=${encodeURIComponent(d.code)}`,
          });
        }
      }
    }
    if (hasPermission('master_data:accounts:read')) {
      for (const a of accounts) {
        const accName = locale === 'vi' ? a.nameVi : a.nameEn;
        if (`${a.code} ${a.nameEn} ${a.nameVi} ${a.type}`.toLowerCase().includes(q)) {
          local.push({
            entityType: 'account',
            id: a.id,
            title: `${a.code} · ${accName}`,
            subtitle: a.type,
            href: `/master-data?tab=accounts&q=${encodeURIComponent(a.code)}`,
          });
        }
      }
    }
    if (hasPermission('hr:profiles:read')) {
      const canManageUsers = hasPermission('admin:users');
      for (const u of profiles) {
        if (`${u.fullName} ${u.email}`.toLowerCase().includes(q)) {
          local.push({
            entityType: 'user',
            id: u.id,
            title: u.fullName,
            subtitle: `${u.email} · ${u.role}`,
            badge: u.status,
            href: canManageUsers
              ? `/admin?q=${encodeURIComponent(u.email)}`
              : `/hr?tab=employees&q=${encodeURIComponent(u.email)}`,
          });
        }
      }
    }
    return local.slice(0, 15);
  }, [accounts, debounced, departments, hasPermission, invoices, isDevAuth, journalEntries, liveQuery.data, locale, profiles, projects]);

  useEffect(() => {
    setActiveIndex(0);
  }, [hits.length, debounced]);

  const navigateTo = (hit: SearchHit) => {
    setOpen(false);
    setQuery('');
    setDebounced('');
    window.dispatchEvent(
      new CustomEvent<ErpSearchNavDetail>(ERP_SEARCH_NAV_EVENT, {
        detail: { href: hit.href },
      }),
    );
    router.push(hit.href);
  };

  const showDropdown = open && debounced.length > 0;

  return (
    <div ref={containerRef} className={styles.search}>
      <label className={styles.searchLabel}>
        <span className="sr-only">{t.topbar.searchLabel}</span>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === 'ArrowDown' && hits.length > 0) {
              e.preventDefault();
              setActiveIndex((i) => (i + 1) % hits.length);
            } else if (e.key === 'ArrowUp' && hits.length > 0) {
              e.preventDefault();
              setActiveIndex((i) => (i - 1 + hits.length) % hits.length);
            } else if (e.key === 'Enter' && hits[activeIndex]) {
              e.preventDefault();
              navigateTo(hits[activeIndex]);
            }
          }}
          placeholder={`${t.topbar.searchPlaceholder} (Ctrl+K)`}
          aria-expanded={showDropdown}
          aria-autocomplete="list"
        />
        <Search size={16} aria-hidden />
      </label>

      {showDropdown && (
        <div className={styles.searchDropdown} role="listbox" aria-label={t.topbar.searchLabel}>
          {liveQuery.isFetching && hits.length === 0 ? (
            <p className={styles.searchEmpty}>
              {locale === 'vi' ? 'Đang tìm kiếm...' : 'Searching...'}
            </p>
          ) : hits.length === 0 ? (
            <p className={styles.searchEmpty}>{t.common.noResults}</p>
          ) : (
            hits.map((hit, idx) => (
              <button
                key={`${hit.entityType}:${hit.id}`}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`${styles.searchItem} ${idx === activeIndex ? styles.searchItemActive : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => navigateTo(hit)}
              >
                <span className={styles.searchItemMain}>
                  <span className={styles.searchItemTitle}>{hit.title}</span>
                  <span className={styles.searchItemSub}>{hit.subtitle}</span>
                </span>
                <span className={styles.searchItemTag}>
                  {ENTITY_LABELS[hit.entityType][locale]}
                  {hit.badge ? ` · ${hit.badge}` : ''}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
