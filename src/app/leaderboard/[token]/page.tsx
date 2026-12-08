'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import LeaderboardList from '@/components/competitions/LeaderboardList'
import CompetitionPeriod from '@/components/competitions/CompetitionPeriod'
import CompetitionTitle from '@/components/competitions/CompetitionTitle'
import { LIVE_RESULTS_LABEL, WEEKLY_LIVE_RESULTS_LABEL, arabicNumber, weeklyResultsTitle, type PublicLeaderboard } from '@/lib/competitions'

const REFRESH_MS = 60_000

/** Public, unauthenticated leaderboard. Shows only names and totals returned by the API. */
export default function LeaderboardPage() {
  const { token } = useParams<{ token: string }>()
  const [scope, setScope] = useState('current')
  const [result, setResult] = useState<{ token: string; scope: string; board?: PublicLeaderboard; error?: string } | null>(null)
  const board = result?.token === token ? result.board : null
  const current = result?.token === token && result.scope === scope
  useEffect(() => {
    const controller = new AbortController()
    const query = `?week=${encodeURIComponent(scope)}`
    const load = async () => {
      try {
        const response = await fetch(`/api/competitions/public/${encodeURIComponent(token)}${query}`, {
          credentials: 'omit', cache: 'no-store', signal: controller.signal,
        })
        if (!response.ok) throw new Error()
        const board = await response.json()
        if (!controller.signal.aborted) setResult({ token, scope, board })
      } catch {
        if (!controller.signal.aborted) setResult(previous => previous?.token === token && previous.board
          ? { ...previous, error: `تعذر تحديث ${LIVE_RESULTS_LABEL}.` }
          : { token, scope, error: `${LIVE_RESULTS_LABEL} غير متاحة. ربما انتهت صلاحية الرابط.` })
      }
    }
    void load()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, REFRESH_MS)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [scope, token])
  return <main className="relative min-h-screen overflow-hidden px-4 pb-10 pt-6 sm:px-6">
    <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-amber-300/25 blur-3xl dark:bg-amber-600/10" />
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-cyan-300/20 blur-3xl dark:bg-cyan-700/10" />
    <div className="relative mx-auto max-w-3xl">
      <header className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-deep-800"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-600 to-teal-500 text-xl text-white shadow-md">💧</span><span className="text-lg font-bold">زمزم</span></span>
        {board && <span className="rounded-full bg-white/70 px-3 py-1 text-xs font-bold text-blue-700 ring-1 ring-cyan-100 dark:bg-slate-900/70 dark:text-blue-200 dark:ring-cyan-900">{board.tahfiz_name}</span>}
      </header>

      {!board && current && result.error ? <div role="alert" className="glass-card mt-10 rounded-3xl p-10 text-center"><h1 className="text-xl font-bold text-deep-900">{result.error}</h1></div>
        : !board ? <p role="status" className="mt-16 flex items-center justify-center gap-3 text-sm text-deep-500"><span className="h-5 w-5 animate-spin rounded-full border-2 border-water-200 border-t-water-600" />جارٍ تحميل {LIVE_RESULTS_LABEL}…</p>
        : <>
          <section className="mt-8 text-center">
            <p className="text-xs font-bold tracking-wide text-amber-600 dark:text-amber-300">{board.status === 'ended' ? '🏁 النتائج النهائية' : '● المسابقة جارية'}</p>
            <h1 className="mt-2"><CompetitionTitle>{board.title}</CompetitionTitle></h1>
            <p className="mt-2 font-bold text-deep-700">{board.week ? weeklyResultsTitle(board.week) : WEEKLY_LIVE_RESULTS_LABEL}</p>
            <p className="mt-2 text-sm text-deep-500">{arabicNumber(board.participant_count)} متسابق</p>
            {board.description && <p className="mx-auto mt-4 max-w-xl whitespace-pre-wrap text-sm leading-7 text-deep-600">{board.description}</p>}
          </section>

          {board.week && <div className="mt-6"><CompetitionPeriod week={board.week} onChange={setScope} disabled={!current && !result?.error} /></div>}
          {result?.error && <p role="alert" className="mt-4 text-center text-sm text-deep-500">{result.error}</p>}
          {!current && !result?.error && <p role="status" className="mt-6 text-center text-sm text-deep-500">جارٍ تحميل الترتيب…</p>}
          {current && <>
          <div className="mt-5"><LeaderboardList rows={board.leaderboard} showPhotos={!!board.show_photos} /></div>
          {board.hidden_count > 0 && <p className="mt-6 text-center text-sm text-deep-500">و{arabicNumber(board.hidden_count)} متسابقين آخرين يواصلون — بالتوفيق للجميع 🤍</p>}
          </>}
          <p className="mt-8 text-center text-xs text-deep-400">يتحدث تلقائياً كل دقيقة · زمزم</p>
        </>}
    </div>
  </main>
}
