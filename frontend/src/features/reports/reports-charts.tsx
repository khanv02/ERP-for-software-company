'use client';

import { useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import type { ReportRow } from '@erp/shared';
import { formatCompactAxisTick } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import styles from './reports-charts.module.css';

gsap.registerPlugin(useGSAP);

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

const PALETTE = ['#9896f1', '#67d5f0', '#f7a2e5', '#34d399'] as const;
const PLOT_TOP = 16;
const PLOT_BOTTOM = 164;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const RADIUS = 62;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function computeNiceAxisMax(values: readonly number[], step = 5000): number {
  const peak = Math.max(0, ...values);
  return Math.max(step * 2, Math.ceil((peak * 1.1) / step) * step);
}

interface ReportsChartsProps {
  rows?: readonly ReportRow[];
  isLive?: boolean;
}

export function ReportsCharts({ rows = [], isLive = false }: ReportsChartsProps) {
  const { t } = useLanguage();
  const { currency, rates, formatMoney } = useCurrency();
  const rootRef = useRef<HTMLDivElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const monthlySeries = useMemo(() => {
    if (!isLive) return MONTHLY_SERIES;
    const byPeriod = new Map<string, { month: string; revenue: number; cost: number }>();
    for (const r of rows) {
      if (r.kind !== 'pnl') continue;
      const entry = byPeriod.get(r.period) ?? { month: r.period, revenue: 0, cost: 0 };
      if (r.accountType === 'revenue') entry.revenue += r.amountUsd;
      else if (r.accountType === 'expense') entry.cost += r.amountUsd;
      byPeriod.set(r.period, entry);
    }
    return [...byPeriod.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
  }, [isLive, rows]);

  const costSegments = useMemo(() => {
    if (!isLive) {
      return COST_BREAKDOWN.map((seg) => ({
        label: t.reportsPage.costBuckets[seg.key],
        pct: seg.pct,
        color: seg.color,
      }));
    }
    const byDept = new Map<string, number>();
    for (const r of rows) {
      if (r.kind !== 'department_cost' || r.amountUsd <= 0) continue;
      byDept.set(r.label, (byDept.get(r.label) ?? 0) + r.amountUsd);
    }
    const total = [...byDept.values()].reduce((s, v) => s + v, 0);
    if (total <= 0) return [];
    return [...byDept.entries()].map(([label, val], idx) => ({
      label,
      pct: Math.round((val / total) * 100),
      color: PALETTE[idx % PALETTE.length],
    }));
  }, [isLive, rows, t.reportsPage.costBuckets]);

  const netMarginLabel = useMemo(() => {
    if (!isLive) return '42.6%';
    const totals = monthlySeries.reduce(
      (acc, cur) => ({ revenue: acc.revenue + cur.revenue, cost: acc.cost + cur.cost }),
      { revenue: 0, cost: 0 },
    );
    if (totals.revenue <= 0) return '—';
    return `${(((totals.revenue - totals.cost) / totals.revenue) * 100).toFixed(1)}%`;
  }, [isLive, monthlySeries]);

  const maxValue = computeNiceAxisMax(
    monthlySeries.flatMap((item) => [item.revenue, item.cost]),
  );
  const yTicks = [0, maxValue / 2, maxValue];

  useGSAP(
    () => {
      if (monthlySeries.length === 0 && costSegments.length === 0) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (monthlySeries.length > 0) {
          gsap.from('.report-bar', {
            scaleY: 0,
            duration: 0.6,
            stagger: 0.04,
            ease: 'power3.out',
            transformOrigin: 'bottom center',
            clearProps: 'transform',
          });
        }
        if (costSegments.length > 0) {
          gsap.from('.donut-ring', {
            rotation: -35,
            scale: 0.9,
            opacity: 0,
            duration: 0.7,
            ease: 'power3.out',
            transformOrigin: '50% 50%',
            clearProps: 'transform,opacity',
          });
        }
      });
    },
    { scope: rootRef, dependencies: [monthlySeries.length, costSegments.length] },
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

        {monthlySeries.length === 0 ? (
          <p style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            {t.common.noResults}
          </p>
        ) : (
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
                    {formatCompactAxisTick(tick, currency, rates)}
                  </text>
                </g>
              );
            })}

            {monthlySeries.map((item, idx) => {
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
                  {isHovered && (() => {
                    const tooltipText = `${formatMoney(item.revenue, true)} / ${formatMoney(item.cost, true)}`;
                    const tooltipW = Math.max(112, tooltipText.length * 6.2 + 16);
                    const tooltipX = Math.min(446 - tooltipW, Math.max(40, groupX + 18 - tooltipW / 2));
                    return (
                      <g>
                        <rect
                          x={tooltipX}
                          y={4}
                          width={tooltipW}
                          height={22}
                          rx={6}
                          fill="#2d2c48"
                        />
                        <text
                          x={tooltipX + tooltipW / 2}
                          y={18}
                          textAnchor="middle"
                          fill="#fff"
                          fontSize="10"
                          fontWeight="600"
                        >
                          {tooltipText}
                        </text>
                      </g>
                    );
                  })()}
                </g>
              );
            })}
          </svg>
        )}
      </section>

      <section className={styles.chartCard} aria-labelledby="cost-mix-title">
        <div className={styles.chartHeader}>
          <h3 id="cost-mix-title" className={styles.chartTitle}>
            {t.reportsPage.costBreakdown}
          </h3>
        </div>

        {costSegments.length === 0 ? (
          <p style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            {t.common.noResults}
          </p>
        ) : (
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
                {costSegments.map((seg) => {
                  const segLength = (seg.pct / 100) * CIRCUMFERENCE;
                  const dashOffset = -((cumulativePct / 100) * CIRCUMFERENCE);
                  cumulativePct += seg.pct;

                  return (
                    <circle
                      key={seg.label}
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
                <p className={styles.donutValue}>{netMarginLabel}</p>
                <p className={styles.donutLabel}>{t.reportsPage.netMargin}</p>
              </div>
            </div>

            <ul className={styles.breakdownList}>
              {costSegments.map((seg) => (
                <li key={seg.label} className={styles.breakdownItem}>
                  <span className={styles.breakdownName}>
                    <span className={styles.dot} style={{ background: seg.color }} />
                    {seg.label}
                  </span>
                  <span className={styles.breakdownPct}>{seg.pct}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
