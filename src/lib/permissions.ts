import type { User } from '@/lib/types'

/** Mirrors the API catalog in app/permissions.py. */
export type Permission =
  | 'finance.view' | 'finance.manage'
  | 'competitions.view' | 'competitions.score' | 'competitions.manage'
  | 'halaqat.view' | 'halaqat.record' | 'halaqat.manage'
  | 'students.view' | 'students.manage' | 'registration.manage'
  | 'reports.view'
  | 'trips.view' | 'trips.manage'
  | 'staff.manage' | 'settings.manage' | 'audit.view' | 'data.export'

export const ALL_PERMISSIONS: Permission[] = [
  'finance.view', 'finance.manage',
  'competitions.view', 'competitions.score', 'competitions.manage',
  'halaqat.view', 'halaqat.record', 'halaqat.manage',
  'students.view', 'students.manage', 'registration.manage',
  'reports.view',
  'trips.view', 'trips.manage',
  'staff.manage', 'settings.manage', 'audit.view', 'data.export',
]

/** Presets used only when an older API has not sent `permissions` yet. */
const LEGACY_ROLE_PERMISSIONS: Record<string, Permission[]> = {
  admin: ALL_PERMISSIONS,
  super_admin: ALL_PERMISSIONS,
  sheikh: ['competitions.score', 'competitions.view', 'halaqat.record', 'halaqat.view', 'reports.view'],
  auditor: ['finance.view'],
}

type PermissionHolder = Pick<User, 'role'> & { permissions?: string[]; global_role?: User['global_role'] }

export function permissionsOf(user: PermissionHolder | null | undefined): Set<string> {
  if (!user) return new Set()
  if (user.role === 'super_admin' || user.global_role === 'super_admin') return new Set(ALL_PERMISSIONS)
  if (Array.isArray(user.permissions)) return new Set(user.permissions)
  return new Set(LEGACY_ROLE_PERMISSIONS[user.role] || [])
}

export function can(user: PermissionHolder | null | undefined, permission: Permission): boolean {
  return permissionsOf(user).has(permission)
}

export function canAny(user: PermissionHolder | null | undefined, ...permissions: Permission[]): boolean {
  const held = permissionsOf(user)
  return permissions.some(permission => held.has(permission))
}

/** Areas that live under "الإدارة". */
export const MANAGE_PERMISSIONS: Permission[] = ['students.view', 'staff.manage', 'registration.manage', 'halaqat.manage']

export function canOpenManage(user: PermissionHolder | null | undefined) {
  return canAny(user, ...MANAGE_PERMISSIONS)
}

/** Read the user cached by the layout (pages that are not under the user context). */
export function storedUser(): PermissionHolder | null {
  try {
    const value = JSON.parse(localStorage.getItem('user') || 'null')
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

export function permissionErrorMessage(error: unknown): string | null {
  const detail = (error as { detail?: { code?: string } } | null)?.detail
  return detail && typeof detail === 'object' && detail.code === 'permission_required'
    ? 'ليست لديك صلاحية لهذا الإجراء'
    : null
}

/** Display name for a member's roles; falls back to the legacy role label. */
export function roleNames(member: { roles?: { name: string }[]; role?: string }): string {
  if (member.roles && member.roles.length) return member.roles.map(role => role.name).join('، ')
  if (member.role === 'admin') return 'مدير'
  if (member.role === 'auditor') return 'مدقق مالي'
  return 'شيخ'
}
