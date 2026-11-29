'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { useCurrentUser } from '@/lib/current-user'
import { permissionsOf } from '@/lib/permissions'
import type { PermissionCatalog, TahfizRole, User } from '@/lib/types'
import { confirmAction, toast } from '@/lib/ui-feedback'
import AsyncState from '@/components/AsyncState'
import Icon from '@/components/Icon'
import { ErrorMsg, Modal } from '@/components/ManagementModal'

/** Mirrors the server rule in app/routers/roles.py: you only hand out what you hold. */
export function canGrantRole(user: User | null, role: Pick<TahfizRole, 'permissions' | 'system_key'>): boolean {
  if (!user) return false
  if (user.role === 'super_admin') return true
  // Memberships not linked to roles yet report roles: [] and fall back to the legacy role.
  const holdsAdmin = user.roles?.length ? user.roles.some(item => item.system_key === 'admin') : user.role === 'admin'
  if (role.system_key === 'admin') return holdsAdmin
  const held = permissionsOf(user)
  return role.permissions.every(permission => held.has(permission))
}

/** Adds every permission implied by the selection, as the server does. */
export function closePermissions(selected: Iterable<string>, catalog: PermissionCatalog | null): Set<string> {
  const implies = new Map((catalog?.permissions || []).map(item => [item.key, item.implies]))
  const result = new Set<string>()
  const pending = [...selected]
  while (pending.length) {
    const key = pending.pop() as string
    if (result.has(key)) continue
    result.add(key)
    pending.push(...(implies.get(key) || []))
  }
  return result
}

function PermissionChips({ role, catalog }: { role: TahfizRole; catalog: PermissionCatalog | null }) {
  if (role.system_key === 'admin') {
    return <span className="rounded-full bg-purple-100/70 px-2.5 py-1 text-xs font-semibold text-purple-800 dark:bg-purple-900/40 dark:text-purple-200">كل الصلاحيات</span>
  }
  const labels = new Map((catalog?.permissions || []).map(item => [item.key, item.label]))
  // Hide permissions implied by a stronger one in the same role to keep the list short.
  const implied = new Set((catalog?.permissions || []).filter(item => role.permissions.includes(item.key)).flatMap(item => item.implies))
  const shown = role.permissions.filter(permission => !implied.has(permission))
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map(permission => (
        <span key={permission} className="rounded-full bg-water-100/70 px-2.5 py-1 text-xs font-medium text-deep-700 dark:bg-slate-700/60 dark:text-slate-200">
          {labels.get(permission) || permission}
        </span>
      ))}
    </div>
  )
}

