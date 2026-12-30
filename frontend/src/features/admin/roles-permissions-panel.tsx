'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Copy,
  FolderKanban,
  Landmark,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserCircle,
  Users,
} from 'lucide-react';
import {
  createRoleSchema,
  PERMISSION_CATALOG,
  type PermissionCode,
  type PermissionDomain,
  type Profile,
  type RoleDefinition,
  type UserRole,
} from '@erp/shared';
import { Modal } from '@/components/ui/modal';
import styles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';
import { useRole } from '@/lib/role-context';
import { useRoleMutations, useRolesQuery } from './queries';

const DOMAIN_ORDER: readonly PermissionDomain[] = [
  'admin',
  'master_data',
  'hr',
  'projects',
  'finance',
  'reports',
];

const DOMAIN_LABELS: Record<PermissionDomain, { en: string; vi: string }> = {
  admin: { en: 'Administration & Audit', vi: 'Quản trị & Audit' },
  master_data: { en: 'Master Data', vi: 'Dữ liệu danh mục' },
  hr: { en: 'HR & Payroll', vi: 'Nhân sự & Lương' },
  projects: { en: 'Projects & PSA Billing', vi: 'Dự án & PSA Billing' },
  finance: { en: 'Finance & General Ledger', vi: 'Tài chính & Sổ cái' },
  reports: { en: 'Reports & BI', vi: 'Báo cáo & BI' },
};

function getRoleIcon(slug: string) {
  switch (slug) {
    case 'admin':
      return { icon: ShieldCheck, badge: styles.badgeIndigo, bg: 'var(--badge-indigo-bg)', color: 'var(--badge-indigo-text)' };
    case 'hr':
      return { icon: Users, badge: styles.badgeGreen, bg: 'var(--badge-green-bg)', color: 'var(--badge-green-text)' };
    case 'finance':
      return { icon: Landmark, badge: styles.badgeBlue, bg: 'var(--badge-blue-bg)', color: 'var(--badge-blue-text)' };
    case 'pm':
      return { icon: FolderKanban, badge: styles.badgeAmber, bg: 'var(--badge-amber-bg)', color: 'var(--badge-amber-text)' };
    case 'executive':
      return { icon: ShieldCheck, badge: styles.badgeBlue, bg: 'var(--badge-blue-bg)', color: 'var(--badge-blue-text)' };
    default:
      return { icon: UserCircle, badge: styles.badgeMuted, bg: 'var(--badge-muted-bg)', color: 'var(--badge-muted-text)' };
  }
}

interface RolesPermissionsPanelProps {
  profiles: readonly Profile[];
  onFilterRole: (role: UserRole) => void;
}

