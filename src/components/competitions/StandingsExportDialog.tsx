'use client'

import { useEffect, useState } from 'react'
import { TripDialog } from '@/components/trips/TripForms'
import { canvasToPng } from '@/lib/competition-poster'
import { api, request } from '@/lib/api'
import type { Competition } from '@/lib/competitions'

/** Previews the standings poster and lets the admin copy, download, or share it using the same image as WhatsApp. */
export default function StandingsExportDialog({ competition, initialDay, latestDay, onClose }: {
  competition: Competition
  initialDay: string
  latestDay: string
  onClose: () => void
}) {
  const [day, setDay] = useState(initialDay)
  const [image, setImage] = useState<{ blob: Blob; day: string; url: string; message: string } | null>(null)
  const [error, setError] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyNotice, setCopyNotice] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    setImage(null); setError(''); setCopyNotice('')
    const path = `/competitions/${competition.id}/poster`
    const query = `?on=${encodeURIComponent(day)}`
    const options = { signal: controller.signal }
    Promise.all([
      request<Blob>(`${path}${query}`, options, 'blob'),
      request<Blob>(`${path}/message${query}`, options, 'blob').then(blob => blob.text()),
    ]).then(([blob, message]) => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setImage({ blob, day, url, message })
    }).catch(err => !controller.signal.aborted && setError(err.message || 'تعذر إنشاء الصورة'))
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [competition.id, day])

  const preview = image?.day === day ? image : null
  const fileName = `${competition.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'competition'} - ${day}.jpg`
  const download = () => {
    if (!preview) return
    const link = document.createElement('a')
    link.href = preview.url; link.download = fileName
    link.click()
  }
  const file = preview ? new File([preview.blob], fileName, { type: 'image/jpeg' }) : null
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file], text: preview?.message })
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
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
    if (!file || !preview) return
    try { await navigator.share({ files: [file], text: preview.message }) } catch { /* cancelled */ }
  }
  const copyMessage = async () => {
    if (!preview) return
    try {
      await navigator.clipboard.writeText(preview.message)
      setCopyNotice('تم نسخ نص الحضور.')
    } catch {
      setCopyNotice('يمكنك تحديد نص الحضور ونسخه من المعاينة.')
    }
  }
  const sendToGroup = async () => {
    if (!preview || sending) return
    setSending(true); setCopyNotice('')
    try {
      await api.sendCompetitionWhatsApp(competition.id, preview.day)
      setCopyNotice('تم إرسال الصورة ونص الحضور إلى مجموعة واتساب المحددة في إعدادات المسابقة.')
    } catch (err) {
      setCopyNotice(err instanceof Error ? err.message : 'تعذر الإرسال إلى واتساب.')
    } finally {
      setSending(false)
    }
  }

  return <TripDialog title="تصدير صورة الترتيب الأسبوعي" subtitle="تُرفق صورة المراكز الثلاثة الأولى مع نص حضور الفجر للتاريخ المحدد." onClose={onClose}>
    <label className="mb-4 flex flex-wrap items-center gap-2 text-sm font-bold">
      تاريخ الصورة
      <input type="date" value={day} min={competition.start_date} max={latestDay} disabled={copying || sending}
        onChange={event => {
          const next = event.target.value
          if (next && next >= competition.start_date && next <= latestDay) setDay(next)
        }} className="surface-field min-h-11 rounded-xl px-3" />
    </label>
    <div className="grid min-h-64 place-items-center overflow-hidden rounded-2xl bg-slate-950">
      {error ? <p role="alert" className="p-6 text-sm text-red-300">{error}</p>
        : preview ? <img src={preview.url} alt="رجال الفجر والمراكز الثلاثة الأولى للأسبوع المختار" className="max-h-[55dvh] w-auto max-w-full" />
        : <span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-amber-400" aria-label="جاري إنشاء الصورة" />}
    </div>
    {preview && <div className="mt-4 rounded-xl border border-water-200 p-3">
      <h3 className="text-sm font-bold text-deep-800">نص رسالة واتساب</h3>
      <p dir="rtl" className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm text-deep-700">{preview.message}</p>
    </div>}
    {copyNotice && <p role="status" className="mt-3 text-sm text-deep-600">{copyNotice}</p>}
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={!preview || !canCopy || copying} onClick={copy} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{copying ? 'جاري النسخ…' : 'نسخ الصورة'}</button>
      <button type="button" disabled={!preview} onClick={download} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">تنزيل الصورة</button>
      {preview && typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText && <button type="button" onClick={copyMessage} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold">نسخ نص الحضور</button>}
      {canShare && <button type="button" onClick={share} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold">مشاركة</button>}
      {competition.whatsapp_group_id && <button type="button" disabled={!preview || sending} onClick={sendToGroup} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">{sending ? 'جارٍ الإرسال…' : 'إرسال إلى مجموعة واتساب'}</button>}
    </div>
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