function RoleEditor({ role, catalog, onClose, onSaved }: {
  role: TahfizRole | null
  catalog: PermissionCatalog
  onClose: () => void
  onSaved: () => void
}) {
  const user = useCurrentUser()
  const held = permissionsOf(user)
  const isPlatform = user?.role === 'super_admin'
  const [name, setName] = useState(role?.name || '')
  const [selected, setSelected] = useState<Set<string>>(new Set(role?.permissions || []))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const effective = useMemo(() => closePermissions(selected, catalog), [selected, catalog])
  const impliedBy = useMemo(() => {
    const result = new Map<string, string>()
    for (const item of catalog.permissions) {
      if (!selected.has(item.key)) continue
      for (const implied of item.implies) if (!result.has(implied)) result.set(implied, item.label)
    }
    return result
  }, [selected, catalog])

  const toggle = (key: string) => {
    setSelected(current => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) { setError('أدخل اسم الدور'); return }
    if (effective.size === 0) { setError('اختر صلاحية واحدة على الأقل'); return }
    if (role && role.member_count && !await confirmAction({
      title: 'تعديل دور مُسند',
      message: `سيتغير وصول ${role.member_count} ${role.member_count === 1 ? 'عضو' : 'أعضاء'} فورًا.`,
      confirmLabel: 'حفظ',
      tone: 'default',
    })) return
    setSaving(true)
    setError('')
    try {
      const permissions = [...effective]
      if (role) await api.updateRole(role.id, { name: trimmed, permissions })
      else await api.createRole(trimmed, permissions)
      toast(role ? 'تم حفظ الدور' : 'تم إنشاء الدور', { tone: 'success' })
      onSaved()
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ الدور')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={role ? `تعديل الدور — ${role.name}` : 'دور جديد'}
      onClose={onClose}
      wide
      footer={(
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="water-btn-outline flex-1 rounded-xl px-4 py-2.5 text-sm">إلغاء</button>
          <button type="submit" form="role-editor-form" disabled={saving} className="water-btn flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'جاري الحفظ…' : 'حفظ'}</button>
        </div>
      )}
    >
      <form id="role-editor-form" onSubmit={save} className="space-y-5">
        <ErrorMsg error={error} />
        <label className="block text-sm font-medium text-deep-700">
          اسم الدور
          <input value={name} onChange={event => setName(event.target.value)} maxLength={60} required placeholder="مثال: محاسب، مشرف مسابقات" className="surface-field mt-1.5 w-full rounded-xl px-4 py-2.5" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {catalog.areas.map(area => {
            const items = catalog.permissions.filter(item => item.area === area.key)
            if (!items.length) return null
            return (
              <fieldset key={area.key} className="rounded-2xl border border-water-200/70 p-4">
                <legend className="px-1 text-sm font-bold text-deep-800">{area.label}</legend>
                <div className="mt-1 space-y-2">
                  {items.map(item => {
                    const implied = impliedBy.get(item.key)
                    const checked = effective.has(item.key)
                    const grantable = isPlatform || held.has(item.key)
                    return (
                      <label key={item.key} className={`flex min-h-10 items-start gap-3 rounded-xl px-2 py-1.5 text-sm ${grantable ? 'cursor-pointer hover:bg-water-50/60 dark:hover:bg-slate-800/50' : 'opacity-50'}`}>
                        <input
                          type="checkbox"
                          className="mt-0.5 h-5 w-5 shrink-0 accent-cyan-600"
                          checked={checked}
                          disabled={!grantable || (!!implied && !selected.has(item.key))}
                          onChange={() => toggle(item.key)}
                        />
                        <span className="min-w-0">
                          <span className="font-medium text-deep-800">{item.label}</span>
                          {implied && !selected.has(item.key) && <span className="block text-xs text-deep-500">مشمولة في «{implied}»</span>}
                          {!grantable && <span className="block text-xs text-deep-500">لا تملك هذه الصلاحية</span>}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}
        </div>
      </form>
    </Modal>
  )
}

export default function RolesManagement({ onChanged }: { onChanged?: () => void } = {}) {
  const user = useCurrentUser()
  const [roles, setRoles] = useState<TahfizRole[]>([])
  const [catalog, setCatalog] = useState<PermissionCatalog | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<TahfizRole | null | undefined>(undefined)

  const load = useCallback(async () => {
    setError('')
    try {
      const [nextRoles, nextCatalog] = await Promise.all([api.getRoles(), api.getPermissionCatalog()])
      setRoles(nextRoles)
      setCatalog(nextCatalog)
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل الأدوار')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const remove = async (role: TahfizRole) => {
    if (!await confirmAction({ title: 'حذف الدور', message: `سيُحذف الدور «${role.name}» نهائيًا.`, confirmLabel: 'حذف' })) return
    try {
      await api.deleteRole(role.id)
      toast('تم حذف الدور', { tone: 'success' })
      await load()
      onChanged?.()
    } catch (err: any) {
      const detail = err.detail as { code?: string; members?: { username: string }[]; pending_invitations?: number } | undefined
      if (detail?.code === 'role_in_use') {
        const names = (detail.members || []).map(member => member.username).join('، ')
        const invites = detail.pending_invitations ? ` و${detail.pending_invitations} دعوة قائمة` : ''
        toast(`الدور مُسند إلى: ${names || '—'}${invites}. انقلهم إلى دور آخر أولًا.`, { tone: 'error', duration: 8000 })
      } else {
        toast(err.message || 'تعذر حذف الدور', { tone: 'error' })
      }
    }
  }

  if (loading) return <div className="page-loading" role="status"><span className="sr-only">جاري التحميل</span></div>
  if (error || !catalog) return <AsyncState message={error || 'تعذر تحميل الأدوار'} onRetry={load} />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm leading-6 text-deep-500">الدور مجموعة صلاحيات تُسند إلى الأعضاء. يمكن للعضو أن يحمل أكثر من دور، فيحصل على مجموع صلاحياتها.</p>
        <button type="button" onClick={() => setEditing(null)} className="water-btn rounded-xl px-4 py-2 text-sm font-semibold text-white">+ دور جديد</button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {roles.map(role => {
          const editable = !role.locked && canGrantRole(user, role)
          return (
            <article key={role.id} className="glass-card flex flex-col gap-3 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-center gap-2 font-bold text-deep-900">
                    {role.name}
                    {role.system_key && <span className="rounded-full border border-water-200 px-2 py-0.5 text-[11px] font-semibold text-deep-500">أساسي</span>}
                    {role.locked && <span title="ثابت لا يُعدّل" className="text-deep-400"><Icon name="lock" className="h-3.5 w-3.5" /><span className="sr-only">ثابت</span></span>}
                  </h3>
                  <p className="mt-0.5 text-xs text-deep-500">{role.member_count ?? 0} {(role.member_count ?? 0) === 1 ? 'عضو' : 'أعضاء'}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {editable && <button type="button" onClick={() => setEditing(role)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-water-100/60 dark:text-blue-300">تعديل</button>}
                  {role.deletable && editable && <button type="button" onClick={() => void remove(role)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50/70 dark:text-red-400 dark:hover:bg-red-950/40">حذف</button>}
                </div>
              </div>
              <PermissionChips role={role} catalog={catalog} />
            </article>
          )
        })}
      </div>
      {editing !== undefined && (
        <RoleEditor role={editing} catalog={catalog} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); void load(); onChanged?.() }} />
      )}
    </div>
  )
}

/** Multi-select of roles used by the member and invitation forms. */
export function RolePicker({ roles, value, onChange, disabled = false }: {
  roles: TahfizRole[]
  value: number[]
  onChange: (next: number[]) => void
  disabled?: boolean
}) {
  const user = useCurrentUser()
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter(item => item !== id) : [...value, id])
  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium text-deep-700">الأدوار</legend>
      {roles.map(role => {
        const grantable = canGrantRole(user, role)
        const checked = value.includes(role.id)
        return (
          <label key={role.id} className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm ${checked ? 'border-cyan-300 bg-cyan-50/60 dark:border-cyan-800 dark:bg-cyan-950/30' : 'border-water-200/70'} ${grantable ? 'cursor-pointer' : 'opacity-50'}`}>
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-cyan-600" checked={checked} disabled={!grantable} onChange={() => toggle(role.id)} />
            <span className="font-medium text-deep-800">{role.name}</span>
            {!grantable && <span className="ms-auto text-xs text-deep-500">يتطلب صلاحيات لا تملكها</span>}
          </label>
        )
      })}
    </fieldset>
  )
}
