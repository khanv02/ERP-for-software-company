import type { Metadata } from 'next';
import { HrView } from '@/features/hr/hr-view';

export const metadata: Metadata = {
  title: 'HR & People',
  description: 'Employee directory, leave approvals, and payroll lock periods',
};

export default function HrPage() {
  return <HrView />;
}
