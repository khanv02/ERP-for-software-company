'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarDays,
  Check,
  ChevronDown,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  UserCircle,
} from 'lucide-react';
import {
  BUILTIN_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultRouteForPermissions,
  type UserRole,
} from '@erp/shared';
import { ApiClientError, loginApi } from '@/lib/api-client';
import {
  DEMO_LOGIN_ENABLED,
  DEMO_PASSWORD,
  DEMO_SWITCH_ACCOUNTS,
  type DemoSwitchAccount,
} from '@/lib/demo-accounts';
import { useLanguage } from '@/lib/i18n';
import { getRoleProfileMeta, useRole } from '@/lib/role-context';
import { useTheme } from '@/lib/theme-context';
import styles from './app-shell.module.css';

export interface AccountMenuProps {
  openPopover: 'mail' | 'notifications' | 'role' | null;
  setOpenPopover: React.Dispatch<
    React.SetStateAction<'mail' | 'notifications' | 'role' | null>
  >;
}

export function AccountMenu({ openPopover, setOpenPopover }: AccountMenuProps) {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { role, setRole, profile, me, isDevAuth, hasPermission, setSessionProfile, logout } =
    useRole();
  const { theme, toggleTheme } = useTheme();
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const roleMenuOpen = openPopover === 'role';
  const isClassicLight = theme === 'classic-light';
  const roleLabel = locale === 'vi' ? profile.labelVi : profile.labelEn;
  const accountEmail = me?.email ?? '';

  const handleSelectDevRole = (next: UserRole) => {
    setRole(next);
    setOpenPopover(null);
  };

  const handleLiveAccountSwitch = async (account: DemoSwitchAccount) => {
    if (switchingRole !== null) return;
    const isCurrent =
      me?.email?.toLowerCase() === account.email.toLowerCase() ||
      (!me?.email && account.role === role);
    if (isCurrent) {
      setOpenPopover(null);
      return;
    }

    setSwitchError(null);
    setSwitchingRole(account.role);
    try {
      const res = await loginApi({ email: account.email, password: DEMO_PASSWORD });
      setSessionProfile(res.data.user);
      setOpenPopover(null);
      const nextPerms =
        res.data.user.permissions ?? DEFAULT_ROLE_PERMISSIONS[res.data.user.role] ?? [];
      router.push(getDefaultRouteForPermissions(nextPerms));
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSwitchError(err.message);
      } else {
        setSwitchError(
          locale === 'vi'
            ? 'Không thể chuyển tài khoản.'
            : 'Unable to switch account.',
        );
      }
    } finally {
      setSwitchingRole(null);
    }
  };

  const handleLogout = async () => {
    setOpenPopover(null);
    await logout();
  };

  return (
    <div className={styles.roleWrap}>
      <button
        type="button"
        className={`${styles.userTrigger} ${roleMenuOpen ? styles.userTriggerOpen : ''}`}
        onClick={() => {
          setSwitchError(null);
          setOpenPopover((cur) => (cur === 'role' ? null : 'role'));
        }}
        aria-haspopup="menu"
        aria-expanded={roleMenuOpen}
        aria-label={locale === 'vi' ? 'Menu tài khoản người dùng' : 'User account menu'}
      >
        <span className={styles.avatarWrap}>
          <span
            key={role}
            className={`${styles.avatar} ${styles.avatarPop}`}
            style={{ background: profile.accent }}
            aria-hidden
          >
            {profile.initial}
          </span>
          <span className={styles.avatarOnlineDot} aria-hidden />
        </span>
        <div className={styles.userMeta}>
          <p className={styles.userName}>{profile.name}</p>
          <p className={styles.userRole}>{roleLabel}</p>
        </div>
        <ChevronDown
          size={15}
          className={`${styles.roleChevron} ${roleMenuOpen ? styles.roleChevronOpen : ''}`}
          aria-hidden
        />
      </button>

      {roleMenuOpen && (
        <div
          className={styles.accountMenu}
          data-popover-panel
          role="menu"
          aria-label={locale === 'vi' ? 'Tài khoản' : 'Account'}
        >
          <div className={styles.accountHeader}>
            <span className={styles.avatarWrap}>
              <span
                className={styles.accountHeaderAvatar}
                style={{ background: profile.accent }}
                aria-hidden
              >
                {profile.initial}
              </span>
              <span className={styles.avatarOnlineDot} aria-hidden />
            </span>
            <div className={styles.accountHeaderMeta}>
              <div className={styles.accountHeaderRow}>
                <p className={styles.accountHeaderName}>{profile.name}</p>
                <span className={styles.accountRoleBadge}>{roleLabel}</span>
              </div>
              {accountEmail && <p className={styles.accountHeaderEmail}>{accountEmail}</p>}
              {isDevAuth && !accountEmail && (
                <p className={styles.accountHeaderEmail}>{`${role}@acme.dev (Dev)`}</p>
              )}
            </div>
          </div>

          <div className={styles.accountDivider} />

          <div className={styles.accountSection}>
            <Link
              href="/my-workspace"
              role="menuitem"
              className={styles.accountLink}
              onClick={() => setOpenPopover(null)}
            >
              <UserCircle size={16} aria-hidden />
              <span>{t.nav.myWorkspace}</span>
            </Link>
            <Link
              href="/calendar"
              role="menuitem"
              className={styles.accountLink}
              onClick={() => setOpenPopover(null)}
            >
              <CalendarDays size={16} aria-hidden />
              <span>{locale === 'vi' ? 'Lịch công ty' : 'Company Calendar'}</span>
            </Link>
            {!isDevAuth && (
              <Link
                href="/set-password"
                role="menuitem"
                className={styles.accountLink}
                onClick={() => setOpenPopover(null)}
              >
                <KeyRound size={16} aria-hidden />
                <span>{locale === 'vi' ? 'Đổi mật khẩu' : 'Change Password'}</span>
              </Link>
            )}
            {(hasPermission('admin:roles') || hasPermission('admin:users')) && (
              <Link
                href="/admin"
                role="menuitem"
                className={styles.accountLink}
                onClick={() => setOpenPopover(null)}
              >
                <ShieldCheck size={16} aria-hidden />
                <span>{locale === 'vi' ? 'Vai trò & Phân quyền' : 'Roles & Permissions'}</span>
              </Link>
            )}
          </div>

          <div className={styles.accountDivider} />

          <div className={styles.accountSection}>
            <p className={styles.accountSectionLabel}>
              {isDevAuth
                ? locale === 'vi'
                  ? 'Chuyển vai trò (Dev)'
                  : 'Switch Role (Dev)'
                : locale === 'vi'
                  ? 'Chuyển tài khoản'
                  : 'Switch Account'}
            </p>

            {isDevAuth ? (
              <div className={styles.switchList}>
                {BUILTIN_ROLES.map((item) => {
                  const persona = getRoleProfileMeta(item);
                  const active = item === role;
                  return (
                    <button
                      key={item}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`${styles.roleOption} ${active ? styles.roleOptionActive : ''}`}
                      onClick={() => handleSelectDevRole(item)}
                    >
                      <span
                        className={styles.roleOptionAvatar}
                        style={{ background: persona.accent }}
                        aria-hidden
                      >
                        {persona.initial}
                      </span>
                      <span className={styles.roleOptionMeta}>
                        <span className={styles.roleOptionName}>{persona.name}</span>
                        <span className={styles.roleOptionLabel}>
                          {locale === 'vi' ? persona.labelVi : persona.labelEn}
                        </span>
                      </span>
                      {active && <Check size={14} className={styles.roleCheck} aria-hidden />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                {DEMO_LOGIN_ENABLED && (
                  <div className={styles.switchList}>
                    {DEMO_SWITCH_ACCOUNTS.map((account) => {
                      const persona = getRoleProfileMeta(account.role);
                      const isCurrent =
                        me?.email?.toLowerCase() === account.email.toLowerCase() ||
                        (!me?.email && account.role === role);
                      const isSwitchingThis = switchingRole === account.role;
                      return (
                        <button
                          key={account.role}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isCurrent}
                          disabled={switchingRole !== null}
                          className={`${styles.roleOption} ${isCurrent ? styles.roleOptionActive : ''}`}
                          onClick={() => void handleLiveAccountSwitch(account)}
                        >
                          <span
                            className={styles.roleOptionAvatar}
                            style={{ background: persona.accent }}
                            aria-hidden
                          >
                            {persona.initial}
                          </span>
                          <span className={styles.roleOptionMeta}>
                            <span className={styles.roleOptionName}>
                              {locale === 'vi' ? persona.labelVi : persona.labelEn}
                            </span>
                            <span className={styles.roleOptionLabel}>{account.email}</span>
                          </span>
                          {isSwitchingThis ? (
                            <Loader2 size={14} className={styles.spinIcon} aria-hidden />
                          ) : isCurrent ? (
                            <Check size={14} className={styles.roleCheck} aria-hidden />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}

                {switchError && (
                  <p className={styles.accountError} role="alert">
                    {switchError}
                  </p>
                )}

                <Link
                  href="/login"
                  role="menuitem"
                  className={styles.accountLink}
                  onClick={() => setOpenPopover(null)}
                >
                  <LogIn size={15} aria-hidden />
                  <span>{locale === 'vi' ? 'Tài khoản khác' : 'Another account'}</span>
                </Link>
              </>
            )}
          </div>

          <div className={styles.accountDivider} />

          <div className={styles.accountSection}>
            <button
              type="button"
              role="menuitem"
              className={styles.accountThemeRow}
              onClick={toggleTheme}
            >
              <span className={styles.accountThemeLeft}>
                {isClassicLight ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
                <span>{locale === 'vi' ? 'Giao diện' : 'Theme'}</span>
              </span>
              <span className={styles.accountThemePill}>
                {isClassicLight ? 'Classic Light' : 'Dark Indigo'}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className={styles.accountLogoutBtn}
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} aria-hidden />
              <span>
                {isDevAuth
                  ? locale === 'vi'
                    ? 'Thoát Dev Mode'
                    : 'Exit Dev Mode'
                  : t.nav.logout}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
