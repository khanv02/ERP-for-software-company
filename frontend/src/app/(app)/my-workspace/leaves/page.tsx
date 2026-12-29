import type { Metadata } from 'next';
import { MyWorkspaceView } from '@/features/my-workspace/my-workspace-view';

export const metadata: Metadata = {
  title: 'Leave Requests',
  description: 'View annual leave balance, submit leave requests, and track HR approval status',
};

export default function EmployeeLeavesPage() {
  return <MyWorkspaceView section="leaves" />;
}
