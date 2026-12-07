'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export interface CompanySettings {
  companyName: string;
  emailDomain: string;
  cardBrand: string;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: '',
  emailDomain: 'software.com',
  cardBrand: 'Software Corp',
};

const STORAGE_KEY = 'erp-company-settings';

interface CompanySettingsContextValue {
  settings: CompanySettings;
  updateSettings: (next: CompanySettings) => void;
  resetSettings: () => void;
}

const CompanySettingsContext = createContext<CompanySettingsContextValue | null>(null);

function sanitizeDomain(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  return cleaned || DEFAULT_COMPANY_SETTINGS.emailDomain;
}

export function CompanySettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<CompanySettings>;
      setSettings({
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

  const updateSettings = (next: CompanySettings) => {
    const normalized: CompanySettings = {
      companyName: next.companyName.trim(),
      emailDomain: sanitizeDomain(next.emailDomain),
      cardBrand: next.cardBrand.trim() || DEFAULT_COMPANY_SETTINGS.cardBrand,
    };
    setSettings(normalized);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  };

  const resetSettings = () => {
    setSettings(DEFAULT_COMPANY_SETTINGS);
    window.localStorage.removeItem(STORAGE_KEY);
  };

  const value = useMemo(
    () => ({ settings, updateSettings, resetSettings }),
    [settings],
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
