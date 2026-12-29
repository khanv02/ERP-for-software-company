import type { Metadata } from 'next';
import { MyWorkspaceView } from '@/features/my-workspace/my-workspace-view';

export const metadata: Metadata = {
  title: 'My Profile',
  description: 'Personal HR profile, role details, hourly compensation rate, and leave balance',
};

export default function EmployeeProfilePage() {
  return <MyWorkspaceView section="profile" />;
}
