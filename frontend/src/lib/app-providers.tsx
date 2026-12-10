'use client';

import type { ReactNode } from 'react';
import { CompanySettingsProvider } from './company-settings';
import { CurrencyProvider } from './currency-context';
import { ErpStoreProvider } from './erp-store';
import { LanguageProvider } from './i18n';
import { QueryProvider } from './query-provider';
import { RoleProvider } from './role-context';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <LanguageProvider>
        <CurrencyProvider>
          <CompanySettingsProvider>
            <RoleProvider>
              <ErpStoreProvider>{children}</ErpStoreProvider>
            </RoleProvider>
          </CompanySettingsProvider>
        </CurrencyProvider>
      </LanguageProvider>
    </QueryProvider>
  );
}
