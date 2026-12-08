import type { ScheduleInput, SessionSchedule } from './session-schedules'
import { getApiRuntime } from './api-runtime'
import type {
  AttendanceThresholdAlert,
  Circle,
  ExpenseCategory,
  ExpensePage,
  ExpenseRecord,
  FinanceOverview,
  QuranProgressInput,
  Session,
  SessionAttendance,
  SheikhInfo,
  MoveStudentResult,
  StudentProfile,
  StudentInfo,
  StudentCategory,
  SubscriptionMonthRecord,
  SubscriptionMonthsResponse,
  SubscriptionPaymentMethod,
  SubscriptionReceipt,
  SubscriptionSettings,
  StudentCurrentSubscription,
  User,
  WhatsAppGroup,
} from './types'

interface TokenResponse {
  access_token: string
  token_type: string
  refresh_token?: string | null
  expires_in?: number
}

const API_BASE = '/api'

function cookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null
  const prefix = `${encodeURIComponent(name)}=`
  const entry = document.cookie.split('; ').find((item) => item.startsWith(prefix))
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null
}

export async function request<T = any>(path: string, options?: RequestInit, responseType: 'json' | 'blob' = 'json'): Promise<T> {
  const runtime = getApiRuntime()
  const token = await runtime.getAccessToken()
  const activeTahfizId = typeof window !== 'undefined'
    ? localStorage.getItem('support_tahfiz_id') || localStorage.getItem('active_tahfiz_id')
    : null
  const headers: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeTahfizId ? { 'X-Tahfiz-ID': activeTahfizId } : {}),
    ...(options?.headers as Record<string, string> || {}),
  }
  const method = (options?.method || 'GET').toUpperCase()
  const csrfToken = cookieValue('zamzam_csrf')
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-CSRF-Token'] = csrfToken
  }

  if (!(options?.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  const controller = new AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort(), 20000)
  if (options?.signal?.aborted) controller.abort()
  options?.signal?.addEventListener('abort', () => controller.abort(), { once: true })
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
      credentials: 'include',
    })
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال. تحقق من الشبكة وحاول مرة أخرى.')
    }
    throw error
  } finally {
    globalThis.clearTimeout(timeout)
  }
  if (res.status === 401) {
    await runtime.handleUnauthorized()
    throw new Error('Unauthorized')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    const detail = typeof err.detail === 'object'
      ? (err.detail.message || err.detail.reason || err.detail.code || 'Request failed')
      : err.detail
    const requestError = new Error(detail || 'Request failed') as Error & { status?: number; detail?: unknown }
    requestError.status = res.status
    requestError.detail = err.detail
    throw requestError
  }
  if (res.status === 204) return undefined as T
  if (responseType === 'blob') return await res.blob() as T
  return res.json()
}

