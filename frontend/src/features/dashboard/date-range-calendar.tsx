'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import styles from './dashboard.module.css';

type Range = { start: Date | null; end: Date | null };

const DEFAULT_VIEW = { year: 2026, month: 11 };

export function DateRangeCalendar() {
  const { t } = useLanguage();
  const [view, setView] = useState(DEFAULT_VIEW);
  const [range, setRange] = useState<Range>({ start: null, end: null });

  useEffect(() => {
    const now = new Date();
    setView({ year: now.getFullYear(), month: now.getMonth() });
  }, []);

  const shiftMonth = (delta: number) =>
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  const shiftYear = (delta: number) => setView((v) => ({ ...v, year: v.year + delta }));

  const selectDay = (date: Date) =>
    setRange(({ start, end }) =>
      !start || end || date.getTime() < start.getTime()
        ? { start: date, end: null }
        : { start, end: date },
    );

  const firstWeekday = new Date(view.year, view.month, 1).getDay();
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(view.year, view.month, i + 1)),
  ];

  const startT = range.start?.getTime();
  const endT = range.end?.getTime() ?? startT;

  return (
    <section
      className={`${styles.card} ${styles.calendar}`}
      aria-label={t.dashboard.dateRangeFilter}
    >
      <div className={styles.calHeader}>
        <div className={styles.calNav}>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => shiftMonth(-1)}
            aria-label={t.dashboard.prevMonth}
          >
            <ChevronLeft size={18} />
          </button>
          <span className={styles.calMonthLabel}>{t.dashboard.months[view.month]}</span>
          <button
            type="button"
            className={`${styles.iconButton} ${styles.iconButtonAccent}`}
            onClick={() => shiftMonth(1)}
            aria-label={t.dashboard.nextMonth}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className={styles.calNav}>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => shiftYear(-1)}
            aria-label={t.dashboard.prevYear}
          >
            <ChevronLeft size={18} />
          </button>
          <span className={styles.calYearLabel}>{view.year}</span>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => shiftYear(1)}
            aria-label={t.dashboard.nextYear}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className={styles.weekdays}>
        {t.dashboard.weekdays.map((day, i) => (
          <span key={i}>{day}</span>
        ))}
      </div>

      <div className={styles.days}>
        {cells.map((date, index) => {
          if (!date) return <span key={`blank-${index}`} />;

          const time = date.getTime();
          const isEdge = time === startT || time === endT;
          const inRange =
            startT !== undefined && endT !== undefined && time >= startT && time <= endT;
          const col = index % 7;
          const className = [
            styles.day,
            inRange && styles.dayInRange,
            inRange && (time === startT || col === 0 || date.getDate() === 1) && styles.rangeLeft,
            inRange && (time === endT || col === 6 || date.getDate() === daysInMonth) && styles.rangeRight,
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={time}
              type="button"
              className={className}
              onClick={() => selectDay(date)}
              aria-pressed={inRange}
            >
              <span className={isEdge ? styles.dayEdge : undefined}>{date.getDate()}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.calActions}>
        <button
          type="button"
          className={styles.btnOutline}
          onClick={() => setRange({ start: null, end: null })}
        >
          {t.dashboard.cancel}
        </button>
        {/* TODO: wire filter action to backend transactions query */}
        <button
          type="button"
          className={styles.btnPrimary}
          disabled
          title={t.common.comingSoon}
        >
          {t.dashboard.filter}
        </button>
      </div>
    </section>
  );
}
