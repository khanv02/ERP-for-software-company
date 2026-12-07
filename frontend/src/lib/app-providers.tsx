'use client';

import type { ReactNode } from 'react';
import { CompanySettingsProvider } from './company-settings';
import { ErpStoreProvider } from './erp-store';
import { LanguageProvider } from './i18n';
import { QueryProvider } from './query-provider';
import { RoleProvider } from './role-context';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <LanguageProvider>
        <CompanySettingsProvider>
          <RoleProvider>
            <ErpStoreProvider>{children}</ErpStoreProvider>
          </RoleProvider>
        </CompanySettingsProvider>
      </LanguageProvider>
    </QueryProvider>
  );
}
