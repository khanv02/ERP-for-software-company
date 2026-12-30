import { DEFAULT_ROLE_PERMISSIONS, type PermissionCode } from '@erp/shared';
import type { AuthUser } from './auth.types.js';

/**
 * Resolve effective permissions for an authenticated user.
 * Live requests populate `user.permissions` directly from PostgreSQL/Redis;
 * fallback to `DEFAULT_ROLE_PERMISSIONS` supports isolated unit tests.
 */
export function getEffectivePermissions(user: AuthUser): readonly PermissionCode[] {
  if (Array.isArray(user.permissions)) {
    return user.permissions;
  }
  return DEFAULT_ROLE_PERMISSIONS[user.role] ?? [];
}

export function hasPermission(user: AuthUser, perm: PermissionCode): boolean {
  return getEffectivePermissions(user).includes(perm);
}

export function hasAnyPermission(user: AuthUser, perms: readonly PermissionCode[]): boolean {
  const effective = getEffectivePermissions(user);
  return perms.some((perm) => effective.includes(perm));
}

export function hasAllProjectsScope(user: AuthUser): boolean {
  return hasAnyPermission(user, ['projects:read_all', 'projects:manage_all']);
}
