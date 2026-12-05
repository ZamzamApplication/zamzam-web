import { addDays, shortDate, type CompetitionWeek } from '@/lib/competitions'

export default function CompetitionPeriod({ scope, week, onChange }: {
  scope: string
  week: CompetitionWeek | null
  onChange: (scope: string) => void
}) {
  return <section aria-label="فترة الترتيب" className="glass-card rounded-2xl p-3 sm:p-5">
    <div className="flex gap-2">
      {[['current', 'عرض أسبوعي'], ['overall', 'الترتيب العام']].map(([value, label]) => {
        const active = value === 'overall' ? scope === value : scope !== 'overall'
        return <button key={value} type="button" aria-pressed={active} onClick={() => {
          if (!active) onChange(value)
        }} className={`min-h-11 flex-1 rounded-xl px-3 text-sm font-bold ${active ? 'water-btn text-white' : 'water-btn-outline'}`}>{label}</button>
      })}
    </div>
    {scope !== 'overall' && week && <div className="mt-3 flex items-center justify-between gap-2">
      <button type="button" disabled={week.start <= week.competition_start} onClick={() => onChange(addDays(week.start, -1))} className="water-btn-outline min-h-11 rounded-xl px-3 text-sm font-bold disabled:opacity-40">أسبوع أقدم</button>
      <div className="text-center" aria-live="polite">
        <p className="text-sm font-bold text-deep-800">{week.end >= week.latest_day ? 'أحدث أسبوع' : 'الأسبوع المحدد'}</p>
        <p className="text-xs text-deep-500">{shortDate(week.start)} – {shortDate(week.end)}</p>
      </div>
      <button type="button" disabled={week.end >= week.latest_day} onClick={() => onChange(addDays(week.end, 1))} className="water-btn-outline min-h-11 rounded-xl px-3 text-sm font-bold disabled:opacity-40">أسبوع أحدث</button>
    </div>}
  </section>
}
