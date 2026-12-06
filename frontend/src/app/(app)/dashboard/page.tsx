import type { Metadata } from 'next';
import { DashboardOverview } from '@/features/dashboard/dashboard-overview';

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Financial overview, currency switcher, and weekly distributions',
};

export default function DashboardPage() {
  return <DashboardOverview />;
}
