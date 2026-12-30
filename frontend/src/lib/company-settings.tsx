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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompanySettings } from '@erp/shared';
import { fetchCompanySettings, replaceCompanySettings } from '@/features/admin/api';
import { erpKeys } from './query-keys';
import { useRole } from './role-context';

export type { CompanySettings };

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: '',
  emailDomain: 'software.com',
  cardBrand: 'Software Corp',
};

const STORAGE_KEY = 'erp-company-settings';

interface CompanySettingsContextValue {
  settings: CompanySettings;
  updateSettings: (next: CompanySettings) => Promise<boolean>;
  resetSettings: () => Promise<boolean>;
}

const CompanySettingsContext = createContext<CompanySettingsContextValue | null>(null);

function sanitizeDomain(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  return cleaned || DEFAULT_COMPANY_SETTINGS.emailDomain;
}

function normalizeSettings(next: CompanySettings): CompanySettings {
  return {
    companyName: next.companyName.trim(),
    emailDomain: sanitizeDomain(next.emailDomain),
    cardBrand: next.cardBrand.trim() || DEFAULT_COMPANY_SETTINGS.cardBrand,
  };
}

export function CompanySettingsProvider({ children }: { children: ReactNode }) {
  const { isDevAuth, authLoading, authSessionKey } = useRole();
  const queryClient = useQueryClient();
  const [devSettings, setDevSettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<CompanySettings>;
      setDevSettings({
        companyName:
          typeof parsed.companyName === 'string'
            ? parsed.companyName
            : DEFAULT_COMPANY_SETTINGS.companyName,
        emailDomain:
          typeof parsed.emailDomain === 'string'
            ? sanitizeDomain(parsed.emailDomain)
            : DEFAULT_COMPANY_SETTINGS.emailDomain,
        cardBrand:
          typeof parsed.cardBrand === 'string' && parsed.cardBrand.trim()
            ? parsed.cardBrand.trim()
            : DEFAULT_COMPANY_SETTINGS.cardBrand,
      });
    } catch {
      // Ignore malformed localStorage entries and fall back to defaults.
    }
  }, []);

  const liveEnabled = !isDevAuth && !authLoading;
  const { data: liveSettings } = useQuery({
    queryKey: erpKeys.companySettings(authSessionKey),
    queryFn: async () => {
      const { data } = await fetchCompanySettings();
      return data;
    },
    enabled: liveEnabled,
  });

  useEffect(() => {
    if (!liveEnabled || !liveSettings) return;
    setDevSettings(liveSettings);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(liveSettings));
  }, [liveEnabled, liveSettings]);

  const settings = liveEnabled && liveSettings ? liveSettings : devSettings;

  const updateSettings = useCallback(
    async (next: CompanySettings): Promise<boolean> => {
      const normalized = normalizeSettings(next);
      if (liveEnabled) {
        try {
          const { data } = await replaceCompanySettings(normalized);
          queryClient.setQueryData(erpKeys.companySettings(authSessionKey), data);
          await queryClient.invalidateQueries({ queryKey: erpKeys.companySettingsAll });
          setDevSettings(data);
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
          return true;
        } catch {
          return false;
        }
      }
      setDevSettings(normalized);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      return true;
    },
    [authSessionKey, liveEnabled, queryClient],
  );

  const resetSettings = useCallback(async (): Promise<boolean> => {
    if (liveEnabled) {
      return updateSettings(DEFAULT_COMPANY_SETTINGS);
    }
    setDevSettings(DEFAULT_COMPANY_SETTINGS);
    window.localStorage.removeItem(STORAGE_KEY);
    return true;
  }, [liveEnabled, updateSettings]);

  const value = useMemo(
    () => ({ settings, updateSettings, resetSettings }),
    [resetSettings, settings, updateSettings],
  );

  return (
    <CompanySettingsContext.Provider value={value}>
      {children}
    </CompanySettingsContext.Provider>
  );
}

export function useCompanySettings() {
  const ctx = useContext(CompanySettingsContext);
  if (!ctx) {
    throw new Error('useCompanySettings must be used within a CompanySettingsProvider');
  }
  return ctx;
}
