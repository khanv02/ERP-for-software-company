'use client';

import {
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  createProjectTaskSchema,
  updateProjectTaskSchema,
  type CreateProjectTaskInput,
  type Paginated,
  type ProjectTask,
  type TaskPriority,
  type TaskStatus,
  type UpdateProjectTaskInput,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import pageStyles from '@/components/ui/data-page.module.css';
import { useProfilesQuery } from '@/features/admin/queries';
import { toLocalIsoDate } from '@/lib/erp-analytics';
import { useLanguage } from '@/lib/i18n';
import { erpKeys } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import {
  createTaskApi,
  deleteTaskApi,
  fetchTasks,
  updateTaskApi,
} from './api';
import styles from './kanban.module.css';
import { useProjectsQuery } from './queries';

export const INITIAL_DEV_TASKS: ProjectTask[] = [
  {
    id: '77777777-7777-4777-8777-777777777701',
    projectId: '55555555-5555-4555-8555-555555555501',
    projectCode: 'PRJ-FIN',
    title: 'Implement SEPA bank reconciliation import',
    description: 'Parse ISO 20022 camt.053 statements and match against open AR invoices.',
    status: 'in_progress',
    priority: 'urgent',
    assigneeId: '11111111-1111-4111-8111-111111111105',
    assigneeName: 'Nam Vu',
    dueDate: '2026-12-12',
    position: 0,
    createdBy: '11111111-1111-4111-8111-111111111104',
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-05T14:20:00Z',
  },
  {
    id: '77777777-7777-4777-8777-777777777702',
    projectId: '55555555-5555-4555-8555-555555555502',
    projectCode: 'PRJ-AI',
    title: 'Optimize PDF semantic chunking latency',
    description: 'Reduce 95th percentile ingestion time below 1.2s per clinical report.',
    status: 'review',
    priority: 'high',
    assigneeId: '11111111-1111-4111-8111-111111111106',
    assigneeName: 'Trang Do',
    dueDate: '2026-12-16',
    position: 0,
    createdBy: '11111111-1111-4111-8111-111111111104',
    createdAt: '2026-12-02T10:15:00Z',
    updatedAt: '2026-12-06T09:40:00Z',
  },
  {
    id: '77777777-7777-4777-8777-777777777703',
    projectId: '55555555-5555-4555-8555-555555555503',
    projectCode: 'PRJ-ERP',
    title: 'Ship Company Calendar & Kanban Board',
    description: 'Unify leave schedules, payroll cutoffs, invoice dates, and task delivery.',
    status: 'in_progress',
    priority: 'high',
    assigneeId: '11111111-1111-4111-8111-111111111105',
    assigneeName: 'Nam Vu',
    dueDate: '2026-12-19',
    position: 1,
    createdBy: '11111111-1111-4111-8111-111111111101',
    createdAt: '2026-12-03T08:00:00Z',
    updatedAt: '2026-12-06T11:30:00Z',
  },
  {
    id: '77777777-7777-4777-8777-777777777704',
    projectId: '55555555-5555-4555-8555-555555555505',
    projectCode: 'PRJ-DATA',
    title: 'Partition telemetry rollup tables by month',
    description: 'Enable automated retention policy and zero-downtime partition swaps.',
    status: 'todo',
    priority: 'medium',
    assigneeId: '11111111-1111-4111-8111-111111111107',
    assigneeName: 'Duc Bui',
    dueDate: '2026-12-22',
    position: 0,
    createdBy: '11111111-1111-4111-8111-111111111104',
    createdAt: '2026-12-04T09:30:00Z',
    updatedAt: '2026-12-04T09:30:00Z',
  },
  {
    id: '77777777-7777-4777-8777-777777777705',
    projectId: '55555555-5555-4555-8555-555555555501',
    projectCode: 'PRJ-FIN',
    title: 'Prepare client UAT release checklist',
    description: 'Confirm sign-off criteria and rollback plan with Apex Financial.',
    status: 'todo',
    priority: 'low',
    assigneeId: '11111111-1111-4111-8111-111111111104',
    assigneeName: 'Hoa Le',
    dueDate: '2026-12-26',
    position: 1,
    createdBy: '11111111-1111-4111-8111-111111111104',
    createdAt: '2026-12-05T08:45:00Z',
    updatedAt: '2026-12-05T08:45:00Z',
  },
  {
    id: '77777777-7777-4777-8777-777777777706',
    projectId: '55555555-5555-4555-8555-555555555503',
    projectCode: 'PRJ-ERP',
    title: 'Audit PostgreSQL RLS policies for timesheets',
    description: 'Verify NOBYPASSRLS enforcement across all 5 role personas.',
    status: 'done',
    priority: 'high',
    assigneeId: '11111111-1111-4111-8111-111111111101',
    assigneeName: 'Khang Pham',
    dueDate: '2026-12-09',
    position: 0,
    createdBy: '11111111-1111-4111-8111-111111111101',
    createdAt: '2026-11-28T10:00:00Z',
    updatedAt: '2026-12-06T16:00:00Z',
  },
];

const STATUS_META: Record<
  TaskStatus,
  { en: string; vi: string; dotClass: string }
> = {
  todo: { en: 'To Do', vi: 'Cần làm', dotClass: styles.dotTodo },
  in_progress: { en: 'In Progress', vi: 'Đang làm', dotClass: styles.dotInProgress },
  review: { en: 'In Review', vi: 'Đang duyệt', dotClass: styles.dotReview },
  done: { en: 'Done', vi: 'Hoàn thành', dotClass: styles.dotDone },
};

const PRIORITY_META: Record<
  TaskPriority,
  { en: string; vi: string; badgeClass: string }
> = {
  low: { en: 'Low', vi: 'Thấp', badgeClass: styles.priorityLow },
  medium: { en: 'Medium', vi: 'Trung bình', badgeClass: styles.priorityMedium },
  high: { en: 'High', vi: 'Cao', badgeClass: styles.priorityHigh },
  urgent: { en: 'Urgent', vi: 'Khẩn cấp', badgeClass: styles.priorityUrgent },
};

interface KanbanBoardProps {
  query?: string;
  serverQuery?: string;
  personalMode?: boolean;
  onLogTimeForTask?: (task: ProjectTask) => void;
}

export function KanbanBoard({
  query = '',
  serverQuery = '',
  personalMode = false,
  onLogTimeForTask,
}: KanbanBoardProps) {
  const { locale } = useLanguage();
  const { profile, me, isDevAuth, authLoading, authSessionKey, hasPermission } = useRole();
  const { data: projects } = useProjectsQuery();
  const { data: profiles } = useProfilesQuery();
  const queryClient = useQueryClient();

  const [projectFilter, setProjectFilter] = useState('');
  const [devTasks, setDevTasks] = useState<ProjectTask[]>(INITIAL_DEV_TASKS);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [todayIso, setTodayIso] = useState<string | null>(null);

  // Modal state for create / edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [formProjectId, setFormProjectId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formStatus, setFormStatus] = useState<TaskStatus>('todo');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formAssigneeId, setFormAssigneeId] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deletingTask, setDeletingTask] = useState<ProjectTask | null>(null);

  // SSR-safe post-mount current date (V11)
  useEffect(() => {
    setTodayIso(toLocalIsoDate(new Date()));
  }, []);

  const canManageTasks =
    hasPermission('projects:manage_all') || hasPermission('projects:manage_own');
  const showManagement = canManageTasks && !personalMode;
  const canMoveTask = (task: ProjectTask): boolean =>
    canManageTasks || task.assigneeId === profile.profileId;

  const liveEnabled = !isDevAuth && !authLoading && Boolean(me) && me?.status === 'active';
  const effectiveProjectFilter = personalMode ? '' : projectFilter;
  const trimmedServerQuery = serverQuery.trim();
  const tasksQueryKey = useMemo(
    () => erpKeys.tasks(authSessionKey, effectiveProjectFilter, trimmedServerQuery),
    [authSessionKey, effectiveProjectFilter, trimmedServerQuery],
  );

  const tasksQuery = useQuery({
    queryKey: tasksQueryKey,
    queryFn: () =>
      fetchTasks(undefined, 100, {
        ...(effectiveProjectFilter ? { projectId: effectiveProjectFilter } : {}),
        ...(trimmedServerQuery ? { q: trimmedServerQuery } : {}),
      }),
    enabled: liveEnabled,
    staleTime: 20_000,
  });

  const invalidateTasks = () => {
    void queryClient.invalidateQueries({ queryKey: erpKeys.tasksAll });
    void queryClient.invalidateQueries({ queryKey: erpKeys.tasksCalendarAll });
  };

  const createMutation = useMutation({
    mutationFn: (input: CreateProjectTaskInput) => createTaskApi(input),
    onSuccess: () => {
      invalidateTasks();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProjectTaskInput }) =>
      updateTaskApi(id, input),
    onMutate: async ({ id, input }) => {
      setBoardError(null);
      await queryClient.cancelQueries({ queryKey: tasksQueryKey });
      const previous = queryClient.getQueryData<Paginated<ProjectTask>>(tasksQueryKey);
      if (previous) {
        queryClient.setQueryData<Paginated<ProjectTask>>(tasksQueryKey, {
          ...previous,
          data: previous.data.map((task) => {
            if (task.id !== id) return task;
            const nextAssignee =
              input.assigneeId === undefined
                ? undefined
                : input.assigneeId === null
                  ? { id: null, name: '' }
                  : {
                      id: input.assigneeId,
                      name:
                        profiles.find((p) => p.id === input.assigneeId)?.fullName ??
                        task.assigneeName,
                    };
            return {
              ...task,
              ...(input.title !== undefined ? { title: input.title } : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.status !== undefined ? { status: input.status } : {}),
              ...(input.priority !== undefined ? { priority: input.priority } : {}),
              ...(nextAssignee
                ? { assigneeId: nextAssignee.id, assigneeName: nextAssignee.name }
                : {}),
              ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
              ...(input.position !== undefined ? { position: input.position } : {}),
            };
          }),
        });
      }
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksQueryKey, ctx.previous);
      }
      setBoardError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không thể cập nhật công việc.'
            : 'Failed to update task.',
      );
    },
    onSettled: () => {
      invalidateTasks();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTaskApi(id),
    onSuccess: () => {
      invalidateTasks();
    },
    onError: (err) => {
      setBoardError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không thể xóa công việc.'
            : 'Failed to delete task.',
      );
    },
  });

  const rawTasks = isDevAuth ? devTasks : (tasksQuery.data?.data ?? []);

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rawTasks.filter((task) => {
      if (personalMode && task.assigneeId !== profile.profileId) return false;
      if (effectiveProjectFilter && task.projectId !== effectiveProjectFilter) return false;
      if (!q) return true;
      return (
        task.title.toLowerCase().includes(q) ||
        (task.description ?? '').toLowerCase().includes(q) ||
        task.projectCode.toLowerCase().includes(q) ||
        task.assigneeName.toLowerCase().includes(q) ||
        task.priority.toLowerCase().includes(q)
      );
    });
  }, [effectiveProjectFilter, personalMode, profile.profileId, query, rawTasks]);

  const tasksByStatus = useMemo(() => {
    const grouped: Record<TaskStatus, ProjectTask[]> = {
      todo: [],
      in_progress: [],
      review: [],
      done: [],
    };
    for (const task of visibleTasks) {
      grouped[task.status].push(task);
    }
    for (const status of TASK_STATUSES) {
      grouped[status].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
    }
    return grouped;
  }, [visibleTasks]);

  const openCreateModal = () => {
    setEditingTask(null);
    setFormProjectId(projectFilter || projects[0]?.id || '');
    setFormTitle('');
    setFormDesc('');
    setFormStatus('todo');
    setFormPriority('medium');
    setFormAssigneeId('');
    setFormDueDate('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (task: ProjectTask) => {
    setEditingTask(task);
    setFormProjectId(task.projectId);
    setFormTitle(task.title);
    setFormDesc(task.description ?? '');
    setFormStatus(task.status);
    setFormPriority(task.priority);
    setFormAssigneeId(task.assigneeId ?? '');
    setFormDueDate(task.dueDate ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const moveTaskToStatus = (task: ProjectTask, nextStatus: TaskStatus) => {
    if (task.status === nextStatus || !canMoveTask(task)) return;
    setBoardError(null);

    if (isDevAuth) {
      const nextPos = tasksByStatus[nextStatus].length;
      setDevTasks((prev) =>
        prev.map((item) =>
          item.id === task.id
            ? { ...item, status: nextStatus, position: nextPos }
            : item,
        ),
      );
      return;
    }

    updateMutation.mutate({ id: task.id, input: { status: nextStatus } });
  };

  const handleDragStart = (e: DragEvent<HTMLElement>, task: ProjectTask) => {
    if (!canMoveTask(task)) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingId(task.id);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOverCol(null);
  };

  const handleColumnDragOver = (e: DragEvent<HTMLElement>, status: TaskStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverCol !== status) {
      setDragOverCol(status);
    }
  };

  const handleColumnDragLeave = (e: DragEvent<HTMLElement>, status: TaskStatus) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dragOverCol === status) {
      setDragOverCol(null);
    }
  };

  const handleColumnDrop = (e: DragEvent<HTMLElement>, status: TaskStatus) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    setDragOverCol(null);
    if (!taskId) return;
    const task = visibleTasks.find((item) => item.id === taskId);
    if (task) {
      moveTaskToStatus(task, status);
    }
  };

  const handleSubmitModal = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedDesc = formDesc.trim();
    const assigneeId = formAssigneeId || null;
    const dueDate = formDueDate || null;

    if (editingTask) {
      const parsed = updateProjectTaskSchema.safeParse({
        title: formTitle.trim(),
        description: trimmedDesc ? trimmedDesc : null,
        status: formStatus,
        priority: formPriority,
        assigneeId,
        dueDate,
      });
      if (!parsed.success) {
        setFormError(
          parsed.error.issues[0]?.message ??
            (locale === 'vi' ? 'Thông tin công việc không hợp lệ.' : 'Invalid task details.'),
        );
        return;
      }

      if (isDevAuth) {
        const assigneeName = assigneeId
          ? (profiles.find((p) => p.id === assigneeId)?.fullName ?? '')
          : '';
        setDevTasks((prev) =>
          prev.map((item) =>
            item.id === editingTask.id
              ? {
                  ...item,
                  ...parsed.data,
                  assigneeId,
                  assigneeName,
                  updatedAt: new Date().toISOString(),
                }
              : item,
          ),
        );
        setModalOpen(false);
        return;
      }

      try {
        await updateMutation.mutateAsync({ id: editingTask.id, input: parsed.data });
        setModalOpen(false);
      } catch (err) {
        setFormError(
          err instanceof Error
            ? err.message
            : locale === 'vi'
              ? 'Không thể cập nhật công việc.'
              : 'Failed to update task.',
        );
      }
      return;
    }

    const parsed = createProjectTaskSchema.safeParse({
      projectId: formProjectId,
      title: formTitle.trim(),
      description: trimmedDesc ? trimmedDesc : null,
      status: formStatus,
      priority: formPriority,
      assigneeId,
      dueDate,
      position: tasksByStatus[formStatus].length,
    });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ??
          (locale === 'vi' ? 'Thông tin công việc không hợp lệ.' : 'Invalid task details.'),
      );
      return;
    }

    if (isDevAuth) {
      const project = projects.find((p) => p.id === parsed.data.projectId);
      const assigneeName = assigneeId
        ? (profiles.find((p) => p.id === assigneeId)?.fullName ?? '')
        : '';
      const nowIso = new Date().toISOString();
      const created: ProjectTask = {
        id: crypto.randomUUID(),
        projectId: parsed.data.projectId,
        projectCode: project?.code ?? 'PRJ',
        title: parsed.data.title,
        description: parsed.data.description,
        status: parsed.data.status,
        priority: parsed.data.priority,
        assigneeId: parsed.data.assigneeId,
        assigneeName,
        dueDate: parsed.data.dueDate,
        position: parsed.data.position,
        createdBy: profile.profileId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setDevTasks((prev) => [created, ...prev]);
      setModalOpen(false);
      return;
    }

    try {
      await createMutation.mutateAsync(parsed.data);
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không thể tạo công việc.'
            : 'Failed to create task.',
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTask) return;
    const targetId = deletingTask.id;
    setDeletingTask(null);
    setBoardError(null);

    if (isDevAuth) {
      setDevTasks((prev) => prev.filter((item) => item.id !== targetId));
      return;
    }

    deleteMutation.mutate(targetId);
  };

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className={styles.boardSection}>
      <div className={styles.controls}>
        <div className={styles.filters}>
          {!personalMode && (
            <label className={styles.selectLabel}>
              <span>{locale === 'vi' ? 'Dự án:' : 'Project:'}</span>
              <select
                className={styles.projectSelect}
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                aria-label={locale === 'vi' ? 'Lọc theo dự án' : 'Filter by project'}
              >
                <option value="">
                  {locale === 'vi' ? 'Tất cả dự án' : 'All Projects'}
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <span className={styles.summaryPill}>
            {visibleTasks.length}{' '}
            {locale === 'vi'
              ? 'việc'
              : visibleTasks.length === 1
                ? 'task'
                : 'tasks'}
          </span>
        </div>

        {showManagement && (
          <button
            type="button"
            className={pageStyles.primaryBtn}
            onClick={openCreateModal}
            disabled={projects.length === 0}
          >
            <Plus size={15} aria-hidden />
            {locale === 'vi' ? 'Thêm việc' : 'New Task'}
          </button>
        )}
      </div>

      {boardError && (
        <p className={pageStyles.formError} role="alert">
          {boardError}
        </p>
      )}

      {!isDevAuth && tasksQuery.isLoading ? (
        <div className={styles.loadingBanner}>
          {locale === 'vi' ? 'Đang tải...' : 'Loading...'}
        </div>
      ) : (
        <div className={styles.columns}>
          {TASK_STATUSES.map((status, colIndex) => {
            const meta = STATUS_META[status];
            const items = tasksByStatus[status];
            const prevStatus = colIndex > 0 ? TASK_STATUSES[colIndex - 1] : null;
            const nextStatus =
              colIndex < TASK_STATUSES.length - 1 ? TASK_STATUSES[colIndex + 1] : null;

            return (
              <section
                key={status}
                aria-label={meta[locale]}
                className={`${styles.column} ${
                  dragOverCol === status ? styles.columnDropActive : ''
                }`}
                onDragOver={(e) => handleColumnDragOver(e, status)}
                onDragLeave={(e) => handleColumnDragLeave(e, status)}
                onDrop={(e) => handleColumnDrop(e, status)}
              >
                <header className={styles.columnHeader}>
                  <div className={styles.columnTitleGroup}>
                    <span className={`${styles.statusDot} ${meta.dotClass}`} aria-hidden />
                    <h3 className={styles.columnTitle}>{meta[locale]}</h3>
                  </div>
                  <span className={styles.columnCount}>{items.length}</span>
                </header>

                <div className={styles.cardList}>
                  {items.length === 0 ? (
                    <div className={styles.emptyColumn}>
                      {locale === 'vi' ? 'Chưa có việc' : 'No tasks'}
                    </div>
                  ) : (
                    items.map((task) => {
                      const movable = canMoveTask(task);
                      const priorityMeta = PRIORITY_META[task.priority];
                      const isOverdue =
                        Boolean(todayIso) &&
                        Boolean(task.dueDate) &&
                        task.status !== 'done' &&
                        (task.dueDate as string) < (todayIso as string);
                      const initial = task.assigneeName.trim().charAt(0).toUpperCase();

                      return (
                        <article
                          key={task.id}
                          draggable={movable}
                          onDragStart={(e) => handleDragStart(e, task)}
                          onDragEnd={handleDragEnd}
                          className={`${styles.taskCard} ${
                            movable ? styles.taskCardMovable : ''
                          } ${draggingId === task.id ? styles.taskCardDragging : ''}`}
                        >
                          <div className={styles.cardMeta}>
                            <span className={styles.projectPill}>{task.projectCode}</span>
                            <span className={`${styles.priorityBadge} ${priorityMeta.badgeClass}`}>
                              {priorityMeta[locale]}
                            </span>

                            {showManagement && (
                              <div className={styles.cardActions}>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  onClick={() => openEditModal(task)}
                                  aria-label={
                                    locale === 'vi'
                                      ? `Chỉnh sửa ${task.title}`
                                      : `Edit ${task.title}`
                                  }
                                  title={locale === 'vi' ? 'Chỉnh sửa' : 'Edit'}
                                >
                                  <Pencil size={12} aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                                  onClick={() => setDeletingTask(task)}
                                  aria-label={
                                    locale === 'vi'
                                      ? `Xóa ${task.title}`
                                      : `Delete ${task.title}`
                                  }
                                  title={locale === 'vi' ? 'Xóa' : 'Delete'}
                                >
                                  <Trash2 size={12} aria-hidden />
                                </button>
                              </div>
                            )}
                          </div>

                          <h4 className={styles.cardTitle}>{task.title}</h4>

                          {task.description && (
                            <p className={styles.cardDesc}>{task.description}</p>
                          )}

                          <div className={styles.cardFooter}>
                            <div className={styles.footerMetaRow}>
                              <div
                                className={styles.assignee}
                                title={
                                  task.assigneeName ||
                                  (locale === 'vi' ? 'Chưa giao' : 'Unassigned')
                                }
                              >
                                <span
                                  className={`${styles.avatar} ${
                                    !initial ? styles.avatarUnassigned : ''
                                  }`}
                                  aria-hidden
                                >
                                  {initial || '?'}
                                </span>
                                <span className={styles.assigneeName}>
                                  {task.assigneeName ||
                                    (locale === 'vi' ? 'Chưa giao' : 'Unassigned')}
                                </span>
                              </div>

                              {task.dueDate && (
                                <span
                                  className={`${styles.dueDate} ${
                                    isOverdue ? styles.dueOverdue : ''
                                  }`}
                                  title={
                                    locale === 'vi'
                                      ? `Hạn: ${task.dueDate}`
                                      : `Due: ${task.dueDate}`
                                  }
                                >
                                  <Calendar size={11} aria-hidden />
                                  {task.dueDate.slice(5)}
                                </span>
                              )}
                            </div>

                            {(movable || onLogTimeForTask) && (
                              <div className={styles.moveBar}>
                                {movable && (
                                  <button
                                    type="button"
                                    className={styles.moveBtn}
                                    disabled={!prevStatus}
                                    onClick={() =>
                                      prevStatus && moveTaskToStatus(task, prevStatus)
                                    }
                                    aria-label={
                                      prevStatus
                                        ? locale === 'vi'
                                          ? `Chuyển sang ${STATUS_META[prevStatus].vi}`
                                          : `Move to ${STATUS_META[prevStatus].en}`
                                        : locale === 'vi'
                                          ? 'Đã ở cột đầu tiên'
                                          : 'Already in first column'
                                    }
                                    title={
                                      prevStatus
                                        ? locale === 'vi'
                                          ? `← ${STATUS_META[prevStatus].vi}`
                                          : `← ${STATUS_META[prevStatus].en}`
                                        : undefined
                                    }
                                  >
                                    <ArrowLeft size={12} aria-hidden />
                                  </button>
                                )}

                                {onLogTimeForTask && (
                                  <button
                                    type="button"
                                    className={styles.logTimeBtn}
                                    onClick={() => onLogTimeForTask(task)}
                                    title={
                                      locale === 'vi'
                                        ? `Ghi giờ cho ${task.title}`
                                        : `Log hours for ${task.title}`
                                    }
                                  >
                                    <Clock size={12} aria-hidden />
                                    <span>{locale === 'vi' ? 'Ghi giờ' : 'Log Hours'}</span>
                                  </button>
                                )}

                                {movable && (
                                  <button
                                    type="button"
                                    className={styles.moveBtn}
                                    disabled={!nextStatus}
                                    onClick={() =>
                                      nextStatus && moveTaskToStatus(task, nextStatus)
                                    }
                                    aria-label={
                                      nextStatus
                                        ? locale === 'vi'
                                          ? `Chuyển sang ${STATUS_META[nextStatus].vi}`
                                          : `Move to ${STATUS_META[nextStatus].en}`
                                        : locale === 'vi'
                                          ? 'Đã ở cột cuối cùng'
                                          : 'Already in last column'
                                    }
                                    title={
                                      nextStatus
                                        ? locale === 'vi'
                                          ? `${STATUS_META[nextStatus].vi} →`
                                          : `${STATUS_META[nextStatus].en} →`
                                        : undefined
                                    }
                                  >
                                    <ArrowRight size={12} aria-hidden />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {showManagement && (
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          ariaLabel={
            editingTask
              ? locale === 'vi'
                ? 'Sửa công việc'
                : 'Edit Task'
              : locale === 'vi'
                ? 'Tạo công việc'
                : 'New Task'
          }
        >
        <form className={pageStyles.modal} onSubmit={(e) => void handleSubmitModal(e)}>
          <h3 className={pageStyles.modalTitle}>
            {editingTask
              ? locale === 'vi'
                ? 'Sửa công việc'
                : 'Edit Task'
              : locale === 'vi'
                ? 'Tạo công việc'
                : 'New Task'}
          </h3>

          <div className={pageStyles.formGrid}>
            <label className={`${pageStyles.formField} ${pageStyles.formFieldFull}`}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Dự án' : 'Project'}
              </span>
              <select
                className={pageStyles.formInput}
                value={formProjectId}
                onChange={(e) => setFormProjectId(e.target.value)}
                disabled={Boolean(editingTask)}
                required
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className={`${pageStyles.formField} ${pageStyles.formFieldFull}`}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Tiêu đề' : 'Title'}
              </span>
              <input
                type="text"
                className={pageStyles.formInput}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={
                  locale === 'vi' ? 'Tên công việc...' : 'Task title...'
                }
                maxLength={200}
                required
              />
            </label>

            <label className={`${pageStyles.formField} ${pageStyles.formFieldFull}`}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Mô tả' : 'Description'}
              </span>
              <textarea
                className={styles.textarea}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder={
                  locale === 'vi'
                    ? 'Mô tả (tùy chọn)...'
                    : 'Description (optional)...'
                }
                maxLength={2000}
              />
            </label>

            <label className={pageStyles.formField}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Trạng thái' : 'Status'}
              </span>
              <select
                className={pageStyles.formInput}
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as TaskStatus)}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s][locale]}
                  </option>
                ))}
              </select>
            </label>

            <label className={pageStyles.formField}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Ưu tiên' : 'Priority'}
              </span>
              <select
                className={pageStyles.formInput}
                value={formPriority}
                onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_META[p][locale]}
                  </option>
                ))}
              </select>
            </label>

            <label className={pageStyles.formField}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Phụ trách' : 'Assignee'}
              </span>
              <select
                className={pageStyles.formInput}
                value={formAssigneeId}
                onChange={(e) => setFormAssigneeId(e.target.value)}
              >
                <option value="">
                  {locale === 'vi' ? 'Chưa giao' : 'Unassigned'}
                </option>
                {profiles.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
            </label>

            <label className={pageStyles.formField}>
              <span className={pageStyles.formLabel}>
                {locale === 'vi' ? 'Hạn chót' : 'Due Date'}
              </span>
              <input
                type="date"
                className={pageStyles.formInput}
                value={formDueDate}
                onChange={(e) => setFormDueDate(e.target.value)}
              />
            </label>
          </div>

          {formError && (
            <p className={pageStyles.formError} role="alert">
              {formError}
            </p>
          )}

          <div className={pageStyles.modalActions}>
            <button
              type="button"
              className={pageStyles.secondaryBtn}
              onClick={() => setModalOpen(false)}
            >
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </button>
            <button type="submit" className={pageStyles.primaryBtn} disabled={saving}>
              {editingTask
                ? locale === 'vi'
                  ? 'Lưu'
                  : 'Save'
                : locale === 'vi'
                  ? 'Tạo'
                  : 'Create'}
            </button>
          </div>
        </form>
        </Modal>
      )}

      {showManagement && (
        <Modal
          open={Boolean(deletingTask)}
          onClose={() => setDeletingTask(null)}
          ariaLabel={locale === 'vi' ? 'Xóa công việc' : 'Delete task'}
        >
          <div className={pageStyles.modal}>
            <h3 className={pageStyles.modalTitle}>
              {locale === 'vi' ? 'Xóa công việc?' : 'Delete Task?'}
            </h3>
            <p className={pageStyles.modalText}>
              {locale === 'vi'
                ? `Xóa "${deletingTask?.title ?? ''}"? Không thể hoàn tác.`
                : `Delete "${deletingTask?.title ?? ''}"? This cannot be undone.`}
            </p>
            <div className={pageStyles.modalActions}>
              <button
                type="button"
                className={pageStyles.secondaryBtn}
                onClick={() => setDeletingTask(null)}
              >
                {locale === 'vi' ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="button"
                className={`${pageStyles.actionBtn} ${pageStyles.rejectBtn}`}
                style={{ height: 36, padding: '0 14px', fontSize: 13 }}
                onClick={() => void handleConfirmDelete()}
              >
                {locale === 'vi' ? 'Xóa' : 'Delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
