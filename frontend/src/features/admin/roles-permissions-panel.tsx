'use client';

import { useMemo } from 'react';
import {
  ArrowUpRight,
  FolderKanban,
  Landmark,
  ShieldCheck,
  UserCircle,
  Users,
} from 'lucide-react';
import { ROLES, type Profile, type UserRole } from '@erp/shared';
import styles from '@/components/ui/data-page.module.css';
import { useLanguage } from '@/lib/i18n';

type PermLevel = 'full' | 'write' | 'approve' | 'read' | 'own' | 'assigned' | 'none';

type MatrixModuleKey =
  | 'usersAudit'
  | 'masterData'
  | 'hrPayroll'
  | 'projectsKanban'
  | 'timesheets'
  | 'financeLedger'
  | 'reportsDashboard'
  | 'calendar';

interface MatrixRowDef {
  key: MatrixModuleKey;
  perms: Record<UserRole, PermLevel>;
}

const ROLE_META: Record<
  UserRole,
  { icon: typeof ShieldCheck; badgeClass: string; iconBg: string; iconColor: string }
> = {
  admin: {
    icon: ShieldCheck,
    badgeClass: styles.badgeIndigo,
    iconBg: 'var(--badge-indigo-bg)',
    iconColor: 'var(--badge-indigo-text)',
  },
  hr: {
    icon: Users,
    badgeClass: styles.badgeGreen,
    iconBg: 'var(--badge-green-bg)',
    iconColor: 'var(--badge-green-text)',
  },
  finance: {
    icon: Landmark,
    badgeClass: styles.badgeBlue,
    iconBg: 'var(--badge-blue-bg)',
    iconColor: 'var(--badge-blue-text)',
  },
  pm: {
    icon: FolderKanban,
    badgeClass: styles.badgeAmber,
    iconBg: 'var(--badge-amber-bg)',
    iconColor: 'var(--badge-amber-text)',
  },
  employee: {
    icon: UserCircle,
    badgeClass: styles.badgeMuted,
    iconBg: 'var(--badge-muted-bg)',
    iconColor: 'var(--badge-muted-text)',
  },
};

const PERM_BADGE_CLASS: Record<PermLevel, string> = {
  full: styles.badgeGreen,
  approve: styles.badgeIndigo,
  write: styles.badgeBlue,
  assigned: styles.badgeAmber,
  read: styles.badgeBlue,
  own: styles.badgeAmber,
  none: styles.badgeMuted,
};

// Accurately reflects SPEC.md §I.api, §I.ui, and §V (V2–V7)
const PERMISSION_MATRIX: readonly MatrixRowDef[] = [
  {
    key: 'usersAudit',
    perms: {
      admin: 'full',
      hr: 'read',
      finance: 'none',
      pm: 'read',
      employee: 'own',
    },
  },
  {
    key: 'masterData',
    perms: {
      admin: 'full',
      hr: 'write',
      finance: 'write',
      pm: 'read',
      employee: 'none',
    },
  },
  {
    key: 'hrPayroll',
    perms: {
      admin: 'full',
      hr: 'approve',
      finance: 'own',
      pm: 'own',
      employee: 'own',
    },
  },
  {
    key: 'projectsKanban',
    perms: {
      admin: 'full',
      hr: 'read',
      finance: 'read',
      pm: 'assigned',
      employee: 'read',
    },
  },
  {
    key: 'timesheets',
    perms: {
      admin: 'full',
      hr: 'read',
      finance: 'own',
      pm: 'approve',
      employee: 'own',
    },
  },
  {
    key: 'financeLedger',
    perms: {
      admin: 'full',
      hr: 'none',
      finance: 'full',
      pm: 'none',
      employee: 'none',
    },
  },
  {
    key: 'reportsDashboard',
    perms: {
      admin: 'full',
      hr: 'read',
      finance: 'read',
      pm: 'assigned',
      employee: 'none',
    },
  },
  {
    key: 'calendar',
    perms: {
      admin: 'full',
      hr: 'read',
      finance: 'read',
      pm: 'read',
      employee: 'own',
    },
  },
];

