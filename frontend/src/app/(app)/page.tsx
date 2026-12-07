import type { Metadata } from 'next';
import { DashboardOverview } from '@/features/dashboard/dashboard-overview';
import { ServiceStatusBar } from '@/features/dashboard/service-status-bar';

export const metadata: Metadata = {
  title: 'Home',
  description: 'ERP overview wallet, transactions, and spending distribution',
};

export default function HomePage() {
  return (
    <>
      <ServiceStatusBar />
      <DashboardOverview />
    </>
  );
}
