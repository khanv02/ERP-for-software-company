import type { Metadata } from 'next';
import styles from '@/components/ui/data-page.module.css';

export const metadata: Metadata = {
  title: 'Projects',
  description: 'Software delivery projects and team timesheet approvals',
};

export default function ProjectsPage() {
  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <h2 className={styles.title}>Projects &amp; Timesheets</h2>
      </section>
    </div>
  );
}