interface RolesPermissionsPanelProps {
  profiles: readonly Profile[];
  onFilterRole: (role: UserRole) => void;
}

export function RolesPermissionsPanel({
  profiles,
  onFilterRole,
}: RolesPermissionsPanelProps) {
  const { t } = useLanguage();

  const countsByRole = useMemo(() => {
    const counts: Record<UserRole, number> = {
      admin: 0,
      hr: 0,
      finance: 0,
      pm: 0,
      employee: 0,
    };
    for (const p of profiles) {
      counts[p.role] += 1;
    }
    return counts;
  }, [profiles]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <div style={{ marginBottom: 14 }}>
          <h3 className={styles.title} style={{ fontSize: 15.5 }}>
            {t.adminPage.rolesOverviewTitle}
          </h3>
          <p className={styles.subtitle}>{t.adminPage.rolesOverviewSubtitle}</p>
        </div>

        <div className={styles.roleGrid}>
          {ROLES.map((roleKey) => {
            const meta = ROLE_META[roleKey];
            const Icon = meta.icon;
            const count = countsByRole[roleKey];
            const countLabel =
              count === 1 ? t.adminPage.userAssigned : t.adminPage.usersAssigned;

            return (
              <article key={roleKey} className={styles.roleCard}>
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
                        background: meta.iconBg,
                        color: meta.iconColor,
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={17} strokeWidth={2} />
                    </span>
                    <span
                      className={`${styles.badge} ${meta.badgeClass}`}
                      style={{ fontSize: 11, padding: '2px 9px' }}
                    >
                      {roleKey.toUpperCase()}
                    </span>
                  </div>

                  <div className={styles.roleTitleBlock}>
                    <h4 className={styles.roleTitle}>
                      {t.adminPage.roleLabels[roleKey]}
                    </h4>
                    <span className={styles.roleCountPill}>
                      {count} {countLabel}
                    </span>
                    <p className={styles.roleScope}>
                      {t.adminPage.roleScopes[roleKey]}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.secondaryBtn}
                  style={{
                    width: '100%',
                    height: 32,
                    fontSize: 12,
                    justifyContent: 'space-between',
                  }}
                  onClick={() => onFilterRole(roleKey)}
                >
                  <span>{t.adminPage.filterUsers}</span>
                  <ArrowUpRight size={14} aria-hidden />
                </button>
              </article>
            );
          })}
        </div>
      </div>

      <div
        style={{
          padding: '18px 20px',
          border: '1px solid var(--border)',
          borderRadius: 14,
          background: 'var(--surface-raised)',
        }}
      >
        <div style={{ marginBottom: 14 }}>
          <h3 className={styles.title} style={{ fontSize: 15.5 }}>
            {t.adminPage.matrixTitle}
          </h3>
          <p className={styles.subtitle}>{t.adminPage.matrixSubtitle}</p>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.adminPage.matrixModule}</th>
                {ROLES.map((roleKey) => (
                  <th key={roleKey} style={{ textAlign: 'center' }}>
                    {roleKey.toUpperCase()}
                  </th>
                ))}
                <th>{t.adminPage.matrixRlsScope}</th>
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.key}>
                  <td className={styles.strong}>
                    {t.adminPage.matrixModules[row.key]}
                  </td>
                  {ROLES.map((roleKey) => {
                    const level = row.perms[roleKey];
                    return (
                      <td key={roleKey} style={{ textAlign: 'center' }}>
                        <span
                          className={`${styles.badge} ${PERM_BADGE_CLASS[level]}`}
                          style={{
                            fontSize: 11,
                            padding: '2px 9px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t.adminPage.permLevels[level]}
                        </span>
                      </td>
                    );
                  })}
                  <td>
                    <span className={styles.metaSubtext} style={{ marginTop: 0 }}>
                      {t.adminPage.matrixRlsNotes[row.key]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
