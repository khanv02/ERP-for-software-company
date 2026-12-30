'use client';

import type { ReactNode } from 'react';
import { CompanySettingsProvider } from './company-settings';
import { CurrencyProvider } from './currency-context';
import { DevMockStoreProvider } from './dev-mock-store';
import { LanguageProvider } from './i18n';
import { QueryProvider } from './query-provider';
import { RoleProvider } from './role-context';
import { SyncErrorProvider } from './sync-error-context';
import { ThemeProvider } from './theme-context';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <LanguageProvider>
          <CurrencyProvider>
            <RoleProvider>
              <SyncErrorProvider>
                <DevMockStoreProvider>
                  <CompanySettingsProvider>{children}</CompanySettingsProvider>
                </DevMockStoreProvider>
              </SyncErrorProvider>
            </RoleProvider>
          </CurrencyProvider>
        </LanguageProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
