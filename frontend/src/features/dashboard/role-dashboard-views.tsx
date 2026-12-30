'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { isTimesheetInPeriod } from '@erp/shared';
import styles from '@/components/ui/data-page.module.css';
import { useProfilesQuery } from '@/features/admin/queries';
import { useLeaveRequestsQuery, usePayrollPeriodsQuery } from '@/features/hr/queries';
import { useProjectsQuery, useTimesheetsQuery } from '@/features/projects/queries';
import { useLanguage } from '@/lib/i18n';

export function HrDashboardView() {
  const { t } = useLanguage();
  const { data: profiles } = useProfilesQuery();
  const { data: leaveRequests } = useLeaveRequestsQuery();
  const { data: payrollPeriods } = usePayrollPeriodsQuery();
  const pendingLeaves = leaveRequests.filter((l) => l.status === 'submitted');
  const currentPeriod = payrollPeriods[0];

  return (
    <div className={styles.page}>
      <div className={styles.kpiGrid}>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.hrPage.totalEmployees}</p>
          <p className={styles.kpiValue}>{profiles.length}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.hrPage.pendingLeaves}</p>
          <p className={styles.kpiValue}>{pendingLeaves.length}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
          <p className={styles.kpiLabel}>{t.hrPage.payrollPeriod}</p>
          <p className={styles.kpiValue}>
            {currentPeriod
              ? `${currentPeriod.periodKey} · ${
                  currentPeriod.status === 'locked' ? t.hrPage.locked : t.hrPage.open
                }`
              : '—'}
          </p>
        </article>
      </div>

      <section className={styles.card} aria-labelledby="hr-dash-title">
        <div className={styles.header}>
          <div>
            <h2 id="hr-dash-title" className={styles.title}>
              {t.roleDashboard.hrTitle}
            </h2>
            <p className={styles.subtitle}>{t.roleDashboard.hrSubtitle}</p>
          </div>
          <Link href="/hr" className={styles.primaryBtn}>
            {t.roleDashboard.openHr}
            <ArrowRight size={15} aria-hidden />
          </Link>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.hrPage.employee}</th>
                <th>{t.hrPage.leaveType}</th>
                <th>{t.hrPage.dates}</th>
                <th className={styles.alignRight}>{t.hrPage.days}</th>
                <th>{t.common.status}</th>
              </tr>
            </thead>
            <tbody>
              {pendingLeaves.map((leave) => (
                <tr key={leave.id}>
                  <td className={styles.strong}>{leave.employeeName}</td>
                  <td>{t.hrPage.leaveTypes[leave.leaveType]}</td>
                  <td className={styles.tabular}>
                    {leave.startDate} → {leave.endDate}
                  </td>
                  <td className={`${styles.alignRight} ${styles.tabular}`}>{leave.days}</td>
                  <td>
                    <span className={`${styles.badge} ${styles.badgeAmber}`}>
                      {t.approvalStatuses[leave.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function PmDashboardView() {
  const { t } = useLanguage();
  const { data: projects } = useProjectsQuery();
  const { data: timesheets } = useTimesheetsQuery();
  const { data: payrollPeriods } = usePayrollPeriodsQuery();
  const activeProjects = projects.filter((p) => p.status === 'active');
  const pendingTimesheets = timesheets.filter((ts) => ts.status === 'submitted');
  const activePeriod = payrollPeriods[0];
  const approvedTimesheets = timesheets.filter(
    (ts) => ts.status === 'approved' || ts.status === 'locked',
  );
  const totalLogged = activePeriod
    ? approvedTimesheets
        .filter((ts) => isTimesheetInPeriod(ts.weekStart, activePeriod))
        .reduce((sum, ts) => sum + ts.hours, 0)
    : approvedTimesheets.reduce((sum, ts) => sum + ts.hours, 0);

  return (
    <div className={styles.page}>
      <div className={styles.kpiGrid}>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.projectsPage.activeProjects}</p>
          <p className={styles.kpiValue}>{activeProjects.length}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.projectsPage.loggedHours}</p>
          <p className={styles.kpiValue}>{totalLogged} h</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
          <p className={styles.kpiLabel}>{t.projectsPage.pendingTimesheets}</p>
          <p className={styles.kpiValue}>{pendingTimesheets.length}</p>
        </article>
      </div>

      <section className={styles.card} aria-labelledby="pm-dash-title">
        <div className={styles.header}>
          <div>
            <h2 id="pm-dash-title" className={styles.title}>
              {t.roleDashboard.pmTitle}
            </h2>
            <p className={styles.subtitle}>{t.roleDashboard.pmSubtitle}</p>
          </div>
          <Link href="/projects" className={styles.primaryBtn}>
            {t.roleDashboard.openProjects}
            <ArrowRight size={15} aria-hidden />
          </Link>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.projectsPage.employee}</th>
                <th>{t.projectsPage.code}</th>
                <th>{t.projectsPage.week}</th>
                <th className={styles.alignRight}>{t.projectsPage.totalHours}</th>
                <th>{t.common.status}</th>
              </tr>
            </thead>
            <tbody>
              {pendingTimesheets.map((ts) => (
                <tr key={ts.id}>
                  <td className={styles.strong}>{ts.employeeName}</td>
                  <td className={styles.tabular}>{ts.projectCode}</td>
                  <td className={styles.tabular}>{ts.weekStart}</td>
                  <td className={`${styles.alignRight} ${styles.tabular}`}>{ts.hours} h</td>
                  <td>
                    <span className={`${styles.badge} ${styles.badgeAmber}`}>
                      {t.approvalStatuses[ts.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
