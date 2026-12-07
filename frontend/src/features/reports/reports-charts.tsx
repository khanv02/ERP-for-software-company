'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { formatCurrencyAmount } from '@/lib/currency';
import { useLanguage } from '@/lib/i18n';
import styles from './reports-charts.module.css';

gsap.registerPlugin(useGSAP);

// Monthly Revenue vs Operating Cost (USD) inspired by docs/figma/Graph.png & EZ Business Dashboard Dark.png
const MONTHLY_SERIES = [
  { month: 'Jul', revenue: 16200, cost: 9800 },
  { month: 'Aug', revenue: 18400, cost: 10600 },
  { month: 'Sep', revenue: 17100, cost: 10200 },
  { month: 'Oct', revenue: 19800, cost: 11100 },
  { month: 'Nov', revenue: 20600, cost: 11500 },
  { month: 'Dec', revenue: 22900, cost: 12100 },
];

const COST_BREAKDOWN = [
  { key: 'engineering', pct: 52, color: '#9896f1' },
  { key: 'cloud', pct: 22, color: '#67d5f0' },
  { key: 'operations', pct: 16, color: '#f7a2e5' },
  { key: 'designQa', pct: 10, color: '#34d399' },
] as const;

const PLOT_TOP = 16;
const PLOT_BOTTOM = 164;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const RADIUS = 62;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function computeNiceAxisMax(values: readonly number[], step = 5000): number {
  const peak = Math.max(0, ...values);
  return Math.max(step * 2, Math.ceil((peak * 1.1) / step) * step);
}

export function ReportsCharts() {
  const { locale, t } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxValue = computeNiceAxisMax(
    MONTHLY_SERIES.flatMap((item) => [item.revenue, item.cost]),
  );
  const yTicks = [0, maxValue / 2, maxValue];

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.report-bar', {
          scaleY: 0,
          duration: 0.6,
          stagger: 0.04,
          ease: 'power3.out',
          transformOrigin: 'bottom center',
          clearProps: 'transform',
        });

        gsap.from('.donut-ring', {
          rotation: -35,
          scale: 0.9,
          opacity: 0,
          duration: 0.7,
          ease: 'power3.out',
          transformOrigin: '50% 50%',
          clearProps: 'transform,opacity',
        });
      });
    },
    { scope: rootRef },
  );

  let cumulativePct = 0;

  return (
    <div ref={rootRef} className={styles.chartsGrid}>
      <section className={styles.chartCard} aria-labelledby="rev-cost-title">
        <div className={styles.chartHeader}>
          <h3 id="rev-cost-title" className={styles.chartTitle}>
            {t.reportsPage.revenueVsCost}
          </h3>
          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={styles.dot} style={{ background: '#9896f1' }} />
              {t.reportsPage.revenue}
            </span>
            <span className={styles.legendItem}>
              <span className={styles.dot} style={{ background: '#67d5f0' }} />
              {t.reportsPage.operatingCost}
            </span>
          </div>
        </div>

        <svg
          className={styles.barSvg}
          viewBox="0 0 460 192"
          role="img"
          aria-label={t.reportsPage.revenueVsCost}
        >
          {yTicks.map((tick) => {
            const y = PLOT_BOTTOM - (tick / maxValue) * PLOT_HEIGHT;
            return (
              <g key={tick}>
                <line x1={38} y1={y} x2={446} y2={y} className={styles.gridLine} />
                <text x={32} y={y + 4} textAnchor="end" className={styles.axisText}>
                  {tick === 0 ? '0' : `${tick / 1000}k`}
                </text>
              </g>
            );
          })}

          {MONTHLY_SERIES.map((item, idx) => {
            const groupX = 56 + idx * 66;
            const revH = (item.revenue / maxValue) * PLOT_HEIGHT;
            const costH = (item.cost / maxValue) * PLOT_HEIGHT;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={item.month}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <rect
                  className={`report-bar ${styles.barRect}`}
                  x={groupX}
                  y={PLOT_BOTTOM - revH}
                  width={16}
                  height={revH}
                  rx={6}
                  fill="#9896f1"
                />
                <rect
                  className={`report-bar ${styles.barRect}`}
                  x={groupX + 20}
                  y={PLOT_BOTTOM - costH}
                  width={16}
                  height={costH}
                  rx={6}
                  fill="#67d5f0"
                />
                <text
                  x={groupX + 18}
                  y={184}
                  textAnchor="middle"
                  className={styles.axisText}
                >
                  {item.month}
                </text>
                {isHovered && (
                  <g>
                    <rect
                      x={Math.min(342, Math.max(40, groupX - 32))}
                      y={4}
                      width={112}
                      height={22}
                      rx={6}
                      fill="#2d2c48"
                    />
                    <text
                      x={Math.min(342, Math.max(40, groupX - 32)) + 56}
                      y={18}
                      textAnchor="middle"
                      fill="#fff"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {formatCurrencyAmount(item.revenue, 'USD', true, locale)} /{' '}
                      {formatCurrencyAmount(item.cost, 'USD', true, locale)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </section>

      <section className={styles.chartCard} aria-labelledby="cost-mix-title">
        <div className={styles.chartHeader}>
          <h3 id="cost-mix-title" className={styles.chartTitle}>
            {t.reportsPage.costBreakdown}
          </h3>
        </div>

        <div className={styles.donutBody}>
          <div className={styles.donutWrap}>
            <svg
              className={`donut-ring ${styles.donutSvg}`}
              viewBox="0 0 160 160"
              role="img"
              aria-label={t.reportsPage.costBreakdown}
            >
              <circle
                cx={80}
                cy={80}
                r={RADIUS}
                fill="none"
                stroke="rgba(255, 255, 255, 0.08)"
                strokeWidth={18}
              />
              {COST_BREAKDOWN.map((seg) => {
                const segLength = (seg.pct / 100) * CIRCUMFERENCE;
                const dashOffset = -((cumulativePct / 100) * CIRCUMFERENCE);
                cumulativePct += seg.pct;

                return (
                  <circle
                    key={seg.key}
                    className="donut-seg"
                    cx={80}
                    cy={80}
                    r={RADIUS}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={18}
                    strokeDasharray={`${Math.max(0, segLength - 3)} ${CIRCUMFERENCE}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                  />
                );
              })}
            </svg>
            <div className={styles.donutCenter}>
              <p className={styles.donutValue}>42.6%</p>
              <p className={styles.donutLabel}>{t.reportsPage.netMargin}</p>
            </div>
          </div>

          <ul className={styles.breakdownList}>
            {COST_BREAKDOWN.map((seg) => (
              <li key={seg.key} className={styles.breakdownItem}>
                <span className={styles.breakdownName}>
                  <span className={styles.dot} style={{ background: seg.color }} />
                  {t.reportsPage.costBuckets[seg.key]}
                </span>
                <span className={styles.breakdownPct}>{seg.pct}%</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
