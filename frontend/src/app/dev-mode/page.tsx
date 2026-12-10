import { notFound } from 'next/navigation';
import { DevPortal } from '@/features/dev/dev-portal';

export const dynamic = 'force-dynamic';

export default function DevModePage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <DevPortal />;
}
