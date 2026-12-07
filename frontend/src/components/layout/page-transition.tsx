'use client';

import { useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { useLanguage } from '@/lib/i18n';

gsap.registerPlugin(useGSAP);

export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { locale } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const prevLocaleRef = useRef(locale);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const root = containerRef.current;
        if (!root) return;

        const targets = root.querySelectorAll('section, article, [data-animate]');

        gsap.fromTo(
          root,
          { autoAlpha: 0, y: 12 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.3,
            ease: 'power2.out',
            clearProps: 'transform,opacity,visibility',
          },
        );

        if (targets.length > 0) {
          gsap.fromTo(
            targets,
            { opacity: 0, y: 14 },
            {
              opacity: 1,
              y: 0,
              duration: 0.36,
              stagger: 0.045,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
            },
          );
        }
      });
    },
    { scope: containerRef, dependencies: [pathname], revertOnUpdate: true },
  );

  // Smooth cross-fade & subtle lift when switching VI <-> EN
  useGSAP(
    () => {
      if (prevLocaleRef.current === locale) return;
      prevLocaleRef.current = locale;

      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const root = containerRef.current;
        if (!root) return;

        gsap.fromTo(
          root,
          { opacity: 0.35, y: 6 },
          {
            opacity: 1,
            y: 0,
            duration: 0.28,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
        );
      });
    },
    { scope: containerRef, dependencies: [locale] },
  );

  return <div ref={containerRef}>{children}</div>;
}
