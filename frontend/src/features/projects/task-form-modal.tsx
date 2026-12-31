'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  createProjectTaskSchema,
  updateProjectTaskSchema,
  type CreateProjectTaskInput,
  type Profile,
  type Project,
  type ProjectTask,
  type TaskPriority,
  type TaskStatus,
  type UpdateProjectTaskInput,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import pageStyles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';
import styles from './kanban.module.css';

export interface TaskFormModalProps {
  open: boolean;
  editingTask: ProjectTask | null;
  defaultProjectId: string;
  projects: readonly Project[];
  profiles: readonly Profile[];
  statusLabels: Record<TaskStatus, { en: string; vi: string }>;
  priorityLabels: Record<TaskPriority, { en: string; vi: string }>;
  saving: boolean;
  nextPositionForStatus: (status: TaskStatus) => number;
  onClose: () => void;
  onCreate: (input: CreateProjectTaskInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateProjectTaskInput) => Promise<void>;
}

export function TaskFormModal({
  open,
  editingTask,
  defaultProjectId,
  projects,
  profiles,
  statusLabels,
  priorityLabels,
  saving,
  nextPositionForStatus,
  onClose,
  onCreate,
  onUpdate,
}: TaskFormModalProps) {
  const { locale } = useLanguage();
  const [formProjectId, setFormProjectId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formStatus, setFormStatus] = useState<TaskStatus>('todo');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formAssigneeId, setFormAssigneeId] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setFormProjectId(editingTask.projectId);
      setFormTitle(editingTask.title);
      setFormDesc(editingTask.description ?? '');
      setFormStatus(editingTask.status);
      setFormPriority(editingTask.priority);
      setFormAssigneeId(editingTask.assigneeId ?? '');
      setFormDueDate(editingTask.dueDate ?? '');
    } else {
      setFormProjectId(defaultProjectId || projects[0]?.id || '');
      setFormTitle('');
      setFormDesc('');
      setFormStatus('todo');
      setFormPriority('medium');
      setFormAssigneeId('');
      setFormDueDate('');
    }
    setFormError(null);
  }, [defaultProjectId, editingTask, open, projects]);

  const handleSubmit = async (e: FormEvent) => {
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
      try {
        await onUpdate(editingTask.id, parsed.data);
        onClose();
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
      position: nextPositionForStatus(formStatus),
    });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ??
          (locale === 'vi' ? 'Thông tin công việc không hợp lệ.' : 'Invalid task details.'),
      );
      return;
    }
    try {
      await onCreate(parsed.data);
      onClose();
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

  return (
    <Modal
      open={open}
      onClose={onClose}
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
      <form className={pageStyles.modal} onSubmit={(e) => void handleSubmit(e)}>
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
              placeholder={locale === 'vi' ? 'Tên công việc...' : 'Task title...'}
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
                  {statusLabels[s][locale]}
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
                  {priorityLabels[p][locale]}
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
            onClick={onClose}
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
  );
}
