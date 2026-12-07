import type { Metadata } from 'next';
import styles from '@/components/ui/data-page.module.css';

export const metadata: Metadata = {
  title: 'My Workspace',
  description: 'Personal timesheets, leave requests, and payslips',
};

export default function MyWorkspacePage() {
  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <h2 className={styles.title}>My Workspace</h2>
      </section>
    </div>
  );
}
