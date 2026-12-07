import { addDays, shortDate, type CompetitionWeek } from '@/lib/competitions'

export default function CompetitionPeriod({ week, onChange, disabled = false }: {
  week: CompetitionWeek
  onChange: (week: string) => void
  disabled?: boolean
}) {
  return <section aria-label="فترة الترتيب" className="glass-card rounded-2xl p-3 sm:p-5">
    <div className="flex items-center justify-between gap-2">
      <button type="button" disabled={disabled || week.start <= week.competition_start} onClick={() => onChange(addDays(week.start, -1))} className="water-btn-outline min-h-11 rounded-xl px-3 text-sm font-bold disabled:opacity-40">أسبوع أقدم</button>
      <div className="text-center" aria-live="polite">
        <p className="text-sm font-bold text-deep-800">{week.end >= week.latest_day ? 'أحدث أسبوع' : 'الأسبوع المحدد'}</p>
        <p className="text-xs text-deep-500">{shortDate(week.start)} – {shortDate(week.end)}</p>
      </div>
      <button type="button" disabled={disabled || week.end >= week.latest_day} onClick={() => onChange(addDays(week.end, 1))} className="water-btn-outline min-h-11 rounded-xl px-3 text-sm font-bold disabled:opacity-40">أسبوع أحدث</button>
    </div>
  </section>
}
