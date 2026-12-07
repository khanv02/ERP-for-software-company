import type { Metadata } from 'next';
import styles from '@/components/ui/data-page.module.css';

export const metadata: Metadata = {
  title: 'HR & People',
  description: 'Employee directory, leave approvals, and payroll periods',
};

export default function HrPage() {
  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <h2 className={styles.title}>HR &amp; People</h2>
      </section>
    </div>
  );
}
