'use client';

import type { ReactNode } from 'react';
import { CompanySettingsProvider } from './company-settings';
import { CurrencyProvider } from './currency-context';
import { ErpStoreProvider } from './erp-store';
import { LanguageProvider } from './i18n';
import { QueryProvider } from './query-provider';
import { RoleProvider } from './role-context';
import { ThemeProvider } from './theme-context';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <LanguageProvider>
          <CurrencyProvider>
            <RoleProvider>
              <CompanySettingsProvider>
                <ErpStoreProvider>{children}</ErpStoreProvider>
              </CompanySettingsProvider>
            </RoleProvider>
          </CurrencyProvider>
        </LanguageProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
