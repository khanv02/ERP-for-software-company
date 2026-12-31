import { headers } from 'next/headers';
import type { Profile } from '@erp/shared';
import { AppShell } from '@/components/layout/app-shell';

async function readVerifiedMe(): Promise<Profile | null> {
  const raw = (await headers()).get('x-erp-me');
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(raw)) as Profile;
  } catch {
    return null;
  }
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialMe = await readVerifiedMe();
  return <AppShell initialMe={initialMe}>{children}</AppShell>;
}
