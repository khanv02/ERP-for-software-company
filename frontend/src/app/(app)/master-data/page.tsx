import type { Metadata } from 'next';
import { MasterDataView } from '@/features/master-data/master-data-view';

export const metadata: Metadata = {
  title: 'Master Data',
  description: 'Chart of accounts, departments, and cost centers',
};

export default function MasterDataPage() {
  return <MasterDataView />;
}
