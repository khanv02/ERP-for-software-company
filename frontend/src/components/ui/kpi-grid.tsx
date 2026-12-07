'use client';

import { useRef, type ReactNode } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import styles from './data-page.module.css';

gsap.registerPlugin(useGSAP);

/** Reusable 3-column KPI strip with reduced-motion-safe GSAP entrance. */
export function KpiGrid({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const items = ref.current?.children;
      if (!items?.length) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from(items, {
          y: 14,
          opacity: 0,
          duration: 0.42,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });
      });
    },
    { scope: ref },
  );

  return (
    <div ref={ref} className={styles.kpiGrid}>
      {children}
    </div>
  );
}
