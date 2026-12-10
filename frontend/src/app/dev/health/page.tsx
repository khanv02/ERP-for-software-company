import { notFound } from 'next/navigation';
import { DevHealthView } from '@/features/dev/dev-health-view';

export const dynamic = 'force-dynamic';

export default function DevHealthPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <DevHealthView />;
}
