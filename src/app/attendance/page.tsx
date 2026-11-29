'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { can } from '@/lib/permissions'
import { formatDateWithWeekday, mediaUrl } from '@/lib/format'
import { currentMonthValue, financialMonthValue, formatMonthPeriod, monthRange } from '@/lib/month'
import { applyExcelTemplate, configuredExcelExportTemplates } from '@/lib/excel-templates'
import type { User, SheikhInfo, AttendanceGrid, AttendanceGridSession, AttendanceGridStudent, FilterRule, FilterGroup, StudentCustomField } from '@/lib/types'
import AttendanceFilter from '@/components/AttendanceFilter'
import ExcelPreviewModal, { type SpreadsheetSheet } from '@/components/ExcelPreviewModal'
import MonthSwitcher from '@/components/MonthSwitcher'
import ScrollableTable from '@/components/ScrollableTable'
import ConfirmDialog from '@/components/ConfirmDialog'
import StudentNamesTextModal from '@/components/StudentNamesTextModal'
import { attendanceStatusColorClass } from '@/components/AttendanceStatusControl'
import { surahInfo } from '@/lib/quran'
import type { QuranRangeSnapshot } from '@/lib/types'
import { sessionDateLabelFromCollection } from '@/lib/session-label'

interface SavedFilter {
  id: number
  name: string
  groups: FilterGroup[]
  can_edit?: boolean
  can_delete?: boolean
}

function progressBoundary(range: QuranRangeSnapshot | undefined, boundary: 'from' | 'to'): string {
  if (!range) return ''
  if (range.range_type === 'page') {
    const page = boundary === 'from' ? range.from_page : range.to_page
    return page ? `ص ${page}` : ''
  }
  const surah = boundary === 'from' ? range.from_surah : range.to_surah
  const ayah = boundary === 'from' ? range.from_ayah : range.to_ayah
  return surah && ayah ? `${surahInfo(surah).name} ${ayah}` : ''
}

function revisionBoundary(student: AttendanceGridStudent, boundary: 'from' | 'to'): string {
  const ranges = student.quran_progress_ranges || {}
  return [
    ['قريبة', ranges.recent_revision],
    ['بعيدة', ranges.old_revision],
  ].map(([label, range]) => {
    const periodRange = range as { first: QuranRangeSnapshot; last: QuranRangeSnapshot } | undefined
    const value = progressBoundary(boundary === 'from' ? periodRange?.first : periodRange?.last, boundary)
    return value ? `${label}: ${value}` : ''
  }).filter(Boolean).join(' · ')
}

function parseSavedFilter(f: any): SavedFilter {
  return { ...f, groups: JSON.parse(f.data) }
}

function cloneFilterGroups(groups: FilterGroup[]): FilterGroup[] {
  return JSON.parse(JSON.stringify(groups))
}

function StudentAvatar({
  name,
  profilePic,
  className = 'w-8 h-8',
  onZoomPic,
}: {
  name: string
  profilePic?: string | null
  className?: string
  onZoomPic?: (url: string) => void
}) {
  return profilePic ? (
    <button type="button" onClick={(e) => {
        e.stopPropagation()
        onZoomPic?.(mediaUrl(profilePic)!)
      }} aria-label="تكبير الصورة" className="shrink-0 rounded-full"><img
      src={mediaUrl(profilePic)!}
      alt=""
      loading="lazy"
      decoding="async"
      className={`${className} rounded-full object-cover border border-water-300 shrink-0 hover:opacity-80 transition`}
     
    /></button>
  ) : (
    <div className={`${className} rounded-full bg-water-200/50 flex items-center justify-center text-deep-400 text-xs border border-water-300 shrink-0`}>
      {name.charAt(0)}
    </div>
  )
}

