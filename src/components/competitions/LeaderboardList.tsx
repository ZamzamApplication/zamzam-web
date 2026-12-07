import StudentAvatar from '@/components/competitions/StudentAvatar'
import { arabicNumber, type PublicLeaderboardRow } from '@/lib/competitions'

type Row = Pick<PublicLeaderboardRow, 'name' | 'points' | 'days' | 'best_streak' | 'photo'>

export default function LeaderboardList({ rows, showPhotos = true }: { rows: Row[]; showPhotos?: boolean }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-deep-500">لم تُسجّل نقاط لهذا الأسبوع.</p>

  return <ol className="flex flex-col gap-2" aria-label="الترتيب الأسبوعي">{rows.map((row, index) => (
    <li key={index} className={`glass-card flex items-center gap-3 rounded-2xl px-4 py-3 ${index > 0 && row.points !== rows[index - 1].points ? 'mt-3' : ''}`}>
      <StudentAvatar key={row.photo ?? row.name} photo={showPhotos ? row.photo : null} name={row.name} className="h-11 w-11 text-base" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-bold text-deep-900">{row.name}</span>
        <span className="text-xs text-deep-500">{arabicNumber(row.days)} يوم · أطول سلسلة {arabicNumber(row.best_streak)}</span>
      </span>
      <span className="shrink-0 text-lg font-extrabold text-deep-900">{arabicNumber(row.points)}<span className="mr-1 text-xs font-semibold text-deep-500">نقطة</span></span>
    </li>
  ))}</ol>
}
