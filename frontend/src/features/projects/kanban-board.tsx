'use client';

import {
  useEffect,
  useMemo,
  useState,
  type DragEvent,
} from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  TASK_STATUSES,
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
import { erpKeys, useLiveQueryGate } from '@/lib/query-keys';
import { useRole } from '@/lib/role-context';
import {
  createTaskApi,
  deleteTaskApi,
  fetchTasks,
  updateTaskApi,
} from './api';
import { INITIAL_DEV_TASKS } from './mock-data';
import { TaskFormModal } from './task-form-modal';
import styles from './kanban.module.css';
import { useProjectsQuery } from './queries';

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
  const { profile, isDevAuth, authSessionKey, hasPermission } = useRole();
  const { data: projects } = useProjectsQuery();
  const { data: profiles } = useProfilesQuery();
  const queryClient = useQueryClient();

  const [projectFilter, setProjectFilter] = useState('');
  const [devTasks, setDevTasks] = useState<ProjectTask[]>(INITIAL_DEV_TASKS);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [todayIso, setTodayIso] = useState<string | null>(null);

  // Modal state for create / edit (form field state lives inside TaskFormModal)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);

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

  const { liveReady: liveEnabled } = useLiveQueryGate();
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
    placeholderData: keepPreviousData,
  });

  const invalidateTasks = () => {
    void queryClient.invalidateQueries({ queryKey: erpKeys.tasksAll });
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
    setModalOpen(true);
  };

  const openEditModal = (task: ProjectTask) => {
    setEditingTask(task);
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

  const handleCreateTask = async (input: CreateProjectTaskInput) => {
    if (isDevAuth) {
      const project = projects.find((p) => p.id === input.projectId);
      const assigneeName = input.assigneeId
        ? (profiles.find((p) => p.id === input.assigneeId)?.fullName ?? '')
        : '';
      const nowIso = new Date().toISOString();
      const created: ProjectTask = {
        id: crypto.randomUUID(),
        projectId: input.projectId,
        projectCode: project?.code ?? 'PRJ',
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? 'todo',
        priority: input.priority ?? 'medium',
        assigneeId: input.assigneeId ?? null,
        assigneeName,
        dueDate: input.dueDate ?? null,
        position: input.position ?? 0,
        createdBy: profile.profileId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setDevTasks((prev) => [created, ...prev]);
      return;
    }
    await createMutation.mutateAsync(input);
  };

  const handleUpdateTask = async (id: string, input: UpdateProjectTaskInput) => {
    if (isDevAuth) {
      const assigneeId = input.assigneeId ?? null;
      const assigneeName = assigneeId
        ? (profiles.find((p) => p.id === assigneeId)?.fullName ?? '')
        : '';
      setDevTasks((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                ...input,
                ...(input.assigneeId !== undefined ? { assigneeId, assigneeName } : {}),
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      );
      return;
    }
    await updateMutation.mutateAsync({ id, input });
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
        <TaskFormModal
          open={modalOpen}
          editingTask={editingTask}
          defaultProjectId={projectFilter}
          projects={projects}
          profiles={profiles}
          statusLabels={STATUS_META}
          priorityLabels={PRIORITY_META}
          saving={saving}
          nextPositionForStatus={(status) => tasksByStatus[status].length}
          onClose={() => setModalOpen(false)}
          onCreate={handleCreateTask}
          onUpdate={handleUpdateTask}
        />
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
