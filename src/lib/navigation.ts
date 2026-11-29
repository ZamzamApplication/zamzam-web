import type { IconName } from '@/components/Icon'
import type { User } from '@/lib/types'
import { can, canAny, canOpenManage } from './permissions'

export interface NavItem {
  href: string
  label: string
  icon: IconName
  /** Extra path prefixes that count as this item being active. */
  matches?: string[]
  badge?: boolean
}

/** Pages grouped under "الحلقات": shown as sub-tabs on each of them. */
export const SESSION_SECTION_TABS: NavItem[] = [
  { href: '/sessions', label: 'الحلقات', icon: 'sessions' },
  { href: '/attendance', label: 'سجل الحضور', icon: 'attendance' },
  { href: '/reports', label: 'التقارير', icon: 'reports' },
]

export function isPathActive(pathname: string, item: Pick<NavItem, 'href' | 'matches'>) {
  return [item.href, ...(item.matches || [])].some(href => (
    pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`))
  ))
}

const NAV = {
  home: { href: '/dashboard', label: 'الرئيسية', icon: 'home' },
  sessions: { href: '/sessions', label: 'الحلقات', icon: 'sessions', matches: ['/attendance', '/reports'] },
  competitions: { href: '/competitions', label: 'المسابقات', icon: 'competitions' },
  trips: { href: '/trips', label: 'الرحلات', icon: 'trips' },
  finance: { href: '/finance', label: 'القسم المالي', icon: 'finance', matches: ['/subscriptions'] },
  manage: { href: '/manage', label: 'الإدارة', icon: 'manage', badge: true },
  settings: { href: '/settings', label: 'الإعدادات', icon: 'settings' },
  attendance: { href: '/attendance', label: 'سجل الحضور', icon: 'attendance' },
  reports: { href: '/reports', label: 'التقارير', icon: 'reports' },
  audit: { href: '/audit-log', label: 'سجل التدقيق', icon: 'audit' },
  platform: { href: '/platform', label: 'المنصة', icon: 'settings' },
} satisfies Record<string, NavItem>

/** Session sub-tabs the user can open. */
export function sessionTabsFor(user: User): NavItem[] {
  return SESSION_SECTION_TABS.filter(item => {
    if (item.href === '/reports') return can(user, 'reports.view')
    // The attendance log reads sessions as well as reports.
    if (item.href === '/attendance') return can(user, 'reports.view') && can(user, 'halaqat.view')
    return can(user, 'halaqat.view')
  })
}

/** Every destination the user's permissions can reach, in nav order. */
export function navItemsFor(user: User): NavItem[] {
  const items: NavItem[] = []
  if (can(user, 'halaqat.view')) items.push(NAV.home, NAV.sessions)
  else if (can(user, 'reports.view')) items.push(NAV.reports)
  if (can(user, 'competitions.view')) items.push(NAV.competitions)
  if (can(user, 'trips.view')) items.push(NAV.trips)
  if (can(user, 'finance.view')) items.push(NAV.finance)
  if (canOpenManage(user)) items.push(NAV.manage)
  if (can(user, 'settings.manage')) items.push(NAV.settings)
  if (user.role === 'super_admin') items.push(NAV.platform)
  return items
}

/** Where the user lands after signing in or when a page is out of reach. */
export function homePathFor(user: User): string {
  if (user.role === 'super_admin' && !user.tahfiz_id) return '/platform'
  return navItemsFor(user)[0]?.href || reachablePathsFor(user)[0] || '/dashboard'
}

/** Every path prefix the user may open (nav destinations plus their sub-pages). */
export function reachablePathsFor(user: User): string[] {
  // Only real destinations count; nav "matches" are for highlighting, not access.
  const paths = navItemsFor(user).map(item => item.href)
  if (can(user, 'finance.view')) paths.push('/subscriptions')
  if (can(user, 'audit.view')) paths.push('/audit-log')
  if (can(user, 'reports.view')) paths.push('/reports')
  if (can(user, 'reports.view') && can(user, 'halaqat.view')) paths.push('/attendance')
  if (canAny(user, 'halaqat.view', 'students.view')) paths.push('/students')
  if (can(user, 'registration.manage')) paths.push('/registration')
  return [...new Set(paths)]
}

/** Pages that need a permission; anything else (public tools, plans) stays open. */
const GUARDED_PREFIXES = [
  '/dashboard', '/sessions', '/attendance', '/reports', '/competitions', '/trips', '/finance', '/subscriptions',
  '/manage', '/settings', '/audit-log', '/students', '/registration',
]

export function isPathAllowed(user: User, pathname: string): boolean {
  if (user.role === 'super_admin') return true
  const guarded = GUARDED_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))
  if (!guarded) return true
  return reachablePathsFor(user).some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

/** Mobile splits destinations into a short bottom bar and a "More" sheet. */
export function mobileNavFor(user: User): { primary: NavItem[]; more: NavItem[] } {
  const reachable = navItemsFor(user).map(item => item.href === '/sessions' ? { ...item, matches: [] } : item)
  const preferred = ['/dashboard', '/sessions', '/competitions', '/manage']
  let primary = reachable.filter(item => preferred.includes(item.href))
  if (primary.length < 2) primary = reachable.slice(0, 4)
  const more = reachable.filter(item => !primary.includes(item))
  if (can(user, 'halaqat.view') && can(user, 'reports.view')) more.unshift(NAV.attendance, NAV.reports)
  if (can(user, 'audit.view')) {
    const settingsIndex = more.findIndex(item => item.href === '/settings')
    more.splice(settingsIndex === -1 ? more.length : settingsIndex + 1, 0, NAV.audit)
  }
  return { primary, more }
}
