'use client';

import { useId } from 'react';
import Link from 'next/link';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import styles from './status-screen.module.css';

interface StatusScreenProps {
  variant: 'error' | 'not-found';
  fullPage?: boolean;
  onRetry?: () => void;
}

export function StatusScreen({
  variant,
  fullPage = false,
  onRetry,
}: StatusScreenProps) {
  const { t } = useLanguage();
  const { defaultRoute } = useRole();
  const uid = useId();
  const isError = variant === 'error';
  const leftDigit = isError ? '5' : '4';
  const rightDigit = isError ? '0' : '4';
  const badgeText = isError ? '500 · ERROR' : '404 · NOT FOUND';

  const digitGrad = `${uid}-digit`;
  const robotGrad = `${uid}-robot`;
  const logoGrad = `${uid}-logo`;

  return (
    <div className={`${styles.container} ${fullPage ? styles.fullPage : ''}`}>
      {fullPage && (
        <svg
          className={styles.wave}
          viewBox="0 0 1200 400"
          preserveAspectRatio="none"
          aria-hidden
        >
          <path
            d="M0 110 C200 260 360 290 540 190 C720 90 860 130 1000 70 C1090 35 1150 95 1200 150 L1200 400 L0 400 Z"
            fill="var(--wave)"
          />
        </svg>
      )}

      <section className={styles.card} aria-labelledby={`${uid}-title`}>
        {fullPage && (
          <header className={styles.cardHeader}>
            <Link href={defaultRoute} className={styles.brand}>
              <svg className={styles.brandSvg} viewBox="0 0 56 56" fill="none" aria-hidden>
                <defs>
                  <linearGradient id={logoGrad} x1="6" y1="6" x2="50" y2="50" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#67d5f0" />
                    <stop offset="50%" stopColor="#9896f1" />
                    <stop offset="100%" stopColor="#f7a2e5" />
                  </linearGradient>
                </defs>
                <polygon
                  points="28,4 49,16 49,40 28,52 7,40 7,16"
                  stroke={`url(#${logoGrad})`}
                  strokeWidth="2.8"
                  fill="rgba(152, 150, 241, 0.14)"
                  strokeLinejoin="round"
                />
                <circle cx="28" cy="28" r="4.2" fill="#67d5f0" />
              </svg>
              <span>ERP System</span>
            </Link>
            <span className={`${styles.codeBadge} ${isError ? styles.codeBadgeError : ''}`}>
              {badgeText}
            </span>
          </header>
        )}

        <div className={styles.grid}>
          <div className={styles.copy}>
            {!fullPage && (
              <span className={`${styles.codeBadge} ${isError ? styles.codeBadgeError : ''}`}>
                {badgeText}
              </span>
            )}
            <p className={styles.oops}>Oops....</p>
            <h1 id={`${uid}-title`} className={styles.title}>
              {isError ? t.statusPages.errorTitle : t.statusPages.notFoundTitle}
            </h1>
            <p className={styles.message}>
              {isError ? t.statusPages.errorSubtitle : t.statusPages.notFoundSubtitle}
            </p>

            <div className={styles.actions}>
              {onRetry && (
                <button type="button" className={styles.primaryBtn} onClick={onRetry}>
                  <RotateCcw size={15} aria-hidden />
                  {t.statusPages.retry}
                </button>
              )}
              <Link
                href={defaultRoute}
                className={onRetry ? styles.secondaryBtn : styles.primaryBtn}
              >
                <ArrowLeft size={16} aria-hidden />
                {t.statusPages.backHome}
              </Link>
            </div>
          </div>

          <div className={styles.visual}>
            <svg
              className={styles.illustration}
              viewBox="0 0 420 310"
              fill="none"
              aria-hidden
            >
              <defs>
                <linearGradient id={digitGrad} x1="40" y1="50" x2="360" y2="210" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={isError ? '#f04438' : '#67d5f0'} />
                  <stop offset="52%" stopColor="#5d7bf7" />
                  <stop offset="100%" stopColor="#9896f1" />
                </linearGradient>
                <linearGradient id={robotGrad} x1="150" y1="165" x2="275" y2="275" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#4f74ff" />
                  <stop offset="100%" stopColor="#7c6cf0" />
                </linearGradient>
              </defs>

              {/* Subtle frosted blueprint panels inspired by Figma NotFound */}
              <rect
                x="56"
                y="24"
                width="148"
                height="200"
                rx="10"
                fill="rgba(255, 255, 255, 0.035)"
                stroke="rgba(255, 255, 255, 0.09)"
                strokeWidth="1.2"
              />
              <rect
                x="214"
                y="24"
                width="148"
                height="200"
                rx="10"
                fill="rgba(255, 255, 255, 0.035)"
                stroke="rgba(255, 255, 255, 0.09)"
                strokeWidth="1.2"
              />

              {/* Faint background gears */}
              <g className={styles.gearSlow} opacity="0.14">
                <circle cx="112" cy="126" r="38" stroke="#9896f1" strokeWidth="10" strokeDasharray="12 10" />
                <circle cx="112" cy="126" r="18" stroke="#9896f1" strokeWidth="3" />
              </g>
              <g className={styles.gearSlowReverse} opacity="0.12">
                <circle cx="322" cy="84" r="24" stroke="#67d5f0" strokeWidth="7" strokeDasharray="8 7" />
                <circle cx="322" cy="84" r="10" stroke="#67d5f0" strokeWidth="2.5" />
              </g>

              {/* Tilted "Oops!" callout */}
              <text
                x="88"
                y="68"
                transform="rotate(-12 88 68)"
                fill="#f4f4ff"
                fontSize="24"
                fontWeight="800"
                letterSpacing="-0.02em"
              >
                Oops!
              </text>

              {/* Big stylized left & right status digits */}
              <text
                x="118"
                y="186"
                textAnchor="middle"
                transform="rotate(-9 118 148)"
                fill={`url(#${digitGrad})`}
                fontSize="118"
                fontWeight="800"
              >
                {leftDigit}
              </text>
              <text
                x="306"
                y="186"
                textAnchor="middle"
                transform="rotate(7 306 148)"
                fill={`url(#${digitGrad})`}
                fontSize="118"
                fontWeight="800"
              >
                {rightDigit}
              </text>

              {/* Middle "0" capsule housing animated interlocking gears */}
              <g transform="rotate(6 212 114)">
                <rect
                  x="174"
                  y="62"
                  width="76"
                  height="104"
                  rx="38"
                  fill="#23223e"
                  stroke={`url(#${digitGrad})`}
                  strokeWidth="10"
                />
                {/* Top cyan gear */}
                <g className={styles.gearSpin}>
                  <circle cx="208" cy="96" r="14" stroke="#67d5f0" strokeWidth="5.5" strokeDasharray="6 4.5" />
                  <circle cx="208" cy="96" r="6" fill="#23223e" stroke="#67d5f0" strokeWidth="2.2" />
                </g>
                {/* Right pink gear */}
                <g className={styles.gearSpinReverse}>
                  <circle cx="228" cy="118" r="10" stroke="#f7a2e5" strokeWidth="4.5" strokeDasharray="5 3.5" />
                  <circle cx="228" cy="118" r="4" fill="#23223e" stroke="#f7a2e5" strokeWidth="2" />
                </g>
                {/* Bottom lavender gear */}
                <g className={styles.gearSpin}>
                  <circle cx="202" cy="134" r="11" stroke="#9896f1" strokeWidth="4.5" strokeDasharray="5 3.5" />
                  <circle cx="202" cy="134" r="4.5" fill="#23223e" stroke="#9896f1" strokeWidth="2" />
                </g>
              </g>

              {/* Sparkles & loose flying gear */}
              <circle cx="268" cy="66" r="5.5" stroke="#67d5f0" strokeWidth="2.5" strokeDasharray="3 2" />
              <path d="M250 66 Q258 58 263 62" stroke="#f7a2e5" strokeWidth="1.6" strokeLinecap="round" />

              {/* Ground line & soft shadow */}
              <line x1="36" y1="274" x2="386" y2="274" stroke="rgba(255, 255, 255, 0.14)" strokeWidth="1.2" />
              <ellipse cx="212" cy="276" rx="92" ry="7" fill="rgba(12, 11, 28, 0.45)" />

              {/* Sitting Robot */}
              <g className={styles.robotFloat}>
                {/* Loose coiled spring on robot shoulder */}
                <path
                  d="M262 198 C272 192 268 184 276 182 C283 180 278 172 286 170"
                  stroke="#f7a2e5"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />

                {/* Head dome & single expressive eye */}
                <path
                  d="M188 192 C188 173 200 163 213 163 C226 163 238 173 238 192 Z"
                  fill="#1f1e38"
                  stroke="#9896f1"
                  strokeWidth="2"
                />
                <ellipse cx="211" cy="180" rx="11" ry="8.5" fill="#ffffff" />
                <circle className={styles.robotEye} cx="209" cy="181" r="4.2" fill="#1b1a33" />
                <circle cx="207.5" cy="179.5" r="1.4" fill="#67d5f0" />

                {/* Left noodle arm */}
                <path
                  d="M168 214 C146 218 148 242 152 256"
                  stroke="#1c1b35"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                {/* Right noodle arm */}
                <path
                  d="M258 216 C272 232 272 254 286 266"
                  stroke="#1c1b35"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <ellipse cx="294" cy="270" rx="11" ry="5.5" fill="#67d5f0" />

                {/* Left & right sitting legs */}
                <path
                  d="M174 256 L146 238 L128 264"
                  stroke="#1c1b35"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect
                  x="114"
                  y="246"
                  width="11"
                  height="24"
                  rx="4"
                  transform="rotate(-24 114 246)"
                  fill="#67d5f0"
                />
                <rect x="206" y="256" width="12" height="22" rx="4" fill="#67d5f0" />

                {/* Robot torso box */}
                <rect
                  x="166"
                  y="192"
                  width="92"
                  height="74"
                  rx="10"
                  fill={`url(#${robotGrad})`}
                  stroke="rgba(255, 255, 255, 0.22)"
                  strokeWidth="1.5"
                />
                {/* Chest display screen */}
                <rect
                  x="176"
                  y="202"
                  width="72"
                  height="52"
                  rx="6"
                  fill="#191830"
                  stroke="rgba(103, 213, 240, 0.3)"
                  strokeWidth="1.2"
                />
                <text
                  x="212"
                  y="224"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="14.5"
                  fontWeight="800"
                  letterSpacing="0.06em"
                >
                  ERROR
                </text>
                {/* Zigzag pulse line */}
                <path
                  className={styles.pulseLine}
                  d="M185 242 L194 234 L203 244 L212 234 L221 244 L230 234 L239 242"
                  stroke={isError ? '#f7a2e5' : '#67d5f0'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              {/* Scattered loose bolts on floor */}
              <circle cx="192" cy="276" r="3.5" fill="#9896f1" />
              <circle cx="264" cy="275" r="3" fill="#f7a2e5" />
              <circle cx="318" cy="272" r="3.5" stroke="#67d5f0" strokeWidth="2" />
              <path
                d="M96 271 C100 266 104 274 108 269 C112 265 116 272 120 269"
                stroke="#9896f1"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </section>
    </div>
  );
}
