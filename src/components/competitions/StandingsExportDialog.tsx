'use client'

import { useEffect, useState } from 'react'
import { TripDialog } from '@/components/trips/TripForms'
import { canvasToPng, renderStandingsPoster, type PosterNames } from '@/lib/competition-poster'
import type { Competition, CompetitionStanding } from '@/lib/competitions'

/** Previews the standings poster and lets the admin download or share it as a PNG. */
export default function StandingsExportDialog({ competition, standings, onClose }: { competition: Competition; standings: CompetitionStanding[]; onClose: () => void }) {
  const [names, setNames] = useState<PosterNames>(competition.name_display)
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false, url = ''
    setImage(null); setError('')
    renderStandingsPoster(competition, standings, names).then(canvasToPng).then(blob => {
      if (cancelled) return
      url = URL.createObjectURL(blob)
      setImage({ blob, url })
    }).catch(err => !cancelled && setError(err.message || 'تعذر إنشاء الصورة'))
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url) }
  }, [competition, standings, names])

  const fileName = `${competition.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'competition'} - الترتيب.png`
  const download = () => {
    if (!image) return
    const link = document.createElement('a')
    link.href = image.url; link.download = fileName
    link.click()
  }
  const file = image ? new File([image.blob], fileName, { type: 'image/png' }) : null
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] })
  const share = async () => {
    if (!file) return
    try { await navigator.share({ files: [file], title: competition.title }) } catch { /* cancelled */ }
  }

  return <TripDialog title="تصدير الترتيب كصورة" subtitle="صورة جاهزة للمشاركة فيها شعار المسابقة ومنصة التتويج والترتيب." onClose={onClose}>
    <div className="mb-4 flex rounded-xl bg-water-100/60 p-1 dark:bg-slate-900" role="radiogroup" aria-label="طريقة عرض الأسماء">
      {([['short', 'الاسم المختصر'], ['full', 'الاسم كاملاً']] as const).map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={names === key} onClick={() => setNames(key)} className={`min-h-11 flex-1 rounded-xl text-sm font-bold ${names === key ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-deep-500'}`}>{label}</button>)}
    </div>
    <div className="grid min-h-64 place-items-center overflow-hidden rounded-2xl bg-slate-950">
      {error ? <p role="alert" className="p-6 text-sm text-red-300">{error}</p>
        : image ? <img src={image.url} alt={`ترتيب ${competition.title}`} className="max-h-[55dvh] w-auto max-w-full" />
        : <span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-amber-400" aria-label="جاري إنشاء الصورة" />}
    </div>
    <div className="mt-5 flex gap-2">
      <button type="button" disabled={!image} onClick={download} className="water-btn min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40">تنزيل الصورة</button>
      {canShare && <button type="button" onClick={share} className="water-btn-outline min-h-11 flex-1 rounded-xl px-4 text-sm font-bold">مشاركة</button>}
    </div>
  </TripDialog>
}
