'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react';
import { fetchReports } from '@/features/reports/api';
import { formatCompactAxisTick } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import styles from './dashboard.module.css';

gsap.registerPlugin(useGSAP);

interface PnlPeriodPoint {
  period: string;
  revenue: number;
  expense: number;
}

const DEV_PNL_SERIES: readonly PnlPeriodPoint[] = [
  { period: '2026-06', revenue: 15400, expense: 9200 },
  { period: '2026-07', revenue: 16200, expense: 9800 },
  { period: '2026-08', revenue: 18400, expense: 10600 },
  { period: '2026-09', revenue: 17100, expense: 10200 },
  { period: '2026-10', revenue: 19800, expense: 11100 },
  { period: '2026-11', revenue: 20600, expense: 11500 },
  { period: '2026-12', revenue: 22900, expense: 12100 },
];

const SHORT_EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const SVG_W = 540;
const SVG_H = 248;
const PLOT_LEFT = 54;
const PLOT_RIGHT = 524;
const ZERO_Y = 118;
const HALF_H = 92;
const BAR_GAP = 3;
const BAR_WIDTH = 16;

function computeNiceAxisMax(values: readonly number[]): number {
  const peak = Math.max(0, ...values);
  const step = peak < 1000 ? 250 : peak < 5000 ? 1000 : 5000;
  return Math.max(step * 2, Math.ceil((peak * 1.15) / step) * step);
}

function formatPeriodTick(period: string, locale: 'en' | 'vi'): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return period;
  return locale === 'vi' ? `Th${monthIdx + 1}` : SHORT_EN_MONTHS[monthIdx];
}