export const api = {
  getCompetitions() {
    return request<import('./competitions').Competition[]>('/competitions')
  },
  createCompetition(body: import('./competitions').CompetitionInput) {
    return request<import('./competitions').Competition>('/competitions', { method: 'POST', body: JSON.stringify(body) })
  },
  getCompetition(id: number) {
    return request<import('./competitions').CompetitionDetail>(`/competitions/${id}`)
  },
  getCompetitionStandings(id: number, week = 'current', signal?: AbortSignal) {
    return request<import('./competitions').WeeklyStandings>(
      `/competitions/${id}/standings?week=${encodeURIComponent(week)}`,
      signal ? { signal } : {},
    )
  },
  updateCompetition(id: number, body: import('./competitions').CompetitionInput & { expected_version: number }) {
    return request<import('./competitions').Competition>(`/competitions/${id}`, { method: 'PUT', body: JSON.stringify(body) })
  },
  setCompetitionStatus(id: number, status: import('./competitions').CompetitionStatus, expectedVersion: number) {
    return request<import('./competitions').Competition>(`/competitions/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, expected_version: expectedVersion }) })
  },
  setCompetitionPublicLink(id: number, enabled: boolean, regenerate: boolean, expectedVersion: number) {
    return request<import('./competitions').Competition>(`/competitions/${id}/public-link`, { method: 'POST', body: JSON.stringify({ enabled, regenerate, expected_version: expectedVersion }) })
  },
  setCompetitionWhatsApp(id: number, groupId: string | null, sendTime: string | null, timezone: string, caption: string | null,
    posterView: import('./competitions').CompetitionWhatsAppPosterView = 'weekly') {
    return request<import('./competitions').Competition>(`/competitions/${id}/whatsapp`, {
      method: 'PUT',
      body: JSON.stringify({ group_id: groupId, send_time: sendTime, timezone, caption, poster_view: posterView }),
    })
  },
  getCompetitionPoster(id: number, view: import('./competitions').CompetitionWhatsAppPosterView, day: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ on: day, view })
    return request<Blob>(`/competitions/${id}/poster?${query}`, { signal }, 'blob')
  },
  sendCompetitionWhatsApp(id: number, view: import('./competitions').CompetitionWhatsAppPosterView, groupId: string, day?: string) {
    const query = new URLSearchParams({ view, group_id: groupId })
    if (day) query.set('on', day)
    return request<{ ok: boolean }>(`/competitions/${id}/whatsapp/send?${query}`, { method: 'POST' })
  },
  sendCompetitionExport(id: number, view: import('./competitions').CompetitionWhatsAppPosterView, day: string, image: File) {
    const body = new FormData()
    body.set('image', image)
    const query = new URLSearchParams({ on: day, view })
    if (view === 'leaderboard') query.set('with_public_link', 'true')
    return request<{ ok: boolean }>(`/competitions/${id}/whatsapp/send?${query}`, { method: 'POST', body })
  },
  getCompetitionStudents() {
    return request<import('./competitions').CompetitionStudent[]>('/competitions/students')
  },
  addCompetitionParticipants(id: number, body: { student_ids?: number[]; sheikh_ids?: number[]; category_ids?: number[] }) {
    return request<{ added: number; already_participating: number }>(`/competitions/${id}/participants`, { method: 'POST', body: JSON.stringify(body) })
  },
  removeCompetitionParticipant(id: number, participantId: number) {
    return request(`/competitions/${id}/participants/${participantId}`, { method: 'DELETE' })
  },
  recordCompetitionEntries(id: number, date: string, participantIds: number[], done: boolean) {
    return request<{ changed: number; unchanged: number }>(`/competitions/${id}/entries`, { method: 'POST', body: JSON.stringify({ date, participant_ids: participantIds, done }) })
  },
  getStudentCompetitions(studentId: number, date: string) {
    return request<import('./competitions').StudentCompetitionCard[]>(`/competitions/student/${studentId}?on=${encodeURIComponent(date)}`)
  },
  addTripGroup(id: number, name: string) {
    return request<import('./trips').TripGroup>(`/trips/${id}/groups`, { method: 'POST', body: JSON.stringify({ name }) })
  },
  assignTripGroup(id: number, groupId: number | null, participants: { id: number; expected_version: number }[]) {
    return request(`/trips/${id}/assign-group`, { method: 'POST', body: JSON.stringify({ group_id: groupId, participants }) })
  },
  getTrips() {
    return request<import('./trips').Trip[]>('/trips')
  },
  createTrip(body: import('./trips').TripInput) {
    return request<import('./trips').Trip>('/trips', { method: 'POST', body: JSON.stringify(body) })
  },
  getTripStudents() {
    return request<import('./trips').TripStudent[]>('/trips/students')
  },
  getTrip(id: number, roundId?: number) {
    return request<import('./trips').TripDetail>(`/trips/${id}${roundId ? `?round_id=${roundId}` : ''}`)
  },
  addTripParticipants(id: number, studentIds: number[], guests: { name: string; phone: string; is_adult: boolean }[], groupId: number | null = null, guardianId: number | null = null) {
    return request<{ added: number }>(`/trips/${id}/participants`, { method: 'POST', body: JSON.stringify({ student_ids: studentIds, guests, group_id: groupId, guardian_id: guardianId }) })
  },
  updateTripParticipant(id: number, participantId: number, body: { expected_version: number; paid_minor?: number; fee_minor?: number; active?: boolean; notes?: string; payment_exempt?: boolean; exemption_reason?: string; group_id?: number | null; guardian_id?: number | null; is_adult?: boolean }) {
    return request(`/trips/${id}/participants/${participantId}`, { method: 'PATCH', body: JSON.stringify(body) })
  },
  startTripRound(id: number, title: string, expectedVersion: number) {
    return request<{ id: number }>(`/trips/${id}/rounds`, { method: 'POST', body: JSON.stringify({ title, expected_version: expectedVersion }) })
  },
  markTripCheck(id: number, roundId: number, participantId: number, status: import('./trips').CheckStatus, expectedVersion: number) {
    return request(`/trips/${id}/rounds/${roundId}/checks/${participantId}`, { method: 'PATCH', body: JSON.stringify({ status, expected_version: expectedVersion }) })
  },
  setTripStatus(id: number, status: 'planned' | 'completed', expectedVersion: number) {
    return request(`/trips/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, expected_version: expectedVersion }) })
  },
  login(username: string, password: string) {
    return request<TokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
  },

  logout() {
    return request<void>('/auth/logout', { method: 'POST' })
  },

  signup(tahfizName: string, username: string, password: string, contactPhone: string | undefined, setup: { attendanceStatuses: string[]; presentStatus: string; absentStatus: string; sessionNames: string[]; subscriptionsEnabled: boolean; subscriptionDefaultFeeMinor: number; subscriptionCurrency: string; monthStartDay: number; progressTrackingEnabled: boolean; progressCategories: import('./types').WardCategory[] }) {
    return request<{ message: string; tahfiz_id: number; status: 'pending' }>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        tahfiz_name: tahfizName,
        username,
        password,
        contact_phone: contactPhone || null,
        attendance_statuses: setup.attendanceStatuses,
        present_status: setup.presentStatus,
        absent_status: setup.absentStatus,
        session_name_options: setup.sessionNames,
        subscriptions_enabled: setup.subscriptionsEnabled,
        subscription_default_fee_minor: setup.subscriptionDefaultFeeMinor,
        subscription_currency: setup.subscriptionCurrency,
        month_start_day: setup.monthStartDay,
        progress_tracking_enabled: setup.progressTrackingEnabled,
        progress_categories: setup.progressCategories,
      }),
    })
  },

  getMe() {
    return request<User>('/auth/me')
  },

  setDefaultTahfiz(tahfizId: number) {
    return request<{ tahfiz_id: number; message: string }>('/auth/default-tahfiz', {
      method: 'POST',
      body: JSON.stringify({ tahfiz_id: tahfizId }),
    })
  },

  createTahfiz(name: string, contactPhone: string | undefined, setup: { attendanceStatuses: string[]; presentStatus: string; absentStatus: string; sessionNames: string[]; subscriptionsEnabled: boolean; subscriptionDefaultFeeMinor: number; subscriptionCurrency: string; monthStartDay: number; progressTrackingEnabled: boolean; progressCategories: import('./types').WardCategory[] }) {
    return request<{ message: string; tahfiz_id: number; membership_id: number; status: 'pending'; role: 'admin' }>('/auth/tahfiz', {
      method: 'POST',
      body: JSON.stringify({
        name,
        contact_phone: contactPhone?.trim() || null,
        attendance_statuses: setup.attendanceStatuses,
        present_status: setup.presentStatus,
        absent_status: setup.absentStatus,
        session_name_options: setup.sessionNames,
        subscriptions_enabled: setup.subscriptionsEnabled,
        subscription_default_fee_minor: setup.subscriptionDefaultFeeMinor,
        subscription_currency: setup.subscriptionCurrency,
        month_start_day: setup.monthStartDay,
        progress_tracking_enabled: setup.progressTrackingEnabled,
        progress_categories: setup.progressCategories,
      }),
    })
  },

  getDashboardSummary() {
    return request('/reports/dashboard-summary')
  },

  getSubscriptionSettings() {
    return request<SubscriptionSettings>('/subscriptions/settings')
  },

  updateSubscriptionSettings(data: { enabled: boolean; default_monthly_fee_minor: number; currency: string }) {
    return request<SubscriptionSettings>('/subscriptions/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  },

  getSubscriptionMonths(filters: { period?: string; paid?: boolean; sheikh_id?: number; student_id?: number; search?: string; page?: number; page_size?: number }) {
    const params = new URLSearchParams()
    if (filters.period) params.set('period', filters.period)
    if (filters.paid !== undefined) params.set('paid', String(filters.paid))
    if (filters.sheikh_id) params.set('sheikh_id', String(filters.sheikh_id))
    if (filters.student_id) params.set('student_id', String(filters.student_id))
    if (filters.search) params.set('search', filters.search)
    if (filters.page) params.set('page', String(filters.page))
    if (filters.page_size) params.set('page_size', String(filters.page_size))
    return request<SubscriptionMonthsResponse>(`/subscriptions/months?${params.toString()}`)
  },

  updateStudentSubscriptionFee(studentId: number, feeMinor: number | null) {
    return request(`/subscriptions/students/${studentId}/fee`, {
      method: 'PUT',
      body: JSON.stringify({ monthly_fee_minor: feeMinor }),
    })
  },

  getStudentCurrentSubscription(studentId: number) {
    return request<StudentCurrentSubscription>(`/subscriptions/students/${studentId}/current`)
  },

  updateSubscriptionMonth(recordId: number, feeMinor: number, futureMonthlyFeeMinor?: number | null) {
    return request(`/subscriptions/months/${recordId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        fee_minor: feeMinor,
        update_future: futureMonthlyFeeMinor !== undefined,
        future_monthly_fee_minor: futureMonthlyFeeMinor,
      }),
    })
  },

  markSubscriptionPaid(recordId: number, data: { payment_date: string; payment_method: SubscriptionPaymentMethod; payment_note?: string | null }) {
    return request(`/subscriptions/months/${recordId}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  },

  bulkMarkSubscriptionsPaid(recordIds: number[], data: { payment_date: string; payment_method: SubscriptionPaymentMethod; payment_note?: string | null }) {
    return request('/subscriptions/months/bulk-mark-paid', {
      method: 'POST',
      body: JSON.stringify({ record_ids: recordIds, ...data }),
    })
  },

  markSubscriptionUnpaid(recordId: number) {
    return request(`/subscriptions/months/${recordId}/mark-unpaid`, { method: 'POST' })
  },

  getSubscriptionReceipt(recordId: number) {
    return request<SubscriptionReceipt>(`/subscriptions/months/${recordId}/receipt`)
  },

  exportSubscriptions(filters: { period?: string; paid?: boolean; sheikh_id?: number; student_id?: number; search?: string }) {
    const params = new URLSearchParams()
    if (filters.period) params.set('period', filters.period)
    if (filters.paid !== undefined) params.set('paid', String(filters.paid))
    if (filters.sheikh_id) params.set('sheikh_id', String(filters.sheikh_id))
    if (filters.student_id) params.set('student_id', String(filters.student_id))
    if (filters.search) params.set('search', filters.search)
    return request<SubscriptionMonthRecord[]>(`/subscriptions/export?${params.toString()}`)
  },

  bulkCorrectSubscriptionAmount(data: { period: string; from_fee_minor: number; to_fee_minor: number }) {
    return request<{ updated: number; skipped: number }>('/subscriptions/months/bulk-correct-amount', {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  },

  generatePastSubscriptionMonth(period: string) {
    return request<{ generated: number }>(`/subscriptions/months/generate?period=${encodeURIComponent(period)}`, { method: 'POST' })
  },

  getFinanceOverview(period?: string) {
    const query = period ? `?period=${encodeURIComponent(period)}` : ''
    return request<FinanceOverview>(`/finance/overview${query}`)
  },

  getFinanceSettings() {
    return request<{ month_start_day: number; expense_categories: ExpenseCategory[]; sheikhs: { id: number; name: string }[] }>('/finance/settings')
  },

  getExpenses(filters: { period?: string; category_id?: string; payment_method?: SubscriptionPaymentMethod; search?: string; page?: number; page_size?: number }) {
    const params = new URLSearchParams()
    if (filters.period) params.set('period', filters.period)
    if (filters.category_id) params.set('category_id', filters.category_id)
    if (filters.payment_method) params.set('payment_method', filters.payment_method)
    if (filters.search) params.set('search', filters.search)
    if (filters.page) params.set('page', String(filters.page))
    if (filters.page_size) params.set('page_size', String(filters.page_size))
    return request<ExpensePage>(`/finance/expenses?${params.toString()}`)
  },

  exportExpenses(filters: { period?: string; category_id?: string; payment_method?: SubscriptionPaymentMethod; search?: string }) {
    const params = new URLSearchParams()
    if (filters.period) params.set('period', filters.period)
    if (filters.category_id) params.set('category_id', filters.category_id)
    if (filters.payment_method) params.set('payment_method', filters.payment_method)
    if (filters.search) params.set('search', filters.search)
    return request<ExpenseRecord[]>(`/finance/expenses/export?${params.toString()}`)
  },

  createExpense(data: { name: string; category_id: string; amount_minor: number; expense_date: string; payment_method: SubscriptionPaymentMethod; note?: string | null }) {
    return request<ExpenseRecord>('/finance/expenses', { method: 'POST', body: JSON.stringify(data) })
  },

  updateExpense(expenseId: number, data: { name: string; category_id: string; amount_minor: number; expense_date: string; payment_method: SubscriptionPaymentMethod; note?: string | null }) {
    return request<ExpenseRecord>(`/finance/expenses/${expenseId}`, { method: 'PATCH', body: JSON.stringify(data) })
  },

  deleteExpense(expenseId: number) {
    return request<void>(`/finance/expenses/${expenseId}`, { method: 'DELETE' })
  },

  getUpcomingSessions() {
    return request<Session[]>('/sessions/upcoming')
  },

  getSessionSchedules() { return request<SessionSchedule[]>('/session-schedules') },
  createSessionSchedule(input: ScheduleInput) {
    return request<SessionSchedule>('/session-schedules', { method: 'POST', body: JSON.stringify(input) })
  },
  updateSessionSchedule(id: number, input: ScheduleInput & { expected_version: number }) {
    return request<SessionSchedule>(`/session-schedules/${id}`, { method: 'PUT', body: JSON.stringify(input) })
  },
  deleteSessionSchedule(id: number) {
    return request<{ ok: boolean }>(`/session-schedules/${id}`, { method: 'DELETE' })
  },
  skipSessionOccurrence(id: number, date: string, expected_version: number) {
    return request<SessionSchedule>(`/session-schedules/${id}/skip`, { method: 'POST', body: JSON.stringify({ date, expected_version }) })
  },
  getAllSessions() {
    return request<Session[]>('/sessions/all')
  },

  getPastSessions() {
    return request<Session[]>('/sessions/past')
  },

  getSessionAttendance(sessionId: number) {
    return request<SessionAttendance>(`/sessions/${sessionId}/attendance`)
  },

  upsertAttendance(sessionId: number, studentId: number, status: string, notes?: string, sheikhId?: number | null) {
    return request('/attendance/upsert', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId, student_id: studentId, status, notes: notes || null, sheikh_id: sheikhId ?? null }),
    })
  },

  batchAttendance(
    sessionId: number,
    updates: { student_id: number; status: string; notes?: string | null; sheikh_id?: number | null }[],
    expectedVersion?: number,
    idempotencyKey?: string
  ) {
    const key = idempotencyKey || (
      globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    )
    return request<{ session_id: number; version: number; saved: number; replayed: boolean; threshold_alerts: AttendanceThresholdAlert[] }>('/attendance/batch', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify({
        session_id: sessionId,
        expected_version: expectedVersion ?? null,
        updates,
      }),
    })
  },

  confirmSession(sessionId: number, expectedVersion?: number) {
    return request(`/sessions/${sessionId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ expected_version: expectedVersion ?? null }),
    })
  },

  reopenSession(sessionId: number, reason: string, expectedVersion?: number) {
    return request(`/sessions/${sessionId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason, expected_version: expectedVersion ?? null }),
    })
  },

  updateSessionDate(sessionId: number, sessionDate: string, name?: string | null) {
    return request(`/sessions/${sessionId}`, {
      method: 'PUT',
      body: JSON.stringify({ session_date: sessionDate, name: name ?? null }),
    })
  },

  updateSessionProgressTracking(sessionId: number, enabled: boolean, expectedVersion?: number) {
    return request<{ session_id: number; quran_progress_enabled: boolean; version: number }>(`/sessions/${sessionId}/progress-tracking`, {
      method: 'PUT',
      body: JSON.stringify({ enabled, expected_version: expectedVersion ?? null }),
    })
  },

  deleteSession(sessionId: number) {
    return request(`/sessions/${sessionId}`, { method: 'DELETE' })
  },

  createSession(sessionDate: string, options?: { name?: string | null; studentIds?: number[] }) {
    return request('/sessions/', {
      method: 'POST',
      body: JSON.stringify({
        session_date: sessionDate,
        name: options?.name || null,
        ...(options?.studentIds ? { student_ids: options.studentIds } : {}),
      }),
    })
  },

  updateSessionMembership(sessionId: number, studentIds: number[], expectedVersion?: number) {
    return request<{ session_id: number; student_ids: number[]; student_count: number; version: number }>(`/sessions/${sessionId}/membership`, {
      method: 'PUT',
      body: JSON.stringify({ student_ids: studentIds, expected_version: expectedVersion ?? null }),
    })
  },

  getStudentCategories() {
    return request<StudentCategory[]>('/student-categories')
  },

  createStudentCategory(name: string) {
    return request<StudentCategory>('/student-categories', { method: 'POST', body: JSON.stringify({ name }) })
  },

  updateStudentCategory(id: number, name: string) {
    return request<StudentCategory>(`/student-categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) })
  },

  deleteStudentCategory(id: number) {
    return request(`/student-categories/${id}`, { method: 'DELETE' })
  },

  getSheikhs() {
    return request<SheikhInfo[]>('/sheikhs')
  },

  getWhatsAppGroups() {
    return request<{ groups: WhatsAppGroup[] }>('/whatsend/groups')
  },

  getTahfizSettings() {
    return request<Circle>('/tahfiz/settings')
  },

  updateTahfizSettings(data: Record<string, unknown>) {
    return request<Circle>('/tahfiz/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  },

  getSessionProgress(sessionId: number) {
    return request<{
      enabled: boolean
      entries: import('./types').QuranProgressEntry[]
      previous_entries: import('./types').QuranProgressEntry[]
      suggested_entries: QuranProgressInput[]
      categories: import('./types').ProgressCategory[]
    }>(`/sessions/${sessionId}/progress`)
  },

  saveSessionProgress(sessionId: number, updates: QuranProgressInput[], deletions: Pick<QuranProgressInput, 'student_id' | 'category'>[] = []) {
    return request<{ session_id: number; saved: number }>(`/sessions/${sessionId}/progress/batch`, {
      method: 'POST',
      body: JSON.stringify({ updates, deletions }),
    })
  },

  getStudentProgress(studentId: number) {
    return request<{
      enabled: boolean
      entries: import('./types').QuranProgressEntry[]
      goals: import('./types').StudentGoal[]
      average_quality: number
      trend: import('./types').QuranProgressTrendPoint[]
      revisions: import('./types').QuranProgressRevision[]
    }>(`/students/${studentId}/progress`)
  },

  getStudentQuranPlans(studentId: number) {
    return request<{ plans: import('./types').StudentQuranPlan[]; student_enabled: boolean; categories: import('./types').WardCategory[] }>(`/students/${studentId}/quran-plans`)
  },

  updateStudentQuranPlans(studentId: number, plans: Omit<import('./types').StudentQuranPlan, 'id' | 'student_id' | 'updated_at'>[]) {
    return request<{ plans: import('./types').StudentQuranPlan[] }>(`/students/${studentId}/quran-plans`, {
      method: 'PUT',
      body: JSON.stringify({ plans }),
    })
  },

  setStudentProgressTracking(studentId: number, enabled: boolean) {
    return request<{ id: number; name: string }>(`/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify({ quran_progress_enabled: enabled }),
    })
  },

  createStudentGoal(studentId: number, data: Record<string, unknown>) {
    return request<import('./types').StudentGoal>(`/students/${studentId}/goals`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  },

  updateStudentGoal(studentId: number, goalId: number, data: Record<string, unknown>) {
    return request<import('./types').StudentGoal>(`/students/${studentId}/goals/${goalId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  },

  getProgressReport(dateFrom?: string, dateTo?: string, sheikhId?: number) {
    const params = new URLSearchParams()
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (sheikhId !== undefined) params.set('sheikh_id', String(sheikhId))
    const query = params.toString()
    return request<{
      enabled: boolean
      students: { student_id: number; student_name: string; entries: number; average_quality: number; mistakes: number; latest_entry: import('./types').QuranProgressEntry | null }[]
      category_totals: Record<string, number>
    }>(`/reports/quran-progress${query ? `?${query}` : ''}`)
  },

  getPlatformTahfiz(status?: string) {
    return request(`/platform/tahfiz${status ? `?status=${encodeURIComponent(status)}` : ''}`)
  },

  getPlatformUsers(query?: string) {
    return request(`/platform/users${query ? `?query=${encodeURIComponent(query)}` : ''}`)
  },

  getAuditLogs(filters: {
    page?: number
    pageSize?: number
    action?: string
    actorUserId?: number
    dateFrom?: string
    dateTo?: string
    query?: string
  } = {}) {
    const params = new URLSearchParams()
    params.set('page', String(filters.page || 1))
    params.set('page_size', String(filters.pageSize || 50))
    if (filters.action) params.set('action', filters.action)
    if (filters.actorUserId) params.set('actor_user_id', String(filters.actorUserId))
    if (filters.dateFrom) params.set('date_from', filters.dateFrom)
    if (filters.dateTo) params.set('date_to', filters.dateTo)
    if (filters.query) params.set('query', filters.query)
    return request<import('./types').AuditLogPage>(`/audit-logs?${params.toString()}`)
  },

  grantPlatformMembership(userId: number, tahfizId: number, role: 'admin' | 'sheikh' = 'admin', sheikhId?: number | null) {
    return request(`/platform/users/${userId}/memberships`, {
      method: 'POST',
      body: JSON.stringify({ tahfiz_id: tahfizId, role, sheikh_id: sheikhId ?? null }),
    })
  },

  revokePlatformMembership(userId: number, tahfizId: number) {
    return request(`/platform/users/${userId}/memberships/${tahfizId}`, { method: 'DELETE' })
  },

  getInvitations() {
    return request<import('./types').TahfizInvitation[]>('/invitations/')
  },

  createInvitation(roleIds: number[], sheikhId?: number | null, expiresHours = 48) {
    return request<import('./types').TahfizInvitation>('/invitations/', {
      method: 'POST',
      body: JSON.stringify({ role_ids: roleIds, sheikh_id: sheikhId ?? null, expires_hours: expiresHours }),
    })
  },

  updateExpenseCategories(expenseCategories: { id: string; label: string; enabled: boolean }[]) {
    return request<{ expense_categories: { id: string; label: string; enabled: boolean }[] }>('/finance/expense-categories', {
      method: 'PUT',
      body: JSON.stringify({ expense_categories: expenseCategories }),
    })
  },

  getPermissionCatalog() {
    return request<import('./types').PermissionCatalog>('/roles/catalog')
  },

  getRoles() {
    return request<import('./types').TahfizRole[]>('/roles')
  },

  createRole(name: string, permissions: string[]) {
    return request<import('./types').TahfizRole>('/roles', {
      method: 'POST',
      body: JSON.stringify({ name, permissions }),
    })
  },

  updateRole(id: number, data: { name?: string; permissions?: string[] }) {
    return request<import('./types').TahfizRole>(`/roles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  },

  deleteRole(id: number) {
    return request<{ message: string }>(`/roles/${id}`, { method: 'DELETE' })
  },

  getInvitationPreview(token: string) {
    return request<import('./types').TahfizInvitation>(`/invitations/preview/${encodeURIComponent(token)}`)
  },

  acceptInvitation(token: string) {
    return request<{ message: string; tahfiz_id: number; role: 'admin' | 'sheikh' }>(`/invitations/accept/${encodeURIComponent(token)}`, {
      method: 'POST',
    })
  },

  registerWithInvitation(token: string, username: string, password: string) {
    return request<TokenResponse>(`/invitations/register/${encodeURIComponent(token)}`, {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
  },

  revokeInvitation(id: number) {
    return request(`/invitations/${id}`, { method: 'DELETE' })
  },

  resendInvitation(id: number) {
    return request<import('./types').TahfizInvitation>(`/invitations/${id}/resend`, { method: 'POST' })
  },

  platformTahfizAction(id: number, action: 'approve' | 'reject' | 'suspend' | 'reactivate', reason?: string) {
    return request(`/platform/tahfiz/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || null }),
    })
  },

  enterSupportWorkspace(id: number) {
    return request(`/platform/tahfiz/${id}/support-access`, { method: 'POST' })
  },

  createFeedback(data: {
    category: import('./types').FeedbackCategory
    title: string
    description: string
    page_url?: string | null
  }) {
    return request<import('./types').FeedbackReport>('/feedback', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  },

  getPlatformFeedback(status?: import('./types').FeedbackStatus, query?: string) {
    const params = new URLSearchParams()
    if (status) params.set('status', status)
    if (query) params.set('query', query)
    const qs = params.toString()
    return request<import('./types').FeedbackReport[]>(`/platform/feedback${qs ? `?${qs}` : ''}`)
  },

  updatePlatformFeedback(
    id: number,
    status: import('./types').FeedbackStatus,
    resolutionNote?: string | null,
  ) {
    return request<import('./types').FeedbackReport>(`/platform/feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, resolution_note: resolutionNote || null }),
    })
  },

  createSheikh(name: string, circleId: number, phone?: string, whatsappGroupId?: string) {
    return request('/sheikhs', {
      method: 'POST',
      body: JSON.stringify({ name, circle_id: circleId, phone: phone || null, whatsapp_group_id: whatsappGroupId || null }),
    })
  },

  updateSheikh(id: number, name?: string, phone?: string, whatsappGroupId?: string, circleId?: number, attendanceAllStudentsAccess?: boolean) {
    const body: Record<string, unknown> = {}
    if (name !== undefined) body.name = name
    if (phone !== undefined) body.phone = phone ?? null
    if (whatsappGroupId !== undefined) body.whatsapp_group_id = whatsappGroupId ?? null
    if (circleId !== undefined) body.circle_id = circleId
    if (attendanceAllStudentsAccess !== undefined) body.attendance_all_students_access = attendanceAllStudentsAccess
    return request(`/sheikhs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  },

  getSheikhDeletionPreview(id: number) {
    return request<import('./types').SheikhDeletionPreview>(`/sheikhs/${id}/deletion-preview`)
  },

  deleteSheikh(id: number, studentResolutions: import('./types').SheikhStudentDeletionResolution[]) {
    return request<{ message: string; reassigned_students: number; deleted_students: number }>(`/sheikhs/${id}/delete`, {
      method: 'POST',
      body: JSON.stringify({ student_resolutions: studentResolutions }),
    })
  },

  getSheikhStudents(sheikhId: number) {
    return request(`/sheikhs/${sheikhId}/students`)
  },

  getStudents() {
    return request<StudentInfo[]>('/students')
  },

  getStudentCustomFields(includeInactive = false) {
    return request<{ fields: import('./types').StudentCustomField[]; can_create: boolean }>(`/student-custom-fields${includeInactive ? '?include_inactive=true' : ''}`)
  },

  createStudentCustomField(data: { name: string; field_type: import('./types').StudentCustomFieldType; options: string[]; is_required: boolean }) {
    return request<import('./types').StudentCustomField>('/student-custom-fields', { method: 'POST', body: JSON.stringify(data) })
  },

  updateStudentCustomField(id: number, data: { name: string; field_type: import('./types').StudentCustomFieldType; options: string[]; is_required: boolean; is_active: boolean }) {
    return request<import('./types').StudentCustomField>(`/student-custom-fields/${id}`, { method: 'PUT', body: JSON.stringify(data) })
  },

  updateStudentCustomFieldValues(studentId: number, values: Record<string, string | boolean | number | null>) {
    return request<{ student_id: number; values: Record<string, string | null> }>(`/students/${studentId}/custom-field-values`, {
      method: 'PUT',
      body: JSON.stringify({ values: Object.entries(values).map(([fieldId, value]) => ({ field_id: Number(fieldId), value })) }),
    })
  },

  getStudentProfile(studentId: number) {
    return request<StudentProfile>(`/students/${studentId}/profile`)
  },

  createStudent(name: string, sheikhId: number, phone?: string, birthday?: string, status?: string, parentPhones?: { phone_number: string; parent_type: string }[], registrationDate?: string, categoryIds?: number[], customFieldValues?: Record<string, string | boolean | number | null>, quranProgressEnabled?: boolean) {
    return request('/students', {
      method: 'POST',
      body: JSON.stringify({
        name,
        sheikh_id: sheikhId,
        phone: phone || null,
        birthday: birthday || null,
        status: status || 'مقيد',
        registration_date: registrationDate || null,
        parent_phones: parentPhones || [],
        category_ids: categoryIds || [],
        custom_field_values: customFieldValues || {},
        quran_progress_enabled: Boolean(quranProgressEnabled),
      }),
    })
  },

  getExcusedWeekdays(studentId: number) {
    return request(`/students/${studentId}/excused-weekdays`)
  },

  updateExcusedWeekdays(studentId: number, weekdays: { weekday: number; note?: string | null }[]) {
    return request(`/students/${studentId}/excused-weekdays`, {
      method: 'PUT',
      body: JSON.stringify({ weekdays }),
    })
  },

  getExcusedPeriods(studentId: number) {
    return request<import('./types').ExcusedPeriodInfo[]>(`/students/${studentId}/excused-periods`)
  },

  createExcusedPeriod(studentId: number, body: { start_date: string; end_date: string; reason: string }) {
    return request<import('./types').ExcusedPeriodInfo>(`/students/${studentId}/excused-periods`, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  updateExcusedPeriod(studentId: number, periodId: number, body: { start_date: string; end_date: string; reason: string }) {
    return request<import('./types').ExcusedPeriodInfo>(`/students/${studentId}/excused-periods/${periodId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  },

  cancelExcusedPeriod(studentId: number, periodId: number) {
    return request<import('./types').ExcusedPeriodInfo>(`/students/${studentId}/excused-periods/${periodId}/cancel`, { method: 'POST' })
  },

  endExcusedPeriodEarly(studentId: number, periodId: number, endDate: string) {
    return request<import('./types').ExcusedPeriodInfo>(`/students/${studentId}/excused-periods/${periodId}/early-return`, {
      method: 'POST',
      body: JSON.stringify({ end_date: endDate }),
    })
  },

  uploadStudentPic(studentId: number, file: File) {
    const formData = new FormData()
    formData.append('file', file)
    return request(`/students/${studentId}/upload-pic`, {
      method: 'POST',
      body: formData,
    })
  },

  updateStudent(id: number, name?: string, phone?: string, birthday?: string, profilePic?: string, status?: string, parentPhones?: { phone_number?: string; parent_type?: string }[], registrationDate?: string, categoryIds?: number[], customFieldValues?: Record<string, string | boolean | number | null>, quranProgressEnabled?: boolean) {
    const body: Record<string, unknown> = {}
    if (name !== undefined) body.name = name
    if (phone !== undefined) body.phone = phone ?? null
    if (birthday !== undefined) body.birthday = birthday ?? null
    if (profilePic !== undefined) body.profile_pic = profilePic ?? null
    if (status !== undefined) body.status = status
    if (registrationDate !== undefined) body.registration_date = registrationDate ?? null
    if (parentPhones !== undefined) body.parent_phones = parentPhones
    if (categoryIds !== undefined) body.category_ids = categoryIds
    if (customFieldValues !== undefined) body.custom_field_values = customFieldValues
    if (quranProgressEnabled !== undefined) body.quran_progress_enabled = quranProgressEnabled
    return request(`/students/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  },

  deleteStudent(id: number, deleteSessions: boolean = true) {
    return request(`/students/${id}?delete_sessions=${deleteSessions}`, { method: 'DELETE' })
  },

  reorderStudents(sheikhId: number, studentIds: number[]) {
    return request(`/sheikhs/${sheikhId}/students/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ student_ids: studentIds }),
    })
  },

  moveStudentSheikh(studentId: number, sheikhId: number, expectedCurrentSheikhId: number) {
    return request<MoveStudentResult>(`/students/${studentId}/move-sheikh`, {
      method: 'POST',
      body: JSON.stringify({
        sheikh_id: sheikhId,
        expected_current_sheikh_id: expectedCurrentSheikhId,
      }),
    })
  },

  addWarning(studentId: number, reason: string) {
    return request(`/students/${studentId}/warnings`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
  },

  sendStudentWarning(studentId: number, absentDates: string[]) {
    return request(`/students/${studentId}/warnings/send`, {
      method: 'POST',
      body: JSON.stringify({ absent_dates: absentDates }),
    })
  },

  getStudentWarningPreview(studentId: number) {
    return request(`/students/${studentId}/warnings/preview`)
  },

  deleteWarning(warningId: number) {
    return request(`/warnings/${warningId}`, { method: 'DELETE' })
  },

  updateWarning(warningId: number, reason: string) {
    return request(`/warnings/${warningId}`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    })
  },

  getCircles() {
    return request('/reports/circles')
  },

  createCircle(name: string, description?: string, maxWarnings?: number, weekStartDay?: number) {
    return request('/circles', {
      method: 'POST',
      body: JSON.stringify({ name, description: description || null, max_warnings: maxWarnings ?? 3, week_start_day: weekStartDay ?? 6 }),
    })
  },

  updateCircle(id: number, name?: string, description?: string, maxWarnings?: number, weekStartDay?: number) {
    const body: Record<string, unknown> = {}
    if (name !== undefined) body.name = name
    if (description !== undefined) body.description = description ?? null
    if (maxWarnings !== undefined) body.max_warnings = maxWarnings
    if (weekStartDay !== undefined) body.week_start_day = weekStartDay
    return request(`/circles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  },

  deleteCircle(id: number) {
    return request(`/circles/${id}`, { method: 'DELETE' })
  },

  getUsers() {
    return request<import('./types').UserInfo[]>('/users')
  },

  createUser(username: string, password: string, roleIds: number[], sheikhId?: number | null) {
    return request<import('./types').UserInfo>('/users', {
      method: 'POST',
      body: JSON.stringify({ username, password, role_ids: roleIds, sheikh_id: sheikhId || null }),
    })
  },

  updateUser(id: number, data: Record<string, unknown>) {
    return request(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  },

  deleteUser(id: number) {
    return request(`/users/${id}`, { method: 'DELETE' })
  },

  getCircleAttendanceRate(circleId: number, dateFrom?: string, dateTo?: string, sheikhId?: number) {
    const params = new URLSearchParams()
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (sheikhId !== undefined) params.set('sheikh_id', String(sheikhId))
    const qs = params.toString()
    return request(`/reports/circle/${circleId}/rate${qs ? `?${qs}` : ''}`)
  },

  getCircleStudentStats(circleId: number, dateFrom?: string, dateTo?: string, sheikhId?: number) {
    const params = new URLSearchParams()
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (sheikhId !== undefined) params.set('sheikh_id', String(sheikhId))
    const qs = params.toString()
    return request(`/reports/circle/${circleId}/student-stats${qs ? `?${qs}` : ''}`)
  },

  getStudentStreak(studentId: number) {
    return request(`/reports/student/${studentId}/streak`)
  },

  async exportFullDb() {
    const token = await getApiRuntime().getAccessToken()
    const res = await fetch(`${API_BASE}/export-db`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error('فشل تصدير قاعدة البيانات الكاملة')
    return res.blob()
  },

  getSavedFilters() {
    return request('/saved-filters/')
  },

  createSavedFilter(name: string, data: string) {
    return request('/saved-filters/', {
      method: 'POST',
      body: JSON.stringify({ name, data }),
    })
  },

  updateSavedFilter(id: number, name?: string, data?: string) {
    return request(`/saved-filters/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name, data }),
    })
  },

  deleteSavedFilter(id: number) {
    return request(`/saved-filters/${id}`, { method: 'DELETE' })
  },

  getAttendanceGrid(sheikhId?: number, circleId?: number, sessionIds?: number[], dateFrom?: string, dateTo?: string) {
    const params = new URLSearchParams()
    if (sheikhId) params.set('sheikh_id', String(sheikhId))
    if (circleId) params.set('circle_id', String(circleId))
    if (sessionIds && sessionIds.length > 0) params.set('session_ids', sessionIds.join(','))
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    const qs = params.toString()
    return request(`/reports/attendance-grid${qs ? `?${qs}` : ''}`)
  },

  getWarnings(sheikhId?: number) {
    const params = new URLSearchParams()
    if (sheikhId) params.set('sheikh_id', String(sheikhId))
    const qs = params.toString()
    return request(`/warnings${qs ? `?${qs}` : ''}`)
  },

  sendWarnings(warningIds: number[]) {
    return request('/warnings/send', {
      method: 'POST',
      body: JSON.stringify({ warning_ids: warningIds }),
    })
  },
}
