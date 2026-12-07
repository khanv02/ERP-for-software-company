import type { Metadata } from 'next';
import { ProjectsView } from '@/features/projects/projects-view';

export const metadata: Metadata = {
  title: 'Projects',
  description: 'Software delivery projects and team timesheet approvals',
};

export default function ProjectsPage() {
  return <ProjectsView />;
}
