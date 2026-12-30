'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { CURRENCY_CODES, DEFAULT_FX_RATES, type CurrencyCode, type FxRates } from '@erp/shared';
import { apiFetch } from './api-client';
import { formatCurrencyAmount, type FxRateMap } from './currency';
import { useLanguage } from './i18n';
import { erpKeys } from './query-keys';

const STORAGE_KEY = 'erp-currency';

interface CurrencyContextValue {
  currency: CurrencyCode;
  setCurrency: (code: CurrencyCode) => void;
  rates: FxRateMap;
  updatedAt: string;
  source: string;
  formatMoney: (amountUsd: number, compact?: boolean) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

async function fetchCoinbaseClientFallback(): Promise<FxRates> {
  try {
    const res = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=USD', {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return DEFAULT_FX_RATES;
    const json = (await res.json()) as {
      data?: { rates?: { VND?: string; EUR?: string } };
    };
    const vnd = Number(json?.data?.rates?.VND);
    const eur = Number(json?.data?.rates?.EUR);
    if (!Number.isFinite(vnd) || vnd <= 0 || !Number.isFinite(eur) || eur <= 0) {
      return DEFAULT_FX_RATES;
    }
    return {
      base: 'USD',
      rates: { USD: 1, VND: Number(vnd.toFixed(2)), EUR: Number(eur.toFixed(6)) },
      updatedAt: new Date().toISOString(),
      source: 'coinbase',
    };
  } catch {
    return DEFAULT_FX_RATES;
  }
}

async function fetchFxRates(): Promise<FxRates> {
  try {
    const { data } = await apiFetch<{ data: FxRates }>('/api/v1/fx-rates');
    return data;
  } catch {
    return fetchCoinbaseClientFallback();
  }
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const { locale } = useLanguage();
  const [currency, setCurrencyState] = useState<CurrencyCode>('USD');

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && (CURRENCY_CODES as readonly string[]).includes(saved)) {
      setCurrencyState(saved as CurrencyCode);
    }
  }, []);

  const setCurrency = useCallback((next: CurrencyCode) => {
    setCurrencyState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }, []);

  const { data: fx } = useQuery({
    queryKey: erpKeys.fxRates,
    queryFn: fetchFxRates,
    staleTime: 15 * 60_000,
    retry: 1,
  });

  const activeFx = fx ?? DEFAULT_FX_RATES;

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      setCurrency,
      rates: activeFx.rates,
      updatedAt: activeFx.updatedAt,
      source: activeFx.source,
      formatMoney: (amountUsd: number, compact = false) =>
        formatCurrencyAmount(amountUsd, currency, compact, locale, activeFx.rates),
    }),
    [activeFx.rates, activeFx.source, activeFx.updatedAt, currency, locale, setCurrency],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error('useCurrency must be used within a CurrencyProvider');
  }
  return ctx;
}
