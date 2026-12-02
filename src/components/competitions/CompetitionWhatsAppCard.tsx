'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { shortDate, type Competition } from '@/lib/competitions'
import type { WhatsAppGroup } from '@/lib/types'

/** Mirrors the API default (app/competition_whatsapp.py DEFAULT_CAPTION). */
const DEFAULT_CAPTION = '🏆 {المسابقة}\n{التاريخ}\n{الرابط}'
const PLACEHOLDERS = [['{المسابقة}', 'اسم المسابقة'], ['{التاريخ}', '«الترتيب حتى …»'], ['{الرابط}', 'رابط اللوحة العامة إن كان مفعّلاً']] as const

const browserTimezone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo' } catch { return 'Africa/Cairo' } }

/** Admin settings for posting the standings image to a WhatsApp group every day. */
export default function CompetitionWhatsAppCard({ competition, onChanged, onExport }: { competition: Competition; onChanged: (message: string) => Promise<void>; onExport: () => void }) {
  const [groups, setGroups] = useState<WhatsAppGroup[] | null>(null)
  const [groupsError, setGroupsError] = useState('')
  const [groupId, setGroupId] = useState(competition.whatsapp_group_id ?? '')
  const [time, setTime] = useState(competition.whatsapp_send_time ?? '09:00')
  const [caption, setCaption] = useState(competition.whatsapp_caption ?? DEFAULT_CAPTION)
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [error, setError] = useState('')
  const enabled = !!(competition.whatsapp_group_id && competition.whatsapp_send_time)

  useEffect(() => {
    api.getWhatsAppGroups().then(data => setGroups(data.groups)).catch(err => { setGroups([]); setGroupsError(err.message || 'تعذر تحميل مجموعات واتساب') })
  }, [])
  useEffect(() => { setGroupId(competition.whatsapp_group_id ?? ''); setTime(competition.whatsapp_send_time ?? '09:00') }, [competition.whatsapp_group_id, competition.whatsapp_send_time])
  useEffect(() => { setCaption(competition.whatsapp_caption ?? DEFAULT_CAPTION) }, [competition.whatsapp_caption])
  // The default text is stored as null so later improvements to the default reach this competition too.
  const captionValue = caption.trim() && caption.trim() !== DEFAULT_CAPTION ? caption.trim() : null

  const save = async (on: boolean) => {
    setBusy('save'); setError('')
    try {
      await api.setCompetitionWhatsApp(competition.id, on ? groupId : null, on ? time : null, browserTimezone(), captionValue)
      await onChanged(on ? 'تم تفعيل الإرسال اليومي على واتساب' : 'تم إيقاف الإرسال اليومي')
    } catch (err: any) { setError(err.message || 'تعذر الحفظ') } finally { setBusy(null) }
  }
  const dirty = groupId !== (competition.whatsapp_group_id ?? '') || time !== (competition.whatsapp_send_time ?? '09:00')
    || captionValue !== (competition.whatsapp_caption ?? null)
  const sendNow = async () => {
    setBusy('send'); setError('')
    try {
      if (dirty) await api.setCompetitionWhatsApp(competition.id, groupId, enabled ? time : null, browserTimezone(), captionValue)
      await api.sendCompetitionWhatsApp(competition.id)
      await onChanged('تم إرسال صورة الترتيب إلى المجموعة')
    } catch (err: any) { setError(err.message || 'تعذر الإرسال') } finally { setBusy(null) }
  }
  const groupName = groups?.find(g => g.id === competition.whatsapp_group_id)?.name

  return <section className="glass-card rounded-3xl p-5 sm:p-6" aria-labelledby="whatsapp-daily-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="whatsapp-daily-title" className="font-bold text-deep-900">صورة الترتيب اليومية على واتساب</h2>
        <p className="mt-1 text-xs leading-5 text-deep-500">تُرسل صورة بأفضل ١٠ متسابقين ممن سجلوا نقاطاً (ومعهم كل من يتعادل مع العاشر) إلى مجموعة واتساب مرة كل يوم في الوقت المحدد، طوال فترة المسابقة وهي جارية.</p></div>
      <span className={`rounded-xl px-3 py-1 text-xs font-bold ${enabled ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{enabled ? 'مفعّل' : 'متوقف'}</span>
    </div>
    <div className="mt-4 rounded-2xl border border-water-200 p-4">
      <p className="text-sm text-deep-600">يمكنك إنشاء صورة الترتيب ونسخها أو تنزيلها لإرسالها بنفسك، دون إعداد واتساب.</p>
      <button type="button" onClick={onExport} className="water-btn-outline mt-3 min-h-11 rounded-xl px-4 text-sm font-bold">إنشاء صورة ونسخها</button>
    </div>
    {groupsError ? <p className="mt-4 rounded-xl bg-amber-50/70 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{groupsError}. تأكد من ضبط تكامل WhatSend في الإعدادات.</p>
      : <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="grid gap-1 text-sm font-semibold text-deep-700">المجموعة
          <select value={groupId} onChange={e => setGroupId(e.target.value)} disabled={!groups} className="surface-field min-h-11 rounded-xl px-3 text-sm">
            <option value="">{groups ? 'اختر مجموعة…' : 'جاري التحميل…'}</option>
            {groups?.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            {competition.whatsapp_group_id && groups && !groupName && <option value={competition.whatsapp_group_id}>مجموعة محفوظة</option>}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-deep-700">وقت الإرسال
          <input type="time" value={time} onChange={e => setTime(e.target.value)} className="surface-field min-h-11 rounded-xl px-3 text-sm" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-deep-700 sm:col-span-2">نص الرسالة مع الصورة
          <textarea value={caption} onChange={e => setCaption(e.target.value)} rows={4} maxLength={500} placeholder={DEFAULT_CAPTION} className="surface-field rounded-xl px-3 py-2 text-sm leading-6" />
          <span className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-deep-500">
            <span>اضغط لإدراج:</span>
            {PLACEHOLDERS.map(([token, label]) => <button key={token} type="button" title={label} onClick={() => setCaption(current => `${current}${current && !current.endsWith('\n') ? '\n' : ''}${token}`)} className="rounded-lg border border-water-200 px-2 py-1 font-bold text-blue-700 dark:text-cyan-300">{token}</button>)}
            {caption !== DEFAULT_CAPTION && <button type="button" onClick={() => setCaption(DEFAULT_CAPTION)} className="mr-auto font-bold text-deep-500 underline">استعادة النص الافتراضي</button>}
          </span>
        </label>
      </div>}
    {enabled && <p className="mt-3 text-xs text-deep-500">يُرسل يومياً الساعة {competition.whatsapp_send_time} ({competition.whatsapp_timezone}){competition.whatsapp_last_sent_on ? ` · آخر يوم: ${shortDate(competition.whatsapp_last_sent_on)}` : ''}{competition.status !== 'active' ? ' · متوقف مؤقتاً لأن المسابقة غير جارية' : ''}</p>}
    {competition.whatsapp_last_error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">فشل آخر إرسال: {competition.whatsapp_last_error}</p>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</p>}
    {!groupsError && <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" disabled={!!busy || !groupId || !time || (enabled && !dirty)} onClick={() => save(true)} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">{busy === 'save' ? 'جاري الحفظ…' : enabled ? 'حفظ التغييرات' : 'تفعيل الإرسال اليومي'}</button>
      <button type="button" disabled={!!busy || !groupId} onClick={sendNow} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{busy === 'send' ? 'جاري الإرسال…' : 'إرسال الآن'}</button>
      {enabled && <button type="button" disabled={!!busy} onClick={() => save(false)} className="min-h-11 rounded-xl px-4 text-sm font-bold text-red-600 disabled:opacity-40 dark:text-red-400">إيقاف</button>}
    </div>}
  </section>
}
