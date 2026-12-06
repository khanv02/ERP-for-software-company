import type { Metadata } from 'next';
import { AdminView } from '@/features/admin/admin-view';

export const metadata: Metadata = {
  title: 'Administration',
  description: 'Manage users, departments, and role-based access control',
};

export default function AdminPage() {
  return <AdminView />;
}