export function RevenueReportCard() {
  const { locale, t } = useLanguage();
  const { role, isDevAuth, hasPermission } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const { currency, rates, formatMoney } = useCurrency();
  const rootRef = useRef<HTMLElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const { data: livePnl } = useQuery({
    queryKey: erpKeys.reports(role, authSessionKey, 'pnl'),
    queryFn: () => fetchReports('pnl'),
    enabled: liveReady && hasPermission('reports:finance'),
  });

  const series = useMemo<readonly PnlPeriodPoint[]>(() => {
    if (isDevAuth) return DEV_PNL_SERIES;
    const rows = livePnl?.data ?? [];
    const byPeriod = new Map<string, PnlPeriodPoint>();
    for (const row of rows) {
      if (row.kind !== 'pnl') continue;
      const entry = byPeriod.get(row.period) ?? {
        period: row.period,
        revenue: 0,
        expense: 0,
      };
      if (row.accountType === 'revenue') {
        entry.revenue += row.amountUsd;
      } else if (row.accountType === 'expense') {
        entry.expense += row.amountUsd;
      }
      byPeriod.set(row.period, entry);
    }
    return [...byPeriod.values()]
      .sort((a, b) => a.period.localeCompare(b.period))
      .slice(-7);
  }, [isDevAuth, livePnl]);

  const totals = useMemo(() => {
    const totalRevenue = series.reduce((sum, p) => sum + p.revenue, 0);
    const totalExpense = series.reduce((sum, p) => sum + p.expense, 0);
    const netProfit = totalRevenue - totalExpense;
    const netMarginPct =
      totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : null;
    const totalVolume = Math.max(0, totalRevenue) + Math.max(0, totalExpense);
    const revenueSharePct =
      totalVolume > 0 ? Math.round((Math.max(0, totalRevenue) / totalVolume) * 100) : 50;

    return {
      totalRevenue,
      totalExpense,
      netProfit,
      netMarginPct,
      revenueSharePct,
    };
  }, [series]);

  const maxVal = useMemo(
    () =>
      computeNiceAxisMax(
        series.flatMap((item) => [Math.abs(item.revenue), Math.abs(item.expense)]),
      ),
    [series],
  );

  const yTicks = [maxVal, maxVal / 2, 0, -maxVal / 2, -maxVal];
  const plotWidth = PLOT_RIGHT - PLOT_LEFT;
  const periodRangeLabel =
    series.length > 1
      ? `${series[0].period} – ${series[series.length - 1].period}`
      : series.length === 1
        ? series[0].period
        : '—';

  useGSAP(
    () => {
      if (series.length === 0) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.rev-bar-up', {
          scaleY: 0,
          duration: 0.32,
          stagger: 0.02,
          ease: 'power2.out',
          transformOrigin: '50% 100%',
          clearProps: 'transform',
        });
        gsap.from('.rev-bar-down', {
          scaleY: 0,
          duration: 0.32,
          stagger: 0.02,
          delay: 0.04,
          ease: 'power2.out',
          transformOrigin: '50% 0%',
          clearProps: 'transform',
        });
      });
    },
    { scope: rootRef, dependencies: [series.length] },
  );

  const hoveredItem = hoveredIdx !== null ? series[hoveredIdx] ?? null : null;
  const hoveredCenterPct =
    hoveredIdx !== null && series.length > 0
      ? Math.min(
          84,
          Math.max(
            16,
            ((PLOT_LEFT + ((hoveredIdx + 0.5) * plotWidth) / series.length) / SVG_W) * 100,
          ),
        )
      : 50;

  return (
    <section
      ref={rootRef}
      className={`${styles.card} ${styles.revenueReport}`}
      aria-labelledby="revenue-report-title"
    >
      <div className={styles.revenueChartPane}>
        <div className={styles.revenueHeader}>
          <div>
            <h2 id="revenue-report-title" className={styles.cardTitle}>
              {t.dashboard.revenueReportTitle}
            </h2>
            <p className={styles.revenueSubtitle}>
              {t.dashboard.revenueReportSubtitle}
            </p>
          </div>
          <div className={styles.revenueLegend}>
            <span className={styles.revenueLegendItem}>
              <span className={`${styles.legendDot} ${styles.legendDotEarning}`} />
              {t.dashboard.earning}
            </span>
            <span className={styles.revenueLegendItem}>
              <span className={`${styles.legendDot} ${styles.legendDotExpense}`} />
              {t.dashboard.expense}
            </span>
          </div>
        </div>

        {series.length === 0 ? (
          <div className={styles.revenueEmpty}>{t.common.noResults}</div>
        ) : (
          <div className={styles.revenueSvgWrap}>
            {hoveredItem && (
              <div
                className={styles.revenueTooltip}
                style={{ left: `${hoveredCenterPct}%` }}
                role="status"
                aria-live="polite"
              >
                <div className={styles.revenueTooltipPeriod}>{hoveredItem.period}</div>
                <div className={styles.revenueTooltipRow}>
                  <span className={`${styles.legendDot} ${styles.legendDotEarning}`} />
                  <span>{t.dashboard.earning}</span>
                  <strong className={styles.tabular}>
                    +{formatMoney(hoveredItem.revenue, true)}
                  </strong>
                </div>
                <div className={styles.revenueTooltipRow}>
                  <span className={`${styles.legendDot} ${styles.legendDotExpense}`} />
                  <span>{t.dashboard.expense}</span>
                  <strong className={styles.tabular}>
                    -{formatMoney(hoveredItem.expense, true)}
                  </strong>
                </div>
                <div className={styles.revenueTooltipNet}>
                  <span>{t.dashboard.netProfit}</span>
                  <strong className={styles.tabular}>
                    {formatMoney(hoveredItem.revenue - hoveredItem.expense, true)}
                  </strong>
                </div>
              </div>
            )}

            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className={styles.revenueSvg}
              role="img"
              aria-label={t.dashboard.revenueReportAria}
            >
              {yTicks.map((tick) => {
                const y = ZERO_Y - (tick / maxVal) * HALF_H;
                const isZero = tick === 0;
                return (
                  <g key={tick}>
                    <line
                      x1={PLOT_LEFT}
                      y1={y}
                      x2={PLOT_RIGHT}
                      y2={y}
                      className={isZero ? styles.revenueZeroLine : styles.revenueGridLine}
                    />
                    <text
                      x={PLOT_LEFT - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      className={styles.chartAxis}
                    >
                      {formatCompactAxisTick(tick, currency, rates)}
                    </text>
                  </g>
                );
              })}

              {series.map((item, idx) => {
                const slotWidth = plotWidth / series.length;
                const centerX = PLOT_LEFT + (idx + 0.5) * slotWidth;
                const revHeight = Math.max(
                  0,
                  (Math.max(0, item.revenue) / maxVal) * (HALF_H - BAR_GAP),
                );
                const expHeight = Math.max(
                  0,
                  (Math.max(0, item.expense) / maxVal) * (HALF_H - BAR_GAP),
                );
                const isHovered = hoveredIdx === idx;
                const bandWidth = Math.min(48, slotWidth * 0.72);

                return (
                  <g
                    key={item.period}
                    className={styles.revenueColGroup}
                    tabIndex={0}
                    aria-label={`${item.period}: ${t.dashboard.earning} ${formatMoney(item.revenue, true)}, ${t.dashboard.expense} ${formatMoney(item.expense, true)}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                  >
                    <rect
                      x={centerX - bandWidth / 2}
                      y={ZERO_Y - HALF_H - 4}
                      width={bandWidth}
                      height={HALF_H * 2 + 12}
                      rx={10}
                      className={`${styles.revenueHoverBand} ${isHovered ? styles.revenueHoverBandActive : ''}`}
                    />
                    {revHeight > 0 && (
                      <rect
                        className={`rev-bar-up ${styles.revenueBarEarning} ${isHovered ? styles.revenueBarActive : ''}`}
                        x={centerX - BAR_WIDTH / 2}
                        y={ZERO_Y - BAR_GAP - revHeight}
                        width={BAR_WIDTH}
                        height={revHeight}
                        rx={6}
                      />
                    )}
                    {expHeight > 0 && (
                      <rect
                        className={`rev-bar-down ${styles.revenueBarExpense} ${isHovered ? styles.revenueBarActive : ''}`}
                        x={centerX - BAR_WIDTH / 2}
                        y={ZERO_Y + BAR_GAP}
                        width={BAR_WIDTH}
                        height={expHeight}
                        rx={6}
                      />
                    )}
                    <text
                      x={centerX}
                      y={SVG_H - 8}
                      textAnchor="middle"
                      className={`${styles.chartAxis} ${isHovered ? styles.revenueAxisActive : ''}`}
                    >
                      {formatPeriodTick(item.period, locale)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      <div className={styles.revenueSummaryPane}>
        <span className={`${styles.periodChip} ${styles.tabular}`}>
          {periodRangeLabel}
        </span>

        <div className={styles.netHeroBlock}>
          <p className={styles.netHeroLabel}>{t.dashboard.netProfit}</p>
          <p
            className={`${styles.netHeroValue} ${styles.tabular} ${currency === 'VND' ? styles.netHeroValueCompact : ''}`}
          >
            {formatMoney(totals.netProfit, true)}
          </p>
          <div
            className={`${styles.marginPill} ${
              totals.netMarginPct !== null && totals.netMarginPct < 0
                ? styles.marginPillNegative
                : styles.marginPillPositive
            }`}
          >
            {totals.netMarginPct !== null && totals.netMarginPct < 0 ? (
              <TrendingDown size={14} aria-hidden />
            ) : (
              <TrendingUp size={14} aria-hidden />
            )}
            <span className={styles.tabular}>
              {totals.netMarginPct !== null
                ? `${totals.netMarginPct >= 0 ? '+' : ''}${totals.netMarginPct.toFixed(1)}%`
                : '—'}
            </span>
            <span>{t.dashboard.netMargin}</span>
          </div>
        </div>

        <div className={styles.revenueBreakdown}>
          <div className={styles.revenueBreakdownRow}>
            <span className={styles.revenueBreakdownLabel}>
              <span className={`${styles.legendDot} ${styles.legendDotEarning}`} />
              {t.dashboard.totalRevenue}
            </span>
            <strong className={`${styles.revenueBreakdownVal} ${styles.tabular}`}>
              {formatMoney(totals.totalRevenue, true)}
            </strong>
          </div>
          <div className={styles.revenueBreakdownRow}>
            <span className={styles.revenueBreakdownLabel}>
              <span className={`${styles.legendDot} ${styles.legendDotExpense}`} />
              {t.dashboard.totalExpense}
            </span>
            <strong className={`${styles.revenueBreakdownVal} ${styles.tabular}`}>
              {formatMoney(totals.totalExpense, true)}
            </strong>
          </div>
          <div className={styles.revenueRatioTrack} aria-hidden>
            <div
              className={styles.revenueRatioEarning}
              style={{ width: `${totals.revenueSharePct}%` }}
            />
          </div>
        </div>

        <Link href="/reports" className={styles.revenueCta}>
          <span>{t.dashboard.viewFullReports}</span>
          <ArrowRight size={15} aria-hidden />
        </Link>
      </div>
    </section>
  );
}