export function RolesPermissionsPanel({
  profiles,
  onFilterRole,
}: RolesPermissionsPanelProps) {
  const { locale, t } = useLanguage();
  const { hasPermission } = useRole();
  const canEditRoles = hasPermission('admin:roles');
  const { data: roles, setDevRoles } = useRolesQuery();
  const { createRole, updateRole, deleteRole } = useRoleMutations(setDevRoles);

  const [selectedSlug, setSelectedSlug] = useState<string>('executive');
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftPerms, setDraftPerms] = useState<PermissionCode[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [cloneFrom, setCloneFrom] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const countsByRole = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of profiles) {
      map.set(p.role, (map.get(p.role) ?? 0) + 1);
    }
    return map;
  }, [profiles]);

  const selectedRole: RoleDefinition | undefined = useMemo(
    () => roles.find((r) => r.slug === selectedSlug) ?? roles[0],
    [roles, selectedSlug],
  );

  useEffect(() => {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftDesc(selectedRole.description ?? '');
    setDraftPerms([...selectedRole.permissions]);
  }, [selectedRole]);

  const isAdminLocked = selectedRole?.slug === 'admin';
  const groupedCatalog = useMemo(
    () =>
      DOMAIN_ORDER.map((domain) => ({
        domain,
        items: PERMISSION_CATALOG.filter((item) => item.domain === domain),
      })),
    [],
  );

  const isDirty = useMemo(() => {
    if (!selectedRole) return false;
    if (draftName.trim() !== selectedRole.name) return true;
    if ((draftDesc.trim() || null) !== (selectedRole.description ?? null)) return true;
    if (draftPerms.length !== selectedRole.permissions.length) return true;
    const orig = new Set(selectedRole.permissions);
    return draftPerms.some((p) => !orig.has(p));
  }, [draftDesc, draftName, draftPerms, selectedRole]);

  const togglePerm = (code: PermissionCode) => {
    if (!canEditRoles || isAdminLocked) return;
    setStatusMsg(null);
    setDraftPerms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code],
    );
  };

  const toggleDomain = (domain: PermissionDomain) => {
    if (!canEditRoles || isAdminLocked) return;
    const domainCodes = PERMISSION_CATALOG.filter((p) => p.domain === domain).map((p) => p.code);
    const allChecked = domainCodes.every((code) => draftPerms.includes(code));
    setStatusMsg(null);
    setDraftPerms((prev) => {
      if (allChecked) return prev.filter((p) => !domainCodes.includes(p));
      return [...new Set([...prev, ...domainCodes])];
    });
  };

  const handleSaveRole = async () => {
    if (!selectedRole || !canEditRoles || isAdminLocked) return;
    setStatusMsg(null);
    try {
      await updateRole.mutateAsync({
        slug: selectedRole.slug,
        input: {
          name: draftName.trim(),
          description: draftDesc.trim() || null,
          permissions: draftPerms,
        },
      });
      setStatusMsg({
        kind: 'ok',
        text:
          locale === 'vi'
            ? `Đã lưu quyền cho vai trò "${selectedRole.slug}" và làm mới cache Redis.`
            : `Saved permissions for "${selectedRole.slug}" and invalidated active Redis caches.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to update role',
      });
    }
  };

  const handleOpenClone = (source?: RoleDefinition) => {
    setCreateError(null);
    setNewSlug(source ? `${source.slug}_copy` : '');
    setNewName(source ? `${source.name} Copy` : '');
    setNewDesc(source?.description ?? '');
    setCloneFrom(source?.slug ?? '');
    setCreateOpen(true);
  };

  const handleCreateRole = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const template = roles.find((r) => r.slug === cloneFrom);
    const parsed = createRoleSchema.safeParse({
      slug: newSlug.trim().toLowerCase(),
      name: newName.trim(),
      description: newDesc.trim() || null,
      permissions: template ? [...template.permissions] : [],
    });

    if (!parsed.success) {
      setCreateError(parsed.error.issues[0]?.message ?? 'Invalid role input');
      return;
    }

    try {
      const created = await createRole.mutateAsync(parsed.data);
      setSelectedSlug(created.slug);
      setCreateOpen(false);
      setStatusMsg({
        kind: 'ok',
        text:
          locale === 'vi'
            ? `Đã tạo vai trò "${created.slug}". Chọn quyền bên dưới rồi bấm Lưu.`
            : `Created role "${created.slug}". Toggle permissions below and click Save.`,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create role');
    }
  };

  const handleDeleteRole = async (roleDef: RoleDefinition) => {
    setStatusMsg(null);
    try {
      await deleteRole.mutateAsync(roleDef.slug);
      if (selectedSlug === roleDef.slug) {
        setSelectedSlug('executive');
      }
      setStatusMsg({
        kind: 'ok',
        text:
          locale === 'vi'
            ? `Đã xóa vai trò "${roleDef.slug}".`
            : `Deleted role "${roleDef.slug}".`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete role',
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 14,
          }}
        >
          <div>
            <h3 className={styles.title} style={{ fontSize: 15.5 }}>
              {t.adminPage.rolesOverviewTitle}
            </h3>
            <p className={styles.subtitle}>
              {locale === 'vi'
                ? 'Tạo, nhân bản và chỉnh quyền trực tiếp xuống tầng PostgreSQL RLS & Redis.'
                : 'Create, clone, and edit permissions enforced dynamically by PostgreSQL RLS & Redis.'}
            </p>
          </div>
          {canEditRoles && (
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => handleOpenClone()}
            >
              <Plus size={15} aria-hidden />
              {locale === 'vi' ? 'Tạo vai trò mới' : 'New Custom Role'}
            </button>
          )}
        </div>

        <div className={styles.roleGrid}>
          {roles.map((roleDef) => {
            const meta = getRoleIcon(roleDef.slug);
            const Icon = meta.icon;
            const liveCount = Math.max(roleDef.userCount, countsByRole.get(roleDef.slug) ?? 0);
            const isSelected = selectedRole?.slug === roleDef.slug;
            const canDelete = canEditRoles && !roleDef.isSystem && liveCount === 0;

            return (
              <article
                key={roleDef.slug}
                className={styles.roleCard}
                style={{
                  borderColor: isSelected ? 'var(--accent)' : undefined,
                  cursor: 'pointer',
                }}
                onClick={() => {
                  setStatusMsg(null);
                  setSelectedSlug(roleDef.slug);
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className={styles.roleCardTop}>
                    <span
                      aria-hidden
                      style={{
                        display: 'grid',
                        placeItems: 'center',
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: meta.bg,
                        color: meta.color,
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={17} strokeWidth={2} />
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        className={`${styles.badge} ${roleDef.isSystem ? meta.badge : styles.badgeAmber}`}
                        style={{ fontSize: 10.5, padding: '2px 8px' }}
                      >
                        {roleDef.isSystem
                          ? locale === 'vi'
                            ? 'HỆ THỐNG'
                            : 'SYSTEM'
                          : locale === 'vi'
                            ? 'TÙY CHỈNH'
                            : 'CUSTOM'}
                      </span>
                    </div>
                  </div>

                  <div className={styles.roleTitleBlock}>
                    <h4 className={styles.roleTitle}>{roleDef.name}</h4>
                    <span className={styles.roleCountPill}>
                      {roleDef.slug} · {liveCount} {locale === 'vi' ? 'người' : 'users'} ·{' '}
                      {roleDef.permissions.length} {locale === 'vi' ? 'quyền' : 'perms'}
                    </span>
                    <p className={styles.roleScope}>{roleDef.description || '—'}</p>
                  </div>
                </div>

                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    style={{ flex: 1, height: 30, fontSize: 12, justifyContent: 'space-between' }}
                    onClick={() => onFilterRole(roleDef.slug)}
                  >
                    <span>{t.adminPage.filterUsers}</span>
                    <ArrowUpRight size={13} aria-hidden />
                  </button>
                  {canEditRoles && (
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      style={{ height: 30, width: 30, padding: 0, justifyContent: 'center' }}
                      title={locale === 'vi' ? 'Nhân bản vai trò' : 'Clone role'}
                      aria-label={`Clone ${roleDef.slug}`}
                      onClick={() => handleOpenClone(roleDef)}
                    >
                      <Copy size={13} aria-hidden />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.rejectBtn}`}
                      style={{ height: 30, width: 30, padding: 0, justifyContent: 'center' }}
                      title={locale === 'vi' ? 'Xóa vai trò' : 'Delete role'}
                      aria-label={`Delete ${roleDef.slug}`}
                      onClick={() => void handleDeleteRole(roleDef)}
                    >
                      <Trash2 size={13} aria-hidden />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {selectedRole && (
        <div
          style={{
            padding: '18px 20px',
            border: '1px solid var(--border)',
            borderRadius: 14,
            background: 'var(--surface-raised)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 16,
            }}
          >
            <div>
              <h3 className={styles.title} style={{ fontSize: 15.5, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {isAdminLocked && <Lock size={15} aria-hidden />}
                {locale === 'vi' ? 'Trình chỉnh quyền:' : 'Permission Builder:'} {selectedRole.name}
                <span className={`${styles.badge} ${styles.badgeMuted}`} style={{ fontSize: 11 }}>
                  {selectedRole.slug}
                </span>
              </h3>
              <p className={styles.subtitle}>
                {isAdminLocked
                  ? locale === 'vi'
                    ? 'Vai trò admin hệ thống luôn được khóa bảo vệ để tránh mất quyền quản trị.'
                    : 'Built-in admin permissions are locked to prevent administrator lockout.'
                  : locale === 'vi'
                    ? `${draftPerms.length}/${PERMISSION_CATALOG.length} quyền đang bật. Thay đổi có hiệu lực ngay sau khi lưu.`
                    : `${draftPerms.length}/${PERMISSION_CATALOG.length} permissions enabled. Changes take effect immediately via Redis invalidation.`}
              </p>
            </div>

            {canEditRoles && !isAdminLocked && (
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={!isDirty || updateRole.isPending}
                onClick={() => void handleSaveRole()}
              >
                <Save size={15} aria-hidden />
                {updateRole.isPending
                  ? locale === 'vi'
                    ? 'Đang lưu...'
                    : 'Saving...'
                  : locale === 'vi'
                    ? 'Lưu phân quyền'
                    : 'Save Permissions'}
              </button>
            )}
          </div>

          {!isAdminLocked && canEditRoles && (
            <div className={styles.formGrid} style={{ marginBottom: 16 }}>
              <label className={styles.formField}>
                <span className={styles.formLabel}>
                  {locale === 'vi' ? 'Tên hiển thị' : 'Display Name'}
                </span>
                <input
                  className={styles.formInput}
                  value={draftName}
                  onChange={(e) => {
                    setStatusMsg(null);
                    setDraftName(e.target.value);
                  }}
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>
                  {locale === 'vi' ? 'Mô tả' : 'Description'}
                </span>
                <input
                  className={styles.formInput}
                  value={draftDesc}
                  onChange={(e) => {
                    setStatusMsg(null);
                    setDraftDesc(e.target.value);
                  }}
                />
              </label>
            </div>
          )}

          {statusMsg && (
            <p
              role={statusMsg.kind === 'err' ? 'alert' : 'status'}
              style={{
                margin: '0 0 14px',
                padding: '8px 12px',
                borderRadius: 10,
                fontSize: 13,
                background: statusMsg.kind === 'ok' ? 'var(--badge-green-bg)' : 'var(--badge-red-bg)',
                color: statusMsg.kind === 'ok' ? 'var(--badge-green-text)' : 'var(--badge-red-text)',
                border: `1px solid ${statusMsg.kind === 'ok' ? 'var(--badge-green-text)' : 'var(--badge-red-text)'}`,
              }}
            >
              {statusMsg.text}
            </p>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 14,
            }}
          >
            {groupedCatalog.map(({ domain, items }) => {
              const allChecked = items.every((item) => draftPerms.includes(item.code));
              return (
                <div
                  key={domain}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '12px 14px',
                    background: 'var(--surface)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 10,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>
                      {locale === 'vi' ? DOMAIN_LABELS[domain].vi : DOMAIN_LABELS[domain].en}
                    </strong>
                    {canEditRoles && !isAdminLocked && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                        onClick={() => toggleDomain(domain)}
                      >
                        {allChecked
                          ? locale === 'vi'
                            ? 'Bỏ chọn'
                            : 'Clear'
                          : locale === 'vi'
                            ? 'Chọn hết'
                            : 'All'}
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {items.map((item) => {
                      const checked = draftPerms.includes(item.code);
                      return (
                        <label
                          key={item.code}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 8,
                            fontSize: 12.5,
                            cursor: canEditRoles && !isAdminLocked ? 'pointer' : 'default',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!canEditRoles || isAdminLocked}
                            onChange={() => togglePerm(item.code)}
                            style={{ marginTop: 2 }}
                          />
                          <span>
                            <span style={{ display: 'block', fontWeight: 500 }}>
                              {locale === 'vi' ? item.labelVi : item.labelEn}
                            </span>
                            <code style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {item.code}
                            </code>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        ariaLabel={locale === 'vi' ? 'Tạo vai trò tùy chỉnh' : 'Create Custom Role'}
      >
        <form className={styles.modal} onSubmit={(e) => void handleCreateRole(e)}>
          <h3 className={styles.modalTitle}>
            {locale === 'vi' ? 'Tạo vai trò tùy chỉnh' : 'Create Custom Role'}
          </h3>
          <div className={styles.formGrid}>
            <label className={styles.formField}>
              <span className={styles.formLabel}>Slug (a-z, 0-9, _)</span>
              <input
                className={styles.formInput}
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="junior_accountant"
                required
              />
            </label>
            <label className={styles.formField}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Tên hiển thị' : 'Display Name'}
              </span>
              <input
                className={styles.formInput}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Junior Accountant"
                required
              />
            </label>
            <label className={`${styles.formField} ${styles.formFieldFull}`}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Sao chép quyền từ (tùy chọn)' : 'Clone Permissions From (opt.)'}
              </span>
              <select
                className={styles.formInput}
                value={cloneFrom}
                onChange={(e) => setCloneFrom(e.target.value)}
              >
                <option value="">
                  {locale === 'vi' ? '— Bắt đầu trống (chỉ Self-service) —' : '— Start empty (self-service only) —'}
                </option>
                {roles.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name} ({r.slug} · {r.permissions.length} perms)
                  </option>
                ))}
              </select>
            </label>
            <label className={`${styles.formField} ${styles.formFieldFull}`}>
              <span className={styles.formLabel}>
                {locale === 'vi' ? 'Mô tả' : 'Description'}
              </span>
              <input
                className={styles.formInput}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Creates draft AR/AP invoices without approval rights"
              />
            </label>
          </div>
          {createError && (
            <p className={styles.formError} role="alert">
              {createError}
            </p>
          )}
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setCreateOpen(false)}
            >
              {t.dashboard.cancel}
            </button>
            <button type="submit" className={styles.primaryBtn} disabled={createRole.isPending}>
              {createRole.isPending
                ? locale === 'vi'
                  ? 'Đang tạo...'
                  : 'Creating...'
                : locale === 'vi'
                  ? 'Tạo vai trò'
                  : 'Create Role'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
