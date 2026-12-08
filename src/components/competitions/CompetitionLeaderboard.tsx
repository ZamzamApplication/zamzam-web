'use client'

import { useEffect, useState, type ReactNode } from 'react'
import CompetitionPeriod from '@/components/competitions/CompetitionPeriod'
import LeaderboardList from '@/components/competitions/LeaderboardList'
import StandingsExportDialog from '@/components/competitions/StandingsExportDialog'
import { api } from '@/lib/api'
import { weeklyResultsTitle, type Competition, type WeeklyStandings } from '@/lib/competitions'

export default function CompetitionLeaderboard({ competition, children, onWeekChange }: {
  competition: Competition; children?: ReactNode; onWeekChange?: (week: string) => void
}) {
  const [selection, setSelection] = useState('current')
  const [result, setResult] = useState<{ selection: string; data?: WeeklyStandings; error?: string }>()
  const [lastWeek, setLastWeek] = useState<WeeklyStandings['week']>()
  const [attempt, setAttempt] = useState(0)
  const [exportData, setExportData] = useState<WeeklyStandings>()
  const current = result?.selection === selection ? result : undefined
  const data = current?.data

  useEffect(() => { onWeekChange?.(selection) }, [onWeekChange, selection])

  useEffect(() => {
    const controller = new AbortController()
    api.getCompetitionStandings(competition.id, selection, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setLastWeek(data.week)
      setResult({ selection, data: { ...data, standings: data.standings.filter(row => row.points > 0) } })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ selection, error: 'تعذر تحميل ترتيب هذا الأسبوع.' })
    })
    return () => controller.abort()
  }, [competition, selection, attempt])

  return <section className="space-y-4">
    {children}
    {lastWeek && <CompetitionPeriod week={lastWeek} disabled={!data || !!exportData} onChange={week => {
      setResult(undefined)
      setSelection(week)
    }} />}
    {!current && <p role="status" className="py-6 text-center text-sm text-deep-500">جارٍ تحميل الترتيب…</p>}
    {current?.error && <div className="py-6 text-center text-sm text-deep-600">
      <p role="alert">{current.error}</p>
      <button type="button" className="water-btn-outline mt-3 min-h-11 rounded-xl px-4" onClick={() => {
        setResult(undefined)
        setAttempt(previous => previous + 1)
      }}>إعادة المحاولة</button>
    </div>}
    {data && <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-deep-900">{weeklyResultsTitle(data.week)}</h2>
        <button type="button" onClick={() => setExportData(data)} className="water-btn-outline min-h-11 rounded-xl px-4 text-sm font-bold">
          تصدير صورة
        </button>
      </div>
      <LeaderboardList rows={data.standings} />
    </>}
    {exportData && <StandingsExportDialog competition={competition} view="leaderboard" standings={exportData}
      onClose={() => setExportData(undefined)} />}
  </section>
}
