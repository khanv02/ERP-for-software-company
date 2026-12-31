'use client';

import { Users } from 'lucide-react';
import styles from '@/components/ui/data-page.module.css';
import type { BudgetBurnStatus } from '@/lib/erp-analytics';
import { useLanguage } from '@/lib/i18n';

export type WorkloadStatus = 'available' | 'busy' | 'overloaded' | 'on_leave';

export interface TeamWorkloadRow {
  id: string;
  name: string;
  position: string;
  avgWeeklyHours: number;
  totalHours: number;
  weeksLogged: number;
  approvedLeaveDays: number;
  status: WorkloadStatus;
  burn: {
    percent: number;
    clampedPercent: number;
  };
}

const WEEKLY_TARGET_HOURS = 40;

const workloadTone: Record<WorkloadStatus, string> = {
  available: styles.badgeGreen,
  busy: styles.badgeAmber,
  overloaded: styles.badgeRed,
  on_leave: styles.badgeBlue,
};

const burnBarColor: Record<BudgetBurnStatus, string> = {
  healthy: 'var(--metric-green)',
  warning: 'var(--btn-lock-bg)',
  over: 'var(--metric-red)',
  no_budget: 'var(--chart-track)',
};

export function TeamWorkloadCard({
  members,
  periodKey,
}: {
  members: readonly TeamWorkloadRow[];
  periodKey?: string;
}) {
  const { locale, t } = useLanguage();

  return (
    <section className={styles.card} aria-labelledby="team-workload-title">
      <div className={styles.header}>
        <div>
          <h2
            id="team-workload-title"
            className={styles.title}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Users size={17} aria-hidden />
            {locale === 'vi' ? 'Tải công việc đội ngũ' : 'Team Workload'}
          </h2>
          <p className={styles.subtitle}>
            {locale === 'vi'
              ? `Kỳ ${periodKey ?? 'hiện tại'} · định mức 40h/tuần`
              : `${periodKey ?? 'Current period'} · 40h/wk target`}
          </p>
        </div>
        <div className={styles.toolbar}>
          <span className={`${styles.badge} ${styles.badgeMuted}`}>
            {members.length} {locale === 'vi' ? 'nhân sự' : 'members'}
          </span>
        </div>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t.projectsPage.employee}</th>
              <th>{locale === 'vi' ? 'Vai trò' : 'Role'}</th>
              <th className={styles.alignRight}>
                {locale === 'vi' ? 'Tải tuần' : 'Weekly Load'}
              </th>
              <th className={styles.alignRight}>
                {locale === 'vi' ? 'Nghỉ phép' : 'Leave'}
              </th>
              <th>{locale === 'vi' ? 'Tình trạng' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const statusLabel =
                member.status === 'overloaded'
                  ? locale === 'vi'
                    ? 'Quá tải (>45h)'
                    : 'Overloaded'
                  : member.status === 'on_leave'
                    ? locale === 'vi'
                      ? 'Nghỉ phép'
                      : 'On Leave'
                    : member.status === 'busy'
                      ? locale === 'vi'
                        ? 'Bận'
                        : 'Busy'
                      : locale === 'vi'
                        ? 'Sẵn sàng'
                        : 'Available';
              const barTone: BudgetBurnStatus =
                member.status === 'overloaded'
                  ? 'over'
                  : member.status === 'busy'
                    ? 'warning'
                    : 'healthy';
              return (
                <tr key={member.id}>
                  <td className={styles.strong}>{member.name}</td>
                  <td>{member.position}</td>
                  <td className={`${styles.alignRight} ${styles.tabular}`}>
                    <div
                      style={{
                        display: 'inline-flex',
                        flexDirection: 'column',
                        gap: 4,
                        minWidth: 164,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span>
                          {member.avgWeeklyHours} / {WEEKLY_TARGET_HOURS} h
                        </span>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                          {member.weeksLogged > 1
                            ? `${member.totalHours}h · ${member.weeksLogged}w`
                            : `${member.burn.percent}%`}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${member.name} weekly workload`}
                        aria-valuenow={member.burn.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        style={{
                          height: 5,
                          width: '100%',
                          borderRadius: 999,
                          background: 'var(--chart-track)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${member.burn.clampedPercent}%`,
                            borderRadius: 999,
                            background: burnBarColor[barTone],
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className={`${styles.alignRight} ${styles.tabular}`}>
                    {member.approvedLeaveDays > 0
                      ? `${member.approvedLeaveDays} ${locale === 'vi' ? 'ngày' : 'd'}`
                      : '—'}
                  </td>
                  <td>
                    <span className={`${styles.badge} ${workloadTone[member.status]}`}>
                      {statusLabel}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
