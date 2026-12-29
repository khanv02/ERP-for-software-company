'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import styles from './modal.module.css';

gsap.registerPlugin(useGSAP);

interface ModalProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  children: ReactNode;
}

/**
 * Accessible modal backed by native HTML `<dialog>` (`showModal()`).
 * Provides built-in Escape key dismissal, focus trapping, top-layer backdrop,
 * and smooth reduced-motion-aware entrance animation.
 */
export function Modal({ open, onClose, ariaLabel, children }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useGSAP(
    () => {
      if (!open || !dialogRef.current) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          dialogRef.current,
          { opacity: 0, y: 12, scale: 0.96, willChange: 'transform, opacity' },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.22,
            ease: 'power3.out',
            clearProps: 'transform,opacity,willChange',
          },
        );
      });
    },
    { scope: dialogRef, dependencies: [open] },
  );

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label={ariaLabel}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      {children}
    </dialog>
  );
}
