'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { FolderPlus, Search } from 'lucide-react';
import {
  createProjectSchema,
  isTimesheetInPeriod,
  type Project,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import { Pagination } from '@/components/ui/pagination';
import { approvalStatusTone } from '@/components/ui/status-badge';
import styles from '@/components/ui/data-page.module.css';
import { useCurrency } from '@/lib/currency-context';
import { useErpStore } from '@/lib/erp-store';
import { useLanguage } from '@/lib/i18n';
import { paginate } from '@/lib/paginate';
import { useRole } from '@/lib/role-context';
import { useServerSearch } from '@/lib/use-query-search';
import { fetchProjects, fetchTimesheets } from './api';
import { KanbanBoard } from './kanban-board';

type ProjectsTab = 'projects' | 'timesheets' | 'kanban';

const PAGE_SIZE = 5;

const projectTone: Record<Project['status'], string> = {
  active: styles.badgeGreen,
  on_hold: styles.badgeAmber,
  closed: styles.badgeMuted,
};

export function ProjectsView() {
  const { locale, t } = useLanguage();
  const { formatMoney } = useCurrency();
  const { role, profile, isDevAuth } = useRole();
  const {
    profiles,
    projects,
    timesheets,
    payrollPeriods,
    hasMore,
    loadingMore,
    loadMore,
    createProject,
    decideTimesheet,
  } = useErpStore();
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
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingTsId, setRejectingTsId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const pmCandidates = useMemo(
    () => profiles.filter((p) => p.role === 'pm' || p.role === 'admin'),
    [profiles],
  );
  const [selectedPmId, setSelectedPmId] = useState('');
  const effectivePmId =
    role === 'pm'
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
                    : locale === 'vi'
                      ? 'Bảng Kanban'
                      : 'Kanban Board'}
              </button>
            );
          })}
        </div>

        {actionError && (
          <p className={styles.formError} role="alert">
            {actionError}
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
                  <th>{t.common.status}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedProjects.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={styles.empty}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  paginatedProjects.map((project) => (
                    <tr key={project.id}>
                      <td className={`${styles.strong} ${styles.tabular}`}>
                        {project.code}
                      </td>
                      <td className={styles.strong}>{project.name}</td>
                      <td>{project.clientName}</td>
                      <td>{project.pmName}</td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {project.loggedHours} / {project.budgetHours} h
                      </td>
                      <td className={`${styles.alignRight} ${styles.tabular}`}>
                        {formatMoney(project.budgetUsd, true)}
                      </td>
                      <td>
                        <span className={`${styles.badge} ${projectTone[project.status]}`}>
                          {t.projectsPage.statuses[project.status]}
                        </span>
                      </td>
                    </tr>
                  ))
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
                        <span className={`${styles.badge} ${approvalStatusTone[ts.status]}`}>
                          {t.approvalStatuses[ts.status]}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {ts.status === 'submitted' ? (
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

        {tab !== 'kanban' && (totalPages > 1 || hasMore[tab]) && (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            onChange={setPage}
            hasMore={hasMore[tab]}
            loadingMore={loadingMore[tab]}
            onLoadMore={() => void loadMore(tab)}
          />
        )}
      </section>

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
              {role === 'admin' && pmCandidates.length > 0 && (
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
