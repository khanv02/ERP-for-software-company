'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Banknote,
  Bell,
  CalendarDays,
  CheckCheck,
  Clock,
  FileText,
  Mail,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationSummary } from '@erp/shared';
import { fetchNotificationSummary } from '@/features/reports/api';
import { useDevMockStore } from '@/lib/dev-mock-store';
import { useLanguage } from '@/lib/i18n';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import styles from './app-shell.module.css';

type FeedTone = 'amber' | 'blue' | 'emerald' | 'red' | 'indigo';

interface FeedItem {
  id: string;
  title: string;
  meta: string;
  href: string;
  tone: FeedTone;
  icon: LucideIcon;
}

const TONE_CLASS: Record<FeedTone, string> = {
  amber: styles.feedIconAmber,
  blue: styles.feedIconBlue,
  emerald: styles.feedIconEmerald,
  red: styles.feedIconRed,
  indigo: styles.feedIconIndigo,
};

export interface TopbarFeedsProps {
  openPopover: 'mail' | 'notifications' | 'role' | null;
  setOpenPopover: React.Dispatch<
    React.SetStateAction<'mail' | 'notifications' | 'role' | null>
  >;
}

export function TopbarFeeds({ openPopover, setOpenPopover }: TopbarFeedsProps) {
  const { locale, t } = useLanguage();
  const { role, profile, isDevAuth, hasPermission } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const devStore = useDevMockStore();
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());

  const { data: liveNotifSummary } = useQuery({
    queryKey: erpKeys.notificationSummary(role, authSessionKey),
    queryFn: fetchNotificationSummary,
    enabled: liveReady,
  });

  const summary = useMemo<NotificationSummary>(() => {
    if (!isDevAuth) {
      return (
        liveNotifSummary?.data ?? {
          pendingLeaves: 0,
          pendingTimesheets: 0,
          pendingInvoices: 0,
          myRejectedCount: 0,
          mySubmittedCount: 0,
          latestLockedPeriodKey: null,
          latestOpenPeriodKey: null,
        }
      );
    }
    return {
      pendingLeaves: devStore.leaveRequests.filter((l) => l.status === 'submitted').length,
      pendingTimesheets: devStore.timesheets.filter((ts) => ts.status === 'submitted').length,
      pendingInvoices: devStore.invoices.filter((inv) => inv.status === 'submitted').length,
      myRejectedCount:
        devStore.leaveRequests.filter(
          (l) => l.employeeId === profile.profileId && l.status === 'rejected',
        ).length +
        devStore.timesheets.filter(
          (ts) => ts.employeeId === profile.profileId && ts.status === 'rejected',
        ).length,
      mySubmittedCount:
        devStore.leaveRequests.filter(
          (l) => l.employeeId === profile.profileId && l.status === 'submitted',
        ).length +
        devStore.timesheets.filter(
          (ts) => ts.employeeId === profile.profileId && ts.status === 'submitted',
        ).length,
      latestLockedPeriodKey:
        devStore.payrollPeriods.find((p) => p.status === 'locked')?.periodKey ?? null,
      latestOpenPeriodKey:
        devStore.payrollPeriods.find((p) => p.status === 'open')?.periodKey ?? null,
    };
  }, [
    devStore.invoices,
    devStore.leaveRequests,
    devStore.payrollPeriods,
    devStore.timesheets,
    isDevAuth,
    liveNotifSummary,
    profile.profileId,
  ]);

  const notifications = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];

    if (summary.myRejectedCount > 0) {
      items.push({
        id: `notif-rejected-${summary.myRejectedCount}`,
        title:
          locale === 'vi'
            ? `${summary.myRejectedCount} mục bị từ chối`
            : `${summary.myRejectedCount} rejected item(s)`,
        meta: locale === 'vi' ? 'Cá nhân · Cần xử lý' : 'Workspace · Action needed',
        href: '/my-workspace',
        tone: 'red',
        icon: AlertCircle,
      });
    }

    if (hasPermission('hr:leaves:approve') && summary.pendingLeaves > 0) {
      items.push({
        id: `notif-leaves-${summary.pendingLeaves}`,
        title:
          locale === 'vi'
            ? `${summary.pendingLeaves} đơn phép chờ duyệt`
            : `${summary.pendingLeaves} leave request(s) pending`,
        meta: locale === 'vi' ? 'Nhân sự · HR' : 'HR',
        href: '/hr',
        tone: 'amber',
        icon: CalendarDays,
      });
    }

    if (
      (hasPermission('projects:manage_all') || hasPermission('projects:manage_own')) &&
      summary.pendingTimesheets > 0
    ) {
      items.push({
        id: `notif-ts-${summary.pendingTimesheets}`,
        title:
          locale === 'vi'
            ? `${summary.pendingTimesheets} timesheet chờ duyệt`
            : `${summary.pendingTimesheets} timesheet(s) pending`,
        meta: locale === 'vi' ? 'Dự án · PM' : 'Projects',
        href: '/projects',
        tone: 'blue',
        icon: Clock,
      });
    }

    if (
      (hasPermission('finance:invoices:approve') || hasPermission('finance:invoices:read')) &&
      summary.pendingInvoices > 0
    ) {
      items.push({
        id: `notif-inv-${summary.pendingInvoices}`,
        title:
          locale === 'vi'
            ? `${summary.pendingInvoices} hóa đơn chờ duyệt`
            : `${summary.pendingInvoices} invoice(s) pending`,
        meta: locale === 'vi' ? 'Tài chính · Giao dịch' : 'Transactions',
        href: '/transactions',
        tone: 'emerald',
        icon: FileText,
      });
    }

    if (!hasPermission('reports:dashboard') && summary.mySubmittedCount > 0) {
      items.push({
        id: `notif-my-${summary.mySubmittedCount}`,
        title:
          locale === 'vi'
            ? `${summary.mySubmittedCount} yêu cầu chờ duyệt`
            : `${summary.mySubmittedCount} pending submission(s)`,
        meta: locale === 'vi' ? 'Cá nhân' : 'Workspace',
        href: '/my-workspace',
        tone: 'indigo',
        icon: Clock,
      });
    }

    return items;
  }, [hasPermission, locale, summary]);

  const messages = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];
    if (summary.latestLockedPeriodKey) {
      items.push({
        id: `mail-payroll-${summary.latestLockedPeriodKey}`,
        title:
          locale === 'vi'
            ? `Đã chốt kỳ lương ${summary.latestLockedPeriodKey}`
            : `Payroll ${summary.latestLockedPeriodKey} locked`,
        meta: 'HR',
        href:
          hasPermission('hr:payroll:manage') || hasPermission('hr:profiles:read')
            ? '/hr'
            : '/my-workspace/payslips',
        tone: 'emerald',
        icon: Banknote,
      });
    }
    if (summary.latestOpenPeriodKey) {
      items.push({
        id: `mail-open-${summary.latestOpenPeriodKey}`,
        title:
          locale === 'vi'
            ? `Nộp timesheet kỳ ${summary.latestOpenPeriodKey}`
            : `Timesheet due · ${summary.latestOpenPeriodKey}`,
        meta: locale === 'vi' ? 'PMO · Nhắc việc' : 'PMO · Reminder',
        href: !hasPermission('reports:dashboard') ? '/my-workspace/timesheets' : '/my-workspace',
        tone: 'indigo',
        icon: CalendarDays,
      });
    }
    return items;
  }, [hasPermission, locale, summary.latestLockedPeriodKey, summary.latestOpenPeriodKey]);

  const unreadNotifs = notifications.filter((item) => !readIds.has(item.id)).length;
  const unreadMails = messages.filter((item) => !readIds.has(item.id)).length;

  const markAllRead = (items: FeedItem[]) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const item of items) next.add(item.id);
      return next;
    });
  };

  const hasDashboard = hasPermission('reports:dashboard');
  const notifFooterHref = hasDashboard ? '/reports' : '/my-workspace';
  const notifFooterLabel = hasDashboard
    ? locale === 'vi'
      ? 'Mở Báo cáo'
      : 'Open Reports'
    : locale === 'vi'
      ? 'Mở Cá nhân'
      : 'Open Workspace';

  return (
    <>
      <div className={styles.popoverWrap}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={
            unreadMails > 0 ? `${t.topbar.messages} (${unreadMails})` : t.topbar.messages
          }
          aria-expanded={openPopover === 'mail'}
          onClick={() => setOpenPopover((cur) => (cur === 'mail' ? null : 'mail'))}
        >
          <Mail size={19} aria-hidden />
          {unreadMails > 0 && (
            <span className={styles.badgeCount} aria-hidden>
              {unreadMails > 99 ? '99+' : unreadMails}
            </span>
          )}
        </button>

        {openPopover === 'mail' && (
          <div
            className={styles.popoverPanel}
            data-popover-panel
            role="dialog"
            aria-label={t.topbar.messages}
          >
            <div className={styles.popoverHeader}>
              <div className={styles.popoverHeaderTitle}>
                <span>{t.topbar.messages}</span>
                {unreadMails > 0 && (
                  <span className={styles.popoverCountPill}>
                    {unreadMails} {locale === 'vi' ? 'mới' : 'New'}
                  </span>
                )}
              </div>
              {unreadMails > 0 && (
                <button
                  type="button"
                  className={styles.popoverMarkBtn}
                  onClick={() => markAllRead(messages)}
                  title={locale === 'vi' ? 'Đánh dấu tất cả đã đọc' : 'Mark all as read'}
                >
                  <CheckCheck size={14} aria-hidden />
                  <span>{locale === 'vi' ? 'Đọc hết' : 'Mark all'}</span>
                </button>
              )}
            </div>

            {messages.length === 0 ? (
              <p className={styles.popoverEmpty}>
                {locale === 'vi' ? 'Không có tin nhắn mới' : 'No new messages'}
              </p>
            ) : (
              <ul className={styles.popoverList}>
                {messages.map((item) => {
                  const Icon = item.icon;
                  const unread = !readIds.has(item.id);
                  return (
                    <li key={item.id} data-popover-item>
                      <Link
                        href={item.href}
                        className={`${styles.popoverItem} ${unread ? styles.popoverItemUnread : ''}`}
                        onClick={() => {
                          setReadIds((prev) => new Set(prev).add(item.id));
                          setOpenPopover(null);
                        }}
                      >
                        <span
                          className={`${styles.feedIcon} ${TONE_CLASS[item.tone]}`}
                          aria-hidden
                        >
                          <Icon size={15} />
                        </span>
                        <span className={styles.popoverItemBody}>
                          <span className={styles.popoverItemTitle}>{item.title}</span>
                          <span className={styles.popoverItemMeta}>{item.meta}</span>
                        </span>
                        {unread && <span className={styles.unreadItemDot} aria-hidden />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className={styles.popoverFooter}>
              <Link
                href="/calendar"
                className={styles.popoverFooterLink}
                onClick={() => setOpenPopover(null)}
              >
                {locale === 'vi' ? 'Mở Lịch công ty' : 'Open Calendar'}
              </Link>
            </div>
          </div>
        )}
      </div>

      <div className={styles.popoverWrap}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={
            unreadNotifs > 0
              ? `${t.topbar.notifications} (${unreadNotifs})`
              : t.topbar.notifications
          }
          aria-expanded={openPopover === 'notifications'}
          onClick={() =>
            setOpenPopover((cur) => (cur === 'notifications' ? null : 'notifications'))
          }
        >
          <Bell size={19} aria-hidden />
          {unreadNotifs > 0 && (
            <span className={styles.badgeCount} aria-hidden>
              {unreadNotifs > 99 ? '99+' : unreadNotifs}
            </span>
          )}
        </button>

        {openPopover === 'notifications' && (
          <div
            className={styles.popoverPanel}
            data-popover-panel
            role="dialog"
            aria-label={t.topbar.notifications}
          >
            <div className={styles.popoverHeader}>
              <div className={styles.popoverHeaderTitle}>
                <span>{t.topbar.notifications}</span>
                {unreadNotifs > 0 && (
                  <span className={styles.popoverCountPill}>
                    {unreadNotifs} {locale === 'vi' ? 'mới' : 'New'}
                  </span>
                )}
              </div>
              {unreadNotifs > 0 && (
                <button
                  type="button"
                  className={styles.popoverMarkBtn}
                  onClick={() => markAllRead(notifications)}
                  title={locale === 'vi' ? 'Đánh dấu tất cả đã đọc' : 'Mark all as read'}
                >
                  <CheckCheck size={14} aria-hidden />
                  <span>{locale === 'vi' ? 'Đọc hết' : 'Mark all'}</span>
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className={styles.popoverEmpty}>
                {locale === 'vi' ? 'Không có thông báo mới' : 'All caught up'}
              </p>
            ) : (
              <ul className={styles.popoverList}>
                {notifications.map((item) => {
                  const Icon = item.icon;
                  const unread = !readIds.has(item.id);
                  return (
                    <li key={item.id} data-popover-item>
                      <Link
                        href={item.href}
                        className={`${styles.popoverItem} ${unread ? styles.popoverItemUnread : ''}`}
                        onClick={() => {
                          setReadIds((prev) => new Set(prev).add(item.id));
                          setOpenPopover(null);
                        }}
                      >
                        <span
                          className={`${styles.feedIcon} ${TONE_CLASS[item.tone]}`}
                          aria-hidden
                        >
                          <Icon size={15} />
                        </span>
                        <span className={styles.popoverItemBody}>
                          <span className={styles.popoverItemTitle}>{item.title}</span>
                          <span className={styles.popoverItemMeta}>{item.meta}</span>
                        </span>
                        {unread && <span className={styles.unreadItemDot} aria-hidden />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className={styles.popoverFooter}>
              <Link
                href={notifFooterHref}
                className={styles.popoverFooterLink}
                onClick={() => setOpenPopover(null)}
              >
                {notifFooterLabel}
              </Link>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
