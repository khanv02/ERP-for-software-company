'use client';

import Link from 'next/link';
import { Briefcase, CalendarDays, Clock, Mail, Receipt, ShieldCheck } from 'lucide-react';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import { useLanguage } from '@/lib/i18n';
import type { PayslipRow } from './payslips-panel';

interface ProfilePanelProps {
  displayName: string;
  initial: string;
  accent: string;
  roleLabel: string;
  email: string;
  position: string;
  hourlyRateUsd: number;
  leaveBalance: number;
  status: string;
  latestPayslip: PayslipRow | null;
}

export function ProfilePanel({
  displayName,
  initial,
  accent,
  roleLabel,
  email,
  position,
  hourlyRateUsd,
  leaveBalance,
  status,
  latestPayslip,
}: ProfilePanelProps) {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();

  const cardStyle = {
    padding: 16,
    borderRadius: 12,
    border: '1px solid var(--border-subtle)',
  } as const;

  const labelRowStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    opacity: 0.72,
    fontSize: 12.5,
  } as const;

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
          padding: 18,
          borderRadius: 14,
          background: 'var(--bg-subtle, rgba(99, 102, 241, 0.06))',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <span
          style={{
            width: 56,
            height: 56,
            borderRadius: 16,
            display: 'grid',
            placeItems: 'center',
            fontSize: 22,
            fontWeight: 700,
            color: '#ffffff',
            background: accent,
            flexShrink: 0,
          }}
          aria-hidden
        >
          {initial}
        </span>
        <div style={{ flex: '1 1 220px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{displayName}</h3>
            <span className={`${styles.badge} ${styles.badgeGreen}`}>
              {status === 'active' ? (locale === 'vi' ? 'Hoạt động' : 'Active') : status}
            </span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, opacity: 0.78 }}>
            {position} · {roleLabel}
          </p>
        </div>
        <div className={styles.toolbar}>
          <Link href="/my-workspace" className={styles.secondaryBtn}>
            {t.nav.myTasks}
          </Link>
          <Link href="/my-workspace/payslips" className={styles.primaryBtn}>
            <Receipt size={15} aria-hidden />
            {t.nav.myPayslips}
          </Link>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 14,
        }}
      >
        <div style={cardStyle}>
          <div style={labelRowStyle}>
            <Mail size={14} aria-hidden />
            <span>{locale === 'vi' ? 'Email công ty' : 'Work Email'}</span>
          </div>
          <p className={styles.strong} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
            {email || '—'}
          </p>
        </div>

        <div style={cardStyle}>
          <div style={labelRowStyle}>
            <Briefcase size={14} aria-hidden />
            <span>{locale === 'vi' ? 'Chức danh' : 'Position'}</span>
          </div>
          <p className={styles.strong} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
            {position}
          </p>
        </div>

        <div style={cardStyle}>
          <div style={labelRowStyle}>
            <ShieldCheck size={14} aria-hidden />
            <span>{locale === 'vi' ? 'Vai trò' : 'Role'}</span>
          </div>
          <p className={styles.strong} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
            {roleLabel}
          </p>
        </div>

        <div style={cardStyle}>
          <div style={labelRowStyle}>
            <Clock size={14} aria-hidden />
            <span>{locale === 'vi' ? 'Đơn giá / giờ' : 'Hourly Rate'}</span>
          </div>
          <p className={`${styles.strong} ${styles.tabular}`} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
            {formatMoney(hourlyRateUsd, true)}/h
          </p>
        </div>

        <div style={cardStyle}>
          <div style={labelRowStyle}>
            <CalendarDays size={14} aria-hidden />
            <span>{t.myWorkspacePage.remainingLeave}</span>
          </div>
          <p className={`${styles.strong} ${styles.tabular}`} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
            {leaveBalance} {t.myWorkspacePage.daysUnit}
          </p>
        </div>

        <div style={cardStyle}>
          <div style={labelRowStyle}>
            <Receipt size={14} aria-hidden />
            <span>{t.myWorkspacePage.latestPayslip}</span>
          </div>
          <p className={`${styles.strong} ${styles.tabular}`} style={{ margin: '6px 0 0', fontSize: 14.5 }}>
            {latestPayslip
              ? `${latestPayslip.periodKey} · ${formatMoney(latestPayslip.grossUsd, true)}`
              : '—'}
          </p>
        </div>
      </div>
    </div>
  );
}
