'use client'

import { useEffect, useState } from 'react'
import { TripDialog } from '@/components/trips/TripForms'
import { canvasToPng, renderWeeklyLeaderboard } from '@/lib/competition-poster'
import { api, request } from '@/lib/api'
import { LIVE_RESULTS_LABEL, type Competition, type CompetitionPosterView, type WeeklyStandings } from '@/lib/competitions'

type ExportView = CompetitionPosterView | 'leaderboard'

const VIEW_LABELS: Record<ExportView, string> = {
  daily: 'حضور الفجر اليومي',
  weekly: 'الترتيب الأسبوعي',
  leaderboard: LIVE_RESULTS_LABEL,
}

type Props = {
  competition: Competition
  periodLabel?: string
  onClose: () => void
} & ({ view: CompetitionPosterView; day: string; standings?: never }
  | { view: 'leaderboard'; standings: WeeklyStandings; day?: never })

export default function StandingsExportDialog(props: Props) {
  const { competition, view, periodLabel, onClose, standings } = props
  const day = props.view === 'leaderboard' ? props.standings.week.start : props.day
  const caption = view === 'leaderboard' ? competition.public_share_caption : null
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyNotice, setCopyNotice] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    setPreview(null); setError(''); setCopyNotice('')
    const query = new URLSearchParams({ on: day, view })
    const image = standings
      ? renderWeeklyLeaderboard(competition.title, standings.week, standings.standings)
      : request<Blob>(`/competitions/${competition.id}/poster?${query}`, { signal: controller.signal }, 'blob')
    image.then(blob => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setPreview({ blob, url })
    }).catch(err => !controller.signal.aborted && setError(err.message || 'تعذر إنشاء الصورة'))
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [competition.id, competition.title, day, standings, view])

  const extension = view === 'leaderboard' ? 'png' : 'jpg'
  const fileName = `${competition.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'competition'} - ${VIEW_LABELS[view]} - ${day}.${extension}`
  const download = () => {
    if (!preview) return
    const link = document.createElement('a')
    link.href = preview.url; link.download = fileName
    link.click()
  }
  const file = preview ? new File([preview.blob], fileName, { type: preview.blob.type }) : null
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] })
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
  const canCopyText = typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText
  const copy = async () => {
    if (!preview || !canCopy) return
    setCopying(true); setCopyNotice('')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': preview.blob.type === 'image/png' ? preview.blob : posterPng(preview.blob) })])
      setCopyNotice('تم نسخ الصورة. يمكنك لصقها في المحادثة وإرسالها بنفسك.')
    } catch {
      setCopyNotice('تعذر نسخ الصورة. يمكنك تنزيلها أو مشاركتها بدلاً من ذلك.')
    } finally { setCopying(false) }
  }
  const share = async () => {
    if (!file) return
    const image = { files: [file] }
    const withCaption = { ...image, text: caption ?? undefined }
    try { await navigator.share(caption && navigator.canShare?.(withCaption) ? withCaption : image) } catch { /* cancelled */ }
  }
  const copyCaption = async () => {
    if (!caption) return
    try {
      await navigator.clipboard.writeText(caption)
      setCopyNotice('تم نسخ النص المرفق.')
    } catch {
      setCopyNotice('يمكنك تحديد النص ونسخه يدويًا.')
    }
  }
  const sendToGroup = async () => {
    if (!file || sending || !competition.whatsapp_group_id) return
    setSending(true); setCopyNotice('')
    try {
      await api.sendCompetitionExport(competition.id, day, file, view === 'leaderboard')
      setCopyNotice(caption ? 'تم إرسال الصورة والنص المرفق إلى مجموعة واتساب.' : 'تم إرسال الصورة إلى مجموعة واتساب المحددة في إعدادات المسابقة.')
    } catch (err) {
      setCopyNotice(err instanceof Error ? err.message : 'تعذر الإرسال إلى واتساب.')
    } finally {
      setSending(false)
    }
  }

  return <TripDialog title={`تصدير صورة ${VIEW_LABELS[view]}`} subtitle={periodLabel} onClose={onClose} busy={sending}>
    <div className="max-h-[55dvh] min-h-64 overflow-auto rounded-2xl bg-slate-950">
      {error ? <p role="alert" className="p-6 text-sm text-red-300">{error}</p>
        : preview ? <img src={preview.url} alt={VIEW_LABELS[view]} className="mx-auto w-full" />
        : <div className="grid min-h-64 place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-amber-400" aria-label="جاري إنشاء الصورة" /></div>}
    </div>
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={!preview || !canCopy || copying} onClick={copy} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{copying ? 'جاري النسخ…' : 'نسخ الصورة'}</button>
      <button type="button" disabled={!preview} onClick={download} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">تنزيل الصورة</button>
      {canShare && <button type="button" onClick={share} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold">مشاركة</button>}
      <button type="button" disabled={!preview || sending || !competition.whatsapp_group_id} onClick={sendToGroup} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">{sending ? 'جارٍ الإرسال…' : 'إرسال عبر واتساب'}</button>
    </div>
    {caption && <div className="mt-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="standings-export-caption" className="text-sm font-bold">النص المرفق</label>
        <button type="button" disabled={!canCopyText} onClick={copyCaption} className="water-btn-outline min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-40">نسخ النص</button>
      </div>
      <textarea id="standings-export-caption" readOnly rows={4} value={caption} className="surface-field w-full rounded-xl p-3 text-sm leading-6" />
    </div>}
    {view === 'leaderboard' && !caption && <p className="mt-3 text-sm text-deep-500">فعّل رابط المشاركة العام للمسابقة لإرفاقه بالصورة.</p>}
    {!competition.whatsapp_group_id && <p className="mt-3 text-sm text-deep-500">يتطلب الإرسال اختيار مجموعة واتساب في إعدادات المسابقة.</p>}
    {copyNotice && <p role="status" className="mt-3 text-sm text-deep-600">{copyNotice}</p>}
  </TripDialog>
}

async function posterPng(blob: Blob) {
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('تعذر إنشاء الصورة')
    context.drawImage(bitmap, 0, 0)
    return await canvasToPng(canvas)
  } finally {
    bitmap.close()
  }
}
