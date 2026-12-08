'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/api'
import { formatDateWithWeekday, mediaUrl } from '@/lib/format'
import { useCurrentUser } from '@/lib/current-user'
import { can } from '@/lib/permissions'
import { confirmAction, toast } from '@/lib/ui-feedback'
import Icon from '@/components/Icon'
import type { AttendanceThresholdAlert, ProgressCategory, QuranProgressInput, Session, SessionAttendance, SheikhGroup } from '@/lib/types'
import { QUALITY_OPTIONS, type QualityOption } from '@/lib/quran'
import InlineQuranProgress, { isSurahAyahRangeComplete, type ProgressDraftMap, progressDraftKey, progressEntryToInput } from '@/components/InlineQuranProgress'
import AttendanceStatusControl, { attendanceStatusColorClass } from '@/components/AttendanceStatusControl'
import { configuredAbsentStatus, configuredAttendanceStatuses, configuredPresentStatus, countStudentsExceptAbsent, DEFAULT_ATTENDANCE_STATUSES } from '@/lib/attendance'
import { sessionDescriptor } from '@/lib/session-label'
import SessionMembershipModal from '@/components/SessionMembershipModal'
import { studentStatusClass } from '@/lib/student-status'

function isProgressDraftComplete(draft?: QuranProgressInput) {
  return isSurahAyahRangeComplete(draft)
}

function progressRangeChanged(before: QuranProgressInput, after: QuranProgressInput) {
  return before.range_type !== after.range_type
    || (before.direction || 'forward') !== (after.direction || 'forward')
    || before.from_surah !== after.from_surah
    || before.from_ayah !== after.from_ayah
    || before.to_surah !== after.to_surah
    || before.to_ayah !== after.to_ayah
    || before.from_page !== after.from_page
    || before.to_page !== after.to_page
}

