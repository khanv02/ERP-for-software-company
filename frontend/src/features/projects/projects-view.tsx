'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FolderPlus, ReceiptText, Search, TrendingUp, Users } from 'lucide-react';
import {
  createProjectSchema,
  isTimesheetInPeriod,
  isUserRole,
  type Project,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import { Pagination } from '@/components/ui/pagination';
import { approvalStatusTone } from '@/components/ui/status-badge';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import {
  computeBudgetBurn,
  computeTeamUtilization,
  toLocalIsoDate,
  type BudgetBurnStatus,
} from '@/lib/erp-analytics';
import { useProfilesQuery } from '@/features/admin/queries';
import { useLeaveRequestsQuery, usePayrollPeriodsQuery } from '@/features/hr/queries';
import { fetchProjectProfitability, fetchUtilizationReport } from '@/features/reports/api';
import { useDevMockStore } from '@/lib/dev-mock-store';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { ROLE_PROFILES, useRole } from '@/lib/role-context';
import { useServerSearch } from '@/lib/use-query-search';
import { fetchProjects, fetchTimesheets } from './api';
import { BillProjectModal } from './bill-project-modal';
import { KanbanBoard } from './kanban-board';
import { computeDevProjectProfitability } from './profitability-helpers';
import {
  useCreateProjectMutation,
  useDecideTimesheetMutation,
  useProjectsQuery,
  useTimesheetsQuery,
} from './queries';

type ProjectsTab = 'projects' | 'timesheets' | 'kanban';

const PAGE_SIZE = 5;

const projectTone: Record<Project['status'], string> = {
  active: styles.badgeGreen,
  on_hold: styles.badgeAmber,
  closed: styles.badgeMuted,
};

const burnBadgeTone: Record<BudgetBurnStatus, string> = {
  healthy: styles.badgeGreen,
  warning: styles.badgeAmber,
  over: styles.badgeRed,
  no_budget: styles.badgeMuted,
};

const burnBarColor: Record<BudgetBurnStatus, string> = {
  healthy: 'var(--metric-green)',
  warning: 'var(--btn-lock-bg)',
  over: 'var(--metric-red)',
  no_budget: 'var(--chart-track)',
};

type WorkloadStatus = 'available' | 'busy' | 'overloaded' | 'on_leave';

const workloadTone: Record<WorkloadStatus, string> = {
  available: styles.badgeGreen,
  busy: styles.badgeAmber,
  overloaded: styles.badgeRed,
  on_leave: styles.badgeBlue,
};

const WEEKLY_TARGET_HOURS = 40;
const OVERLOAD_WEEKLY_HOURS = 45;

export function ProjectsView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { role, profile, isDevAuth, hasPermission } = useRole();
  const { liveReady, authSessionKey } = useLiveQueryGate();
  const canManageProjects =
    hasPermission('projects:manage_all') || hasPermission('projects:manage_own');
  const canManageAllProjects = hasPermission('projects:manage_all');
  const canReadAllProjects =
    hasPermission('projects:read_all') || canManageAllProjects;
  const canBillProjects = hasPermission('projects:bill');
  const canSeeUtilization =
    hasPermission('reports:hr') || hasPermission('reports:projects');
  const { data: profiles } = useProfilesQuery();
  const projectsQuery = useProjectsQuery();
  const timesheetsQuery = useTimesheetsQuery();
  const { data: leaveRequests } = useLeaveRequestsQuery(isDevAuth);
  const { data: payrollPeriods } = usePayrollPeriodsQuery();
  const { data: liveUtilization } = useQuery({
    queryKey: erpKeys.utilization(role, authSessionKey),
    queryFn: fetchUtilizationReport,
    enabled: liveReady && canSeeUtilization,
  });
  const canSeeProfitability =
    hasPermission('reports:projects') || hasPermission('reports:finance');
  const { invoices: devInvoices } = useDevMockStore();
  const { data: liveProfitability } = useQuery({
    queryKey: erpKeys.profitability(role, authSessionKey),
    queryFn: fetchProjectProfitability,
    enabled: liveReady && canSeeProfitability,
  });
  const createProject = useCreateProjectMutation();
  const decideTimesheet = useDecideTimesheetMutation();

  const projects = projectsQuery.data;
  const timesheets = timesheetsQuery.data;
  const [todayIso, setTodayIso] = useState<string | null>(null);
  useEffect(() => {
    setTodayIso(toLocalIsoDate(new Date()));
  }, []);
  const [tab, setTab] = useState<ProjectsTab>('projects');
  const { query, setQuery, debouncedQuery, serverData: searchedData } = useServerSearch({
    queryKey: `projects-${tab}`,
    enabled: !isDevAuth && tab !== 'kanban',
    onTabParam: (nextTab) => {
      if (nextTab === 'projects' || nextTab === 'timesheets' || nextTab === 'kanban') {
        setTab(nextTab);
        setPage(1);
        setActionError(null);
      }
    },
    fetcher: async (q) => {
      if (tab === 'projects') {
        const res = await fetchProjects(undefined, 50, q);
        return { kind: 'projects' as const, data: res.data };
      }
      const res = await fetchTimesheets(undefined, 50, q);
      return { kind: 'timesheets' as const, data: res.data };
    },
  });
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [budgetHours, setBudgetHours] = useState('320');
  const [budgetUsd, setBudgetUsd] = useState('25000');
  const [billingRateUsd, setBillingRateUsd] = useState('120');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [billingNotice, setBillingNotice] = useState<string | null>(null);
  const [billingProject, setBillingProject] = useState<Project | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingTsId, setRejectingTsId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const pmCandidates = useMemo(
    () => profiles.filter((p) => p.role === 'pm' || p.role === 'admin'),
    [profiles],
  );
  const [selectedPmId, setSelectedPmId] = useState('');
  const effectivePmId = !canManageAllProjects
    ? profile.profileId
    : (selectedPmId || pmCandidates[0]?.id || profile.profileId);

  const activeProjectsCount = projects.filter((p) => p.status === 'active').length;
  const activePeriod = useMemo(
    () => [...payrollPeriods].sort((a, b) => b.periodKey.localeCompare(a.periodKey))[0],
    [payrollPeriods],
  );
  const approvedTimesheets = timesheets.filter(
    (ts) => ts.status === 'approved' || ts.status === 'locked',
  );
  const monthHours = activePeriod
    ? approvedTimesheets
        .filter((ts) => isTimesheetInPeriod(ts.weekStart, activePeriod))
        .reduce((sum, ts) => sum + ts.hours, 0)
    : approvedTimesheets.reduce((sum, ts) => sum + ts.hours, 0);
  const pendingTimesheets = timesheets.filter((ts) => ts.status === 'submitted').length;

  const workloadPeriodKey =
    (!isDevAuth ? liveUtilization?.data.periodKey : activePeriod?.periodKey) ??
    activePeriod?.periodKey;

  const profitability = useMemo(() => {
    if (!canSeeProfitability) return null;
    if (!isDevAuth) return liveProfitability?.data ?? null;
    return computeDevProjectProfitability(
      projects,
      timesheets,
      profiles,
      devInvoices,
      !canReadAllProjects ? profile.profileId : null,
    );
  }, [
    canReadAllProjects,
    canSeeProfitability,
    devInvoices,
    isDevAuth,
    liveProfitability,
    profile.profileId,
    profiles,
    projects,
    timesheets,
  ]);

  const profitabilityByProjectId = useMemo(
    () => new Map((profitability?.rows ?? []).map((r) => [r.projectId, r])),
    [profitability],
  );

  const teamWorkload = useMemo(() => {
    const sourceRows = !isDevAuth
      ? (liveUtilization?.data.rows ?? [])
      : computeTeamUtilization(profiles, timesheets, leaveRequests, {
          period: activePeriod ?? null,
          todayIso,
          includeUnlistedEmployees: true,
          weeklyTargetHours: WEEKLY_TARGET_HOURS,
          burnoutThresholdHours: OVERLOAD_WEEKLY_HOURS,
        }).rows;

    const roleFallbackLabel = (roleKey: string): string => {
      if (isUserRole(roleKey)) {
        const meta = ROLE_PROFILES[roleKey];
        return locale === 'vi' ? meta.labelVi : meta.labelEn;
      }
      return locale === 'vi' ? 'Thành viên' : 'Team Member';
    };

    return sourceRows
      .filter((m) => m.isActive)
      .map((m) => {
        const burn = computeBudgetBurn(m.avgWeeklyHours, WEEKLY_TARGET_HOURS);
        let status: WorkloadStatus = 'available';
        if (m.isOnLeaveToday || (m.approvedLeaveDays > 0 && m.totalHours === 0)) {
          status = 'on_leave';
        } else if (m.hasBurnout) {
          status = 'overloaded';
        } else if (m.avgWeeklyHours >= 32) {
          status = 'busy';
        }
        return {
          ...m,
          position: m.position ?? roleFallbackLabel(m.role),
          burn,
          status,
        };
      })
      .sort((a, b) => b.peakWeeklyHours - a.peakWeeklyHours || a.name.localeCompare(b.name));
  }, [activePeriod, isDevAuth, leaveRequests, liveUtilization, locale, profiles, timesheets, todayIso]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    if (!isDevAuth && searchedData?.kind === 'projects') {
      return searchedData.data;
    }
    return projects.filter(
      (p) =>
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q),
    );
  }, [isDevAuth, projects, query, searchedData]);

  const filteredTimesheets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return timesheets;
    if (!isDevAuth && searchedData?.kind === 'timesheets') {
      return searchedData.data;
    }
    return timesheets.filter(
      (ts) =>
        ts.employeeName.toLowerCase().includes(q) ||
        ts.projectCode.toLowerCase().includes(q) ||
        ts.status.toLowerCase().includes(q),
    );
  }, [isDevAuth, query, searchedData, timesheets]);

  const projectSlice = paginate(filteredProjects, page, PAGE_SIZE);
  const timesheetSlice = paginate(filteredTimesheets, page, PAGE_SIZE);
  const activeSlice = tab === 'projects' ? projectSlice : timesheetSlice;
  const activeTabQuery = tab === 'projects' ? projectsQuery : timesheetsQuery;
  const totalPages = activeSlice.totalPages;
  const currentPage = activeSlice.page;
  const paginatedProjects = projectSlice.items;
  const paginatedTimesheets = timesheetSlice.items;

  const handleTabChange = (nextTab: ProjectsTab) => {
    setTab(nextTab);
    setPage(1);
    setActionError(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'projects') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', nextTab);
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', nextUrl);
    }
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const pmId = effectivePmId;
    const pmOwner = profiles.find((p) => p.id === pmId);
    const parsed = createProjectSchema.safeParse({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      clientName: clientName.trim(),
      pmId,
      budgetHours: Number(budgetHours),
      budgetUsd: Number(budgetUsd),
      billingRateUsd: Number(billingRateUsd || 0),
      status: 'active',
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? t.projectsPage.invalidProject);
      return;
    }

    const created: Project = {
      id: crypto.randomUUID(),
      ...parsed.data,
      pmName: pmOwner?.fullName ?? profile.name,
      loggedHours: 0,
    };
    setSubmitting(true);
    try {
      const ok = await createProject(created);
      if (!ok) {
        setFormError(
          locale === 'vi' ? 'Không thể tạo dự án.' : 'Failed to create project.',
        );
        return;
      }
      setCode('');
      setName('');
      setClientName('');
      setModalOpen(false);
      setPage(1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTimesheetDecision = async (
    id: string,
    decision: 'approved' | 'rejected',
    reason?: string,
  ) => {
    setActionError(null);
    setBusyId(id);
    try {
      const result = await decideTimesheet(id, decision, profile.profileId, reason);
      if (!result.ok) {
        if (result.code === 'PERIOD_LOCKED') {
          setActionError(t.projectsPage.periodLockedError);
        } else if (result.message) {
          setActionError(result.message);
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = rejectingTsId;
    const reason = rejectReason.trim();
    if (!targetId || !reason) return;
    setRejectingTsId(null);
    setRejectReason('');
    await handleTimesheetDecision(targetId, 'rejected', reason);
  };

  return (
    <div className={styles.page}>
      <div className={styles.kpiGrid}>
        <article className={`${styles.kpiCard} ${styles.kpiLavender}`}>
          <p className={styles.kpiLabel}>{t.projectsPage.activeProjects}</p>
          <p className={styles.kpiValue}>{activeProjectsCount}</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiLight}`}>
          <p className={styles.kpiLabel}>{t.projectsPage.loggedHours}</p>
          <p className={styles.kpiValue}>{monthHours} h</p>
        </article>
        <article className={`${styles.kpiCard} ${styles.kpiPink}`}>
          <p className={styles.kpiLabel}>{t.projectsPage.pendingTimesheets}</p>
          <p className={styles.kpiValue}>{pendingTimesheets}</p>
        </article>
      </div>

      <section className={styles.card} aria-labelledby="projects-title">
        <div className={styles.header}>
          <div>
            <h2 id="projects-title" className={styles.title}>
              {t.projectsPage.title}
            </h2>
            <p className={styles.subtitle}>{t.projectsPage.subtitle}</p>
          </div>
          <div className={styles.toolbar}>
            <label className={styles.search}>
              <span className="sr-only">{t.common.searchPlaceholder}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t.common.searchPlaceholder}
              />
              <Search size={15} aria-hidden />
            </label>
            {canManageProjects && (
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => {
                  setFormError(null);
                  setModalOpen(true);
                }}
              >
                <FolderPlus size={15} aria-hidden />
                {t.projectsPage.newProject}
              </button>
            )}
          </div>
        </div>

        <div className={styles.tabs} role="tablist" aria-label={t.projectsPage.title}>
          {(['projects', 'timesheets', 'kanban'] as const).map((key) => {
            const isActive = tab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-active={isActive ? 'true' : undefined}
                className={isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab}
                onClick={() => handleTabChange(key)}
              >
                {key === 'projects'
                  ? t.projectsPage.tabProjects
                  : key === 'timesheets'
                    ? t.projectsPage.tabTimesheets
                    : 'Kanban'}
              </button>
            );
          })}
        </div>

        {actionError && (
          <p className={styles.formError} role="alert">
            {actionError}
          </p>
        )}
        {billingNotice && (
          <p
            role="status"
            style={{
              margin: '0 0 12px',
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid var(--badge-green-text)',
              background: 'var(--badge-green-bg)',
              color: 'var(--badge-green-text)',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {billingNotice}
          </p>
        )}

        {tab === 'kanban' ? (
          <KanbanBoard query={query} serverQuery={debouncedQuery} />
        ) : (
          <div className={styles.tableWrap}>
          {tab === 'projects' ? (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t.projectsPage.code}</th>
                  <th>{t.projectsPage.project}</th>
                  <th>{t.projectsPage.client}</th>
                  <th>{t.projectsPage.pm}</th>
                  <th className={styles.alignRight}>{t.projectsPage.hours}</th>
                  <th className={styles.alignRight}>{t.projectsPage.budget}</th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Đơn giá' : 'Rate'}
                  </th>
                  <th>{t.common.status}</th>
                  {canBillProjects && (
                    <th className={styles.alignRight}>{t.common.actions}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {paginatedProjects.length === 0 ? (
                  <tr>
                    <td colSpan={canBillProjects ? 9 : 8} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedProjects.map((project) => {
                    const burn = computeBudgetBurn(project.loggedHours, project.budgetHours);
                    const prof = profitabilityByProjectId.get(project.id);
                    const unbilledHrs = prof?.unbilledHours ?? 0;
                    return (
                      <tr key={project.id}>
                        <td className={`${styles.strong} ${styles.tabular}`}>
                          {project.code}
                        </td>
                        <td className={styles.strong}>{project.name}</td>
                        <td>{project.clientName}</td>
                        <td>{project.pmName}</td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          <div
                            style={{
                              display: 'inline-flex',
                              flexDirection: 'column',
                              gap: 5,
                              minWidth: 156,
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
                                {project.loggedHours} / {project.budgetHours} h
                              </span>
                              <span
                                className={`${styles.badge} ${burnBadgeTone[burn.status]}`}
                                style={{ padding: '1px 8px', fontSize: 11 }}
                              >
                                {burn.status === 'no_budget' ? '—' : `${burn.percent}%`}
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`${project.code} budget burn`}
                              aria-valuenow={burn.percent}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              style={{
                                height: 6,
                                width: '100%',
                                borderRadius: 999,
                                background: 'var(--chart-track)',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  height: '100%',
                                  width: `${burn.clampedPercent}%`,
                                  borderRadius: 999,
                                  background: burnBarColor[burn.status],
                                  transition: 'width 0.2s ease',
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {formatMoney(project.budgetUsd, true)}
                        </td>
                        <td className={`${styles.alignRight} ${styles.tabular}`}>
                          {project.billingRateUsd > 0 ? (
                            `${formatMoney(project.billingRateUsd, true)}/h`
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>
                              {locale === 'vi' ? 'Nội bộ' : 'Internal'}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`${styles.badge} ${projectTone[project.status]}`}>
                            {t.projectsPage.statuses[project.status]}
                          </span>
                        </td>
                        {canBillProjects && (
                          <td className={styles.alignRight}>
                            {unbilledHrs > 0 || project.billingRateUsd > 0 ? (
                              <button
                                type="button"
                                className={`${styles.actionBtn} ${styles.approveBtn}`}
                                disabled={unbilledHrs <= 0}
                                title={
                                  unbilledHrs > 0
                                    ? locale === 'vi'
                                      ? `Xuất hóa đơn cho ${unbilledHrs}h chưa tính phí`
                                      : `Bill ${unbilledHrs} unbilled hours`
                                    : locale === 'vi'
                                      ? 'Chưa có giờ billable đã duyệt'
                                      : 'No approved unbilled hours'
                                }
                                onClick={() => {
                                  setActionError(null);
                                  setBillingNotice(null);
                                  setBillingProject(project);
                                }}
                              >
                                <ReceiptText size={13} aria-hidden />{' '}
                                {unbilledHrs > 0
                                  ? locale === 'vi'
                                    ? `Xuất HĐ (${unbilledHrs}h)`
                                    : `Bill (${unbilledHrs}h)`
                                  : locale === 'vi'
                                    ? 'Xuất HĐ'
                                    : 'Bill Hours'}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t.projectsPage.employee}</th>
                  <th>{t.projectsPage.code}</th>
                  <th>{t.projectsPage.week}</th>
                  <th className={styles.alignRight}>{t.projectsPage.totalHours}</th>
                  <th>{t.projectsPage.note}</th>
                  <th>{t.common.status}</th>
                  <th className={styles.alignRight}>{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedTimesheets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedTimesheets.map((ts) => (
                    <tr key={ts.id}>
                      <td className={styles.strong}>{ts.employeeName}</td>
                      <td className={styles.tabular}>{ts.projectCode}</td>
                      <td className={styles.tabular}>{ts.weekStart}</td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {ts.hours} h
                      </td>
                      <td>{ts.note ?? '—'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className={`${styles.badge} ${approvalStatusTone[ts.status]}`}>
                            {t.approvalStatuses[ts.status]}
                          </span>
                          {ts.billedInvoiceId ? (
                            <span
                              className={`${styles.badge} ${styles.badgeIndigo}`}
                              style={{ fontSize: 10.5, padding: '1px 7px' }}
                            >
                              {locale === 'vi' ? 'Đã xuất HĐ' : 'Billed'}
                            </span>
                          ) : !ts.isBillable ? (
                            <span
                              className={`${styles.badge} ${styles.badgeMuted}`}
                              style={{ fontSize: 10.5, padding: '1px 7px' }}
                            >
                              {locale === 'vi' ? 'Nội bộ' : 'Non-billable'}
                            </span>
                          ) : (
                            <span
                              className={`${styles.badge} ${styles.badgeBlue}`}
                              style={{ fontSize: 10.5, padding: '1px 7px' }}
                            >
                              {locale === 'vi' ? 'Billable' : 'Billable'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={styles.alignRight}>
                        {ts.status === 'submitted' && canManageProjects ? (
                          <div className={styles.actionGroup}>
                            <button
                              type="button"
                              disabled={busyId === ts.id}
                              className={`${styles.actionBtn} ${styles.approveBtn}`}
                              onClick={() => void handleTimesheetDecision(ts.id, 'approved')}
                            >
                              {t.hrPage.approve}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === ts.id}
                              className={`${styles.actionBtn} ${styles.rejectBtn}`}
                              onClick={() => {
                                setRejectReason('');
                                setRejectingTsId(ts.id);
                              }}
                            >
                              {t.hrPage.reject}
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
          </div>
        )}

        {tab !== 'kanban' && (totalPages > 1 || activeTabQuery.hasMore) && (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            onChange={setPage}
            hasMore={activeTabQuery.hasMore}
            loadingMore={activeTabQuery.loadingMore}
            onLoadMore={() => void activeTabQuery.loadMore()}
          />
        )}
      </section>

      {tab === 'projects' && canSeeProfitability && profitability && profitability.rows.length > 0 && (
        <section className={styles.card} aria-labelledby="profitability-title">
          <div className={styles.header}>
            <div>
              <h2
                id="profitability-title"
                className={styles.title}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                <TrendingUp size={17} aria-hidden />
                {locale === 'vi' ? 'Lãi gộp & Doanh thu dự án' : 'Project Profitability & Margin'}
              </h2>
              <p className={styles.subtitle}>
                {locale === 'vi'
                  ? 'Doanh thu đã duyệt − Chi phí nhân công thực tế (timesheet đã duyệt/khóa)'
                  : 'Approved AR revenue minus approved/locked labor cost'}
              </p>
            </div>
            <div className={styles.toolbar}>
              <span className={`${styles.badge} ${styles.badgeBlue}`}>
                {locale === 'vi' ? 'Chưa xuất HĐ:' : 'Unbilled:'}{' '}
                {profitability.totalUnbilledHours}h ·{' '}
                {formatMoney(profitability.totalUnbilledAmountUsd, true)}
              </span>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t.projectsPage.code}</th>
                  <th>{t.projectsPage.project}</th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Giờ chưa xuất HĐ' : 'Unbilled Hrs'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Doanh thu đã duyệt' : 'Billed Rev.'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Chi phí nhân công' : 'Labor Cost'}
                  </th>
                  <th className={styles.alignRight}>
                    {locale === 'vi' ? 'Lãi gộp' : 'Gross Margin'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {profitability.rows.map((row) => {
                  const marginClass =
                    row.grossMarginPct === null
                      ? styles.badgeMuted
                      : row.grossMarginPct >= 30
                        ? styles.badgeGreen
                        : row.grossMarginPct >= 0
                          ? styles.badgeAmber
                          : styles.badgeRed;
                  return (
                    <tr key={row.projectId}>
                      <td className={`${styles.strong} ${styles.tabular}`}>{row.code}</td>
                      <td>
                        <div className={styles.strong}>{row.name}</div>
                        <div className={styles.metaSubtext} style={{ marginTop: 0 }}>
                          {row.clientName}
                          {row.pendingRevenueUsd > 0
                            ? ` · +${formatMoney(row.pendingRevenueUsd, true)} ${locale === 'vi' ? 'chờ duyệt' : 'pending'}`
                            : ''}
                        </div>
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {row.unbilledHours} h
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {formatMoney(row.billedRevenueUsd, true)}
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {formatMoney(row.laborCostUsd, true)}
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        <span className={styles.strong}>
                          {formatMoney(row.grossMarginUsd, true)}
                        </span>{' '}
                        <span
                          className={`${styles.badge} ${marginClass}`}
                          style={{ fontSize: 11, padding: '1px 8px' }}
                        >
                          {row.grossMarginPct === null ? '—' : `${row.grossMarginPct}%`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(tab === 'projects' || tab === 'timesheets') && teamWorkload.length > 0 && (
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
                  ? `Kỳ ${workloadPeriodKey ?? 'hiện tại'} · định mức 40h/tuần`
                  : `${workloadPeriodKey ?? 'Current period'} · 40h/wk target`}
              </p>
            </div>
            <div className={styles.toolbar}>
              <span className={`${styles.badge} ${styles.badgeMuted}`}>
                {teamWorkload.length} {locale === 'vi' ? 'nhân sự' : 'members'}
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
                {teamWorkload.map((member) => {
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
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel={t.projectsPage.newProject}
      >
        <form className={styles.modal} onSubmit={(e) => void handleCreateProject(e)}>
            <h3 className={styles.modalTitle}>{t.projectsPage.newProject}</h3>
            <div className={styles.formGrid}>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.projectsPage.code}</span>
                <input
                  className={styles.formInput}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="PRJ-WEB"
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.projectsPage.client}</span>
                <input
                  className={styles.formInput}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Apex Tech JSC"
                  required
                />
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>{t.projectsPage.project}</span>
                <input
                  className={styles.formInput}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Customer Portal Redesign"
                  required
                />
              </label>
              {canManageAllProjects && pmCandidates.length > 0 && (
                <label className={`${styles.formField} ${styles.formFieldFull}`}>
                  <span className={styles.formLabel}>PM</span>
                  <select
                    className={styles.formInput}
                    value={effectivePmId}
                    onChange={(e) => setSelectedPmId(e.target.value)}
                  >
                    {pmCandidates.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.fullName} ({pm.role})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.projectsPage.budgetHours}</span>
                <input
                  type="number"
                  min={0}
                  className={styles.formInput}
                  value={budgetHours}
                  onChange={(e) => setBudgetHours(e.target.value)}
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.projectsPage.budget}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={styles.formInput}
                  value={budgetUsd}
                  onChange={(e) => setBudgetUsd(e.target.value)}
                  required
                />
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>
                  {locale === 'vi'
                    ? 'Đơn giá tính phí khách hàng (USD/h, 0 = nội bộ)'
                    : 'Client Billing Rate (USD/h, 0 = internal)'}
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={styles.formInput}
                  value={billingRateUsd}
                  onChange={(e) => setBillingRateUsd(e.target.value)}
                  required
                />
              </label>
            </div>
            {formError && (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setModalOpen(false)}
              >
                {t.dashboard.cancel}
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                {t.projectsPage.createProject}
              </button>
            </div>
          </form>
      </Modal>

      {billingProject && (
        <BillProjectModal
          project={billingProject}
          unbilledHours={profitabilityByProjectId.get(billingProject.id)?.unbilledHours ?? 0}
          onClose={() => setBillingProject(null)}
          onGenerated={(result) => {
            setBillingNotice(
              locale === 'vi'
                ? `Đã tạo ${result.invoice.invoiceNo} cho ${result.billedHours}h (${result.billedTimesheetCount} timesheet) · Tổng ${formatMoney(result.totalUsd, true)}. Chờ Finance duyệt.`
                : `Created ${result.invoice.invoiceNo} for ${result.billedHours}h (${result.billedTimesheetCount} timesheets) · Total ${formatMoney(result.totalUsd, true)}. Ready for Finance approval.`,
            );
          }}
        />
      )}

      <Modal
        open={Boolean(rejectingTsId)}
        onClose={() => setRejectingTsId(null)}
        ariaLabel={t.hrPage.reject}
      >
        <form className={styles.modal} onSubmit={(e) => void handleConfirmReject(e)}>
          <h3 className={styles.modalTitle}>{t.hrPage.reject} Timesheet</h3>
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span className={styles.formLabel}>
              {locale === 'vi' ? 'Lý do từ chối' : 'Rejection Reason'}
            </span>
            <input
              type="text"
              className={styles.formInput}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={locale === 'vi' ? 'Nhập lý do...' : 'Enter reason...'}
              maxLength={500}
              required
            />
          </label>
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setRejectingTsId(null)}
            >
              {t.dashboard.cancel}
            </button>
            <button
              type="submit"
              className={`${styles.actionBtn} ${styles.rejectBtn}`}
              style={{ height: 36, padding: '0 14px', fontSize: 13 }}
            >
              {t.hrPage.reject}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
