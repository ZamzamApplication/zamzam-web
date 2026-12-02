'use client'

import { useEffect, useState } from 'react'
import { TripDialog } from '@/components/trips/TripForms'
import { canvasToPng } from '@/lib/competition-poster'
import { request } from '@/lib/api'
import type { Competition, CompetitionStanding } from '@/lib/competitions'

/** Previews the standings poster and lets the admin copy, download, or share it using the same image as WhatsApp. */
export default function StandingsExportDialog({ competition, standings, onClose }: { competition: Competition; standings: CompetitionStanding[]; onClose: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; png: Blob; url: string } | null>(null)
  const [error, setError] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyNotice, setCopyNotice] = useState('')

  useEffect(() => {
    let cancelled = false, url = ''
    setImage(null); setError(''); setCopyNotice('')
    request<Blob>(`/competitions/${competition.id}/poster`, undefined, 'blob').then(async blob => {
      // Clipboard image support requires PNG; decode the exact WhatsApp JPEG without redrawing it.
      const bitmap = await createImageBitmap(blob)
      let png: Blob
      try {
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width; canvas.height = bitmap.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('تعذر إنشاء الصورة')
        context.drawImage(bitmap, 0, 0)
        png = await canvasToPng(canvas)
      } finally { bitmap.close() }
      if (cancelled) return
      url = URL.createObjectURL(blob)
      setImage({ blob, png, url })
    }).catch(err => !cancelled && setError(err.message || 'تعذر إنشاء الصورة'))
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url) }
  }, [competition, standings])

  const fileName = `${competition.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'competition'} - الترتيب.jpg`
  const download = () => {
    if (!image) return
    const link = document.createElement('a')
    link.href = image.url; link.download = fileName
    link.click()
  }
  const file = image ? new File([image.blob], fileName, { type: 'image/jpeg' }) : null
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] })
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
  const copy = async () => {
    if (!image || !canCopy) return
    setCopying(true); setCopyNotice('')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image.png })])
      setCopyNotice('تم نسخ الصورة. يمكنك لصقها في المحادثة وإرسالها بنفسك.')
    } catch {
      setCopyNotice('تعذر نسخ الصورة. يمكنك تنزيلها أو مشاركتها بدلاً من ذلك.')
    } finally { setCopying(false) }
  }
  const share = async () => {
    if (!file) return
    try { await navigator.share({ files: [file], title: competition.title }) } catch { /* cancelled */ }
  }

  return <TripDialog title="تصدير الترتيب كصورة" subtitle="نفس صورة واتساب، بأفضل ١٠ مراكز وأسماء المتسابقين حسب إعدادات المسابقة." onClose={onClose}>
    <div className="grid min-h-64 place-items-center overflow-hidden rounded-2xl bg-slate-950">
      {error ? <p role="alert" className="p-6 text-sm text-red-300">{error}</p>
        : image ? <img src={image.url} alt={`ترتيب ${competition.title}`} className="max-h-[55dvh] w-auto max-w-full" />
        : <span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-amber-400" aria-label="جاري إنشاء الصورة" />}
    </div>
    <p role="status" className="mt-3 text-sm text-deep-600">{copyNotice || (!canCopy ? 'نسخ الصور غير متاح في هذا المتصفح. يمكنك تنزيل الصورة وإرفاقها في المحادثة.' : 'انسخ الصورة ثم الصقها في المحادثة لإرسالها بنفسك.')}</p>
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={!image || !canCopy || copying} onClick={copy} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{copying ? 'جاري النسخ…' : 'نسخ الصورة'}</button>
      <button type="button" disabled={!image} onClick={download} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">تنزيل الصورة</button>
      {canShare && <button type="button" onClick={share} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold">مشاركة</button>}
    </div>
  </TripDialog>
}
