'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createProjectSchema, type Profile, type Project } from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import styles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';

export interface CreateProjectModalProps {
  open: boolean;
  canManageAllProjects: boolean;
  pmCandidates: readonly Profile[];
  defaultPmId: string;
  defaultPmName: string;
  profiles: readonly Profile[];
  onClose: () => void;
  onCreate: (project: Project) => Promise<boolean>;
}

export function CreateProjectModal({
  open,
  canManageAllProjects,
  pmCandidates,
  defaultPmId,
  defaultPmName,
  profiles,
  onClose,
  onCreate,
}: CreateProjectModalProps) {
  const { locale, t } = useLanguage();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [selectedPmId, setSelectedPmId] = useState('');
  const [budgetHours, setBudgetHours] = useState('320');
  const [budgetUsd, setBudgetUsd] = useState('25000');
  const [billingRateUsd, setBillingRateUsd] = useState('120');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const effectivePmId = !canManageAllProjects
    ? defaultPmId
    : selectedPmId || pmCandidates[0]?.id || defaultPmId;

  useEffect(() => {
    if (open) {
      setFormError(null);
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const pmOwner = profiles.find((p) => p.id === effectivePmId);
    const parsed = createProjectSchema.safeParse({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      clientName: clientName.trim(),
      pmId: effectivePmId,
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
      pmName: pmOwner?.fullName ?? defaultPmName,
      loggedHours: 0,
    };
    setSubmitting(true);
    try {
      const ok = await onCreate(created);
      if (!ok) {
        setFormError(locale === 'vi' ? 'Không thể tạo dự án.' : 'Failed to create project.');
        return;
      }
      setCode('');
      setName('');
      setClientName('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} ariaLabel={t.projectsPage.newProject}>
      <form className={styles.modal} onSubmit={(e) => void handleSubmit(e)}>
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
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>
            {t.dashboard.cancel}
          </button>
          <button type="submit" className={styles.primaryBtn} disabled={submitting}>
            {t.projectsPage.createProject}
          </button>
        </div>
      </form>
    </Modal>
  );
}
