import { describe, expect, it } from 'vitest'
import { can, canAny, canOpenManage, permissionsOf, roleNames } from './permissions'

describe('permissions', () => {
  it('uses the permissions sent by the API', () => {
    const user = { role: 'sheikh' as const, permissions: ['finance.view', 'halaqat.view'] }
    expect(can(user, 'finance.view')).toBe(true)
    expect(can(user, 'halaqat.record')).toBe(false)
    expect(canAny(user, 'staff.manage', 'halaqat.view')).toBe(true)
  })

  it('falls back to legacy role presets for older API responses', () => {
    expect(can({ role: 'admin' }, 'data.export')).toBe(true)
    expect(can({ role: 'sheikh' }, 'halaqat.record')).toBe(true)
    expect(can({ role: 'sheikh' }, 'students.view')).toBe(false)
    expect([...permissionsOf({ role: 'auditor' })]).toEqual(['finance.view'])
  })

  it('gives platform admins everything even with an empty list', () => {
    expect(can({ role: 'super_admin', permissions: [] }, 'staff.manage')).toBe(true)
  })

  it('treats an empty permission list as no access', () => {
    expect(can({ role: 'sheikh', permissions: [] }, 'halaqat.view')).toBe(false)
    expect(canOpenManage({ role: 'sheikh', permissions: ['registration.manage'] })).toBe(true)
    expect(canOpenManage(null)).toBe(false)
  })

  it('names roles', () => {
    expect(roleNames({ roles: [{ name: 'شيخ' }, { name: 'محاسب' }] })).toBe('شيخ، محاسب')
    expect(roleNames({ role: 'auditor' })).toBe('مدقق مالي')
  })
})
