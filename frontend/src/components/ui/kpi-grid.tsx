import type { ReactNode } from 'react';
import styles from './data-page.module.css';

/** Reusable 3-column KPI strip; entrance animation is handled once by PageTransition. */
export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className={styles.kpiGrid}>{children}</div>;
}
