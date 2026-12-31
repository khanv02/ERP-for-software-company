'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
} from 'lucide-react';
import {
  type LeaveRequest,
  type PayrollPeriod,
  type TaskPriority,
  type TaskStatus,
} from '@erp/shared';
import { useLeaveRequestsQuery, usePayrollPeriodsQuery } from '@/features/hr/queries';
import { fetchTasks } from '@/features/projects/api';
import { INITIAL_DEV_TASKS } from '@/features/projects/kanban-board';
import type { InvoiceApiStatus } from '@/features/transactions/api';
import { useInvoicesQuery } from '@/features/transactions/queries';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import { erpKeys } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import styles from './calendar.module.css';

type EventCategory = 'leave' | 'payroll' | 'invoice' | 'task';

type EventTone =
  | 'leaveGreen'
  | 'leaveAmber'
  | 'payrollIndigo'
  | 'payrollAmber'
  | 'invoiceBlue'
  | 'invoiceRed'
  | 'taskPurple'
  | 'taskTeal';

interface CalendarEvent {
  id: string;
  sourceId: string;
  category: EventCategory;
  date: string; // YYYY-MM-DD
  title: string;
  subtitle: string;
  tone: EventTone;
  href: string | null;
}

const MONTH_NAMES = {
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  vi: [
    'Tháng 1',
    'Tháng 2',
    'Tháng 3',
    'Tháng 4',
    'Tháng 5',
    'Tháng 6',
    'Tháng 7',
    'Tháng 8',
    'Tháng 9',
    'Tháng 10',
    'Tháng 11',
    'Tháng 12',
  ],
} as const;

const WEEKDAY_NAMES = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  vi: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
} as const;

const TONE_CLASS: Record<EventTone, string> = {
  leaveGreen: styles.toneLeaveGreen,
  leaveAmber: styles.toneLeaveAmber,
  payrollIndigo: styles.tonePayrollIndigo,
  payrollAmber: styles.tonePayrollAmber,
  invoiceBlue: styles.toneInvoiceBlue,
  invoiceRed: styles.toneInvoiceRed,
  taskPurple: styles.toneTaskPurple,
  taskTeal: styles.toneTaskTeal,
};

const CATEGORY_META: Record<
  EventCategory,
  { en: string; vi: string; swatchClass: string }
> = {
  leave: { en: 'Leaves', vi: 'Nghỉ phép', swatchClass: styles.swatchLeave },
  payroll: { en: 'Payroll', vi: 'Kỳ lương', swatchClass: styles.swatchPayroll },
  invoice: { en: 'Invoices', vi: 'Hóa đơn', swatchClass: styles.swatchInvoice },
  task: { en: 'Tasks', vi: 'Công việc', swatchClass: styles.swatchTask },
};

const TASK_PRIORITY_LABELS: Record<TaskPriority, { en: string; vi: string }> = {
  urgent: { en: 'Urgent', vi: 'Khẩn cấp' },
  high: { en: 'High', vi: 'Cao' },
  medium: { en: 'Medium', vi: 'Trung bình' },
  low: { en: 'Low', vi: 'Thấp' },
};

const TASK_STATUS_LABELS: Record<TaskStatus, { en: string; vi: string }> = {
  todo: { en: 'To Do', vi: 'Cần làm' },
  in_progress: { en: 'In Progress', vi: 'Đang làm' },
  review: { en: 'In Review', vi: 'Đang duyệt' },
  done: { en: 'Done', vi: 'Hoàn thành' },
};

const LEAVE_TYPE_LABELS: Record<LeaveRequest['leaveType'], { en: string; vi: string }> = {
  annual: { en: 'Annual Leave', vi: 'Phép năm' },
  sick: { en: 'Sick Leave', vi: 'Nghỉ ốm' },
  unpaid: { en: 'Unpaid Leave', vi: 'Không lương' },
};

