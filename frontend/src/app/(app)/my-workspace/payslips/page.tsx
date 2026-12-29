import type { Metadata } from 'next';
import { MyWorkspaceView } from '@/features/my-workspace/my-workspace-view';

export const metadata: Metadata = {
  title: 'My Payslips',
  description: 'Review locked monthly payroll periods and export payslips as CSV or PDF',
};

export default function EmployeePayslipsPage() {
  return <MyWorkspaceView section="payslips" />;
}
