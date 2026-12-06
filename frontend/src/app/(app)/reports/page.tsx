import type { Metadata } from 'next';
import { ReportsView } from '@/features/reports/reports-view';

export const metadata: Metadata = {
  title: 'Reports',
  description: 'Profit and loss, cash flow, and project margin reports',
};

export default function ReportsPage() {
  return <ReportsView />;
}
