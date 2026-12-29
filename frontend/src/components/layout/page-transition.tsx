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

        // Collect primary animated blocks without double-nesting opacity fades
        const allCandidates = Array.from(
          root.querySelectorAll<HTMLElement>('section, article, [data-animate]'),
        );
        const targets = allCandidates.filter(
          (el) => !el.parentElement?.closest('section, article, [data-animate]'),
        );

        if (targets.length > 0) {
          gsap.fromTo(
            targets,
            { opacity: 0, y: 12, willChange: 'transform, opacity' },
            {
              opacity: 1,
              y: 0,
              duration: 0.28,
              stagger: {
                amount: Math.min(0.16, targets.length * 0.032),
                from: 'start',
              },
              ease: 'power2.out',
              clearProps: 'transform,opacity,willChange',
            },
          );
        } else {
          gsap.fromTo(
            root,
            { autoAlpha: 0, y: 10, willChange: 'transform, opacity' },
            {
              autoAlpha: 1,
              y: 0,
              duration: 0.24,
              ease: 'power2.out',
              clearProps: 'transform,opacity,visibility,willChange',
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
          { opacity: 0.45, y: 4, willChange: 'transform, opacity' },
          {
            opacity: 1,
            y: 0,
            duration: 0.22,
            ease: 'power2.out',
            clearProps: 'transform,opacity,willChange',
          },
        );
      });
    },
    { scope: containerRef, dependencies: [locale] },
  );

  return <div ref={containerRef}>{children}</div>;
}
