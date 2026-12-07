'use client'

import { useEffect, useState } from 'react'
import { TripDialog } from '@/components/trips/TripForms'
import { canvasToPng } from '@/lib/competition-poster'
import { api, request } from '@/lib/api'
import type { Competition, CompetitionPosterView } from '@/lib/competitions'

const VIEW_LABELS: Record<CompetitionPosterView, string> = {
  daily: 'حضور الفجر اليومي',
  weekly: 'الترتيب الأسبوعي',
}

export default function StandingsExportDialog({ competition, view, day, periodLabel, onClose }: {
  competition: Competition
  view: CompetitionPosterView
  day: string
  periodLabel?: string
  onClose: () => void
}) {
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [messageError, setMessageError] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyNotice, setCopyNotice] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    setPreview(null); setError(''); setCopyNotice('')
    setMessage(''); setMessageError('')
    const query = new URLSearchParams({ on: day, view })
    request<Blob>(`/competitions/${competition.id}/poster?${query}`, { signal: controller.signal }, 'blob').then(blob => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setPreview({ blob, url })
    }).catch(err => !controller.signal.aborted && setError(err.message || 'تعذر إنشاء الصورة'))
    if (view === 'daily') {
      const messageQuery = new URLSearchParams({ on: day, kind: 'weekly' })
      request<Blob>(`/competitions/${competition.id}/poster/message?${messageQuery}`, { signal: controller.signal }, 'blob')
        .then(blob => blob.text())
        .then(text => { if (!controller.signal.aborted) setMessage(text) })
        .catch(() => { if (!controller.signal.aborted) setMessageError('تعذر تحميل نص الترتيب الأسبوعي.') })
    }
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [competition.id, day, view])

  const fileName = `${competition.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'competition'} - ${VIEW_LABELS[view]} - ${day}.jpg`
  const download = () => {
    if (!preview) return
    const link = document.createElement('a')
    link.href = preview.url; link.download = fileName
    link.click()
  }
  const file = preview ? new File([preview.blob], fileName, { type: 'image/jpeg' }) : null
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] })
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setCopyNotice('تم نسخ نص واتساب.')
    } catch {
      setCopyNotice('يمكنك تحديد النص ونسخه يدويًا.')
    }
  }
  const copy = async () => {
    if (!preview || !canCopy) return
    setCopying(true); setCopyNotice('')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': posterPng(preview.blob) })])
      setCopyNotice('تم نسخ الصورة. يمكنك لصقها في المحادثة وإرسالها بنفسك.')
    } catch {
      setCopyNotice('تعذر نسخ الصورة. يمكنك تنزيلها أو مشاركتها بدلاً من ذلك.')
    } finally { setCopying(false) }
  }
  const share = async () => {
    if (!file) return
    const withMessage = { files: [file], text: message }
    const data = view === 'daily' && message && navigator.canShare?.(withMessage) ? withMessage : { files: [file] }
    try { await navigator.share(data) } catch { /* cancelled */ }
  }
  const sendToGroup = async () => {
    if (!preview || sending) return
    setSending(true); setCopyNotice('')
    try {
      await api.sendCompetitionWhatsApp(competition.id, day, view)
      setCopyNotice(view === 'daily' ? 'تم إرسال الصورة ونص الترتيب إلى مجموعة واتساب.' : 'تم إرسال الصورة إلى مجموعة واتساب المحددة في إعدادات المسابقة.')
    } catch (err) {
      setCopyNotice(err instanceof Error ? err.message : 'تعذر الإرسال إلى واتساب.')
    } finally {
      setSending(false)
    }
  }

  return <TripDialog title={`تصدير صورة ${VIEW_LABELS[view]}`} subtitle={periodLabel} onClose={onClose} busy={sending}>
    <div className="max-h-[55dvh] min-h-64 overflow-auto rounded-2xl bg-slate-950">
      {error ? <p role="alert" className="p-6 text-sm text-red-300">{error}</p>
        : preview ? <img src={preview.url} alt={`رجال الفجر، ${VIEW_LABELS[view]}`} className="mx-auto w-full" />
        : <div className="grid min-h-64 place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-amber-400" aria-label="جاري إنشاء الصورة" /></div>}
    </div>
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={!preview || !canCopy || copying} onClick={copy} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{copying ? 'جاري النسخ…' : 'نسخ الصورة'}</button>
      <button type="button" disabled={!preview} onClick={download} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">تنزيل الصورة</button>
      {canShare && <button type="button" disabled={view === 'daily' && !message && !messageError} onClick={share} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">مشاركة</button>}
      {competition.whatsapp_group_id && <button type="button" disabled={!preview || sending} onClick={sendToGroup} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">{sending ? 'جارٍ الإرسال…' : 'إرسال إلى مجموعة واتساب'}</button>}
    </div>
    {view === 'daily' && <div className="mt-5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label id="competition-whatsapp-message-label" htmlFor={message ? 'competition-whatsapp-message' : undefined} className="text-sm font-bold">نص واتساب</label>
        {message && <button type="button" onClick={copyMessage} className="water-btn-outline min-h-11 rounded-xl px-4 text-sm font-bold">نسخ النص</button>}
      </div>
      {message ? <textarea id="competition-whatsapp-message" readOnly value={message} rows={Math.min(message.split('\n').length, 6)} className="w-full rounded-xl border border-water-200 bg-transparent p-3 text-sm leading-6 text-deep-800" />
        : messageError ? <p role="alert" className="text-sm text-deep-600">{messageError}</p>
        : <p role="status" className="text-sm text-deep-600">جارٍ تحميل نص الترتيب…</p>}
    </div>}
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