const PAYROLL_STATUS_LABELS: Record<PayrollPeriod['status'], { en: string; vi: string }> = {
  open: { en: 'Open', vi: 'Đang mở' },
  locked: { en: 'Locked', vi: 'Đã khóa' },
};

const APPROVAL_STATUS_LABELS: Record<LeaveRequest['status'], { en: string; vi: string }> = {
  draft: { en: 'Draft', vi: 'Nháp' },
  submitted: { en: 'Pending', vi: 'Chờ duyệt' },
  approved: { en: 'Approved', vi: 'Đã duyệt' },
  rejected: { en: 'Rejected', vi: 'Từ chối' },
  locked: { en: 'Locked', vi: 'Đã khóa' },
};

const INVOICE_STATUS_LABELS: Record<InvoiceApiStatus, { en: string; vi: string }> = {
  draft: { en: 'Draft', vi: 'Nháp' },
  submitted: { en: 'Pending', vi: 'Chờ duyệt' },
  approved: { en: 'Approved', vi: 'Đã duyệt' },
  rejected: { en: 'Rejected', vi: 'Từ chối' },
  locked: { en: 'Locked', vi: 'Đã khóa' },
  paid: { en: 'Paid', vi: 'Đã thanh toán' },
  reversed: { en: 'Reversed', vi: 'Đã hoàn hủy' },
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function toLocalIsoDate(date: Date): string {
  return formatIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseIsoParts(iso: string): [number, number, number] | null {
  if (!ISO_DATE_RE.test(iso)) return null;
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  if (!Number.isInteger(y) || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return [y, m - 1, d];
}

function expandDateRange(startIso: string, endIso: string): string[] {
  const startParts = parseIsoParts(startIso);
  const endParts = parseIsoParts(endIso);
  if (!startParts) return [];
  if (!endParts) return [startIso];

  const startMs = Date.UTC(startParts[0], startParts[1], startParts[2]);
  const endMs = Date.UTC(endParts[0], endParts[1], endParts[2]);
  if (endMs < startMs) return [startIso];

  const dayMs = 86_400_000;
  const spanDays = Math.min(Math.floor((endMs - startMs) / dayMs), 60);
  const dates: string[] = [];
  for (let i = 0; i <= spanDays; i += 1) {
    const dt = new Date(startMs + i * dayMs);
    dates.push(
      formatIsoDate(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
    );
  }
  return dates;
}

interface CalendarCell {
  iso: string;
  day: number;
  year: number;
  month: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(year, monthIndex, 1));
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  const baseMs = Date.UTC(year, monthIndex, 1 - startOffset);
  const dayMs = 86_400_000;

  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(baseMs + i * dayMs);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const d = dt.getUTCDate();
    cells.push({
      iso: formatIsoDate(y, m, d),
      day: d,
      year: y,
      month: m,
      inCurrentMonth: y === year && m === monthIndex,
    });
  }
  return cells;
}

export function CalendarView() {
  const { locale } = useLanguage();
  const { formatMoney } = useCurrency();
  const { role, me, isDevAuth, authLoading, authSessionKey, canAccess, hasPermission } = useRole();
  const canSeeInvoices = hasPermission('finance:invoices:read');
  const { data: leaveRequests } = useLeaveRequestsQuery();
  const { data: payrollPeriods } = usePayrollPeriodsQuery();
  const { data: invoices } = useInvoicesQuery(canSeeInvoices);

  // Deterministic SSR initial state (V11: never call new Date() in useState initializer)
  const [viewYear, setViewYear] = useState(2026);
  const [viewMonth, setViewMonth] = useState(11); // December 2026
  const [todayIso, setTodayIso] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const [enabledCategories, setEnabledCategories] = useState<Record<EventCategory, boolean>>({
    leave: true,
    payroll: true,
    invoice: true,
    task: true,
  });

  // Post-mount real clock sync (V11)
  useEffect(() => {
    const now = new Date();
    const iso = toLocalIsoDate(now);
    setTodayIso(iso);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(iso);
  }, []);

  const visibleCategories: EventCategory[] = canSeeInvoices
    ? ['leave', 'payroll', 'invoice', 'task']
    : ['leave', 'payroll', 'task'];

  const liveTasksEnabled =
    !isDevAuth && !authLoading && Boolean(me) && me?.status === 'active';

  const tasksQuery = useQuery({
    queryKey: erpKeys.tasksCalendar(authSessionKey),
    queryFn: () => fetchTasks(undefined, 100),
    enabled: liveTasksEnabled,
    staleTime: 30_000,
  });

  const tasks = isDevAuth ? INITIAL_DEV_TASKS : (tasksQuery.data?.data ?? []);

  const allEvents = useMemo<CalendarEvent[]>(() => {
    const items: CalendarEvent[] = [];
    const hrHref = canAccess('/hr')
      ? '/hr'
      : canAccess('/my-workspace')
        ? '/my-workspace/leaves'
        : null;
    const payrollHref = canAccess('/hr')
      ? '/hr'
      : canAccess('/my-workspace')
        ? '/my-workspace/payslips'
        : null;
    const txHref = canAccess('/transactions') ? '/transactions' : null;
    const canProjects = canAccess('/projects');

    // 1. Leave requests (approved/locked in green, submitted in amber; spans startDate..endDate)
    for (const lr of leaveRequests) {
      if (lr.status !== 'approved' && lr.status !== 'locked' && lr.status !== 'submitted') {
        continue;
      }
      const tone: EventTone = lr.status === 'submitted' ? 'leaveAmber' : 'leaveGreen';
      const dates = expandDateRange(lr.startDate, lr.endDate);
      const leaveTypeLabel = LEAVE_TYPE_LABELS[lr.leaveType][locale];
      const statusLabel = APPROVAL_STATUS_LABELS[lr.status][locale];
      const daysLabel =
        locale === 'vi' ? `${lr.days} ngày` : `${lr.days} ${lr.days === 1 ? 'day' : 'days'}`;
      for (const date of dates) {
        items.push({
          id: `leave:${lr.id}:${date}`,
          sourceId: `leave:${lr.id}`,
          category: 'leave',
          date,
          title: `${lr.employeeName} · ${leaveTypeLabel}`,
          subtitle: `${lr.startDate} → ${lr.endDate} (${daysLabel}) · ${statusLabel}${
            lr.reason ? ` — ${lr.reason}` : ''
          }`,
          tone,
          href: hrHref,
        });
      }
    }

    // 2. Payroll periods (end-of-month lock deadline / locked badge in indigo/amber)
    for (const period of payrollPeriods) {
      if (!ISO_DATE_RE.test(period.endDate)) continue;
      const isLocked = period.status === 'locked';
      const periodStatusLabel = PAYROLL_STATUS_LABELS[period.status][locale];
      items.push({
        id: `payroll:${period.id}`,
        sourceId: `payroll:${period.id}`,
        category: 'payroll',
        date: period.endDate,
        title: isLocked
          ? locale === 'vi'
            ? `Kỳ lương ${period.periodKey} (${periodStatusLabel})`
            : `Payroll ${period.periodKey} (${periodStatusLabel})`
          : locale === 'vi'
            ? `Hạn khóa lương: ${period.periodKey}`
            : `Payroll Lock Due: ${period.periodKey}`,
        subtitle: `${period.startDate} → ${period.endDate} · ${periodStatusLabel}`,
        tone: isLocked ? 'payrollIndigo' : 'payrollAmber',
        href: payrollHref,
      });
    }

    // 3. Invoices (visible only for admin | finance; due date or issue date in blue/red)
    if (canSeeInvoices) {
      for (const inv of invoices) {
        const invoiceDate = inv.dueDate ?? inv.date;
        if (!ISO_DATE_RE.test(invoiceDate)) continue;
        const dir = (inv.direction ?? 'ar').toUpperCase();
        const isAlertTone = inv.direction === 'ap' || inv.status === 'reversed';
        const invoiceStatusLabel = INVOICE_STATUS_LABELS[inv.status][locale];
        items.push({
          id: `invoice:${String(inv.id)}`,
          sourceId: `invoice:${String(inv.id)}`,
          category: 'invoice',
          date: invoiceDate,
          title: `${dir} · ${inv.recipient}`,
          subtitle: `${formatMoney(inv.totalUsd, true)} · ${invoiceStatusLabel}`,
          tone: isAlertTone ? 'invoiceRed' : 'invoiceBlue',
          href: txHref,
        });
      }
    }

    // 4. Project tasks with dueDate (purple for active, teal for done)
    for (const task of tasks) {
      if (!task.dueDate || !ISO_DATE_RE.test(task.dueDate)) continue;
      const priorityLabel = TASK_PRIORITY_LABELS[task.priority][locale];
      const taskStatusLabel = TASK_STATUS_LABELS[task.status][locale];
      items.push({
        id: `task:${task.id}`,
        sourceId: `task:${task.id}`,
        category: 'task',
        date: task.dueDate,
        title: `${task.projectCode}: ${task.title}`,
        subtitle: `${task.assigneeName || (locale === 'vi' ? 'Chưa giao' : 'Unassigned')} · ${priorityLabel} · ${taskStatusLabel}`,
        tone: task.status === 'done' ? 'taskTeal' : 'taskPurple',
        href: canProjects
          ? `/projects?tab=kanban&q=${encodeURIComponent(task.title)}`
          : `/my-workspace?q=${encodeURIComponent(task.title)}`,
      });
    }

    return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }, [canAccess, canSeeInvoices, formatMoney, invoices, leaveRequests, locale, payrollPeriods, tasks]);

  const filteredEvents = useMemo(
    () => allEvents.filter((ev) => enabledCategories[ev.category]),
    [allEvents, enabledCategories],
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date);
      if (list) {
        list.push(ev);
      } else {
        map.set(ev.date, [ev]);
      }
    }
    return map;
  }, [filteredEvents]);

  const currentMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;

  const monthCounts = useMemo(() => {
    const counts: Record<EventCategory, number> = {
      leave: 0,
      payroll: 0,
      invoice: 0,
      task: 0,
    };
    const seen = new Set<string>();
    for (const ev of allEvents) {
      if (!ev.date.startsWith(currentMonthPrefix)) continue;
      if (seen.has(ev.sourceId)) continue;
      seen.add(ev.sourceId);
      counts[ev.category] += 1;
    }
    return counts;
  }, [allEvents, currentMonthPrefix]);

  const visibleMonthTotal = visibleCategories.reduce(
    (sum, cat) => sum + (enabledCategories[cat] ? monthCounts[cat] : 0),
    0,
  );

  const upcomingEvents = useMemo(() => {
    const seen = new Set<string>();
    const deduped: CalendarEvent[] = [];
    for (const ev of filteredEvents) {
      if (seen.has(ev.sourceId)) continue;
      seen.add(ev.sourceId);
      deduped.push(ev);
    }
    if (todayIso) {
      const upcoming = deduped.filter((ev) => ev.date >= todayIso);
      if (upcoming.length > 0) return upcoming.slice(0, 8);
    }
    const inMonth = deduped.filter((ev) => ev.date.startsWith(currentMonthPrefix));
    if (inMonth.length > 0) return inMonth.slice(0, 8);
    return deduped.slice(-8).reverse();
  }, [currentMonthPrefix, filteredEvents, todayIso]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const allSelected = visibleCategories.every((cat) => enabledCategories[cat]);

  const toggleAll = () => {
    const next = !allSelected;
    setEnabledCategories({
      leave: next,
      payroll: next,
      invoice: next,
      task: next,
    });
  };

  const toggleCategory = (cat: EventCategory) => {
    setEnabledCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    const iso = toLocalIsoDate(now);
    setTodayIso(iso);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(iso);
  };

  const selectDateAndJump = (iso: string) => {
    const parts = parseIsoParts(iso);
    if (parts) {
      setViewYear(parts[0]);
      setViewMonth(parts[1]);
    }
    setSelectedDate(iso);
  };

  const selectedDayEvents = selectedDate ? (eventsByDate.get(selectedDate) ?? []) : [];

  return (
    <div className={styles.page}>
      <aside className={styles.sidebar} aria-label={locale === 'vi' ? 'Bộ lọc lịch' : 'Calendar Filters'}>
        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionTitleLeft}>
              <Filter size={15} aria-hidden />
              {locale === 'vi' ? 'Bộ lọc' : 'Filters'}
            </span>
          </h2>

          <div className={styles.filterList}>
            <button
              type="button"
              className={`${styles.filterBtn} ${allSelected ? styles.filterBtnActive : ''}`}
              aria-pressed={allSelected}
              onClick={toggleAll}
            >
              <span className={styles.filterLeft}>
                <span className={`${styles.swatch} ${styles.swatchAll}`} aria-hidden />
                <span>{locale === 'vi' ? 'Tất cả' : 'All'}</span>
              </span>
              <span className={styles.filterCount}>
                {visibleCategories.reduce((sum, cat) => sum + monthCounts[cat], 0)}
              </span>
            </button>

            {visibleCategories.map((cat) => {
              const meta = CATEGORY_META[cat];
              const active = enabledCategories[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  className={`${styles.filterBtn} ${active ? styles.filterBtnActive : ''}`}
                  aria-pressed={active}
                  onClick={() => toggleCategory(cat)}
                >
                  <span className={styles.filterLeft}>
                    <span className={`${styles.swatch} ${meta.swatchClass}`} aria-hidden />
                    <span>{meta[locale]}</span>
                  </span>
                  <span className={styles.filterCount}>{monthCounts[cat]}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionTitleLeft}>
              <Clock size={15} aria-hidden />
              {locale === 'vi' ? 'Sắp tới' : 'Upcoming'}
            </span>
          </h2>

          {upcomingEvents.length === 0 ? (
            <p className={styles.emptyText}>
              {locale === 'vi' ? 'Không có sự kiện.' : 'No events.'}
            </p>
          ) : (
            <div className={styles.upcomingList}>
              {upcomingEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  className={styles.upcomingItem}
                  title={`${ev.title} — ${ev.subtitle}`}
                  onClick={() => selectDateAndJump(ev.date)}
                >
                  <div className={styles.upcomingTop}>
                    <span className={`${styles.categoryBadge} ${TONE_CLASS[ev.tone]}`}>
                      {CATEGORY_META[ev.category][locale]}
                    </span>
                    <span className={styles.upcomingDate}>{ev.date}</span>
                  </div>
                  <span className={styles.upcomingTitle}>{ev.title}</span>
                  <span className={styles.upcomingSub}>{ev.subtitle}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </aside>

      <div className={styles.mainColumn}>
        <section className={styles.card} aria-labelledby="company-calendar-title">
          <div className={styles.calendarHeader}>
            <div className={styles.monthTitleGroup}>
              <h1 id="company-calendar-title" className={styles.monthTitle}>
                {MONTH_NAMES[locale][viewMonth]} {viewYear}
              </h1>
              <p className={styles.monthSubtitle}>
                {locale === 'vi'
                  ? `${visibleMonthTotal} sự kiện trong tháng`
                  : `${visibleMonthTotal} ${
                      visibleMonthTotal === 1 ? 'event' : 'events'
                    } this month`}
              </p>
            </div>

            <div className={styles.navControls}>
              <button
                type="button"
                className={styles.navBtn}
                onClick={goPrevMonth}
                aria-label={locale === 'vi' ? 'Tháng trước' : 'Previous month'}
              >
                <ChevronLeft size={16} aria-hidden />
              </button>
              <button
                type="button"
                className={`${styles.navBtn} ${styles.todayBtn}`}
                onClick={goToday}
              >
                {locale === 'vi' ? 'Hôm nay' : 'Today'}
              </button>
              <button
                type="button"
                className={styles.navBtn}
                onClick={goNextMonth}
                aria-label={locale === 'vi' ? 'Tháng sau' : 'Next month'}
              >
                <ChevronRight size={16} aria-hidden />
              </button>
            </div>
          </div>

          <div className={styles.weekdays} aria-hidden>
            {WEEKDAY_NAMES[locale].map((dayName) => (
              <div key={dayName} className={styles.weekday}>
                {dayName}
              </div>
            ))}
          </div>

          <div className={styles.grid}>
            {cells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.iso) ?? [];
              const isToday = todayIso === cell.iso;
              const isSelected = selectedDate === cell.iso;
              const shown = dayEvents.slice(0, 3);
              const overflow = dayEvents.length - shown.length;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${cell.iso}${
                    dayEvents.length > 0
                      ? `, ${dayEvents.length} ${locale === 'vi' ? 'sự kiện' : 'events'}`
                      : ''
                  }`}
                  className={`${styles.dayCell} ${
                    !cell.inCurrentMonth ? styles.dayOutside : ''
                  } ${isSelected ? styles.daySelected : ''}`}
                  onClick={() => selectDateAndJump(cell.iso)}
                >
                  <div className={styles.dayTop}>
                    <span className={`${styles.dayNum} ${isToday ? styles.dayTodayNum : ''}`}>
                      {cell.day}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className={styles.dayCountDot}>{dayEvents.length}</span>
                    )}
                  </div>

                  {shown.length > 0 && (
                    <div className={styles.pills}>
                      {shown.map((ev) => (
                        <span
                          key={ev.id}
                          className={`${styles.pill} ${TONE_CLASS[ev.tone]}`}
                          title={`${ev.title} — ${ev.subtitle}`}
                        >
                          {ev.title}
                        </span>
                      ))}
                      {overflow > 0 && (
                        <span className={styles.morePill}>
                          +{overflow} {locale === 'vi' ? 'khác' : 'more'}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className={styles.card} aria-live="polite">
          <div className={styles.detailHeader}>
            <h2 className={styles.detailTitle}>
              <CalendarIcon
                size={15}
                aria-hidden
                style={{ verticalAlign: '-2px', marginRight: 8 }}
              />
              {selectedDate
                ? locale === 'vi'
                  ? `Ngày ${selectedDate}`
                  : `Events · ${selectedDate}`
                : locale === 'vi'
                  ? 'Chọn ngày để xem'
                  : 'Select a day'}
            </h2>
            {selectedDate && (
              <span className={styles.filterCount}>{selectedDayEvents.length}</span>
            )}
          </div>

          {!selectedDate || selectedDayEvents.length === 0 ? (
            <p className={styles.emptyText}>
              {locale === 'vi'
                ? 'Không có sự kiện.'
                : 'No events on this day.'}
            </p>
          ) : (
            <div className={styles.detailList}>
              {selectedDayEvents.map((ev) => (
                <article key={ev.id} className={styles.detailRow}>
                  <div className={styles.detailMain}>
                    <div className={styles.detailTop}>
                      <span className={`${styles.categoryBadge} ${TONE_CLASS[ev.tone]}`}>
                        {CATEGORY_META[ev.category][locale]}
                      </span>
                      <h3 className={styles.detailEventTitle}>{ev.title}</h3>
                    </div>
                    <p className={styles.detailEventSub}>{ev.subtitle}</p>
                  </div>

                  {ev.href && (
                    <Link href={ev.href} className={styles.detailLink}>
                      <span>{locale === 'vi' ? 'Mở' : 'Open'}</span>
                      <ExternalLink size={12} aria-hidden />
                    </Link>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
