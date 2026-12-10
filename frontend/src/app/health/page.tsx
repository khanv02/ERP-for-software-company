import type { Metadata } from 'next';
import { DevHealthView } from '@/features/dev/dev-health-view';

export const metadata: Metadata = {
  title: 'Health Check',
  description: 'System health topology and live service diagnostics',
};

export default function HealthPage() {
  return <DevHealthView />;
}
