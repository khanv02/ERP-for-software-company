'use client';

import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { erpKeys, useLiveQueryGate } from './query-keys';

export const ERP_SEARCH_NAV_EVENT = 'erp:search-navigate';

export interface ErpSearchNavDetail {
  href: string;
}

/**
 * Syncs a page search input with URL `?q=` (and optional `?tab=`) both on mount
 * and on same-route GlobalSearch navigation, keeping pages statically prerenderable.
 */
export function useServerSearch<T>(options: {
  queryKey: string;
  enabled: boolean;
  fetcher: (q: string) => Promise<T>;
  onTabParam?: (tab: string) => void;
}) {
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const onTabRef = useRef(options.onTabParam);
  onTabRef.current = options.onTabParam;

  useEffect(() => {
    const syncFromSearch = (searchStr: string) => {
      const params = new URLSearchParams(searchStr);
      const tab = params.get('tab');
      if (tab && onTabRef.current) {
        onTabRef.current(tab);
      }
      const q = params.get('q');
      if (q !== null) {
        setQuery(q);
        setDebounced(q.trim());
      }
    };

    syncFromSearch(window.location.search);

    const onPopState = () => syncFromSearch(window.location.search);
    const onSearchNav = (event: Event) => {
      const detail = (event as CustomEvent<ErpSearchNavDetail>).detail;
      if (!detail?.href) return;
      const url = new URL(detail.href, window.location.origin);
      if (url.pathname === window.location.pathname) {
        syncFromSearch(url.search);
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener(ERP_SEARCH_NAV_EVENT, onSearchNav);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(ERP_SEARCH_NAV_EVENT, onSearchNav);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const result = useQuery({
    queryKey: erpKeys.searchList(options.queryKey, authSessionKey, debounced),
    queryFn: () => options.fetcher(debounced),
    enabled: liveReady && options.enabled && debounced.length > 0,
    staleTime: 20_000,
    placeholderData: keepPreviousData,
  });

  return {
    query,
    setQuery,
    debouncedQuery: debounced,
    serverData: debounced.length > 0 ? result.data : undefined,
    isSearching: result.isFetching,
  };
}
