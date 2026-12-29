import type { Metadata } from 'next';
import { MyWorkspaceView } from '@/features/my-workspace/my-workspace-view';

export const metadata: Metadata = {
  title: 'Timesheets',
  description: 'Log weekly project hours, track drafts, and submit timesheets for PM approval',
};

export default function EmployeeTimesheetsPage() {
  return <MyWorkspaceView section="timesheets" />;
}
