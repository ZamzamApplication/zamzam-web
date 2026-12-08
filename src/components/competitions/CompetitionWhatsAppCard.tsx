'use client'

import { useEffect, useState } from 'react'
import { renderWeeklyLeaderboard } from '@/lib/competition-poster'
import { api } from '@/lib/api'
import { LIVE_RESULTS_LABEL, shortDate, type Competition, type CompetitionWhatsAppPosterView } from '@/lib/competitions'

const browserTimezone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo' } catch { return 'Africa/Cairo' } }

const VIEW_HINTS: Record<CompetitionWhatsAppPosterView, string> = {
  daily: 'تُرسل صورة حضور الفجر اليومي لليوم المحدد في العرض.',
  weekly: 'تُرسل صورة المراكز الثلاثة الأولى للأسبوع المعروض.',
  leaderboard: 'تُرسل صورة ترتيب الأسبوع كاملة كما في لوحة النتائج المباشرة.',
}

const VIEW_SEND_LABELS: Record<CompetitionWhatsAppPosterView, string> = {
  daily: 'تم إرسال صورة حضور الفجر اليومي إلى المجموعة',
  weekly: 'تم إرسال صورة الترتيب الأسبوعي إلى المجموعة',
  leaderboard: 'تم إرسال صورة لوحة النتائج المباشرة إلى المجموعة',
}

export type CompetitionWhatsAppPosterContext =
  | { view: 'daily' | 'weekly'; day: string }
  | { view: 'leaderboard'; leaderboardWeek: string }

/** Admin settings for posting the standings image to a WhatsApp group every day. */
export default function CompetitionWhatsAppCard({ competition, posterContext, onChanged }: {
  competition: Competition
  posterContext: CompetitionWhatsAppPosterContext
  onChanged: (message: string) => Promise<void>
}) {
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof api.getWhatsAppGroups>>['groups'] | null>(null)
  const [groupsError, setGroupsError] = useState('')
  const [groupId, setGroupId] = useState(competition.whatsapp_group_id ?? '')
  const [time, setTime] = useState(competition.whatsapp_send_time ?? '09:00')
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [error, setError] = useState('')
  const posterView = posterContext.view
  const enabled = !!(competition.whatsapp_group_id && competition.whatsapp_send_time)
  const savedForTab = (competition.whatsapp_poster_view ?? 'weekly') === posterView

  useEffect(() => {
    api.getWhatsAppGroups().then(data => setGroups(data.groups)).catch(err => { setGroups([]); setGroupsError(err.message || 'تعذر تحميل مجموعات واتساب') })
  }, [])
  useEffect(() => { setGroupId(competition.whatsapp_group_id ?? ''); setTime(competition.whatsapp_send_time ?? '09:00') }, [competition.whatsapp_group_id, competition.whatsapp_send_time])

  const persist = async (on: boolean) => {
    await api.setCompetitionWhatsApp(competition.id, on ? groupId : null, on ? time : null, browserTimezone(),
      competition.whatsapp_caption ?? null, posterView)
  }

  const save = async (on: boolean) => {
    setBusy('save'); setError('')
    try {
      await persist(on)
      await onChanged(on ? 'تم تفعيل الإرسال اليومي على واتساب' : 'تم إيقاف الإرسال اليومي')
    } catch (err: any) { setError(err.message || 'تعذر الحفظ') } finally { setBusy(null) }
  }

  const dirty = groupId !== (competition.whatsapp_group_id ?? '') || time !== (competition.whatsapp_send_time ?? '09:00')
    || (enabled && !savedForTab)

  const sendLeaderboardNow = async () => {
    const data = await api.getCompetitionStandings(competition.id, posterContext.view === 'leaderboard' ? posterContext.leaderboardWeek : 'current')
    const standings = data.standings.filter(row => row.points > 0)
    const blob = await renderWeeklyLeaderboard(competition.title, data.week, standings)
    const fileName = `${competition.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'competition'} - ${LIVE_RESULTS_LABEL} - ${data.week.start}.png`
    await api.sendCompetitionExport(competition.id, data.week.start, new File([blob], fileName, { type: blob.type }), true)
  }

  const sendNow = async () => {
    setBusy('send'); setError('')
    try {
      if (dirty) await api.setCompetitionWhatsApp(competition.id, groupId, enabled ? time : null, browserTimezone(),
        competition.whatsapp_caption ?? null, posterView)
      if (posterContext.view === 'leaderboard') await sendLeaderboardNow()
      else await api.sendCompetitionWhatsApp(competition.id, posterContext.day, posterContext.view)
      await onChanged(VIEW_SEND_LABELS[posterView])
    } catch (err: any) { setError(err.message || 'تعذر الإرسال') } finally { setBusy(null) }
  }

  const groupName = groups?.find(g => g.id === competition.whatsapp_group_id)?.name
  const periodHint = posterContext.view === 'leaderboard'
    ? 'للأسبوع المعروض في لوحة النتائج'
    : posterContext.view === 'daily'
      ? `لليوم ${shortDate(posterContext.day)}`
      : 'للأسبوع المعروض في الجدول'

  return <section className="glass-card rounded-3xl p-5 sm:p-6" aria-labelledby="whatsapp-daily-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="whatsapp-daily-title" className="font-bold text-deep-900">إرسال صورة المسابقة على واتساب</h2>
        <p className="mt-1 text-xs leading-5 text-deep-500">{VIEW_HINTS[posterView]} {periodHint}.</p></div>
      <span className={`rounded-xl px-3 py-1 text-xs font-bold ${enabled && savedForTab ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
        {enabled && savedForTab ? 'مفعّل' : enabled ? 'مفعّل لعرض آخر' : 'متوقف'}
      </span>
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
      </div>}
    {enabled && <p className="mt-3 text-xs text-deep-500">يُرسل يومياً الساعة {competition.whatsapp_send_time} ({competition.whatsapp_timezone}) · نوع الصورة: {VIEW_HINTS[competition.whatsapp_poster_view ?? 'weekly'].replace(/\.$/, '')}
      {competition.whatsapp_last_sent_on ? ` · آخر يوم: ${shortDate(competition.whatsapp_last_sent_on)}` : ''}{competition.status !== 'active' ? ' · متوقف مؤقتاً لأن المسابقة غير جارية' : ''}</p>}
    {competition.whatsapp_last_error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">فشل آخر إرسال: {competition.whatsapp_last_error}</p>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</p>}
    {!groupsError && <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" disabled={!!busy || !groupId || !time || (enabled && !dirty)} onClick={() => save(true)} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">{busy === 'save' ? 'جاري الحفظ…' : enabled ? 'حفظ التغييرات' : 'تفعيل الإرسال اليومي'}</button>
      <button type="button" disabled={!!busy || !groupId} onClick={sendNow} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{busy === 'send' ? 'جاري الإرسال…' : 'إرسال الآن'}</button>
      {enabled && <button type="button" disabled={!!busy} onClick={() => save(false)} className="min-h-11 rounded-xl px-4 text-sm font-bold text-red-600 disabled:opacity-40 dark:text-red-400">إيقاف</button>}
    </div>}
  </section>
}