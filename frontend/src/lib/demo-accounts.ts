import type { UserRole } from '@erp/shared';

export const DEMO_LOGIN_ENABLED =
  process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED === 'true' ||
  (process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_LOGIN_ENABLED !== 'false');

export const DEMO_PASSWORD = 'Password123!';

export interface DemoSwitchAccount {
  role: UserRole;
  email: string;
}

export const DEMO_SWITCH_ACCOUNTS: readonly DemoSwitchAccount[] = [
  { role: 'admin', email: 'admin@acme.dev' },
  { role: 'executive', email: 'executive@acme.dev' },
  { role: 'hr', email: 'hr@acme.dev' },
  { role: 'finance', email: 'finance@acme.dev' },
  { role: 'pm', email: 'pm@acme.dev' },
  { role: 'employee', email: 'employee@acme.dev' },
];