function StudentRow({
  student,
  circleSheikhs,
  onStatusChange,
  onNotesChange,
  onSheikhChange,
  onZoomPic,
  onViewStudent,
  saving,
  disabled,
  progressEnabled,
  progressDrafts,
  previousProgressDrafts,
  suggestedProgressDrafts,
  progressCategories,
  qualityOptions,
  savedProgressKeys,
  dirtyProgressKeys,
  progressSaving,
  onProgressChange,
  onProgressSaveNext,
  attendanceStatuses,
  attendanceStatusColors,
  sheikhSelectionEnabled,
  presentStatus,
}: {
  student: { id: number; name: string; status: string; student_status?: string; notes?: string; sheikh_id: number | null; profile_pic?: string | null; quran_progress_enabled?: boolean }
  circleSheikhs: { id: number; name: string }[]
  onStatusChange: (status: string) => void
  onNotesChange: (notes: string) => void
  onSheikhChange: (sheikhId: number) => void
  onZoomPic: (url: string) => void
  onViewStudent: () => void
  saving: boolean
  disabled: boolean
  progressEnabled: boolean
  progressDrafts: ProgressDraftMap
  previousProgressDrafts: ProgressDraftMap
  suggestedProgressDrafts: ProgressDraftMap
  progressCategories: ProgressCategory[]
  qualityOptions: QualityOption[]
  savedProgressKeys: Set<string>
  dirtyProgressKeys: Set<string>
  progressSaving: boolean
  onProgressChange: (draft: QuranProgressInput) => void
  onProgressSaveNext: () => void
  attendanceStatuses: string[]
  attendanceStatusColors: Record<string, string>
  sheikhSelectionEnabled: boolean
  presentStatus: string
}) {
  const [notes, setNotes] = useState(student.notes || '')

  const handleNotesChange = (value: string) => {
    setNotes(value)
    onNotesChange(value)
  }

  useEffect(() => {
    setNotes(student.notes || '')
  }, [student.notes])

  return (
    <div id={`student-row-${student.id}`} className={`py-3 px-3 md:grid ${sheikhSelectionEnabled ? 'md:grid-cols-[36px_1fr_minmax(144px,170px)_minmax(145px,180px)_1fr]' : 'md:grid-cols-[36px_1fr_minmax(144px,170px)_1fr]'} md:gap-2 md:items-center md:py-2.5 md:px-4 hover:bg-water-100/30 rounded-xl transition`}>
      <div className="flex items-center gap-3 md:contents">
        {student.profile_pic ? (
          <button type="button" onClick={() => onZoomPic(mediaUrl(student.profile_pic)!)} aria-label={`تكبير صورة ${student.name}`} className="shrink-0 rounded-full">
            <img
              src={mediaUrl(student.profile_pic)!}
              alt=""
              className="w-10 h-10 md:w-8 md:h-8 rounded-full object-cover border border-water-300 hover:opacity-80 transition"
            />
          </button>
        ) : (
          <div className="w-10 h-10 md:w-8 md:h-8 rounded-full bg-water-200/50 flex items-center justify-center text-deep-400 text-sm md:text-xs border border-water-300 shrink-0">
            {student.name.charAt(0)}
          </div>
        )}
        <div className="min-w-0 flex-1 md:contents">
          <button type="button" onClick={onViewStudent} className="flex min-w-0 max-w-full items-center gap-2 text-right font-medium text-deep-800 hover:text-blue-700 hover:underline md:block">
            <span className="truncate">{student.name}</span>
            {student.student_status === 'غير مقيد' && (
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${studentStatusClass('غير مقيد')}`}>
                غير مقيد
              </span>
            )}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 mt-3 md:contents">
        <label className="block md:contents">
          <span className="block md:hidden text-xs text-deep-500 mb-1">الحالة</span>
          <AttendanceStatusControl
            value={student.status}
            statuses={attendanceStatuses}
            disabled={disabled}
            saving={saving}
            colorKey={attendanceStatusColors[student.status]}
            onChange={onStatusChange}
          />
        </label>
        {sheikhSelectionEnabled && <label className="block md:contents">
          <span className="block md:hidden text-xs text-deep-500 mb-1">الشيخ</span>
      <select
        value={student.sheikh_id ?? ''}
        onChange={(e) => onSheikhChange(Number(e.target.value))}
        disabled={disabled}
            className="w-full px-2 py-2 md:py-1.5 text-sm md:text-xs bg-white/50 dark:bg-slate-800/50 backdrop-blur-sm border border-water-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-water-400"
      >
        {circleSheikhs.map((sh) => (
          <option key={sh.id} value={sh.id}>{sh.name}</option>
        ))}
      </select>
        </label>}
        <label className="block md:contents">
          <span className="block md:hidden text-xs text-deep-500 mb-1">ملاحظات</span>
      <input
        value={notes}
        onChange={(e) => handleNotesChange(e.target.value)}
        disabled={disabled}
        placeholder="ملاحظات..."
            className="w-full px-3 py-2 md:py-1.5 text-sm md:text-xs bg-white/50 dark:bg-slate-800/50 backdrop-blur-sm border border-water-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-water-400"
      />
        </label>
      </div>
      {progressEnabled && student.quran_progress_enabled && student.status === presentStatus && (
        <InlineQuranProgress
          student={student}
          drafts={progressDrafts}
          previousDrafts={previousProgressDrafts}
          suggestedDrafts={suggestedProgressDrafts}
          categories={progressCategories}
          qualityOptions={qualityOptions}
          savedKeys={savedProgressKeys}
          dirtyKeys={dirtyProgressKeys}
          disabled={disabled}
          saving={progressSaving}
          onChange={onProgressChange}
          onSaveNext={onProgressSaveNext}
        />
      )}
    </div>
  )
}

const SESSION_STUDENT_STATUS_ORDER = ['مقيد', 'مستبعد', 'منقطع', 'ضيف', 'غير مقيد'] as const

function SheikhAccordion({
  group,
  circleSheikhs,
  onUpdateStatus,
  onUpdateNotes,
  onUpdateSheikh,
  onZoomPic,
  onViewStudent,
  savingIds,
  expanded,
  searching,
  onToggle,
  disabled,
  progressEnabled,
  progressDrafts,
  previousProgressDrafts,
  suggestedProgressDrafts,
  progressCategories,
  qualityOptions,
  savedProgressKeys,
  dirtyProgressKeys,
  progressSaving,
  onProgressChange,
  onProgressSaveNext,
  attendanceStatuses,
  attendanceStatusColors,
  sheikhSelectionEnabled,
  presentStatus,
  absentStatus,
}: {
  group: SheikhGroup
  circleSheikhs: { id: number; name: string }[]
  onUpdateStatus: (studentId: number, newStatus: string) => void
  onUpdateNotes: (studentId: number, notes: string) => void
  onUpdateSheikh: (studentId: number, sheikhId: number) => void
  onZoomPic: (url: string) => void
  onViewStudent: (studentId: number) => void
  savingIds: Set<number>
  expanded: boolean
  searching: boolean
  onToggle: () => void
  disabled: boolean
  progressEnabled: boolean
  progressDrafts: ProgressDraftMap
  previousProgressDrafts: ProgressDraftMap
  suggestedProgressDrafts: ProgressDraftMap
  progressCategories: ProgressCategory[]
  qualityOptions: QualityOption[]
  savedProgressKeys: Set<string>
  dirtyProgressKeys: Set<string>
  progressSaving: boolean
  onProgressChange: (draft: QuranProgressInput) => void
  onProgressSaveNext: (studentId: number) => void
  attendanceStatuses: string[]
  attendanceStatusColors: Record<string, string>
  sheikhSelectionEnabled: boolean
  presentStatus: string
  absentStatus: string
}) {
  const [openStatusTab, setOpenStatusTab] = useState('all')
  const studentsByStatus = useMemo(() => SESSION_STUDENT_STATUS_ORDER.reduce((acc, status) => {
    acc[status] = group.students.filter(student => (student.student_status ?? 'مقيد') === status)
    return acc
  }, {} as Record<string, typeof group.students>), [group.students])
  const tabStudents = searching || openStatusTab === 'all' ? group.students : studentsByStatus[openStatusTab] ?? []

  return (
    <div className="attendance-sheikh-card glass-card relative z-0 overflow-visible rounded-2xl">
      <button
        type="button"
        onClick={onToggle}
        disabled={searching}
        aria-expanded={expanded}
        className={`flex w-full items-center justify-between gap-3 rounded-t-2xl bg-water-100/30 px-5 py-4 transition hover:bg-water-200/30 ${expanded ? '' : 'rounded-b-2xl'}`}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Icon name="chevron-down" className={`h-4 w-4 shrink-0 text-deep-400 transition-transform ${expanded ? '' : 'rotate-90'}`} />
          <span className="truncate text-lg font-bold text-deep-800">{group.sheikh.name}</span>
          <span className="rounded-full bg-water-200/50 px-2 py-0.5 text-xs text-deep-600">{group.students.length} طالب</span>
        </span>
        <span className="shrink-0 text-sm text-deep-500" aria-label={`${countStudentsExceptAbsent(group.students, absentStatus)} من ${group.students.length} غير غائبين`}>
          {countStudentsExceptAbsent(group.students, absentStatus)}/{group.students.length}
        </span>
      </button>

      {expanded && (
        <div className="divide-y divide-water-200/30">
          {!searching && <div className="flex flex-wrap border-b border-water-200/30 px-2" role="tablist" aria-label={`حالات طلاب ${group.sheikh.name}`}>
            {(['all', ...SESSION_STUDENT_STATUS_ORDER] as const).map(status => {
              const count = status === 'all' ? group.students.length : studentsByStatus[status].length
              return <button key={status} type="button" role="tab" aria-selected={openStatusTab === status}
                onClick={() => setOpenStatusTab(openStatusTab === status ? '' : status)}
                className={`px-3 py-2 text-xs font-medium transition border-b-2 -mb-px ${openStatusTab === status ? 'border-cyan-500 text-blue-700 dark:text-blue-400' : 'border-transparent text-deep-500 hover:text-deep-700'}`}>
                {status === 'all' ? 'الكل' : status} ({count})
              </button>
            })}
          </div>}
          {(searching || openStatusTab) && (tabStudents.length > 0 ? <>
          <div className={`hidden md:grid ${sheikhSelectionEnabled ? 'grid-cols-[36px_1fr_minmax(144px,170px)_minmax(145px,180px)_1fr]' : 'grid-cols-[36px_1fr_minmax(144px,170px)_1fr]'} gap-2 items-center py-2 px-4 text-xs font-medium text-deep-500 bg-water-100/20`}>
            <span></span>
            <span>الطالب</span>
            <span className="text-center">الحالة</span>
            {sheikhSelectionEnabled && <span className="text-center">الشيخ</span>}
            <span>ملاحظات</span>
          </div>
          {tabStudents.map((student) => (
            <StudentRow
              key={student.id}
              student={student}
              circleSheikhs={circleSheikhs}
              onStatusChange={(status) => onUpdateStatus(student.id, status)}
              onNotesChange={(notes) => onUpdateNotes(student.id, notes)}
              onSheikhChange={(sheikhId) => onUpdateSheikh(student.id, sheikhId)}
              onZoomPic={onZoomPic}
              onViewStudent={() => onViewStudent(student.id)}
              saving={savingIds.has(student.id)}
              disabled={disabled}
              progressEnabled={progressEnabled}
              progressDrafts={progressDrafts}
              previousProgressDrafts={previousProgressDrafts}
              suggestedProgressDrafts={suggestedProgressDrafts}
              progressCategories={progressCategories}
              qualityOptions={qualityOptions}
              savedProgressKeys={savedProgressKeys}
              dirtyProgressKeys={dirtyProgressKeys}
              progressSaving={progressSaving}
              onProgressChange={onProgressChange}
              onProgressSaveNext={() => onProgressSaveNext(student.id)}
              attendanceStatuses={attendanceStatuses}
              attendanceStatusColors={attendanceStatusColors}
              sheikhSelectionEnabled={sheikhSelectionEnabled}
              presentStatus={presentStatus}
            />
          ))}
          </> : <p className="px-5 py-4 text-center text-sm text-deep-400">لا يوجد طلاب</p>)}
        </div>
      )}
    </div>
  )
}

function ImagePreviewModal({ src, onClose }: { src: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="صورة الطالب" onClick={onClose}>
      <button type="button" onClick={onClose} autoFocus aria-label="إغلاق" className="absolute left-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-slate-800 shadow"><Icon name="close" /></button>
      <img src={src} alt="صورة الطالب" className="max-w-[90vw] max-h-[90vh] rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()} />
    </div>
  )
}

export default function SessionAttendancePage() {
  const params = useParams()
  const router = useRouter()
  const contextUser = useCurrentUser()
  const contextUserRef = useRef(contextUser)
  contextUserRef.current = contextUser
  const [reloadKey, setReloadKey] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [data, setData] = useState<SessionAttendance | null>(null)
  const [allSessions, setAllSessions] = useState<Session[]>([])
  const [savingIds, setSavingIds] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [editingDate, setEditingDate] = useState(false)
  const [editDateVal, setEditDateVal] = useState('')
  const [editNameVal, setEditNameVal] = useState('')
  const pendingUpdates = useRef<Map<number, { status?: string; notes?: string; sheikh_id?: number }>>(new Map())
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flushInFlight = useRef(false)
  const dataRef = useRef<SessionAttendance | null>(null)
  const [expandedSheikhs, setExpandedSheikhs] = useState<Set<number>>(new Set())
  const [previewPic, setPreviewPic] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')
  const [saveState, setSaveState] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState('')
  const [progressEnabled, setProgressEnabled] = useState(false)
  const [tahfizProgressEnabled, setTahfizProgressEnabled] = useState(false)
  const [progressToggleSaving, setProgressToggleSaving] = useState(false)
  const [attendanceStatuses, setAttendanceStatuses] = useState<string[]>(DEFAULT_ATTENDANCE_STATUSES)
  const [attendanceStatusColors, setAttendanceStatusColors] = useState<Record<string, string>>({
    'حاضر': 'green', 'غياب': 'slate', 'غياب بعذر': 'amber', 'لا ينطبق': 'sky',
  })
  const [presentStatus, setPresentStatus] = useState('حاضر')
  const [absentStatus, setAbsentStatus] = useState('غياب')
  const [sheikhSelectionEnabled, setSheikhSelectionEnabled] = useState(true)
  const [studentScopeRestricted, setStudentScopeRestricted] = useState(false)
  const [progressDrafts, setProgressDrafts] = useState<ProgressDraftMap>({})
  const [persistedProgressDrafts, setPersistedProgressDrafts] = useState<ProgressDraftMap>({})
  const [previousProgressDrafts, setPreviousProgressDrafts] = useState<ProgressDraftMap>({})
  const [suggestedProgressDrafts, setSuggestedProgressDrafts] = useState<ProgressDraftMap>({})
  const [progressCategories, setProgressCategories] = useState<ProgressCategory[]>(['new_memorization', 'recent_revision'])
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>(QUALITY_OPTIONS.map(option => ({ ...option })))
  const [savedProgressKeys, setSavedProgressKeys] = useState<Set<string>>(new Set())
  const [dirtyProgressKeys, setDirtyProgressKeys] = useState<Set<string>>(new Set())
  const [progressSaving, setProgressSaving] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [studentSearch, setStudentSearch] = useState('')
  const [showMembership, setShowMembership] = useState(false)
  const navigateAfterSaveRef = useRef<(href: string) => Promise<void>>(async () => {})

  const showThresholdAlerts = useCallback((alerts: AttendanceThresholdAlert[]) => {
    alerts.forEach(alert => {
      toast(`تجاوز حد «${alert.status}» المتتالي: ${alert.streak} مرات (الحد ${alert.limit}).`, {
        title: alert.student_name,
        tone: 'warning',
        duration: 10000,
        actionLabel: 'فتح ملف الطالب',
        onAction: () => void navigateAfterSaveRef.current(`/students/${alert.student_id}`),
      })
    })
  }, [])

  useEffect(() => {
    dataRef.current = data
  }, [data])

  const toggleSheikh = useCallback((id: number) => {
    setExpandedSheikhs((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const allExpanded = data ? data.sheikh_groups.length > 0 && expandedSheikhs.size === data.sheikh_groups.length : false

  useEffect(() => {
    let cancelled = false
    // Reloads after an in-page change keep the current view instead of a placeholder.
    if (dataRef.current?.session_id !== Number(params.id)) setLoading(true)
    setLoadError('')
    Promise.all([
      api.getSessionAttendance(Number(params.id)),
      api.getAllSessions(),
      contextUserRef.current ? Promise.resolve(contextUserRef.current) : api.getMe(),
      api.getSessionProgress(Number(params.id)),
    ]).then(([sessionData, sessions, currentUser, progress]) => {
      if (cancelled) return
      setData(sessionData)
      dataRef.current = sessionData
      setAllSessions(sessions)
      const enabled = Boolean(progress.enabled)
      setProgressCategories(progress.categories?.length ? progress.categories : ['new_memorization', 'recent_revision'])
      setQualityOptions(currentUser.tahfiz?.progress_quality_options?.length === 5
        ? currentUser.tahfiz.progress_quality_options
        : QUALITY_OPTIONS.map(option => ({ ...option })))
      setTahfizProgressEnabled(Boolean(currentUser.tahfiz?.progress_tracking_enabled))
      setProgressEnabled(enabled)
      setAttendanceStatuses(configuredAttendanceStatuses(currentUser.tahfiz?.attendance_statuses))
      const effectivePresentStatus = configuredPresentStatus(currentUser.tahfiz?.present_status, currentUser.tahfiz?.attendance_statuses)
      setPresentStatus(effectivePresentStatus)
      setAbsentStatus(configuredAbsentStatus(currentUser.tahfiz?.absent_status, currentUser.tahfiz?.attendance_statuses))
      setAttendanceStatusColors(currentUser.tahfiz?.attendance_status_colors || {
        'حاضر': 'green', 'غياب': 'slate', 'غياب بعذر': 'amber', 'لا ينطبق': 'sky',
      })
      // Mirrors TenantContext.restricts_attendance_students on the API.
      const restrictedSheikh = Boolean(currentUser.tahfiz?.restrict_sheikh_student_access)
        && !can(currentUser, 'students.view') && !can(currentUser, 'halaqat.manage')
        && (currentUser.sheikh_id != null || can(currentUser, 'halaqat.record'))
        && !currentUser.attendance_all_students_access
      setStudentScopeRestricted(restrictedSheikh)
      setSheikhSelectionEnabled(!restrictedSheikh && (currentUser.tahfiz?.attendance_sheikh_selection_enabled ?? true))
      const drafts: ProgressDraftMap = Object.fromEntries((enabled ? progress.entries : []).map((entry) => [progressDraftKey(entry.student_id, entry.category), progressEntryToInput(entry)]))
      const previousDrafts: ProgressDraftMap = Object.fromEntries((progress.previous_entries || []).map((entry) => [progressDraftKey(entry.student_id, entry.category), progressEntryToInput(entry)]))
      const suggestedDrafts: ProgressDraftMap = Object.fromEntries((progress.suggested_entries || []).map((entry) => [progressDraftKey(entry.student_id, entry.category), entry]))
      setProgressDrafts(drafts)
      const persistedDrafts: ProgressDraftMap = Object.fromEntries((enabled ? progress.entries : []).map((entry) => [progressDraftKey(entry.student_id, entry.category), progressEntryToInput(entry)]))
      setPersistedProgressDrafts(persistedDrafts)
      setPreviousProgressDrafts(previousDrafts)
      setSuggestedProgressDrafts(suggestedDrafts)
      setSavedProgressKeys(new Set(Object.keys(persistedDrafts)))
      setDirtyProgressKeys(new Set())
    }).catch((err: any) => {
      if (!cancelled) setLoadError(err.message || 'تعذر تحميل الحلقة')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [params.id, reloadKey])

  const circleSessions = useMemo(() => {
    if (!data) return []
    return allSessions
      .filter((s) => s.circle_id === data.circle_id)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.daily_sequence || 1) - (b.daily_sequence || 1) || a.id - b.id)
  }, [allSessions, data])

  const currentIndex = useMemo(() => {
    return circleSessions.findIndex((s) => s.id === Number(params.id))
  }, [circleSessions, params.id])

  const prevSession = currentIndex > 0 ? circleSessions[currentIndex - 1] : null
  const nextSession = currentIndex < circleSessions.length - 1 ? circleSessions[currentIndex + 1] : null

  const flushUpdates = useCallback(async (): Promise<boolean> => {
    if (flushInFlight.current) return false
    const sessionData = dataRef.current
    const updates = new Map(pendingUpdates.current)
    if (!sessionData || updates.size === 0) return true

    flushInFlight.current = true
    pendingUpdates.current = new Map()
    const ids = new Set(updates.keys())
    setSavingIds((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => next.add(id))
      return next
    })
    setSaveState('saving')
    setSaveError('')
    let succeeded = false

    try {
      const payload = Array.from(updates.entries()).map(([studentId, update]) => {
        const student = sessionData.sheikh_groups.flatMap((group) => group.students).find((item) => item.id === studentId)
        return {
          student_id: studentId,
          status: update.status ?? student?.status ?? 'غياب',
          notes: update.notes !== undefined ? update.notes : (student?.notes || null),
          sheikh_id: update.sheikh_id !== undefined ? update.sheikh_id : student?.sheikh_id,
        }
      })
      const result = await api.batchAttendance(sessionData.session_id, payload, sessionData.version)
      showThresholdAlerts(result.threshold_alerts || [])
      setData((current) => current ? { ...current, version: result.version } : current)
      if (dataRef.current) dataRef.current = { ...dataRef.current, version: result.version }
      setSaveState('saved')
      succeeded = true
      return true
    } catch (err: any) {
      updates.forEach((update, studentId) => {
        const newer = pendingUpdates.current.get(studentId) || {}
        pendingUpdates.current.set(studentId, { ...update, ...newer })
      })
      setSaveError(err.message || 'تعذر حفظ التغييرات')
      setSaveState('error')
      return false
    } finally {
      flushInFlight.current = false
      setSavingIds((prev) => {
        const next = new Set(prev)
        ids.forEach((id) => next.delete(id))
        return next
      })
      if (succeeded && pendingUpdates.current.size > 0) {
        if (flushTimer.current) clearTimeout(flushTimer.current)
        flushTimer.current = setTimeout(() => flushUpdates(), 400)
      }
    }
  }, [showThresholdAlerts])

  const queueUpdate = useCallback((studentId: number, update: { status?: string; notes?: string; sheikh_id?: number }) => {
    const existing = pendingUpdates.current.get(studentId) || {}
    pendingUpdates.current.set(studentId, { ...existing, ...update })
    setSaveState('pending')
    if (flushTimer.current) clearTimeout(flushTimer.current)
    flushTimer.current = setTimeout(() => flushUpdates(), 400)
  }, [flushUpdates])

  const handleProgressChange = useCallback((draft: QuranProgressInput) => {
    const key = progressDraftKey(draft.student_id, draft.category)
    setProgressDrafts((current) => ({ ...current, [key]: draft }))
    setDirtyProgressKeys((current) => new Set(current).add(key))
    setSaveError('')
    setSaveState('pending')
  }, [])

  const saveProgressDrafts = useCallback(async (): Promise<boolean> => {
    const sessionData = dataRef.current
    if (!sessionData) return true
    const keys = Array.from(dirtyProgressKeys)
    const changedDrafts = keys.map((key) => progressDrafts[key]).filter(Boolean)
    const updates = changedDrafts.filter((draft) => draft.quality_score !== 0)
    const deletions = changedDrafts.filter((draft) => draft.quality_score === 0 && persistedProgressDrafts[progressDraftKey(draft.student_id, draft.category)])
      .map(({ student_id, category }) => ({ student_id, category }))
    const incompleteDraft = updates.find((draft) => !isProgressDraftComplete(draft))
    if (incompleteDraft) {
      const incompleteStudent = sessionData.sheikh_groups.flatMap((group) => group.students).find((student) => student.id === incompleteDraft.student_id)
      if (incompleteStudent) {
        const group = sessionData.sheikh_groups.find((item) => item.students.some((student) => student.id === incompleteStudent.id))
        if (group) setExpandedSheikhs((current) => new Set(current).add(group.sheikh.id))
        setSaveError(`أكمل المقدار والتقييم للسجل الذي بدأته للطالب: ${incompleteStudent.name}`)
        setSaveState('error')
        window.setTimeout(() => document.getElementById(`student-row-${incompleteStudent.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0)
      }
      return false
    }
    if (dirtyProgressKeys.size === 0) return true
    const editedSavedRanges = keys.filter((key) => (
      persistedProgressDrafts[key]
      && progressDrafts[key]?.quality_score > 0
      && progressRangeChanged(persistedProgressDrafts[key], progressDrafts[key])
    ))
    if (editedSavedRanges.length > 0 && !(await confirmAction({
      title: 'تعديل مقدار محفوظ',
      message: `سيتم تعديل مقدار محفوظ في ${editedSavedRanges.length} سجل/سجلات، وسيُحفظ التغيير في سجل التدقيق.`,
      confirmLabel: 'حفظ التعديل',
      tone: 'default',
    }))) {
      return false
    }
    if (deletions.length > 0 && !(await confirmAction({
      title: 'حذف سجلات المتابعة',
      message: `سيتم حذف ${deletions.length} سجل/سجلات متابعة محفوظة مع التقييم والمقدار.`,
      confirmLabel: 'حذف',
    }))) return false
    setProgressSaving(true)
    setSaveState('saving')
    setSaveError('')
    try {
      if (updates.length > 0 || deletions.length > 0) await api.saveSessionProgress(sessionData.session_id, updates, deletions)
      const refreshed = await api.getSessionProgress(sessionData.session_id)
      const refreshedDrafts = Object.fromEntries(refreshed.entries.map((entry) => [progressDraftKey(entry.student_id, entry.category), progressEntryToInput(entry)]))
      const refreshedSuggestions = Object.fromEntries((refreshed.suggested_entries || []).map((entry) => [progressDraftKey(entry.student_id, entry.category), entry]))
      setProgressDrafts((current) => ({ ...current, ...refreshedDrafts }))
      setPersistedProgressDrafts(refreshedDrafts)
      setSuggestedProgressDrafts(refreshedSuggestions)
      setProgressCategories(refreshed.categories?.length ? refreshed.categories : ['new_memorization', 'recent_revision'])
      setSavedProgressKeys(new Set(Object.keys(refreshedDrafts)))
      setDirtyProgressKeys((current) => {
        const next = new Set(current)
        keys.forEach((key) => next.delete(key))
        return next
      })
      setSaveState('saved')
      return true
    } catch (err: any) {
      setSaveError(err.message || 'تعذر حفظ متابعة القرآن')
      setSaveState('error')
      return false
    } finally {
      setProgressSaving(false)
    }
  }, [dirtyProgressKeys, persistedProgressDrafts, progressDrafts])

  const saveProgressAndOpenNext = useCallback(async (studentId: number) => {
    if (!(await saveProgressDrafts())) return
    const students = dataRef.current?.sheikh_groups.flatMap((group) => group.students) || []
    const currentIndex = students.findIndex((student) => student.id === studentId)
    const next = students.slice(currentIndex + 1).find((student) => student.status === presentStatus && student.quran_progress_enabled)
    if (next) document.getElementById(`student-row-${next.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [saveProgressDrafts, presentStatus])

  const handleUpdateStatus = useCallback((studentId: number, newStatus: string) => {
    setData((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        sheikh_groups: prev.sheikh_groups.map((g) => ({
          ...g,
          students: g.students.map((s) =>
            s.id === studentId ? { ...s, status: newStatus } : s
          ),
        })),
      }
    })
    if (newStatus !== presentStatus) {
      setProgressDrafts((current) => {
        const next = { ...current }
        progressCategories.forEach((category) => {
          const key = progressDraftKey(studentId, category)
          if (persistedProgressDrafts[key]) next[key] = persistedProgressDrafts[key]
          else delete next[key]
        })
        return next
      })
      setDirtyProgressKeys((current) => {
        const next = new Set(current)
        progressCategories.forEach((category) => next.delete(progressDraftKey(studentId, category)))
        return next
      })
    }
    queueUpdate(studentId, { status: newStatus })
  }, [persistedProgressDrafts, progressCategories, queueUpdate, presentStatus])

  const handleUpdateNotes = useCallback((studentId: number, notes: string) => {
    setData((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        sheikh_groups: prev.sheikh_groups.map((group) => ({
          ...group,
          students: group.students.map((student) => student.id === studentId ? { ...student, notes } : student),
        })),
      }
    })
    queueUpdate(studentId, { notes })
  }, [queueUpdate])

  const handleUpdateSheikh = useCallback((studentId: number, sheikhId: number) => {
    setData((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        sheikh_groups: prev.sheikh_groups.map((g) => ({
          ...g,
          students: g.students.map((s) =>
            s.id === studentId ? { ...s, sheikh_id: sheikhId } : s
          ),
        })),
      }
    })
    queueUpdate(studentId, { sheikh_id: sheikhId })
  }, [queueUpdate])

  const handleSaveDate = async () => {
    if (!data || !editDateVal) return
    try {
      const result = await api.updateSessionDate(data.session_id, editDateVal, editNameVal)
      setData((prev) => prev ? { ...prev, date: result.date, name: result.name, daily_sequence: result.daily_sequence, version: result.version } : prev)
      setEditingDate(false)
    } catch (err: any) {
      setSaveError(err.message || 'تعذر تعديل تاريخ الحلقة')
      setSaveState('error')
    }
  }

  const openMembershipEditor = async () => {
    if (flushTimer.current) clearTimeout(flushTimer.current)
    if (!(await flushUpdates()) || pendingUpdates.current.size > 0) return
    setShowMembership(true)
  }

  const handleProgressToggle = async () => {
    if (!data || data.is_confirmed || progressToggleSaving) return
    const nextEnabled = !data.quran_progress_enabled
    setProgressToggleSaving(true)
    setSaveError('')
    try {
      if (flushTimer.current) clearTimeout(flushTimer.current)
      if (!(await flushUpdates()) || pendingUpdates.current.size > 0) return
      const result = await api.updateSessionProgressTracking(data.session_id, nextEnabled, dataRef.current?.version ?? data.version)
      setData((current) => current ? {
        ...current,
        quran_progress_enabled: result.quran_progress_enabled,
        version: result.version,
      } : current)
      if (dataRef.current) dataRef.current = {
        ...dataRef.current,
        quran_progress_enabled: result.quran_progress_enabled,
        version: result.version,
      }
      if (nextEnabled) {
        setReloadKey(key => key + 1)
        return
      }
      setProgressEnabled(false)
      setProgressDrafts({})
      setPersistedProgressDrafts({})
      setPreviousProgressDrafts({})
      setSuggestedProgressDrafts({})
      setSavedProgressKeys(new Set())
      setDirtyProgressKeys(new Set())
      setSaveState('saved')
    } catch (err: any) {
      const detail = typeof err.message === 'string' ? err.message : ''
      setSaveError(detail || 'تعذر تغيير متابعة القرآن لهذه الحلقة')
      setSaveState('error')
    } finally {
      setProgressToggleSaving(false)
    }
  }

  // A save already in flight makes flushUpdates bail out; wait for it first.
  const waitForFlush = async () => {
    for (let waited = 0; flushInFlight.current && waited < 10000; waited += 100) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  const navigateAfterSave = async (href: string) => {
    if (flushTimer.current) clearTimeout(flushTimer.current)
    await waitForFlush()
    const attendanceSaved = await flushUpdates()
    const progressSaved = attendanceSaved ? await saveProgressDrafts() : false
    if (attendanceSaved && progressSaved && pendingUpdates.current.size === 0) router.push(href)
  }
  navigateAfterSaveRef.current = navigateAfterSave

  const handleSaveAll = async () => {
    if (flushTimer.current) clearTimeout(flushTimer.current)
    await waitForFlush()
    const attendanceSaved = await flushUpdates()
    if (attendanceSaved) await saveProgressDrafts()
  }

  const handleConfirm = async () => {
    if (!data || confirming) return
    const students = data.sheikh_groups.flatMap((group) => group.students)
    const breakdown = Array.from(new Set([...attendanceStatuses, ...students.map((student) => student.status)]))
      .map((status) => ({ status, count: students.filter((student) => student.status === status).length }))
      .filter((item) => item.count > 0)
      .map((item) => `${item.status}: ${item.count}`)
      .join(' · ')
    const confirmed = await confirmAction({
      title: 'تأكيد الحلقة',
      message: `${breakdown || 'لا يوجد طلاب'}\n\nبعد التأكيد لن يمكن تعديل الحضور إلا بإعادة فتح الحلقة.`,
      confirmLabel: 'تأكيد الحلقة',
      tone: 'default',
    })
    if (!confirmed) return
    setConfirming(true)
    try {
      if (flushTimer.current) clearTimeout(flushTimer.current)
      await waitForFlush()
      const attendanceSaved = await flushUpdates()
      const progressSaved = attendanceSaved ? await saveProgressDrafts() : false
      if (!attendanceSaved || !progressSaved || pendingUpdates.current.size > 0) return
      const result = await api.confirmSession(data.session_id, dataRef.current?.version ?? data.version)
      setData((current) => current ? { ...current, is_confirmed: true, status: 'confirmed', version: result.version } : current)
      toast('تم تأكيد الحلقة', { tone: 'success' })
    } catch (err: any) {
      setSaveError(err.message || 'تعذر تأكيد الحلقة')
      setSaveState('error')
    } finally {
      setConfirming(false)
    }
  }

  const handleReopen = async () => {
    if (!data || reopening) return
    setReopening(true)
    setSaveError('')
    try {
      const result = await api.reopenSession(data.session_id, 'إعادة فتح الحلقة للتعديل', data.version)
      setData((current) => current ? { ...current, is_confirmed: false, status: 'reopened', version: result.version } : current)
    } catch (err: any) {
      setSaveError(err.message || 'تعذر إعادة فتح الحلقة')
      setSaveState('error')
    } finally {
      setReopening(false)
    }
  }

  useEffect(() => {
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      if (pendingUpdates.current.size === 0 && !flushInFlight.current && dirtyProgressKeys.size === 0 && !progressSaving) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeave)
    return () => window.removeEventListener('beforeunload', warnBeforeLeave)
  }, [dirtyProgressKeys, progressSaving])

  // Leaving through any in-app link (top or bottom nav, breadcrumbs) saves first,
  // so a status or note changed moments before is never dropped.
  const hasUnsavedRef = useRef(false)
  hasUnsavedRef.current = pendingUpdates.current.size > 0 || dirtyProgressKeys.size > 0
  useEffect(() => {
    const interceptLinks = (event: MouseEvent) => {
      if (!hasUnsavedRef.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as HTMLElement | null)?.closest('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank') return
      const url = new URL(anchor.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      event.preventDefault()
      event.stopPropagation()
      void navigateAfterSaveRef.current(`${url.pathname}${url.search}`)
    }
    document.addEventListener('click', interceptLinks, true)
    return () => document.removeEventListener('click', interceptLinks, true)
  }, [])

  // On unmount, send any attendance change still waiting for its debounce.
  const flushUpdatesRef = useRef(flushUpdates)
  flushUpdatesRef.current = flushUpdates
  useEffect(() => () => {
    if (flushTimer.current) clearTimeout(flushTimer.current)
    if (pendingUpdates.current.size > 0) void flushUpdatesRef.current()
  }, [])

  if (loading) return <div className="page-loading" role="status" aria-label="جاري التحميل" />

  if (loadError) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <p role="alert" className="text-red-600">{loadError}</p>
        <button type="button" onClick={() => setReloadKey(key => key + 1)} className="water-btn-outline mt-4 rounded-xl px-4 py-2 text-sm">إعادة المحاولة</button>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center text-deep-600/60">
        الحلقة غير موجودة
      </div>
    )
  }

  const isAdmin = can(contextUser, 'halaqat.manage')
  const readOnly = data.is_confirmed || !can(contextUser, 'halaqat.record')
  const allStudents = data.sheikh_groups.flatMap((group) => group.students)
  const normalizedStudentSearch = studentSearch.trim().toLocaleLowerCase('ar')
  const visibleGroups = data.sheikh_groups
    .map(group => ({
      ...group,
      students: group.students
        .filter(student => (
          !normalizedStudentSearch
          || student.name.toLocaleLowerCase('ar').includes(normalizedStudentSearch)
          || student.phone?.toLocaleLowerCase('ar').includes(normalizedStudentSearch)
          || student.student_status?.toLocaleLowerCase('ar').includes(normalizedStudentSearch)
          || group.sheikh.name.toLocaleLowerCase('ar').includes(normalizedStudentSearch)
        ))
        .sort((a, b) => a.name.localeCompare(b.name, 'ar', { sensitivity: 'base' })),
    }))
    .filter(group => group.students.length > 0)
  const totalCount = allStudents.length
  const presentCount = allStudents.filter((student) => student.status === presentStatus).length
  const visibleSummaryStatuses = Array.from(new Set([
    ...attendanceStatuses,
    ...allStudents.map((student) => student.status),
  ]))
  const summaryItems = visibleSummaryStatuses.map((status) => ({
    label: status,
    value: allStudents.filter((student) => student.status === status).length,
    suffix: status === presentStatus ? `/ ${totalCount}` : undefined,
    className: attendanceStatusColorClass(attendanceStatusColors[status]),
  }))
  const currentSessionDescriptor = sessionDescriptor(
    data,
    allSessions.filter((session) => session.date === data.date).length > 1,
  )
  const busySaving = saveState === 'saving' || progressSaving
  const unsavedProgressCount = dirtyProgressKeys.size

  return (
    <div className="pb-24">
      <div className="mb-5">
        <Link
          href="/sessions"
          onClick={(event) => { event.preventDefault(); void navigateAfterSave('/sessions') }}
          className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300"
        >
          <Icon name="chevron-prev" className="h-4 w-4" /> الحلقات
        </Link>
        <div className="mt-2 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-2 md:gap-3">
            <button
              type="button"
              onClick={() => prevSession && navigateAfterSave(`/sessions/${prevSession.id}`)}
              disabled={!prevSession}
              aria-label="الحلقة السابقة"
              title="الحلقة السابقة"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-water-200/70 text-deep-600 transition hover:bg-water-100/60 disabled:opacity-30"
            >
              <Icon name="chevron-prev" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold text-deep-800 md:text-2xl">{formatDateWithWeekday(data.date)}</h1>
              {editingDate ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor="session-date-input">تاريخ الحلقة</label>
                  <input
                    id="session-date-input"
                    type="date"
                    value={editDateVal}
                    onChange={(e) => setEditDateVal(e.target.value)}
                    className="surface-field rounded-xl px-2 py-1.5 text-sm"
                    autoFocus
                  />
                  <label className="sr-only" htmlFor="session-name-input">اسم الحلقة</label>
                  <input
                    id="session-name-input"
                    value={editNameVal}
                    onChange={(e) => setEditNameVal(e.target.value)}
                    maxLength={100}
                    placeholder="اسم الحلقة (اختياري)"
                    className="surface-field rounded-xl px-2 py-1.5 text-sm"
                  />
                  <button type="button" onClick={handleSaveDate} className="water-btn rounded-xl px-3 py-1.5 text-sm font-semibold text-white">حفظ</button>
                  <button type="button" onClick={() => setEditingDate(false)} className="water-btn-outline rounded-xl px-3 py-1.5 text-sm">إلغاء</button>
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-deep-500">
                  <span>{data.circle_name || 'التحفيظ'}</span>
                  {currentSessionDescriptor && <span>— {currentSessionDescriptor}</span>}
                  {data.is_confirmed && <span className="rounded-full border border-green-300 bg-green-50 px-2 py-0.5 text-xs font-bold text-green-700 dark:border-green-800 dark:bg-green-950/50 dark:text-green-300">مؤكدة</span>}
                  {isAdmin && !data.is_confirmed && (
                    <button
                      type="button"
                      onClick={() => { setEditDateVal(data.date); setEditNameVal(data.name || ''); setEditingDate(true) }}
                      className="inline-flex items-center gap-1 rounded-xl px-1.5 py-0.5 text-xs font-semibold text-blue-700 hover:bg-water-100/60 dark:text-blue-300"
                    >
                      <Icon name="edit" className="h-3.5 w-3.5" /> تعديل التاريخ والاسم
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => nextSession && navigateAfterSave(`/sessions/${nextSession.id}`)}
              disabled={!nextSession}
              aria-label="الحلقة التالية"
              title="الحلقة التالية"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-water-200/70 text-deep-600 transition hover:bg-water-100/60 disabled:opacity-30"
            >
              <Icon name="chevron-next" />
            </button>
          </div>
          {isAdmin && !data.is_confirmed && data.explicit_membership && (
            <button
              type="button"
              onClick={() => void openMembershipEditor()}
              className="water-btn-outline flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm"
            >
              <Icon name="users" className="h-4 w-4" /> تعديل طلاب الحلقة
            </button>
          )}
        </div>
      </div>

      {tahfizProgressEnabled && isAdmin && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-water-200 bg-white/55 px-4 py-3 dark:bg-slate-800/55">
          <div>
            <p className="text-sm font-bold text-deep-800">متابعة القرآن لهذه الحلقة</p>
            <p className="mt-0.5 text-xs text-deep-500">
              {data.quran_progress_enabled
                ? 'المتابعة اختيارية، وتظهر فقط للطلاب المفعّلين من صفحة الطالب.'
                : 'حلقة استثنائية: لن تظهر حقول متابعة القرآن.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.quran_progress_enabled}
            onClick={handleProgressToggle}
            disabled={data.is_confirmed || progressToggleSaving}
            className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${data.quran_progress_enabled ? 'bg-cyan-600' : 'bg-slate-300 dark:bg-slate-600'}`}
            title={data.is_confirmed ? 'أعد فتح الحلقة لتغيير هذا الخيار' : undefined}
          >
            <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${data.quran_progress_enabled ? 'right-7' : 'right-1'}`} />
            <span className="sr-only">{data.quran_progress_enabled ? 'إيقاف متابعة القرآن' : 'تشغيل متابعة القرآن'}</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4">
        {summaryItems.map((item) => (
          <div key={item.label} className={`rounded-xl border px-3 py-2.5 ${item.className}`}>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-xl font-bold leading-none">{item.value}</span>
              {item.suffix && <span className="text-xs opacity-70">{item.suffix}</span>}
            </div>
            <div className="mt-1 text-center text-xs font-semibold">{item.label}</div>
          </div>
        ))}
      </div>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block flex-1">
          <span className="sr-only">بحث عن طالب</span>
          <Icon name="search" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-deep-400" />
          <input value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="ابحث باسم الطالب أو الهاتف أو الحالة (مثل: غير مقيد) أو الشيخ..." className="surface-field w-full rounded-xl py-2.5 pr-10 pl-10 text-sm" />
          {studentSearch && <button type="button" onClick={() => setStudentSearch('')} aria-label="مسح البحث" className="absolute left-3 top-1/2 -translate-y-1/2 text-deep-400 hover:text-deep-700"><Icon name="close" className="h-4 w-4" /></button>}
        </label>
        {!normalizedStudentSearch && <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setExpandedSheikhs(allExpanded ? new Set() : new Set(data.sheikh_groups.map((g) => g.sheikh.id)))}
            className="water-btn-outline whitespace-nowrap rounded-xl px-3 py-2 text-sm"
          >
            {allExpanded ? 'طي الكل' : 'فتح الكل'}
          </button>
        </div>}
      </div>
      <div className="space-y-3">
        {visibleGroups.map((group) => (
          <SheikhAccordion
            key={group.sheikh.id}
            group={group}
            circleSheikhs={data.circle_sheikhs}
            onUpdateStatus={handleUpdateStatus}
            onUpdateNotes={handleUpdateNotes}
            onUpdateSheikh={handleUpdateSheikh}
            onZoomPic={(url) => setPreviewPic(url)}
            onViewStudent={(studentId) => void navigateAfterSave(`/students/${studentId}`)}
            savingIds={savingIds}
            expanded={!!normalizedStudentSearch || expandedSheikhs.has(group.sheikh.id)}
            searching={!!normalizedStudentSearch}
            onToggle={() => toggleSheikh(group.sheikh.id)}
            disabled={readOnly}
            progressEnabled={progressEnabled}
            progressDrafts={progressDrafts}
            previousProgressDrafts={previousProgressDrafts}
            suggestedProgressDrafts={suggestedProgressDrafts}
            progressCategories={progressCategories}
            qualityOptions={qualityOptions}
            savedProgressKeys={savedProgressKeys}
            dirtyProgressKeys={dirtyProgressKeys}
            progressSaving={progressSaving}
            onProgressChange={handleProgressChange}
            onProgressSaveNext={saveProgressAndOpenNext}
            attendanceStatuses={attendanceStatuses}
            attendanceStatusColors={attendanceStatusColors}
            sheikhSelectionEnabled={sheikhSelectionEnabled}
            presentStatus={presentStatus}
            absentStatus={absentStatus}
          />
        ))}
        {visibleGroups.length === 0 && (
          <div className="glass-card rounded-2xl p-8 text-center text-sm text-deep-500">
            {studentScopeRestricted && allStudents.length === 0
              ? 'لا يوجد طلاب مسندون إليك حالياً. تواصل مع مدير التحفيظ لإسناد الطلاب.'
              : 'لا يوجد طلاب مطابقون للبحث.'}
          </div>
        )}
      </div>

      <div className="session-action-bar fixed inset-x-0 z-40 px-3 md:px-6">
        <div className="glass-strong mx-auto flex max-w-6xl items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl">
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="text-sm font-bold text-deep-900">
              {presentStatus}: {presentCount}/{totalCount}
            </p>
            <p className="truncate text-xs">
              {saveState === 'error' ? (
                <span className="text-red-600 dark:text-red-400">
                  {saveError || 'تعذر الحفظ'}
                  <button type="button" onClick={() => void handleSaveAll()} className="mr-2 font-bold underline">إعادة المحاولة</button>
                </span>
              ) : busySaving ? (
                <span className="text-blue-700 dark:text-blue-300">جاري الحفظ…</span>
              ) : saveState === 'pending' || unsavedProgressCount > 0 ? (
                <span className="text-amber-600 dark:text-amber-300">{unsavedProgressCount > 0 ? `${unsavedProgressCount} سجل متابعة غير محفوظ` : 'تغييرات بانتظار الحفظ…'}</span>
              ) : data.is_confirmed ? (
                <span className="text-green-700 dark:text-green-300">الحلقة مؤكدة</span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400">{saveState === 'saved' ? 'تم حفظ جميع التغييرات' : 'يُحفظ تلقائياً'}</span>
              )}
            </p>
          </div>
          {!data.is_confirmed && unsavedProgressCount > 0 && (
            <button type="button" onClick={() => void handleSaveAll()} disabled={busySaving} className="water-btn-outline shrink-0 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50">
              حفظ المتابعة
            </button>
          )}
          {isAdmin && !data.is_confirmed && (
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={confirming || busySaving}
              className="water-btn shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {confirming ? 'جاري التأكيد…' : 'تأكيد الحلقة'}
            </button>
          )}
          {isAdmin && data.is_confirmed && (
            <button type="button" onClick={() => void handleReopen()} disabled={reopening} className="water-btn-outline shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
              {reopening ? 'جاري إعادة الفتح…' : 'إعادة فتح الحلقة'}
            </button>
          )}
        </div>
      </div>

      {showMembership && data.explicit_membership && <SessionMembershipModal
        sessionId={data.session_id}
        expectedVersion={data.version}
        initialStudentIds={allStudents.map(student => student.id)}
        onClose={() => setShowMembership(false)}
        onSaved={() => { setShowMembership(false); setReloadKey(key => key + 1) }}
      />}

      {previewPic && <ImagePreviewModal src={previewPic} onClose={() => setPreviewPic(null)} />}
    </div>
  )
}