function getSessionWeekday(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00`).getDay()
}

function getSessionRuleIds(groups: FilterGroup[]): number[] {
  return groups.flatMap((g) =>
    g.rules
      .filter((r) => (r.target || 'session') === 'session')
      .map((r) => r.sessionId)
  )
}

function toLocalDateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function statusMatches(status: string | null | undefined, rule: FilterRule): boolean {
  if (status == null) return false
  const hasMatch = status === rule.status
  return rule.operator === 'is' ? hasMatch : !hasMatch
}

function matchesRule(student: { records: Record<string, string | null> }, rule: FilterRule, sessions: AttendanceGridSession[]): boolean {
  if (rule.target === 'weekday') {
    const matchingSessions = sessions.filter((s) => getSessionWeekday(s.date) === (rule.weekday ?? 0))
    if (matchingSessions.length === 0) return true
    return matchingSessions.some((session) => {
      const status = student.records[String(session.id)]
      return statusMatches(status, rule)
    })
  }

  const status = student.records[String(rule.sessionId)]
  return statusMatches(status, rule)
}

function evaluateGroup(student: { records: Record<string, string | null> }, group: FilterGroup, sessions: AttendanceGridSession[]): boolean {
  if (group.rules.length === 0) return true
  let result = matchesRule(student, group.rules[0], sessions)
  for (let i = 1; i < group.rules.length; i++) {
    if (group.rules[i].connector === 'or') {
      result = result || matchesRule(student, group.rules[i], sessions)
    } else {
      result = result && matchesRule(student, group.rules[i], sessions)
    }
  }
  return result
}

function filterByGroups(students: AttendanceGrid['students'], groups: FilterGroup[], sessions: AttendanceGridSession[]): AttendanceGrid['students'] {
  if (groups.length === 0) return students
  return students.filter((st) => {
    let result = evaluateGroup(st, groups[0], sessions)
    for (let i = 1; i < groups.length; i++) {
      if (groups[i].connector === 'or') {
        result = result || evaluateGroup(st, groups[i], sessions)
      } else {
        result = result && evaluateGroup(st, groups[i], sessions)
      }
    }
    return result
  })
}

export default function AttendancePage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const statusColorClass = (status: string) => attendanceStatusColorClass(user?.tahfiz?.attendance_status_colors?.[status])
  const [sheikhs, setSheikhs] = useState<SheikhInfo[]>([])
  const [selectedSheikh, setSelectedSheikh] = useState<number | ''>('')
  const [grid, setGrid] = useState<AttendanceGrid | null>(null)
  const [allSessions, setAllSessions] = useState<AttendanceGridSession[]>([])
  const [loading, setLoading] = useState(false)
  const [weekPage, setWeekPage] = useState(0)
  const [periodMode, setPeriodMode] = useState<'week' | 'month'>('week')
  const [selectedMonth, setSelectedMonth] = useState(currentMonthValue)

  const [showFilter, setShowFilter] = useState(false)
  const [filterGroups, setFilterGroups] = useState<FilterGroup[]>([])
  const [searchQuery, setSearchQuery] = useState('')

  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([])
  const [activeSavedFilter, setActiveSavedFilter] = useState<SavedFilter | null>(null)
  const [showSaveModal, setShowSaveModal] = useState(false)
  const [saveFilterName, setSaveFilterName] = useState('')
  const [warningStudent, setWarningStudent] = useState<AttendanceGridStudent | null>(null)
  const [previewPic, setPreviewPic] = useState<string | null>(null)
  const [showStudentNames, setShowStudentNames] = useState(false)
  const [excelSheets, setExcelSheets] = useState<SpreadsheetSheet[] | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null)
  const [filterToDelete, setFilterToDelete] = useState<SavedFilter | null>(null)
  const [deletingFilter, setDeletingFilter] = useState(false)
  const [studentCustomFields, setStudentCustomFields] = useState<StudentCustomField[]>([])

  useEffect(() => {
    api.getMe().then((currentUser) => {
      setUser(currentUser)
      setSelectedMonth(currentMonthValue(currentUser.tahfiz?.month_start_day ?? 1))
    }).catch(() => {})
    api.getSavedFilters().then((data: any[]) => {
      setSavedFilters(data.map(parseSavedFilter))
    }).catch(() => {})
    api.getStudentCustomFields().then(result => setStudentCustomFields(result.fields)).catch(() => {})
  }, [])

  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)')
    const update = () => setIsDesktop(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  const refreshSavedFilters = () => {
    api.getSavedFilters().then((data: any[]) => {
      setSavedFilters(data.map(parseSavedFilter))
    }).catch(() => {})
  }

  const handleSaveFilter = async () => {
    const name = saveFilterName.trim()
    if (!name || filterGroups.length === 0) return
    const editingExisting = Boolean(activeSavedFilter && activeSavedFilter.can_edit !== false)
    try {
      const data = JSON.stringify(filterGroups)
      if (editingExisting && activeSavedFilter) {
        const updated = await api.updateSavedFilter(activeSavedFilter.id, name, data)
        const parsed = parseSavedFilter(updated)
        setActiveSavedFilter(parsed)
        setSavedFilters((prev) => prev.map((f) => (f.id === parsed.id ? parsed : f)))
      } else {
        const created = await api.createSavedFilter(name, data)
        const parsed = parseSavedFilter(created)
        setActiveSavedFilter(parsed)
        setSavedFilters((prev) => [parsed, ...prev])
      }
      refreshSavedFilters()
      setShowSaveModal(false)
      setSaveFilterName('')
      setNotice({
        type: 'success',
        text: editingExisting
          ? 'تم حفظ تعديلات التصفية'
          : activeSavedFilter
            ? 'تم حفظ نسخة جديدة من التصفية'
            : 'تم حفظ التصفية',
      })
    } catch {}
  }

  const handleLoadFilter = async (f: SavedFilter, openBuilder = false) => {
    const groups = cloneFilterGroups(f.groups)
    setFilterGroups(groups)
    setActiveSavedFilter({ ...f, groups })
    setShowFilter(openBuilder)
    const ruleSessionIds = getSessionRuleIds(groups)
    try {
      const data = await api.getAttendanceGrid(
        selectedSheikh || undefined,
        undefined,
        ruleSessionIds.length > 0 ? ruleSessionIds : undefined,
        activeRange.start,
        activeRange.end
      )
      setGrid(data)
    } catch {
      setNotice({ type: 'error', text: 'تعذر تحميل التصفية المحفوظة' })
    }
  }

  const handleDeleteSavedFilter = async (id: number) => {
    setDeletingFilter(true)
    try {
      await api.deleteSavedFilter(id)
      if (activeSavedFilter?.id === id) {
        setActiveSavedFilter(null)
        setFilterGroups([])
      }
      refreshSavedFilters()
      setFilterToDelete(null)
      setNotice({ type: 'success', text: 'تم حذف التصفية' })
    } catch {
      setNotice({ type: 'error', text: 'تعذر حذف التصفية' })
    } finally {
      setDeletingFilter(false)
    }
  }

  const loadGrid = useCallback(async (sheikhId: number | '', dateFrom: string, dateTo: string) => {
    setLoading(true)
    try {
      const data = await api.getAttendanceGrid(sheikhId || undefined, undefined, undefined, dateFrom, dateTo)
      setGrid(data)
    } catch (err) {
      console.error(err)
      setNotice({ type: 'error', text: 'تعذر تحميل سجل الحضور. حاول مرة أخرى.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    api.getSheikhs().then(setSheikhs).catch(console.error)
    api.getPastSessions()
      .then((sessions: { id: number; date: string; name?: string | null; daily_sequence?: number; circle_id: number }[]) => {
        setAllSessions(sessions.map((session) => ({
          id: session.id,
          date: session.date,
          name: session.name,
          daily_sequence: session.daily_sequence,
          circle_id: session.circle_id,
        })))
      })
      .catch(console.error)
  }, [])

  const hasActiveFilter = filterGroups.some((g) => g.rules.length > 0)
  const weekStartDay = selectedSheikh
    ? (sheikhs.find((sheikh) => sheikh.id === selectedSheikh)?.week_start_day ?? 6)
    : (user?.tahfiz?.week_start_day ?? 6)
  const monthStartDay = user?.tahfiz?.month_start_day ?? 1

  const weekRange = useMemo(() => {
    const d = new Date()
    const daysSinceWeekStart = (d.getDay() - weekStartDay + 7) % 7
    d.setDate(d.getDate() - daysSinceWeekStart - (weekPage * 7))
    const start = toLocalDateString(d)
    d.setDate(d.getDate() + 6)
    return { start, end: toLocalDateString(d) }
  }, [weekPage, weekStartDay])

  const weekLabel = useMemo(() => {
    const format = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })
    return `${format.format(new Date(`${weekRange.start}T12:00:00`))} - ${format.format(new Date(`${weekRange.end}T12:00:00`))}`
  }, [weekRange])

  const selectedMonthRange = useMemo(
    () => monthRange(selectedMonth, monthStartDay),
    [monthStartDay, selectedMonth]
  )

  const activeRange = useMemo(
    () => periodMode === 'week' ? weekRange : selectedMonthRange,
    [periodMode, selectedMonthRange, weekRange]
  )

  const periodLabel = useMemo(
    () => periodMode === 'week' ? weekLabel : formatMonthPeriod(selectedMonth, monthStartDay),
    [monthStartDay, periodMode, selectedMonth, weekLabel]
  )

  useEffect(() => {
    loadGrid(selectedSheikh, activeRange.start, activeRange.end)
  }, [activeRange.end, activeRange.start, loadGrid, selectedSheikh])

  const weekdayRuleSessions = useMemo(() => {
    if (!grid) return []
    return grid.sessions.filter((s) => s.date >= activeRange.start && s.date <= activeRange.end)
  }, [activeRange, grid])

  const ruleFilteredStudents = useMemo(() => {
    if (!grid) return []
    return filterByGroups(grid.students, filterGroups, weekdayRuleSessions)
  }, [grid, filterGroups, weekdayRuleSessions])

  const searchedStudents = useMemo(() => {
    if (!searchQuery.trim()) return ruleFilteredStudents
    const q = searchQuery.trim().toLowerCase()
    return ruleFilteredStudents.filter((st) => st.name.toLowerCase().includes(q))
  }, [ruleFilteredStudents, searchQuery])

  const displaySessions = useMemo(() => {
    if (!grid) return []
    if (hasActiveFilter) {
      const sessionRuleIds = new Set(getSessionRuleIds(filterGroups))
      const weekdays = new Set(
        filterGroups.flatMap((g) =>
          g.rules
            .filter((r) => r.target === 'weekday')
            .map((r) => r.weekday ?? 0)
        )
      )
      return grid.sessions.filter((s) => (
        s.date >= activeRange.start &&
        s.date <= activeRange.end &&
        (sessionRuleIds.has(s.id) || weekdays.has(getSessionWeekday(s.date)))
      ))
    }
    if (periodMode === 'week') {
      return grid.sessions.filter((s) => s.date >= weekRange.start && (weekPage === 0 || s.date <= weekRange.end))
    }
    return grid.sessions.filter((s) => s.date >= activeRange.start && s.date <= activeRange.end)
  }, [activeRange, filterGroups, grid, hasActiveFilter, periodMode, weekPage, weekRange])

  const displayStudents = useMemo(() => {
    return [...searchedStudents].sort((a, b) => a.name.localeCompare(b.name, 'ar', { sensitivity: 'base' }))
  }, [searchedStudents])
  const canSendWarnings = can(user, 'students.manage')

  const handleApplyFilter = async (groups: FilterGroup[]) => {
    const nextGroups = cloneFilterGroups(groups)
    setFilterGroups(nextGroups)
    setShowFilter(false)
    const ruleSessionIds = getSessionRuleIds(nextGroups)
    try {
      if (activeSavedFilter && activeSavedFilter.can_edit !== false) {
        const updated = await api.updateSavedFilter(activeSavedFilter.id, activeSavedFilter.name, JSON.stringify(nextGroups))
        const parsed = parseSavedFilter(updated)
        setActiveSavedFilter(parsed)
        setSavedFilters((prev) => prev.map((f) => (f.id === parsed.id ? parsed : f)))
        setNotice({ type: 'success', text: 'تم حفظ تعديلات التصفية' })
      }
      const data = await api.getAttendanceGrid(
        selectedSheikh || undefined,
        undefined,
        ruleSessionIds.length > 0 ? ruleSessionIds : undefined,
        activeRange.start,
        activeRange.end
      )
      setGrid(data)
    } catch {
      setNotice({ type: 'error', text: 'فشل حفظ أو تطبيق التصفية' })
    }
  }

  const clearFilter = () => {
    setFilterGroups([])
    setActiveSavedFilter(null)
    loadGrid(selectedSheikh, activeRange.start, activeRange.end)
  }

  const openExcelPreview = () => {
    const canViewFinance = can(user, 'finance.view')
    const templates = configuredExcelExportTemplates(user?.tahfiz?.excel_export_templates)
    const sessionColumns = displaySessions.map((session) => ({
      id: `session_${session.id}`,
      label: sessionDateLabelFromCollection(session, allSessions, formatDateWithWeekday),
      dateValue: session.date,
    }))
    const sourceSheet: SpreadsheetSheet = {
      name: 'سجل الحضور',
      columns: [
        { id: 'student', label: 'الطالب' },
        { id: 'sheikh', label: 'الشيخ' },
        ...(canViewFinance ? [{ id: 'subscription_amount', label: 'مبلغ الاشتراك' }] : []),
        ...sessionColumns,
      ],
      rows: displayStudents.map((student) => {
        const row: Record<string, string | number | null> = {
          student: student.name,
          sheikh: student.sheikh_name || 'بدون شيخ',
          ...(canViewFinance ? { subscription_amount: student.subscription_amount_minor == null ? null : student.subscription_amount_minor / 100 } : {}),
          memorization__from: progressBoundary(student.quran_progress_ranges?.new_memorization?.first, 'from'),
          memorization__to: progressBoundary(student.quran_progress_ranges?.new_memorization?.last, 'to'),
          revision__from: revisionBoundary(student, 'from'),
          revision__to: revisionBoundary(student, 'to'),
        }
        studentCustomFields.forEach(field => {
          const value = student.custom_field_values?.[String(field.id)] || ''
          row[`custom_field_${field.id}`] = field.field_type === 'checkbox' ? (value === 'true' ? 'نعم' : value === 'false' ? 'لا' : '') : value
        })
        displaySessions.forEach((session) => {
          row[`session_${session.id}`] = student.records[String(session.id)]
        })
        return row
      }),
    }
    const attendanceTemplate = canViewFinance ? templates.attendance : {
      ...templates.attendance,
      columns: templates.attendance.columns.filter(column => column.id !== 'subscription_amount'),
    }
    setExcelSheets([applyExcelTemplate(sourceSheet, attendanceTemplate)])
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-2xl font-bold text-deep-900">سجل الحضور</h1>
          <p className="text-sm text-deep-500 mt-1">متابعة حضور الطلاب حسب الحلقات والتصفيات المحفوظة</p>
        </div>
      </div>

      {notice && (
        <div className={`mb-4 px-4 py-3 rounded-xl text-sm text-center ${
          notice.type === 'success'
            ? 'bg-emerald-50/80 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
            : 'bg-red-50/80 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
        }`}>
          {notice.text}
        </div>
      )}

      {grid?.scope === 'assigned_students' && (
        <div role="status" className="mb-4 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm font-semibold text-blue-800 dark:border-cyan-800 dark:bg-cyan-900/25 dark:text-blue-200">
          يعرض هذا السجل الطلاب المسندين إليك فقط.
        </div>
      )}

      <div className="glass-card rounded-xl p-4 md:p-5 mb-6 space-y-4">
        {grid?.scope !== 'assigned_students' && <div>
          <label className="block text-sm font-semibold text-deep-800 mb-2">اختر الشيخ</label>
          <select
            value={selectedSheikh}
            onChange={(e) => setSelectedSheikh(e.target.value ? Number(e.target.value) : '')}
            className="surface-field w-full px-4 py-2.5 rounded-xl text-sm"
          >
            <option value="">كل الشيوخ</option>
            {sheikhs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>}

        <div className="flex gap-2 flex-wrap items-center">
          <button
            onClick={() => setShowFilter(!showFilter)}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-sm font-semibold transition ${
              hasActiveFilter
                ? 'bg-cyan-600 text-white shadow-md dark:bg-cyan-700'
                : 'water-btn-outline'
            }`}
          >
            {hasActiveFilter ? 'تصفية مفعلة' : 'تصفية'}
          </button>
          {hasActiveFilter && (
            <button
              onClick={clearFilter}
              className="flex-1 sm:flex-none px-3 py-2 rounded-xl text-sm font-medium border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50/70 dark:hover:bg-red-900/30 transition"
            >
              إلغاء التصفية
            </button>
          )}
          {hasActiveFilter && (
            <button
              onClick={() => {
                setSaveFilterName(activeSavedFilter?.name || '')
                setShowSaveModal(true)
              }}
              className="flex-1 sm:flex-none px-3 py-2 rounded-xl text-sm water-btn-outline"
            >
              {activeSavedFilter
                ? (activeSavedFilter.can_edit === false ? 'حفظ نسخة' : 'حفظ التعديلات')
                : 'حفظ التصفية'}
            </button>
          )}
          {savedFilters.map((f) => (
            <div key={f.id} className="flex items-center">
              <button
                onClick={() => handleLoadFilter(f)}
                className={`px-3 py-2 rounded-r-lg text-sm border border-water-300 transition ${
                  activeSavedFilter?.id === f.id
                    ? 'bg-cyan-100/70 dark:bg-cyan-900/40 text-blue-800 dark:text-blue-200'
                    : 'bg-white/80 dark:bg-slate-800/70 hover:bg-water-100/80 text-deep-700'
                }`}
              >
                {f.name}
              </button>
              {f.can_edit !== false && (
                <button
                  onClick={() => handleLoadFilter(f, true)}
                  className="px-2 py-2 text-sm border-y border-water-300 bg-white/70 dark:bg-slate-800/60 text-deep-600 hover:text-deep-900 hover:bg-water-100/80 transition"
                >
                  تعديل
                </button>
              )}
              {f.can_delete !== false && (
                <button
                  onClick={() => setFilterToDelete(f)}
                  aria-label={`حذف تصفية ${f.name}`}
                  className="px-2 py-2 rounded-l-lg text-sm border border-r-0 border-water-300 bg-white/70 dark:bg-slate-800/60 text-red-500 hover:text-red-700 hover:bg-red-50/70 dark:hover:bg-red-900/30 transition"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>

        {showSaveModal && (
          <div className="mobile-sheet-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm" onClick={() => setShowSaveModal(false)}>
            <div className="mobile-sheet glass-strong rounded-xl p-6 w-full max-w-xs mx-4" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-sm font-bold text-deep-800 mb-3">
                {activeSavedFilter
                  ? (activeSavedFilter.can_edit === false ? 'حفظ نسخة من التصفية' : 'حفظ تعديلات التصفية')
                  : 'حفظ التصفية'}
              </h3>
              <input
                autoFocus
                value={saveFilterName}
                onChange={(e) => setSaveFilterName(e.target.value)}
                placeholder="اسم التصفية"
                className="surface-field w-full px-4 py-2.5 rounded-xl text-sm mb-3"
                onKeyDown={(e) => { if (e.key === 'Enter') handleSaveFilter() }}
              />
              <div className="flex gap-3">
                <button onClick={() => setShowSaveModal(false)} className="flex-1 px-4 py-2 water-btn-outline rounded-xl text-sm">إلغاء</button>
                <button onClick={handleSaveFilter} disabled={!saveFilterName.trim()} className="flex-1 px-4 py-2 water-btn text-white rounded-xl text-sm font-medium disabled:opacity-50">حفظ</button>
              </div>
            </div>
          </div>
        )}

        {showFilter && allSessions.length > 0 && (
          <AttendanceFilter
            key={activeSavedFilter?.id ?? 'custom-filter'}
            sessions={allSessions}
            initialGroups={filterGroups}
            attendanceStatuses={user?.tahfiz?.attendance_statuses}
            onApply={handleApplyFilter}
            onCancel={() => setShowFilter(false)}
          />
        )}

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="بحث عن طالب..."
          className="surface-field w-full px-4 py-2.5 rounded-xl text-sm"
        />
      </div>

      {loading && (
        <div className="glass-card rounded-xl p-8 text-center text-deep-600/80">جاري التحميل...</div>
      )}

      {grid && !loading && (
        <div className="glass-card rounded-xl px-3 py-3 md:px-5 mb-4">
          <div className="flex gap-2 mb-4">
            <button
              type="button"
              onClick={() => setPeriodMode('week')}
              className={`flex-1 rounded-xl px-4 py-2 text-sm font-semibold ${periodMode === 'week' ? 'water-btn text-white' : 'water-btn-outline'}`}
            >
              عرض أسبوعي
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('month')}
              className={`flex-1 rounded-xl px-4 py-2 text-sm font-semibold ${periodMode === 'month' ? 'water-btn text-white' : 'water-btn-outline'}`}
            >
              عرض شهري
            </button>
          </div>
          {periodMode === 'week' ? (
          <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setWeekPage((page) => page + 1)}
            className="water-btn-outline rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap"
          >
            أسبوع أقدم
          </button>
          <div className="text-center min-w-0">
            <div className="text-sm font-semibold text-deep-800">{weekPage === 0 ? 'الأسبوع الحالي' : `قبل ${weekPage} ${weekPage === 1 ? 'أسبوع' : 'أسابيع'}`}</div>
            <div className="text-xs text-deep-500 mt-0.5 truncate">{weekLabel}</div>
          </div>
          <button
            type="button"
            onClick={() => setWeekPage((page) => Math.max(0, page - 1))}
            disabled={weekPage === 0}
            className="water-btn-outline rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            أسبوع أحدث
          </button>
          </div>
          ) : (
            <MonthSwitcher monthStartDay={monthStartDay} value={selectedMonth} onChange={setSelectedMonth} label={formatMonthPeriod(selectedMonth, monthStartDay)} />
          )}
        </div>
      )}

      {grid && displaySessions.length === 0 && (
        <div className="glass-card rounded-xl p-8 text-center text-deep-600/80">
          لا توجد حلقات في هذه الفترة
        </div>
      )}

      {grid && displaySessions.length > 0 && (
        <div className="glass-card rounded-xl p-3 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-bold text-deep-800">الحضور — {periodLabel}</h2>
              <p className="text-xs text-deep-500 mt-1">سيشمل التصدير النتائج المعروضة بعد التصفية والبحث.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isDesktop === false && (<button type="button" onClick={() => setShowStudentNames(true)} disabled={loading || displayStudents.length === 0} className="water-btn-outline shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50">نسخ أسماء الطلاب</button>)}
              <button type="button" onClick={openExcelPreview} className="water-btn text-white rounded-xl px-4 py-2 text-sm font-semibold">
                معاينة وتصدير Excel
              </button>
            </div>
          </div>
          {isDesktop === false && <div className="space-y-3">
            {displayStudents.map((student) => (
              <div key={student.id} className="rounded-xl border border-water-200/80 bg-white/85 dark:bg-slate-800/70 overflow-hidden">
                <div className="px-4 py-3 border-b border-water-200/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <StudentAvatar name={student.name} profilePic={student.profile_pic} className="w-9 h-9" onZoomPic={setPreviewPic} />
                    <div className="min-w-0">
                      <button type="button" onClick={() => router.push(`/students/${student.id}`)} className="block max-w-full truncate text-right font-semibold text-deep-800 hover:text-blue-700 hover:underline">{student.name}</button>
                      <p className="text-xs text-deep-500 truncate">{student.sheikh_name || 'بدون شيخ'}</p>
                    </div>
                  </div>
                  {canSendWarnings && (
                    <button
                      onClick={() => {
                        setNotice(null)
                        setWarningStudent(student)
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-xl text-xs border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 hover:bg-red-50/70 dark:hover:bg-red-900/30 transition"
                    >
                      إضافة إنذار
                    </button>
                  )}
                </div>
                <div className="divide-y divide-water-200/20">
                  {displaySessions.filter((s) => student.records[String(s.id)] != null).map((s) => {
                    const status = student.records[String(s.id)]!
                    return (
                      <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <span className="text-xs text-deep-600 truncate">{sessionDateLabelFromCollection(s, allSessions, formatDateWithWeekday)}</span>
                        <span className={`shrink-0 inline-block rounded-xl border px-2 py-1 text-xs font-medium ${statusColorClass(status)}`}>
                          {status}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>}

          {isDesktop === true && <ScrollableTable>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-water-200/30">
                <th className="data-table-header text-right py-3 px-3 text-deep-800 sticky right-0 z-10 min-w-[240px]">
                  <div className="flex items-center justify-between gap-3"><span>الطالب</span><button type="button" onClick={() => setShowStudentNames(true)} disabled={loading || displayStudents.length === 0} className="water-btn-outline shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50">نسخ أسماء الطلاب</button></div>
                </th>
                {displaySessions.map((s) => (
                  <th key={s.id} className="data-table-header text-center py-3 px-2 text-deep-700 text-xs whitespace-nowrap min-w-[96px]">{sessionDateLabelFromCollection(s, allSessions, formatDateWithWeekday)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayStudents.map((student) => (
                <tr key={student.id} className="border-b border-water-200/40 hover:bg-water-50/80 dark:hover:bg-slate-800/70">
                  <td className="data-table-sticky py-2.5 px-3 text-deep-900 font-semibold sticky right-0 z-10">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar name={student.name} profilePic={student.profile_pic} onZoomPic={setPreviewPic} />
                        <span className="min-w-0">
                          <button type="button" onClick={() => router.push(`/students/${student.id}`)} className="block max-w-full truncate text-right hover:text-blue-700 hover:underline">{student.name}</button>
                          <span className="block text-xs font-normal text-deep-500 truncate">{student.sheikh_name || 'بدون شيخ'}</span>
                        </span>
                      </div>
                      {canSendWarnings && (
                        <button
                          onClick={() => {
                            setNotice(null)
                            setWarningStudent(student)
                          }}
                          className="shrink-0 px-3 py-1.5 rounded-xl text-xs border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 hover:bg-red-50/70 dark:hover:bg-red-900/30 transition"
                        >
                          إضافة إنذار
                        </button>
                      )}
                    </div>
                  </td>
                  {displaySessions.map((s) => {
                    const status = student.records[String(s.id)]
                    return (
                      <td key={s.id} className="text-center py-2 px-2">
                        {status == null ? (
                          <span className="text-deep-300" aria-label="لم يكن الطالب مسجلاً في هذه الحلقة">—</span>
                        ) : (
                          <span className={`inline-block rounded-xl border px-2 py-1 text-xs font-medium ${statusColorClass(status)}`}>
                            {status}
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          </ScrollableTable>}
          <div className="mt-3 text-center text-sm text-deep-500">
            عدد الطلاب: {displayStudents.length} من {grid.students.length}
          </div>
        </div>
      )}

      {showStudentNames && <StudentNamesTextModal names={displayStudents.map(student => student.name)} onClose={() => setShowStudentNames(false)} />}

      {warningStudent && (
        <WarningModal
          student={warningStudent}
          sessions={displaySessions}
          statusColors={user?.tahfiz?.attendance_status_colors || {}}
          onClose={() => setWarningStudent(null)}
          onSent={() => {
            setWarningStudent(null)
            setNotice({ type: 'success', text: 'تم إرسال الإنذار وحفظه بنجاح' })
          }}
          onError={(message) => setNotice({ type: 'error', text: message })}
        />
      )}

      {previewPic && <ImagePreviewModal src={previewPic} onClose={() => setPreviewPic(null)} />}
      {excelSheets && (
        <ExcelPreviewModal
          sheets={excelSheets}
          filename={`zamzam-attendance-${periodMode === 'month' ? financialMonthValue(selectedMonth, monthStartDay) : weekRange.start}.xlsx`}
          onClose={() => setExcelSheets(null)}
        />
      )}
      <ConfirmDialog
        open={Boolean(filterToDelete)}
        title="حذف التصفية"
        message={`هل تريد حذف تصفية "${filterToDelete?.name || ''}"؟ لا يمكن التراجع عن هذا الإجراء.`}
        confirmLabel="حذف"
        busy={deletingFilter}
        onClose={() => {
          if (!deletingFilter) setFilterToDelete(null)
        }}
        onConfirm={() => {
          if (filterToDelete) void handleDeleteSavedFilter(filterToDelete.id)
        }}
      />
    </div>
  )
}

function ImagePreviewModal({ src, onClose }: { src: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <img src={src} alt="صورة الطالب" className="max-w-[90vw] max-h-[90vh] rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()} />
    </div>
  )
}

function WarningModal({
  student,
  sessions,
  statusColors,
  onClose,
  onSent,
  onError,
}: {
  student: AttendanceGridStudent
  sessions: AttendanceGridSession[]
  statusColors: Record<string, string>
  onClose: () => void
  onSent: () => void
  onError: (message: string) => void
}) {
  const defaultSelected = useMemo(
    () => sessions.filter((s) => student.records[String(s.id)] === 'غياب').map((s) => s.id),
    [sessions, student]
  )
  const [selectedIds, setSelectedIds] = useState<number[]>(defaultSelected)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [previewNumbers, setPreviewNumbers] = useState({
    next: student.next_warning_number ?? null,
    remaining: student.remaining_warnings ?? null,
  })

  useEffect(() => {
    api.getStudentWarningPreview(student.id)
      .then((data: { next_warning_number: number; remaining_warnings: number }) => {
        setPreviewNumbers({ next: data.next_warning_number, remaining: data.remaining_warnings })
      })
      .catch(() => setError('تعذر تحميل أرقام الإنذار'))
  }, [student.id])

  const selectedLabels = sessions
    .filter((s) => selectedIds.includes(s.id))
    .map((s) => sessionDateLabelFromCollection(s, sessions, formatDateWithWeekday))

  const previewMessage = `انذار رقم ${previewNumbers.next ?? '...'} الى الطالب "${student.name}"
 بسبب غيابه بدون اعتذار عن حلقات:
${selectedLabels.map((label) => `* ${label}`).join('\n') || '* ...'}

عدد الانذارات المتبقية قبل الاستبعاد: ${previewNumbers.remaining ?? '...'}`

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewMessage)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('تعذر نسخ نص الإنذار')
    }
  }

  const toggleSession = (sessionId: number) => {
    setSelectedIds((prev) =>
      prev.includes(sessionId) ? prev.filter((id) => id !== sessionId) : [...prev, sessionId]
    )
  }

  const handleSend = async () => {
    if (selectedLabels.length === 0) {
      setError('اختر حلقة واحدة على الأقل')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.sendStudentWarning(student.id, selectedLabels)
      onSent()
    } catch (err: any) {
      const message = err.message || 'فشل إرسال الإنذار'
      setError(message)
      onError(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mobile-sheet-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm" onClick={onClose}>
      <div className="mobile-sheet glass-strong rounded-2xl p-5 sm:p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h3 className="text-lg font-bold text-deep-800">إضافة إنذار</h3>
            <p className="text-sm text-deep-500 mt-1">{student.name}</p>
          </div>
          <button onClick={onClose} className="text-deep-400 hover:text-deep-700 transition">✕</button>
        </div>

        {error && (
          <div className="mb-4 px-4 py-2 rounded-xl text-sm bg-red-50/80 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <p className="text-sm font-medium text-deep-700">اختر الحلقات المعروضة حسب التصفية التي غاب عنها الطالب بدون اعتذار</p>
          {sessions.length === 0 ? (
            <div className="rounded-xl border border-water-200/50 bg-white/40 dark:bg-slate-800/40 p-4 text-sm text-deep-500 text-center">
              لا توجد حلقات مطابقة للتصفية
            </div>
          ) : (
            <div className="grid gap-2">
              {sessions.filter((session) => student.records[String(session.id)] != null).map((session) => {
                const status = student.records[String(session.id)]!
                const checked = selectedIds.includes(session.id)
                return (
                  <label
                    key={session.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 cursor-pointer transition ${
                      checked
                        ? 'border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-900/20'
                        : 'border-water-200/60 bg-white/40 dark:bg-slate-800/40 hover:bg-water-100/30'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSession(session.id)}
                        className="rounded"
                      />
                      <span className="text-sm text-deep-800">{sessionDateLabelFromCollection(session, sessions, formatDateWithWeekday)}</span>
                    </span>
                    <span className={`rounded-xl border px-2 py-1 text-xs font-medium ${attendanceStatusColorClass(statusColors[status])}`}>
                      {status}
                    </span>
                  </label>
                )
              })}
            </div>
          )}

          <div className="relative rounded-xl bg-white/40 dark:bg-slate-800/40 border border-water-200/60 p-4 pl-12 text-sm text-deep-700 whitespace-pre-wrap">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="نسخ نص الإنذار"
              title="نسخ نص الإنذار"
              className="absolute top-3 left-3 rounded-xl p-1.5 text-deep-500 hover:bg-water-100/60 hover:text-deep-800 transition"
            >
              {copied ? (
                <span className="text-xs text-green-600">تم</span>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-5 h-5">
                  <rect x="9" y="9" width="11" height="11" rx="2" />
                  <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
                </svg>
              )}
            </button>
            {previewMessage}
          </div>
        </div>

        <div className="flex gap-3 pt-5">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 water-btn-outline rounded-xl text-sm">إلغاء</button>
          <button
            type="button"
            onClick={handleSend}
            disabled={loading || selectedLabels.length === 0}
            className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 transition"
          >
            {loading ? 'جاري الإرسال...' : 'إرسال الإنذار'}
          </button>
        </div>
      </div>
    </div>
  )
}
