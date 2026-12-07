import type { Metadata } from 'next';
import { MyWorkspaceView } from '@/features/my-workspace/my-workspace-view';

export const metadata: Metadata = {
  title: 'My Workspace',
  description: 'Personal weekly timesheets, leave requests, and payroll lock status',
};

export default function MyWorkspacePage() {
  return <MyWorkspaceView />;
}
