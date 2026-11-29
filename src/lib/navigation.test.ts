import { describe, expect, it } from 'vitest'
import { homePathFor, isPathAllowed, mobileNavFor, navItemsFor } from './navigation'
import type { User } from '@/lib/types'

const ALL = [
  'finance.view', 'finance.manage', 'competitions.view', 'competitions.score', 'competitions.manage',
  'halaqat.view', 'halaqat.record', 'halaqat.manage', 'students.view', 'students.manage', 'registration.manage',
  'reports.view', 'trips.view', 'trips.manage', 'staff.manage', 'settings.manage', 'audit.view', 'data.export',
]
const SHEIKH = ['competitions.score', 'competitions.view', 'halaqat.record', 'halaqat.view', 'reports.view']

function user(permissions: string[] | undefined, role: User['role'] = 'sheikh'): User {
  return { id: 1, username: 'u', role, sheikh_id: null, tahfiz_id: 1, permissions, tahfiz: { id: 1, name: 't', status: 'active' } }
}
const hrefs = (items: { href: string }[]) => items.map(item => item.href)

describe('navigation by permission', () => {
  it('keeps the admin navigation', () => {
    const admin = user(ALL, 'admin')
    expect(hrefs(navItemsFor(admin))).toEqual(['/dashboard', '/sessions', '/competitions', '/trips', '/finance', '/manage', '/settings'])
    const mobile = mobileNavFor(admin)
    expect(hrefs(mobile.primary)).toEqual(['/dashboard', '/sessions', '/competitions', '/manage'])
    expect(hrefs(mobile.more)).toEqual(['/attendance', '/reports', '/trips', '/finance', '/settings', '/audit-log'])
  })

  it('keeps the sheikh navigation', () => {
    const sheikh = user(SHEIKH)
    expect(hrefs(navItemsFor(sheikh))).toEqual(['/dashboard', '/sessions', '/competitions'])
    expect(hrefs(mobileNavFor(sheikh).more)).toEqual(['/attendance', '/reports'])
    expect(isPathAllowed(sheikh, '/manage')).toBe(false)
    expect(isPathAllowed(sheikh, '/sessions/12')).toBe(true)
    expect(isPathAllowed(sheikh, '/students/4')).toBe(true)
  })

  it('sends finance-only members to finance', () => {
    const accountant = user(['finance.view', 'finance.manage'], 'auditor')
    expect(hrefs(navItemsFor(accountant))).toEqual(['/finance'])
    expect(homePathFor(accountant)).toBe('/finance')
    expect(isPathAllowed(accountant, '/subscriptions')).toBe(true)
    expect(isPathAllowed(accountant, '/dashboard')).toBe(false)
    expect(isPathAllowed(accountant, '/plan')).toBe(true)
    expect(mobileNavFor(accountant)).toEqual({ primary: navItemsFor(accountant), more: [] })
  })

  it('combines roles', () => {
    const both = user([...SHEIKH, 'finance.view'])
    expect(hrefs(navItemsFor(both))).toEqual(['/dashboard', '/sessions', '/competitions', '/finance'])
    const staff = user(['staff.manage', 'audit.view'])
    expect(hrefs(navItemsFor(staff))).toEqual(['/manage'])
    expect(isPathAllowed(staff, '/audit-log')).toBe(true)
    expect(isPathAllowed(staff, '/settings')).toBe(false)
  })

  it('only allows pages the permissions really cover', () => {
    const recorder = user(['halaqat.view', 'halaqat.record'])
    expect(isPathAllowed(recorder, '/reports')).toBe(false)
    expect(isPathAllowed(recorder, '/attendance')).toBe(false)
    expect(isPathAllowed(recorder, '/sessions')).toBe(true)
    const halaqatManager = user(['halaqat.view', 'halaqat.record', 'halaqat.manage'])
    expect(hrefs(navItemsFor(halaqatManager))).not.toContain('/manage')
    const reporter = user(['reports.view'])
    expect(homePathFor(reporter)).toBe('/reports')
    expect(isPathAllowed(reporter, '/attendance')).toBe(false)
    const auditor = user(['audit.view'])
    expect(navItemsFor(auditor)).toEqual([])
    expect(homePathFor(auditor)).toBe('/audit-log')
  })

  it('falls back to legacy roles when an older API sends no permissions', () => {
    expect(hrefs(navItemsFor(user(undefined, 'auditor')))).toEqual(['/finance'])
    expect(hrefs(navItemsFor(user(undefined, 'admin')))).toContain('/settings')
  })
})
