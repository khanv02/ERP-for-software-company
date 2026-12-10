'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { formatCompactAxisTick } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import { weeklyDistribution } from './mock-data';
import styles from './dashboard.module.css';

gsap.registerPlugin(useGSAP);

const W = 560;
const H = 196;
const PAD = { top: 28, right: 12, bottom: 32, left: 38 };

type Point = { x: number; y: number };

const plotW = W - PAD.left - PAD.right;
const plotH = H - PAD.top - PAD.bottom;
const baseY = PAD.top + plotH;

function computeNiceMax(values: readonly number[], step = 100): number {
  const peak = Math.max(0, ...values);
  return Math.max(step, Math.ceil((peak * 1.15) / step) * step);
}

// Catmull-Rom -> cubic Bezier for a smooth curve through every point
function smoothPath(points: Point[]) {
  return points.reduce((d, p2, i) => {
    if (i === 0) return `M${p2.x},${p2.y}`;
    const p1 = points[i - 1];
    const p0 = points[i - 2] ?? p1;
    const p3 = points[i + 1] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    return `${d} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`;
  }, '');
}

export function DistributionChart() {
  const { t } = useLanguage();
  const { currency, rates, formatMoney } = useCurrency();
  const chartRef = useRef<HTMLElement>(null);
  const { values, highlightIndex } = weeklyDistribution;
  const labels = t.dashboard.shortDays;
  const maxVal = computeNiceMax(values, 100);
  const ticks = [0, Math.round(maxVal / 3), Math.round((maxVal * 2) / 3), maxVal];
  const toY = (value: number) => PAD.top + plotH * (1 - value / maxVal);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.chart-area', {
          scaleY: 0,
          opacity: 0,
          duration: 0.65,
          delay: 0.12,
          ease: 'power3.out',
          transformOrigin: '50% 100%',
        });
        gsap.from('.chart-highlight', {
          scale: 0.6,
          opacity: 0,
          duration: 0.4,
          delay: 0.42,
          ease: 'back.out(1.8)',
          transformOrigin: '50% 100%',
        });
      });
    },
    { scope: chartRef },
  );

  const points = values.map((v, i) => ({
    x: PAD.left + (i * plotW) / (values.length - 1),
    y: toY(v),
  }));
  const line = smoothPath(points);
  const area = `${line} L${points[points.length - 1].x},${baseY} L${points[0].x},${baseY} Z`;
  const hl = points[highlightIndex];
  const tooltipText = formatMoney(values[highlightIndex], true);
  const tooltipWidth = Math.max(44, tooltipText.length * 6.5 + 14);

  return (
    <section
      ref={chartRef}
      className={`${styles.card} ${styles.chartCard}`}
      aria-labelledby="distribution-title"
    >
      <h2 id="distribution-title" className={styles.chartTitle}>
        {t.dashboard.totalDistributions}
      </h2>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={styles.chart}
        role="img"
        aria-label={t.dashboard.weeklyDistributionAria}
      >
        <defs>
          <linearGradient id="distributionFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7c5fe0" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#7c5fe0" stopOpacity="0.15" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <text
            key={tick}
            x={PAD.left - 12}
            y={toY(tick) + 3}
            className={styles.chartAxis}
            textAnchor="end"
          >
            {formatCompactAxisTick(tick, currency, rates)}
          </text>
        ))}
        {labels.map((label, i) => (
          <text
            key={label}
            x={PAD.left + 28 + (i * (plotW - 56)) / (labels.length - 1)}
            y={H - 8}
            className={styles.chartAxis}
            textAnchor="middle"
          >
            {label}
          </text>
        ))}

        <path className="chart-area" d={area} fill="url(#distributionFill)" />

        <g transform={`translate(${hl.x}, ${hl.y})`}>
          <g className="chart-highlight">
            <rect
              x={-tooltipWidth / 2}
              y="-36"
              width={tooltipWidth}
              height="19"
              rx="4"
              fill="#8b5cf6"
            />
            <path d="M-4 -17 L0 -12 L4 -17 Z" fill="#8b5cf6" />
            <text y="-23" className={styles.chartTooltip} textAnchor="middle">
              {tooltipText}
            </text>
            <circle r="4.5" fill="var(--surface)" stroke="#fff" strokeWidth="2" />
          </g>
        </g>
      </svg>
    </section>
  );
}
