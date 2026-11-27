/**
 * Client for the Fly Stable FastAPI backend.
 *
 * Auth: the access token lives in memory only. The refresh token is an httpOnly cookie set by the
 * backend, so page scripts never see it; every request carries the CSRF header the backend expects
 * before it accepts that cookie. Refreshes are serialized across tabs (Web Locks), because the
 * backend rotates refresh tokens and revokes every session when an old one is reused.
 */

/**
 * Backend origin. Empty (the default): same origin, and Next.js proxies /api to BACKEND_URL (see
 * next.config.ts), which keeps the refresh cookie first-party.
 */
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');

export const apiUrl = (path: string): string => (/^https?:\/\//.test(path) ? path : `${API_BASE_URL}${path}`);

/** Not a credential: only remembers that a session cookie may exist, so visitors make no API calls. */
export type SessionScope = 'student' | 'admin';

export function sessionScope(pathname = typeof window === 'undefined' ? '' : window.location.pathname): SessionScope {
  return pathname === '/admin' || pathname.startsWith('/admin/') ? 'admin' : 'student';
}

const authPrefix = (scope: SessionScope) => scope === 'admin' ? '/api/admin' : '/api/auth';
const sessionHintKey = (scope: SessionScope) => scope === 'admin' ? 'fs_admin_session' : 'fs_session';
const CSRF_HEADER = 'X-Requested-With';
const CSRF_VALUE = 'fly-stable';

try {
  localStorage.removeItem('fs_refresh_token'); // refresh tokens were kept here before the cookie
} catch {
  // Storage unavailable.
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

export interface TokenResponse {
  access_token: string;
  refresh_token?: string | null;
  expires_in: number;
}

const scopeState = () => ({
  accessToken: null as string | null,
  refreshInFlight: null as Promise<boolean> | null,
  memorySessionHint: false,
});
const sessions = { student: scopeState(), admin: scopeState() };

export const session = {
  hasStoredSession(scope: SessionScope = 'student'): boolean {
    try {
      return localStorage.getItem(sessionHintKey(scope)) === '1';
    } catch {
      return sessions[scope].memorySessionHint; // storage unavailable (private mode): the session lasts until the tab closes
    }
  },
  store(tokens: TokenResponse, scope: SessionScope = 'student'): void {
    sessions[scope].accessToken = tokens.access_token;
    sessions[scope].memorySessionHint = true;
    try {
      localStorage.setItem(sessionHintKey(scope), '1');
    } catch {
      // Ignore.
    }
  },
  clear(scope: SessionScope = 'student'): void {
    sessions[scope].accessToken = null;
    sessions[scope].memorySessionHint = false;
    try {
      localStorage.removeItem(sessionHintKey(scope));
    } catch {
      // Ignore.
    }
  },
};

/** Every request: send the session cookie (also cross-origin) and the CSRF header. */
const baseInit = (): RequestInit => ({
  credentials: 'include',
  headers: { Accept: 'application/json', [CSRF_HEADER]: CSRF_VALUE },
});

async function rotateRefreshToken(scope: SessionScope): Promise<boolean> {
  // Checked inside the lock: another tab may have signed out meanwhile.
  if (!session.hasStoredSession(scope)) return false;
  const res = await fetch(apiUrl(`${authPrefix(scope)}/refresh`), { ...baseInit(), method: 'POST' }).catch(() => null);
  if (!res) return Boolean(sessions[scope].accessToken);
  if (!res.ok) {
    session.clear(scope);
    return false;
  }
  session.store((await res.json()) as TokenResponse, scope);
  return true;
}

/** Gets a new access token; concurrent callers for the same session share one refresh. */
export function refreshSession(scope: SessionScope = 'student'): Promise<boolean> {
  const current = sessions[scope];
  if (!current.refreshInFlight) {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const rotate = () => rotateRefreshToken(scope);
    const pending = locks ? locks.request(`fs-token-refresh-${scope}`, rotate).then((rotated) => rotated) : rotate();
    current.refreshInFlight = pending.finally(() => {
      current.refreshInFlight = null;
    });
  }
  return current.refreshInFlight;
}

/* ------------------------------------------------------------------ */
/* Requests                                                            */
/* ------------------------------------------------------------------ */

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body, FormData (multipart) or URLSearchParams (form-encoded). */
  body?: unknown;
  /** Send the access token (default true). */
  auth?: boolean;
  scope?: SessionScope;
  signal?: AbortSignal;
  /** Idempotency-Key for create requests: a retry with the same key returns the existing record. */
  idempotencyKey?: string;
}

/**
 * FastAPI errors are `{detail: string}` or `{detail: [{msg}]}`. A 500 is an unexpected failure, so its
 * body is never shown; 502/503 carry deliberate, user-safe messages (e.g. "payments are not configured").
 */
function errorMessage(status: number, data: unknown): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (status === 500 || (status > 500 && typeof detail !== 'string')) {
    return 'Something went wrong on our side. Please try again.';
  }
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => String((item as { msg?: string }).msg ?? '').replace(/^Value error, /, ''))
      .filter(Boolean)
      .join('\n');
  }
  if (status === 401) return 'Please sign in again.';
  if (status === 403) return 'You do not have access to this.';
  if (status === 404) return 'Not found.';
  if (status === 429) return 'Too many attempts. Please wait and try again.';
  return 'The request could not be completed.';
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, scope = sessionScope(), signal, idempotencyKey } = options;
  const current = sessions[scope];

  const send = () => {
    const init = baseInit();
    const headers = new Headers(init.headers);
    let payload: BodyInit | undefined;
    if (body instanceof FormData || body instanceof URLSearchParams) {
      payload = body;
    } else if (body !== undefined) {
      headers.set('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    if (auth && current.accessToken) headers.set('Authorization', `Bearer ${current.accessToken}`);
    if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
    return fetch(apiUrl(path), { ...init, method, headers, body: payload, signal });
  };

  if (auth && !current.accessToken && session.hasStoredSession(scope)) await refreshSession(scope);

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && session.hasStoredSession(scope) && (await refreshSession(scope))) {
      res = await send();
    }
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'Cannot reach the Fly Stable server. Check your connection and try again.');
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Non-JSON (e.g. a proxy error page): fall through to a generic message.
  }
  if (!res.ok) {
    let message = errorMessage(res.status, data);
    // Server failures get the request ID as a reference the team can find in the logs.
    const reference = res.status >= 500 ? res.headers.get('X-Request-ID') : null;
    if (reference) message += `\nReference: ${reference.slice(0, 12)}`;
    throw new ApiError(res.status, message, (data as { detail?: unknown } | null)?.detail);
  }
  return data as T;
}

const query = (params: Record<string, string | number | undefined | null>): string => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
};

/* ------------------------------------------------------------------ */
/* Types (mirrors of the backend response models)                      */
/* ------------------------------------------------------------------ */

export type Role = 'student' | 'admin' | 'super_admin' | 'sub_admin';

export const isAdminRole = (role: Role): boolean => role !== 'student';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: string;
  email_verified: boolean;
  phone_verified: boolean;
  /** Optional fine-grained capabilities returned for approved Sub Admin accounts. */
  permissions?: string[];
  /** Kept for backends that expose the legacy `admin` role plus a privilege flag. */
  is_super_admin?: boolean;
}

export type AdminAccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AdminAccessRequest {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  submitted_at: string;
  status: AdminAccessRequestStatus;
  reviewer_id: string | null;
  reviewer_name: string | null;
  reviewed_at: string | null;
  admin_account_id: string | null;
  email_verified_at: string | null;
  email_verification_required?: boolean;
}

export interface AdminAccessRequestList {
  items: AdminAccessRequest[];
  total: number;
}

export interface PortalNotification {
  id: string;
  event_type: string;
  title: string;
  message: string;
  entity_type: string;
  entity_id: string;
  student_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
  is_read: boolean;
  request_id?: string | null;
  request?: AdminAccessRequest | null;
}

export interface AdminNotification extends PortalNotification {
  request_id: string | null;
  request: AdminAccessRequest | null;
}

/** Google/Apple sign-in: tokens, or the next step (add a phone number, or enter the phone code). */
export interface OAuthSignInResponse extends Partial<TokenResponse> {
  status: 'signed_in' | 'phone_required' | 'verify_phone';
  signup_token: string | null;
  email: string | null;
  name: string | null;
  phone: string | null;
}

export interface StudentProfile {
  id: string;
  user_id: string;
  date_of_birth: string | null;
  gender: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  aviation_goal: string | null;
  student_id: string | null;
  application_status?: 'approved' | 'rejected' | null;
  application_reviewed_at?: string | null;
}

export interface CurriculumModule {
  id: string;
  title: string;
  description: string | null;
  /** Free modules are open to everyone; paid ones need a plan or purchase. */
  is_free: boolean;
  /** The module's part, or null when it sits directly under its book. */
  part_id: string | null;
}

/** An optional group of a book's modules. */
export interface CurriculumPart {
  id: string;
  title: string;
}

export interface CurriculumBook {
  id: string;
  name: string;
  description: string | null;
  is_free: boolean;
  parts: CurriculumPart[];
  modules: CurriculumModule[];
  /** Published content placed directly in the book (shown when the book opens; chapters are optional). */
  has_direct_content?: boolean;
  /** Active MCQ Practice questions placed directly in the book (no chapter). */
  direct_practice_questions?: number;
}

export interface CurriculumSubject {
  id: string;
  name: string;
  code: string;
  description: string | null;
  books: CurriculumBook[];
}

export interface ContentBlock {
  id: string;
  content_type: 'text' | 'image' | 'video' | 'pdf' | 'table';
  title: string | null;
  description: string | null;
  content_text: string | null;
  file_url: string | null;
  external_url: string | null;
  table_data: unknown;
}

export interface StudyMaterial {
  id: string;
  title: string;
  description: string | null;
  content_text: string | null;
  content_type: string;
  file_url: string | null;
  is_free: boolean;
}

export type ProgressStatus = 'started' | 'completed';

export interface StudyProgress {
  module_id: string;
  status: ProgressStatus;
  last_accessed_at: string;
}

export interface QuestionOption {
  id: string;
  option_key: string;
  option_text: string;
}

export interface PracticeQuestion {
  id: string;
  question_text: string;
  difficulty: string;
  is_free: boolean;
  options: QuestionOption[];
}

export interface PracticeFeedback {
  question_id: string;
  selected_option_id: string;
  is_correct: boolean;
  correct_option_id: string | null;
  explanation: string | null;
}

/** A book a per-book subject (Technical Subject) can be examined on. */
export interface MockExamBookOption {
  book_id: string;
  book_name: string;
  available_questions: number;
  can_start: boolean;
}

/** A subject's mock exam: settings and how many questions its bank has ready. */
export interface MockExamSubject {
  subject_id: string;
  subject_name: string;
  subject_code: string;
  per_book: boolean;
  total_questions: number;
  duration_minutes: number;
  available_questions: number;
  can_start: boolean;
  books: MockExamBookOption[];
}

export type MockExamStatus = 'in_progress' | 'submitted' | 'expired';

/** An attempt; the result fields are null until it is finished. */
export interface MockExamAttempt {
  id: string;
  subject_id: string;
  subject_name: string;
  book_id: string | null;
  book_name: string | null;
  total_questions: number;
  duration_minutes: number;
  status: MockExamStatus;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  server_time: string;
  answered_questions: number;
  correct_answers: number | null;
  incorrect_answers: number | null;
  unanswered_questions: number | null;
  percentage: string | null;
  time_taken_seconds: number | null;
}

/** An option as shown in the exam: labelled A-D by its shuffled position. */
export interface MockExamOption {
  id: string;
  label: string;
  option_text: string;
}

/** A question during the exam (no answer key). */
export interface MockExamQuestion {
  question_id: string;
  question_order: number;
  question_text: string;
  options: MockExamOption[];
  selected_option_id: string | null;
}

export interface MockExamReviewItem extends MockExamQuestion {
  correct_option_id: string | null;
  status: 'correct' | 'incorrect' | 'not_attempted';
  explanation: string | null;
}

export interface MockExamAnswer {
  question_id: string;
  selected_option_id: string | null;
}

export type AssessmentType = 'physics' | 'mathematics' | 'personality';
export type PsychometricAssessmentType = AssessmentType | 'physics_math';

export interface PersonalityScoringRules {
  option_scores: Record<string, Record<string, Record<string, string | number>>>;
  overall_weights: Record<string, string | number>;
}

export interface PsychometricAssessment {
  id: string;
  title: string;
  assessment_type: PsychometricAssessmentType;
  description: string;
  instructions: string | null;
  duration_minutes: number;
  question_count?: number;
  is_available: boolean;
  provider_key?: string | null;
}

export interface AdminPsychometricAssessment extends Omit<PsychometricAssessment, 'is_available'> {
  is_published: boolean;
  scoring_rules?: PersonalityScoringRules | null;
}

export interface PsychometricAssessmentInput {
  title: string;
  assessment_type: PsychometricAssessmentType;
  description: string;
  duration_minutes: number;
  is_published: boolean;
  provider_key?: string | null;
  total_questions?: number | null;
}

export interface AdminPsychometricQuestionOption {
  id: string;
  label: string;
  option_text: string;
  is_correct: boolean;
}

export interface AdminPsychometricQuestion {
  id: string;
  question_order: number;
  question_text: string;
  category: string | null;
  response_type: 'single_choice' | 'personality';
  marks?: number;
  options: AdminPsychometricQuestionOption[];
}

export interface PsychometricQuestionInput {
  prompt: string;
  category: string;
  options: { key?: string; text: string; is_correct: boolean }[];
  marks?: number;
}

export interface AdminStudentAssessmentAttempt {
  attempt_id: string;
  assessment_id: string;
  assessment_name: string;
  assessment_type: string;
  status: string;
  started_at: string;
  submitted_at: string | null;
  completed_at: string | null;
  result: AssessmentResultMetrics & {
    status: string;
    score: string | number | null;
    max_score: string | number | null;
    report: Record<string, unknown> | null;
  } | null;
}

export interface PsychometricOption {
  id: string;
  label: string;
  option_text: string;
}

export interface PsychometricQuestion {
  question_id: string;
  question_order: number;
  question_text: string;
  response_type: 'single_choice' | 'personality';
  options: PsychometricOption[];
  selected_option_id: string | null;
  response_value: string | null;
  marks?: number;
}

export interface PsychometricAttempt {
  id: string;
  assessment_id: string;
  assessment_title: string;
  assessment_type: PsychometricAssessmentType;
  status: 'in_progress' | 'submitted' | 'expired';
  duration_minutes: number;
  started_at: string;
  expires_at: string;
  answered_questions: number;
  questions: PsychometricQuestion[];
}

export interface PsychometricAnswer {
  question_id: string;
  selected_option_id: string | null;
  response_value: string | null;
}

export interface PsychometricHistoryItem {
  attempt_id: string;
  assessment_title: string;
  assessment_type: PsychometricAssessmentType;
  status: 'in_progress' | 'submitted' | 'expired';
  started_at: string;
  submitted_at: string | null;
  result_id: string | null;
  percentage: number | null;
}

interface AssessmentResultMetrics {
  total_questions?: number | null;
  correct_answers?: number | null;
  incorrect_answers?: number | null;
  unanswered_questions?: number | null;
  total_marks?: string | number | null;
  marks_obtained?: string | number | null;
  percentage?: string | number | null;
  personality_results?: Record<string, unknown> | null;
  overall_result?: Record<string, unknown> | null;
}

export interface PsychometricResult extends Omit<AssessmentResultMetrics, 'percentage'> {
  id: string;
  attempt_id: string;
  status: 'pending' | 'completed';
  assessment_title: string;
  assessment_type: PsychometricAssessmentType;
  completed_at: string;
  score: number | null;
  max_score: number | null;
  percentage: number | null;
  summary: string | null;
  category_scores: { name: string; score: number; interpretation: string | null }[];
  recommendations: string[];
}

export interface PsychometricSubmission {
  result_id: string;
}

interface PsychometricAssessmentResponse {
  id: string;
  title: string;
  assessment_type: PsychometricAssessmentType;
  description: string | null;
  duration_minutes: number;
  is_published: boolean;
  is_available?: boolean;
  question_count?: number;
  instructions?: string | null;
  provider_key?: string | null;
  total_questions?: number | null;
  scoring_rules?: PersonalityScoringRules | null;
}

interface PsychometricQuestionResponse {
  id: string;
  prompt: string;
  category: string | null;
  correct_option_key?: string | null;
  question_order: number;
  marks?: string | number | null;
  options: { key: string | null; text: string; is_correct: boolean }[];
}

type StudentPsychometricQuestionResponse = Omit<PsychometricQuestionResponse, 'options' | 'correct_option_key'> & {
  options: { key: string | null; text: string }[];
  selected_option_key: string | null;
};

const mapAssessment = (assessment: PsychometricAssessmentResponse): PsychometricAssessment => ({
  id: assessment.id,
  title: assessment.title,
  assessment_type: assessment.assessment_type,
  description: assessment.description ?? '',
  instructions: assessment.instructions ?? null,
  duration_minutes: assessment.duration_minutes,
  question_count: assessment.total_questions ?? assessment.question_count,
  is_available: assessment.is_available ?? assessment.is_published,
  ...(assessment.provider_key !== undefined && { provider_key: assessment.provider_key }),
});

const mapAdminAssessment = (assessment: PsychometricAssessmentResponse): AdminPsychometricAssessment => ({
  ...mapAssessment(assessment),
  is_published: assessment.is_published,
  scoring_rules: assessment.scoring_rules,
});

const mapAdminQuestion = (
  question: PsychometricQuestionResponse,
  assessmentType: PsychometricAssessmentType
): AdminPsychometricQuestion => ({
  id: question.id,
  question_order: question.question_order,
  question_text: question.prompt,
  category: question.category,
  response_type: assessmentType === 'personality' ? 'personality' : 'single_choice',
  marks: numericResultValue(question.marks) ?? undefined,
  options: question.options.map((option, index) => {
    const label = option.key ?? String.fromCharCode(65 + index);
    return {
      id: `${question.id}:${label}`,
      label,
      option_text: option.text,
      is_correct: question.correct_option_key ? question.correct_option_key === label : option.is_correct,
    };
  }),
});

interface PsychometricResultResponse extends AssessmentResultMetrics {
  id: string;
  attempt_id: string;
  status: 'pending' | 'completed';
  score: number | string | null;
  max_score: number | string | null;
  report: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  assessment_type?: PsychometricAssessmentType;
}

export const numericResultValue = (value: unknown): number | null => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export function psychometricReport(report: Record<string, unknown>) {
  const categories = Array.isArray(report.category_scores) ? report.category_scores : [];
  const recommendations = Array.isArray(report.recommendations) ? report.recommendations : [];
  return {
    summary: typeof report.summary === 'string' ? report.summary : null,
    category_scores: categories.flatMap((category) => {
      if (!category || typeof category !== 'object') return [];
      const value = category as Record<string, unknown>;
      if (typeof value.name !== 'string' || typeof value.score !== 'number') return [];
      return [{
        name: value.name,
        score: value.score,
        interpretation: typeof value.interpretation === 'string' ? value.interpretation : null,
      }];
    }),
    recommendations: recommendations.filter((item): item is string => typeof item === 'string'),
  };
}

function mapPsychometricResult(result: PsychometricResultResponse, attempt: Pick<PsychometricAttempt, 'assessment_title' | 'assessment_type'>): PsychometricResult {
  const report = result.report ?? {};
  const personality = attempt.assessment_type === 'personality';
  const profile = psychometricReport(personality && report.score_type === 'raw' ? {} : report);
  const score = personality ? null : numericResultValue(result.marks_obtained ?? result.score);
  const maxScore = personality ? null : numericResultValue(result.total_marks ?? result.max_score);
  const correct = numericResultValue(result.correct_answers ?? report.correct_answers);
  const total = numericResultValue(result.total_questions ?? report.total_questions);
  return {
    ...profile,
    id: result.id,
    attempt_id: result.attempt_id,
    status: result.status,
    assessment_title: attempt.assessment_title,
    assessment_type: attempt.assessment_type,
    completed_at: result.updated_at,
    score,
    max_score: maxScore,
    percentage: personality ? null : numericResultValue(result.percentage) ?? (score !== null && maxScore !== null && maxScore > 0 ? (score / maxScore) * 100 : null),
    total_questions: personality ? null : total,
    correct_answers: personality ? null : correct,
    incorrect_answers: personality ? null : numericResultValue(result.incorrect_answers ?? report.incorrect_answers),
    unanswered_questions: personality ? null : numericResultValue(result.unanswered_questions ?? report.unanswered_questions),
    personality_results: personality ? result.personality_results : null,
    overall_result: personality ? result.overall_result : null,
    summary: profile.summary ?? (!personality && correct !== null && total !== null
      ? `You answered ${correct} of ${total} questions correctly.` : null),
  };
}

export interface Performance {
  exams: {
    attempt_id: string;
    exam_title: string;
    subject_name: string;
    score: number | null;
    percentage: string | null;
    is_passed: boolean | null;
    submitted_at: string;
  }[];
  subjects: {
    subject_id: string;
    subject_name: string;
    practice_answers: number;
    practice_correct: number;
    modules_completed: number;
  }[];
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price: string;
  duration_days: number;
  trial_days: number;
  is_active: boolean;
}

export interface Subscription {
  id: string;
  plan_id: string;
  /** The plan's name, also for plans that are no longer offered. */
  plan_name: string;
  is_trial: boolean;
  status: string;
  starts_at: string;
  ends_at: string;
}

export interface AdminSubscription extends Subscription {
  user_id: string;
  order_id: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  total_amount: string;
  status: string;
  created_at?: string;
  items?: { item_type: string; item_id: string; unit_price: string; quantity: number }[];
  /** The latest payment state (paid/refunded settle it); null before a payment starts. */
  payment_status?: string | null;
}

export interface PaymentCheckout {
  payment_id: string;
  provider_order_id: string;
  amount: number;
  currency: string;
  key_id: string;
}

export interface Payment {
  id: string;
  order_id: string;
  user_id: string;
  amount: string;
  status: string;
  paid_at: string | null;
  provider_payment_id: string | null;
  refund_id: string | null;
  refund_reason: string | null;
  refunded_at: string | null;
  created_at: string;
}

/** What a mentorship session is for (e.g. Career Guidance), with its price. */
export interface MentorshipPurpose {
  id: string;
  name: string;
  description: string;
  price: string;
  is_active: boolean;
}

/** When sessions can be booked (dates are YYYY-MM-DD, times HH:MM:SS, all IST). */
export interface MentorshipBookingWindow {
  first_date: string;
  last_date: string;
  day_start: string;
  day_end: string;
  slot_step_minutes: number;
  durations: 60[];
  timezone: string;
}

export interface MentorshipSlot {
  start_time: string;
  end_time: string;
  available: boolean;
}

export type MentorshipBookingStatus = 'pending' | 'confirmed' | 'unavailable' | 'rejected' | 'completed' | 'cancelled';

/** A booking; the student's contact details and the purpose and price are as they were when booked. */
export interface MentorshipBooking {
  id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  student_mobile: string | null;
  purpose_id: string;
  purpose_name: string;
  purpose_description: string;
  mentor?: { name: string } | null;
  amount: string;
  session_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  booking_status: MentorshipBookingStatus;
  payment_status: string;
  meeting_link: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface MentorshipBookingInput {
  purpose_id: string;
  session_date: string;
  start_time: string;
  duration_minutes: 60;
}

export interface RentalProduct {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price_per_day: string;
  security_deposit: string;
  deposit_required?: boolean;
  deposit_amount?: string;
  allows_no_deposit?: boolean;
  available_quantity: number;
  image_url: string | null;
  condition: string | null;
}

export interface RentalQuoteRequest {
  start_date: string;
  end_date: string;
  items: { product_id: string; quantity: number; without_deposit?: true }[];
}

export interface RentalQuote {
  start_date: string;
  end_date: string;
  duration_days: number;
  rental_amount: string;
  security_deposit: string;
  total_amount: string;
  currency: 'INR';
  quote_revision?: string;
}

export type RentalStatus = 'pending' | 'confirmed' | 'approved' | 'rejected' | 'shipped' | 'returned' | 'cancelled';

export interface RentalOrder {
  id: string;
  order_number: string;
  student_id: string;
  start_date: string;
  end_date: string;
  duration_days?: number;
  rental_amount?: string;
  total_amount: string;
  security_deposit: string;
  shipping_address: string | null;
  status: RentalStatus;
  payment_status?: string;
  created_at: string;
  items: { product_id: string; product_name?: string; quantity: number; price_per_day: string; total_amount: string }[];
}

export interface RentalHistoryEntry {
  id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
}

export type KycDocumentType = 'id_proof' | 'address_proof' | 'pilot_licence' | 'other';

export interface KycDocument {
  id: string;
  user_id: string;
  document_type: KycDocumentType;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface AdminOverview {
  students: number;
  active_subscriptions: number;
  published_exams: number;
  /** Subjects whose subject-wise mock exam is live for students. */
  live_mock_exams: number;
  active_questions: number;
  pending_rentals: number;
  pending_bookings: number;
  paid_payments: number;
  revenue: string;
  as_of: string;
  revenue_summary: {
    currency: 'INR'; total_collected: string; month_to_date_collected: string; collected_payments: number;
    verification_status: 'verified' | 'incomplete' | 'no_collections'; unverified_paid_records: number;
    settlement_summary: { status: 'unavailable'; refunded_amount: string; refunded_payments: number; detail: string };
  };
  fleet_readiness: {
    registered_students: number; online_now: number | null; daily_active_users: number; weekly_active_users: number;
    monthly_active_users: number; dau_mau_percentage: number | null;
  };
  mission_duration: {
    average_learning_session_seconds: number | null; average_mock_exam_seconds: number | null;
    average_flight_deck_session_seconds: number | null; mock_exam_sample_count: number;
  };
  growth_telemetry: { start_date: string; end_date: string; granularity: AnalyticsGranularity; timezone: string; activity_sources: string[]; points: TelemetryPoint[] };
  system_diagnostics: AdminDiagnostics;
}

export type AnalyticsGranularity = 'day' | 'week' | 'month';
export type TelemetryPoint = { date: string; label: string; registrations: number; active_students: number; activity_events: number };
export type AdminDiagnostic = { status: 'operational' | 'degraded' | 'unavailable'; response_time_ms: number | null; detail: string; last_verified_at: string | null };
export type AdminDiagnostics = Record<'backend_api' | 'postgresql' | 'authentication' | 'payment_integration' | 'notification_service' | 'rental_service', AdminDiagnostic>;

export interface AdminStudent {
  id: string;
  student_id?: string | null;
  name: string;
  email: string;
  phone: string;
  email_verified: boolean;
  phone_verified: boolean;
  status: string;
  created_at: string;
  last_login_at: string | null;
}

export interface AdminStudentDirectoryItem extends AdminStudent {
  subscription_status: string;
  latest_rental_status: string | null;
  assessment_attempts: number;
  last_assessment_at: string | null;
}

export interface AdminStudentFilters {
  account_status?: string;
  subscription_status?: string;
  rental_status?: string;
  assessment_activity?: string;
  assessment_type?: AssessmentType;
  registered_from?: string;
  registered_to?: string;
  sort_by?: 'created_at' | 'name' | 'email' | 'phone' | 'status' | 'student_id';
  sort_order?: 'asc' | 'desc';
}

type NamedRecord = { id: string; name: string };

export interface AdminStudentDetails extends AdminStudent {
  profile: StudentProfile | null;
  rentals: RentalOrder[];
  subscriptions: {
    current_plan: AdminStudentPlan | null;
    history: AdminStudentPlan[];
    payment_history: Payment[];
  };
  physics_assessment_history: AdminStudentAssessmentAttempt[];
  mathematics_assessment_history: AdminStudentAssessmentAttempt[];
  personality_assessment_history: AdminStudentAssessmentAttempt[];
  mock_exams: AdminStudentExam[];
  learning_progress: {
    enrolled_courses: NamedRecord[] | null;
    selected_subjects: NamedRecord[] | null;
    studied_books: NamedRecord[];
    studied_subjects: NamedRecord[];
    module_progress: (StudyProgress & { module_name: string; started_at: string; completed_at: string | null })[];
    completed_modules: string[];
    study_activity: { practice_answers: number; last_practice_at: string | null; last_module_access_at: string | null };
    subject_performance: Performance['subjects'];
  };
  mentorship: { assigned_tutor: NamedRecord | null; bookings: MentorshipBooking[] };
}

export interface AdminStudentPlan extends AdminSubscription {
  plan: Plan;
  duration_months: number | null;
  effective_status: string;
}

export interface AdminStudentExam {
  attempt_id: string;
  exam_name: string;
  subject_name: string;
  status: string;
  total_questions: number;
  correct_answers: number | null;
  incorrect_answers: number | null;
  total_marks: number;
  marks_obtained: number | null;
  percentage: string | null;
  exam_date: string;
}

/* ------------------------------------------------------------------ */
/* Endpoints                                                           */
/* ------------------------------------------------------------------ */

export const authApi = {
  login: (identifier: string, password: string, scope: SessionScope = 'student') =>
    request<TokenResponse>(`${authPrefix(scope)}/login`, {
      method: 'POST',
      auth: false,
      body: new URLSearchParams({ username: identifier, password }),
    }),
  signup: (body: { name: string; email: string; phone: string; password: string; password_confirmation: string; referral_code?: string }) =>
    request<AuthUser>('/api/auth/signup', { method: 'POST', auth: false, body }),
  requestOtp: (channel: 'email' | 'phone', destination: string, purpose: 'registration' | 'login' | 'reset') =>
    request<{ message: string }>(`/api/otp/${channel}/request`, {
      method: 'POST',
      auth: false,
      body: { destination, purpose },
    }),
  verifyOtp: (channel: 'email' | 'phone', destination: string, purpose: 'registration' | 'login', code: string) =>
    request<{ verified: boolean } & Partial<TokenResponse>>(`/api/otp/${channel}/verify`, {
      method: 'POST',
      auth: false,
      body: { destination, purpose, code },
    }),
  forgotPassword: (identifier: string) =>
    request<{ message: string }>('/api/auth/forgot-password', { method: 'POST', auth: false, body: { identifier } }),
  resetPassword: (identifier: string, code: string, newPassword: string) =>
    request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      auth: false,
      body: { identifier, code, new_password: newPassword, password_confirmation: newPassword },
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: { current_password: currentPassword, new_password: newPassword, password_confirmation: newPassword },
    }),
  oauthSignIn: (provider: 'google' | 'apple', body: { id_token: string; nonce: string; name?: string }) =>
    request<OAuthSignInResponse>(`/api/auth/oauth/${provider}`, { method: 'POST', auth: false, body }),
  oauthComplete: (body: { signup_token: string; name: string; phone: string }) =>
    request<OAuthSignInResponse>('/api/auth/oauth/complete', { method: 'POST', auth: false, body }),
  me: async (scope: SessionScope = 'student'): Promise<AuthUser> => {
    if (scope === 'student') return request<AuthUser>('/api/auth/me', { scope });
    const account = await request<Pick<AuthUser, 'name' | 'email' | 'role'> & { user_id: string }>('/api/admin/me', { scope });
    return {
      id: account.user_id, name: account.name, email: account.email, role: account.role,
      status: 'active', phone: '', email_verified: true, phone_verified: false,
    };
  },
  logout: (scope: SessionScope = 'student') => request(`${authPrefix(scope)}/logout`, { method: 'POST', scope }),
  requestAdminSetup: (email: string) =>
    request<{ message: string }>('/api/admin/setup/request', { method: 'POST', auth: false, body: { email } }),
  verifyAdminSetup: (email: string, code: string, password: string) =>
    request<{ message: string }>('/api/admin/setup/verify', {
      method: 'POST', auth: false, body: { email, code, new_password: password, password_confirmation: password },
    }),
};

type AdminRequestResponse = Omit<AdminAccessRequest, 'status' | 'reviewer_name'> & {
  status: 'Pending' | 'Approved' | 'Rejected';
};

function adminRequestFromApi(row: AdminRequestResponse): AdminAccessRequest {
  return {
    ...row,
    status: row.status.toLowerCase() as AdminAccessRequestStatus,
    // The access-request contract exposes the reviewer id. Only a Super Admin
    // can call the review endpoint, so use that human-readable role in history.
    reviewer_name: row.reviewer_id ? 'Super Admin' : null,
  };
}

type AdminNotificationResponse = Omit<AdminNotification, 'request'> & { request: AdminRequestResponse | null };

/** Notification list paging and (optional) server-side filters of the Notification Center. */
export interface NotificationQuery {
  limit?: number;
  offset?: number;
  created_after?: string;
  is_read?: 'true' | 'false';
  category?: 'approvals' | 'payment' | 'subscription' | 'mentorship_booking' | 'rental_order' | 'admin_access_request' | 'other';
  payment_status?: 'paid' | 'pending' | 'failed' | 'not_required' | 'refunded';
  q?: string;
}

function adminNotificationFromApi(row: AdminNotificationResponse): AdminNotification {
  return { ...row, request: row.request ? adminRequestFromApi(row.request) : null };
}

export const adminAccessApi = {
  request: async (body: { name: string; email: string; phone: string; password: string; password_confirmation: string }) =>
    adminRequestFromApi(await request<AdminRequestResponse>('/api/admin/signup', { method: 'POST', auth: false, body })),
  list: async (status: 'pending' | 'history'): Promise<AdminAccessRequestList> => {
    const path = status === 'history' ? '/api/admin/access-requests/history' : '/api/admin/access-requests';
    const rows = await request<AdminRequestResponse[]>(path, { scope: 'admin' });
    return { items: rows.map(adminRequestFromApi), total: rows.length };
  },
  review: async (requestId: string, decision: 'approved' | 'rejected') =>
    adminRequestFromApi(await request<AdminRequestResponse>(`/api/admin/access-requests/${requestId}/review`, {
      method: 'POST',
      scope: 'admin',
      body: { decision: decision === 'approved' ? 'Approved' : 'Rejected' },
    })),
  notifications: async (page: NotificationQuery = {}): Promise<AdminNotification[]> => {
    const rows = await request<AdminNotificationResponse[]>(
      `/api/admin/notifications${query({ ...page })}`, { scope: 'admin' },
    );
    return rows.map(adminNotificationFromApi);
  },
  unreadCount: () => request<{ unread_count: number }>('/api/admin/notifications/unread-count', { scope: 'admin' }),
  notification: async (notificationId: string) =>
    adminNotificationFromApi(await request<AdminNotificationResponse>(`/api/admin/notifications/${encodeURIComponent(notificationId)}`, { scope: 'admin' })),
  markNotificationRead: (notificationId: string, signal?: AbortSignal) =>
    request<Omit<AdminNotification, 'request'>>(`/api/admin/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'PATCH', scope: 'admin', signal }),
  markAllNotificationsRead: (signal?: AbortSignal) =>
    request<{ marked_read: number }>('/api/admin/notifications/read-all', { method: 'PATCH', scope: 'admin', signal }),
  resendVerification: (email: string) =>
    request<{ message: string }>('/api/admin/signup/resend', { method: 'POST', auth: false, body: { email } }),
  verifyEmail: (email: string, password: string, code: string) =>
    request<{ message: string }>('/api/admin/signup/verify', {
      method: 'POST',
      auth: false,
      body: { email, password, code },
    }),
};

const STUDENT_NOTIFICATIONS = '/api/student/notifications';

export const studentNotificationApi = {
  notifications: (page: NotificationQuery = {}) =>
    request<PortalNotification[]>(`${STUDENT_NOTIFICATIONS}${query({ ...page })}`, { scope: 'student' }),
  unreadCount: () => request<{ unread_count: number }>(`${STUDENT_NOTIFICATIONS}/unread-count`, { scope: 'student' }),
  notification: (id: string) =>
    request<PortalNotification>(`${STUDENT_NOTIFICATIONS}/${encodeURIComponent(id)}`, { scope: 'student' }),
  markNotificationRead: (id: string, signal?: AbortSignal) =>
    request<PortalNotification>(`${STUDENT_NOTIFICATIONS}/${encodeURIComponent(id)}/read`, { method: 'PATCH', scope: 'student', signal }),
  markAllNotificationsRead: (signal?: AbortSignal) =>
    request<{ marked_read: number }>(`${STUDENT_NOTIFICATIONS}/read-all`, { method: 'PATCH', scope: 'student', signal }),
};

export const profileApi = {
  get: (userId: string, scope?: SessionScope) => request<StudentProfile>(`/api/students/${encodeURIComponent(userId)}/profile`, { scope }),
  update: (userId: string, body: Partial<Omit<StudentProfile, 'id' | 'user_id' | 'student_id' | 'application_status' | 'application_reviewed_at'>>) =>
    request<StudentProfile>(`/api/students/${userId}/profile`, { method: 'PUT', body }),
};

export const studyApi = {
  curriculum: () => request<CurriculumSubject[]>('/api/curriculum', { auth: false }),
  contentBlocks: (moduleId: string) => request<ContentBlock[]>(`/api/modules/${moduleId}/content-blocks`),
  /** Content placed directly in a book (no part or chapter). */
  bookContent: (bookId: string) => request<ContentBlock[]>(`/api/books/${bookId}/content-blocks`),
  materials: (moduleId: string) => request<StudyMaterial[]>(`/api/modules/${moduleId}/study-materials`),
  progress: () => request<StudyProgress[]>('/api/student/progress'),
  setProgress: (moduleId: string, status: ProgressStatus) =>
    request<StudyProgress>(`/api/student/modules/${moduleId}/progress`, { method: 'PUT', body: { status } }),
};

export const practiceApi = {
  questions: (moduleId: string, limit = 100, offset = 0) =>
    request<PracticeQuestion[]>(`/api/student/modules/${moduleId}/practice-questions${query({ limit, offset })}`),
  /** Questions placed directly in a book (no chapter). */
  bookQuestions: (bookId: string, limit = 100, offset = 0) =>
    request<PracticeQuestion[]>(`/api/student/books/${bookId}/practice-questions${query({ limit, offset })}`),
  answer: (questionId: string, optionId: string) =>
    request<PracticeFeedback>('/api/student/practice-answers', {
      method: 'POST',
      body: { question_id: questionId, selected_option_id: optionId },
    }),
  performance: () => request<Performance>('/api/student/performance'),
};

const MOCK_EXAMS = '/api/student/subject-mock-exams';

/** Subject-wise mock exams: random papers per subject (or per book for Technical Subject). */
export const mockExamApi = {
  subjects: () => request<MockExamSubject[]>(`${MOCK_EXAMS}/subjects`),
  history: () => request<MockExamAttempt[]>(`${MOCK_EXAMS}/attempts?limit=200`),
  active: () => request<MockExamAttempt | null>(`${MOCK_EXAMS}/attempts/active`),
  start: (subjectId: string, bookId: string | null) =>
    request<MockExamAttempt>(`${MOCK_EXAMS}/attempts`, { method: 'POST', body: { subject_id: subjectId, book_id: bookId } }),
  attempt: (attemptId: string) => request<MockExamAttempt>(`${MOCK_EXAMS}/attempts/${attemptId}`),
  questions: (attemptId: string) => request<MockExamQuestion[]>(`${MOCK_EXAMS}/attempts/${attemptId}/questions`),
  /** selectedOptionId null clears the answer. */
  saveAnswer: (attemptId: string, questionId: string, selectedOptionId: string | null) =>
    request<MockExamAnswer[]>(`${MOCK_EXAMS}/attempts/${attemptId}/answers`, {
      method: 'PUT',
      body: [{ question_id: questionId, selected_option_id: selectedOptionId }],
    }),
  submit: (attemptId: string, answers: MockExamAnswer[] = []) =>
    request<MockExamAttempt>(`${MOCK_EXAMS}/attempts/${attemptId}/submit`, { method: 'POST', body: { answers } }),
  result: (attemptId: string) => request<MockExamAttempt>(`${MOCK_EXAMS}/attempts/${attemptId}/result`),
  review: (attemptId: string) => request<MockExamReviewItem[]>(`${MOCK_EXAMS}/attempts/${attemptId}/review`),
};

export const psychometricApi = {
  assessmentTypes: () => request<AssessmentType[]>('/api/psychometric/assessment-types', { scope: 'student' }),
  assessments: async (type?: AssessmentType, offset?: number, limit?: number) => {
    const assessments = await request<PsychometricAssessmentResponse[]>(`/api/psychometric/assessments${query({ assessment_type: type, offset, limit })}`, { scope: 'student' });
    return assessments.map(mapAssessment);
  },
  assessment: async (id: string) => mapAssessment(await request<PsychometricAssessmentResponse>(
    `/api/psychometric/assessments/${encodeURIComponent(id)}`, { scope: 'student' },
  )),
  start: (assessmentId: string) =>
    request<{
      id: string;
      assessment_id: string;
      assessment_title: string;
      assessment_type: PsychometricAssessmentType;
      duration_minutes: number;
      status: PsychometricAttempt['status'];
      started_at: string;
      questions: StudentPsychometricQuestionResponse[];
    }>('/api/psychometric/start', { method: 'POST', body: { assessment_id: assessmentId } }).then(mapAttempt),
  attempt: (attemptId: string) =>
    request<{
      id: string;
      assessment_id: string;
      assessment_title: string;
      assessment_type: PsychometricAssessmentType;
      duration_minutes: number;
      status: PsychometricAttempt['status'];
      started_at: string;
      questions: StudentPsychometricQuestionResponse[];
    }>(`/api/psychometric/attempts/${attemptId}`).then(mapAttempt),
  saveAnswers: (attemptId: string, answers: PsychometricAnswer[]) =>
    request<unknown>(`/api/psychometric/attempts/${attemptId}/answers`, {
      method: 'PUT',
      body: answers.map((answer) => ({
        question_id: answer.question_id,
        selected_option_key: answer.selected_option_id,
      })),
    }),
  submit: async (attemptId: string, answers: PsychometricAnswer[]) => {
    if (answers.length > 0) await psychometricApi.saveAnswers(attemptId, answers);
    const result = await request<{ id: string }>(`/api/psychometric/attempts/${attemptId}/submit`, { method: 'POST' });
    return { result_id: result.id };
  },
  result: async (resultId: string) => {
    const result = await request<PsychometricResultResponse>(`/api/psychometric/results/${resultId}`);
    const attempt = await psychometricApi.attempt(result.attempt_id);
    return mapPsychometricResult(result, attempt);
  },
  history: async (limit = 50, type?: AssessmentType, offset?: number) => {
    const history = await request<
      {
        attempt: {
          id: string;
          assessment_id: string;
          assessment_type?: PsychometricAssessmentType;
          assessment_title?: string;
          status: 'in_progress' | 'submitted';
          started_at: string;
          submitted_at: string | null;
        };
        result: PsychometricResultResponse | null;
      }[]
    >(`/api/psychometric/history${query({ limit, assessment_type: type, offset })}`);
    return Promise.all(
      history.map(async ({ attempt: item, result }) => {
        const attempt = item.assessment_type && item.assessment_title ? {
          assessment_type: item.assessment_type,
          assessment_title: item.assessment_title,
        } : await psychometricApi.attempt(item.id);
        const score = result && attempt.assessment_type !== 'personality' ? numericResultValue(result.score) : null;
        const maxScore = result && attempt.assessment_type !== 'personality' ? numericResultValue(result.max_score) : null;
        return {
          attempt_id: item.id,
          assessment_title: attempt.assessment_title,
          assessment_type: attempt.assessment_type,
          status: item.status,
          started_at: item.started_at,
          submitted_at: item.submitted_at,
          result_id: result?.id ?? null,
          percentage: attempt.assessment_type === 'personality' ? null : numericResultValue(result?.percentage) ?? (score !== null && maxScore !== null && maxScore > 0 ? (score / maxScore) * 100 : null),
        } satisfies PsychometricHistoryItem;
      })
    );
  },
};

function mapAttempt(
  attempt: {
    id: string;
    assessment_id: string;
    assessment_title: string;
    assessment_type: PsychometricAssessmentType;
    duration_minutes: number;
    status: PsychometricAttempt['status'];
    started_at: string;
    questions: StudentPsychometricQuestionResponse[];
  }
): PsychometricAttempt {
  return {
    id: attempt.id,
    assessment_id: attempt.assessment_id,
    assessment_title: attempt.assessment_title,
    assessment_type: attempt.assessment_type,
    status: attempt.status,
    duration_minutes: attempt.duration_minutes,
    started_at: attempt.started_at,
    expires_at: new Date(new Date(attempt.started_at).getTime() + attempt.duration_minutes * 60_000).toISOString(),
    answered_questions: attempt.questions.filter((question) => question.selected_option_key).length,
    questions: attempt.questions.map((question) => ({
      question_id: question.id,
      question_order: question.question_order,
      question_text: question.prompt,
      response_type: attempt.assessment_type === 'personality' ? 'personality' : 'single_choice',
      marks: numericResultValue(question.marks) ?? undefined,
      options: question.options.map((option, index) => {
        const label = option.key ?? String.fromCharCode(65 + index);
        return { id: label, label, option_text: option.text };
      }),
      selected_option_id: question.selected_option_key ?? null,
      response_value: null,
    })),
  };
}

export const psychometricAdminApi = {
  assessments: async () => {
    const assessments = await request<PsychometricAssessmentResponse[]>('/api/admin/psychometric/assessments', { scope: 'admin' });
    return assessments.map(mapAdminAssessment);
  },
  createAssessment: async (body: Omit<PsychometricAssessmentInput, 'assessment_type'> & { assessment_type: AssessmentType }) => {
    const assessment = await request<PsychometricAssessmentResponse>('/api/admin/psychometric/assessments', {
      method: 'POST',
      scope: 'admin',
      body: {
        title: body.title,
        assessment_type: body.assessment_type,
        description: body.description,
        duration_minutes: body.duration_minutes,
        total_questions: body.total_questions,
        provider_key: body.provider_key,
        is_published: false,
      },
    });
    return mapAdminAssessment(assessment);
  },
  deleteAssessment: (assessmentId: string) =>
    request<void>(`/api/admin/psychometric/assessments/${assessmentId}`, { method: 'DELETE', scope: 'admin' }),
  updateAssessment: async (assessmentId: string, body: PsychometricAssessmentInput) => {
    const assessment = await request<PsychometricAssessmentResponse>(`/api/admin/psychometric/assessments/${assessmentId}`, {
      method: 'PATCH',
      scope: 'admin',
      body: {
        title: body.title,
        description: body.description,
        duration_minutes: body.duration_minutes,
        total_questions: body.total_questions,
        provider_key: body.provider_key,
        is_published: body.is_published,
      },
    });
    return mapAdminAssessment(assessment);
  },
  setScoringRules: (assessmentId: string, rules: PersonalityScoringRules) =>
    request<PsychometricAssessmentResponse>(`/api/admin/psychometric/assessments/${encodeURIComponent(assessmentId)}`, {
      method: 'PATCH', body: { scoring_rules: rules }, scope: 'admin',
    }),
  questions: async (assessmentId: string, assessmentType: PsychometricAssessmentType) => {
    const questions = await request<PsychometricQuestionResponse[]>(`/api/admin/psychometric/assessments/${assessmentId}/questions`, { scope: 'admin' });
    return questions.map((question) => mapAdminQuestion(question, assessmentType));
  },
  createQuestion: async (
    assessmentId: string,
    assessmentType: PsychometricAssessmentType,
    body: PsychometricQuestionInput
  ) => {
    const question = await request<PsychometricQuestionResponse>(`/api/admin/psychometric/assessments/${assessmentId}/questions`, {
      method: 'POST',
      scope: 'admin',
      body: {
        prompt: body.prompt,
        category: body.category || null,
        options: body.options,
        marks: body.marks,
      },
    });
    return mapAdminQuestion(question, assessmentType);
  },
  updateQuestion: (assessmentId: string, questionId: string, body: PsychometricQuestionInput) =>
    request<PsychometricQuestionResponse>(`/api/admin/psychometric/assessments/${assessmentId}/questions/${questionId}`, {
      method: 'PUT', body: { ...body, category: body.category || null }, scope: 'admin',
    }),
  deleteQuestion: (assessmentId: string, questionId: string) =>
    request<void>(`/api/admin/psychometric/assessments/${assessmentId}/questions/${questionId}`, { method: 'DELETE', scope: 'admin' }),
};

export const subscriptionApi = {
  plans: () => request<Plan[]>('/api/plans', { auth: false }),
  mine: () => request<Subscription[]>('/api/subscriptions/mine'),
  startTrial: (planId: string) =>
    request<Subscription>('/api/subscriptions/trial', { method: 'POST', body: { plan_id: planId } }),
  checkout: (planId: string, idempotencyKey?: string) =>
    request<Order>('/api/subscriptions/checkout', { method: 'POST', body: { plan_id: planId }, idempotencyKey }),
};

export const paymentApi = {
  mine: (id: string) => request<Payment>(`/api/payments/mine/${encodeURIComponent(id)}`, { scope: 'student' }),
  createOrder: (orderId: string) =>
    request<PaymentCheckout>('/api/payments/create-order', { method: 'POST', body: { order_id: orderId } }),
  verify: (body: {
    payment_id: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => request('/api/payments/verify', { method: 'POST', body }),
};

export const mentorshipApi = {
  purposes: () => request<MentorshipPurpose[]>('/api/mentorship/purposes', { auth: false }),
  window: () => request<MentorshipBookingWindow>('/api/mentorship/booking-window', { auth: false }),
  availability: (purposeId: string, sessionDate: string, durationMinutes: 60) =>
    request<MentorshipSlot[]>(
      `/api/mentorship/purposes/${purposeId}/availability${query({ session_date: sessionDate, duration_minutes: durationMinutes })}`
    ),
  book: (body: MentorshipBookingInput, idempotencyKey?: string) =>
    request<MentorshipBooking>('/api/mentorship/bookings', { method: 'POST', body, idempotencyKey }),
  myBookings: (offset?: number) => request<MentorshipBooking[]>(`/api/mentorship/bookings/me${query({ limit: 100, offset })}`),
  /** One of the student's own bookings (404 for anyone else's). */
  myBooking: (bookingId: string) => request<MentorshipBooking>(`/api/mentorship/bookings/me/${encodeURIComponent(bookingId)}`),
  cancel: (bookingId: string) =>
    request<MentorshipBooking>(`/api/mentorship/bookings/${bookingId}/cancel`, { method: 'POST' }),
};

export const rentalApi = {
  products: () => request<RentalProduct[]>('/api/rentals/products'),
  product: (id: string, scope: SessionScope) =>
    request<RentalProduct>(`/api/rentals/products/${encodeURIComponent(id)}`, { scope }),
  quote: (body: RentalQuoteRequest) => request<RentalQuote>('/api/rentals/quote', { method: 'POST', body, scope: 'student' }),
  createOrder: (body: RentalQuoteRequest & { shipping_address: string; quote_revision?: string }, idempotencyKey?: string) =>
    request<RentalOrder>('/api/rentals/orders', { method: 'POST', body, idempotencyKey, scope: 'student' }),
  myOrders: () => request<RentalOrder[]>('/api/rentals/orders/mine'),
  order: (id: string) => request<RentalOrder>(`/api/rentals/orders/${encodeURIComponent(id)}`, { scope: 'student' }),
  history: (orderId: string) => request<RentalHistoryEntry[]>(`/api/rentals/orders/${orderId}/history`),
  uploadKyc: (documentType: KycDocumentType, file: File) => {
    const form = new FormData();
    form.set('document_type', documentType);
    form.set('file', file);
    return request<KycDocument>('/api/rentals/kyc-documents', { method: 'POST', body: form });
  },
  myKyc: () => request<KycDocument[]>('/api/rentals/kyc-documents/mine'),
  kycDownload: (documentId: string) =>
    request<{ url: string; expires_in: number }>(`/api/rentals/kyc-documents/${documentId}/download`),
};

/* ------------------------------------------------------------------ */
/* Admin content management (CMS)                                      */
/* ------------------------------------------------------------------ */

export interface AdminSubject {
  id: string;
  name: string;
  code: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
}

export interface AdminBook {
  id: string;
  subject_id: string;
  name: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  is_free: boolean;
}

/** An optional group of a book's modules (Book -> Part -> Modules). */
export interface AdminPart {
  id: string;
  book_id: string;
  title: string;
  display_order: number;
}

export interface AdminModule {
  id: string;
  book_id: string;
  /** null: directly under the book. */
  part_id: string | null;
  title: string;
  description: string | null;
  display_order: number;
  is_free: boolean;
  is_published: boolean;
}

export type ContentType = 'text' | 'image' | 'video' | 'pdf' | 'table';

export interface AdminContentBlock {
  id: string;
  module_id: string;
  content_type: ContentType;
  title: string | null;
  content_text: string | null;
  file_url: string | null;
  external_url: string | null;
  display_order: number;
  is_published: boolean;
}

export interface AdminStudyMaterial {
  id: string;
  module_id: string;
  title: string;
  description: string | null;
  content_type: string;
  content_text: string | null;
  file_url: string | null;
  display_order: number;
  is_free: boolean;
  is_published: boolean;
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface AdminQuestion {
  id: string;
  /** The book the question belongs to (always set for MCQ Practice questions). */
  book_id: string;
  /** The chapter, or null when the question belongs directly to the book. */
  module_id: string | null;
  question_text: string;
  explanation: string | null;
  difficulty: Difficulty;
  is_free: boolean;
  is_active: boolean;
}

export interface AdminQuestionOption {
  id: string;
  question_id: string;
  option_text: string;
  option_key: string;
  is_correct: boolean;
  display_order: number;
}

/** A subject's mock exam settings (or the defaults when `configured` is false) and bank size. */
export interface MockExamConfiguration {
  subject_id: string;
  subject_name: string;
  subject_code: string;
  subject_is_active: boolean;
  configured: boolean;
  per_book: boolean;
  total_questions: number;
  duration_minutes: number;
  is_active: boolean;
  available_questions: number;
  /** Questions of the subject saved without a book (whole-subject exams only). */
  questions_without_book: number;
  books: { book_id: string; book_name: string; is_active: boolean; available_questions: number }[];
  updated_at: string | null;
}

export type MockExamConfigurationInput = Pick<
  MockExamConfiguration,
  'per_book' | 'total_questions' | 'duration_minutes' | 'is_active'
>;

export interface MockExamBankQuestion {
  id: string;
  subject_id: string;
  subject_name: string;
  book_id: string | null;
  book_name: string | null;
  module_id: string | null;
  module_title: string | null;
  question_text: string;
  explanation: string | null;
  difficulty: Difficulty;
  is_free: boolean;
  is_active: boolean;
  /** Counts toward the mock exam bank (active, published chapter, one correct option). */
  eligible: boolean;
  options: { id: string; option_key: string; option_text: string; is_correct: boolean; display_order: number }[];
  created_at: string;
  updated_at: string;
}

export interface MockExamQuestionInput {
  subject_id: string;
  /** Optional; a chapter needs its book. */
  book_id: string | null;
  module_id: string | null;
  question_text: string;
  explanation: string | null;
  difficulty: Difficulty;
  is_free: boolean;
  is_active: boolean;
  options: { option_text: string; is_correct: boolean }[];
}

export interface MockExamQuestionFilter {
  subject_id?: string;
  book_id?: string;
  search?: string;
  is_active?: 'true' | 'false';
  limit?: number;
  offset?: number;
}

const MOCK_EXAMS_ADMIN = '/api/admin/subject-mock-exams';

/** Admin: subject-wise mock exam settings and the question bank. */
export const mockExamAdminApi = {
  configurations: () => request<MockExamConfiguration[]>(`${MOCK_EXAMS_ADMIN}/configurations`),
  saveConfiguration: (subjectId: string, body: MockExamConfigurationInput) =>
    request<MockExamConfiguration>(`${MOCK_EXAMS_ADMIN}/configurations/${subjectId}`, { method: 'PUT', body }),
  questions: (filter: MockExamQuestionFilter) =>
    request<{ items: MockExamBankQuestion[]; total: number }>(`${MOCK_EXAMS_ADMIN}/questions${query({ ...filter })}`),
  createQuestion: (body: MockExamQuestionInput) =>
    request<MockExamBankQuestion>(`${MOCK_EXAMS_ADMIN}/questions`, { method: 'POST', body }),
  updateQuestion: (id: string, body: MockExamQuestionInput) =>
    request<MockExamBankQuestion>(`${MOCK_EXAMS_ADMIN}/questions/${id}`, { method: 'PUT', body }),
  deleteQuestion: (id: string) =>
    request<{ result: 'deleted' | 'deactivated'; detail: string }>(`${MOCK_EXAMS_ADMIN}/questions/${id}`, { method: 'DELETE' }),
};

type Changes<T> = Partial<Omit<T, 'id'>>;

export const cmsApi = {
  subjects: () => request<AdminSubject[]>('/api/admin/subjects'),
  createSubject: (body: Pick<AdminSubject, 'name' | 'code' | 'description'>) =>
    request<AdminSubject>('/api/admin/subjects', { method: 'POST', body }),
  updateSubject: (id: string, body: Changes<AdminSubject>) => request<AdminSubject>(`/api/admin/subjects/${id}`, { method: 'PUT', body }),

  books: (subjectId: string) => request<AdminBook[]>(`/api/admin/subjects/${subjectId}/books`),
  createBook: (subjectId: string, body: Pick<AdminBook, 'name' | 'description' | 'is_free'>) =>
    request<AdminBook>(`/api/admin/subjects/${subjectId}/books`, { method: 'POST', body }),
  updateBook: (id: string, body: Changes<AdminBook>) => request<AdminBook>(`/api/admin/books/${id}`, { method: 'PUT', body }),

  parts: (bookId: string) => request<AdminPart[]>(`/api/admin/books/${bookId}/parts`),
  createPart: (bookId: string, body: Pick<AdminPart, 'title' | 'display_order'>) =>
    request<AdminPart>(`/api/admin/books/${bookId}/parts`, { method: 'POST', body }),
  updatePart: (id: string, body: Partial<Pick<AdminPart, 'title' | 'display_order'>>) =>
    request<AdminPart>(`/api/admin/parts/${id}`, { method: 'PUT', body }),
  deletePart: (id: string) =>
    request<{ message: string; modules_moved_to_book: number }>(`/api/admin/parts/${id}`, { method: 'DELETE' }),

  modules: (bookId: string) => request<AdminModule[]>(`/api/admin/books/${bookId}/modules`),
  createModule: (
    bookId: string,
    body: Pick<AdminModule, 'title' | 'description' | 'is_free' | 'is_published'> & Partial<Pick<AdminModule, 'part_id' | 'display_order'>>
  ) =>
    request<AdminModule>(`/api/admin/books/${bookId}/modules`, { method: 'POST', body }),
  updateModule: (id: string, body: Changes<AdminModule>) => request<AdminModule>(`/api/admin/modules/${id}`, { method: 'PUT', body }),
  deleteModule: (id: string) => request<unknown>(`/api/admin/modules/${id}`, { method: 'DELETE' }),

  blocks: (moduleId: string) => request<AdminContentBlock[]>(`/api/admin/modules/${moduleId}/content-blocks`),
  createBlock: (moduleId: string, body: Changes<AdminContentBlock>) =>
    request<AdminContentBlock>(`/api/admin/modules/${moduleId}/content-blocks`, { method: 'POST', body }),
  /** Content placed directly in a book (no part or chapter needed). */
  bookBlocks: (bookId: string) => request<AdminContentBlock[]>(`/api/admin/books/${bookId}/content-blocks`),
  createBookBlock: (bookId: string, body: Changes<AdminContentBlock>) =>
    request<AdminContentBlock>(`/api/admin/books/${bookId}/content-blocks`, { method: 'POST', body }),
  updateBlock: (id: string, body: Changes<AdminContentBlock>) =>
    request<AdminContentBlock>(`/api/admin/content-blocks/${id}`, { method: 'PATCH', body }),
  deleteBlock: (id: string) => request<unknown>(`/api/admin/content-blocks/${id}`, { method: 'DELETE' }),

  materials: (moduleId: string) => request<AdminStudyMaterial[]>(`/api/admin/modules/${moduleId}/study-materials`),
  createMaterial: (moduleId: string, body: Changes<AdminStudyMaterial>) =>
    request<AdminStudyMaterial>(`/api/admin/modules/${moduleId}/study-materials`, { method: 'POST', body }),
  updateMaterial: (id: string, body: Changes<AdminStudyMaterial>) =>
    request<AdminStudyMaterial>(`/api/admin/study-materials/${id}`, { method: 'PATCH', body }),
  deleteMaterial: (id: string) => request<unknown>(`/api/admin/study-materials/${id}`, { method: 'DELETE' }),

  /** A chapter's MCQ Practice questions, or (chapter null) those placed directly in the book. */
  questions: (bookId: string, chapterId: string | null) =>
    request<AdminQuestion[]>(`/api/questions${query(
      chapterId ? { module_id: chapterId, limit: 200 } : { book_id: bookId, without_chapter: 'true', limit: 200 }
    )}`),
  createQuestion: (body: Omit<AdminQuestion, 'id'>) => request<AdminQuestion>('/api/questions', { method: 'POST', body }),
  updateQuestion: (id: string, body: Changes<AdminQuestion>) => request<AdminQuestion>(`/api/questions/${id}`, { method: 'PATCH', body }),
  deleteQuestion: (id: string) => request<unknown>(`/api/questions/${id}`, { method: 'DELETE' }),
  options: (questionId: string) => request<AdminQuestionOption[]>(`/api/question-options${query({ question_id: questionId })}`),
  createOption: (body: Omit<AdminQuestionOption, 'id'>) => request<AdminQuestionOption>('/api/question-options', { method: 'POST', body }),
  updateOption: (id: string, body: Changes<AdminQuestionOption>) =>
    request<AdminQuestionOption>(`/api/question-options/${id}`, { method: 'PATCH', body }),

  purposes: () => request<MentorshipPurpose[]>('/api/admin/mentorship/purposes'),
  createPurpose: (body: Omit<MentorshipPurpose, 'id'>) =>
    request<MentorshipPurpose>('/api/admin/mentorship/purposes', { method: 'POST', body }),
  updatePurpose: (id: string, body: Changes<MentorshipPurpose>) =>
    request<MentorshipPurpose>(`/api/admin/mentorship/purposes/${id}`, { method: 'PUT', body }),
};

export const adminApi = {
  studentDetails: (id: string) => request<AdminStudentDetails>(`/api/admin/students/${encodeURIComponent(id)}`, { scope: 'admin' }),
  studentAssessmentAttempts: (id: string) => request<AdminStudentAssessmentAttempt[]>(
    `/api/admin/students/${encodeURIComponent(id)}/psychometric-tests`, { scope: 'admin' },
  ),
  order: (id: string) => request<Order>(`/api/orders/admin/${encodeURIComponent(id)}`, { scope: 'admin' }),
  reviewApplication: (id: string, status: 'approved' | 'rejected') =>
    request<StudentProfile>(`/api/admin/students/${encodeURIComponent(id)}/application`, { method: 'PATCH', body: { status }, scope: 'admin' }),
  overview: (window?: { start_date: string; end_date: string; granularity: AnalyticsGranularity }) =>
    request<AdminOverview>(`/api/admin/overview${query({ ...window })}`, { scope: 'admin' }),
  students: (search: string, offset = 0, limit = 50, filters?: AdminStudentFilters) =>
    request<AdminStudentDirectoryItem[]>(`/api/admin/students${query({ search, limit, offset, ...filters })}`, { scope: 'admin' }),
  setStudentStatus: (userId: string, status: 'active' | 'inactive') =>
    request<AdminStudent>(`/api/admin/students/${userId}/status`, { method: 'PATCH', body: { status } }),
  rentals: (status: 'pending' | 'confirmed' | 'shipped' | 'returned' | '', { studentId, limit = 100, offset = 0 }: { studentId?: string; limit?: number; offset?: number } = {}) =>
    request<RentalOrder[]>(`/api/admin/rentals/orders${query({ status, limit, offset, student_id: studentId })}`, { scope: 'admin' }),
  rental: (id: string) => request<RentalOrder>(`/api/admin/rentals/orders/${encodeURIComponent(id)}`, { scope: 'admin' }),
  setRentalStatus: (orderId: string, status: 'shipped' | 'returned', note?: string) =>
    request<RentalOrder>(`/api/admin/rentals/orders/${encodeURIComponent(orderId)}/status`, { method: 'POST', body: { status, note }, scope: 'admin' }),
  kycDocuments: (userId: string) => request<KycDocument[]>(`/api/admin/rentals/kyc-documents${query({ user_id: userId })}`),
  bookings: (status: Exclude<MentorshipBookingStatus, 'rejected'> | '', offset = 0, limit = 25) =>
    request<{ items: MentorshipBooking[]; total: number }>(`/api/admin/mentorship/bookings${query({ status, limit, offset })}`, { scope: 'admin' }),
  booking: (bookingId: string) =>
    request<MentorshipBooking>(`/api/admin/mentorship/bookings/${encodeURIComponent(bookingId)}`, { scope: 'admin' }),
  updateBooking: (
    bookingId: string,
    body: Partial<Pick<MentorshipBooking, 'session_date' | 'start_time' | 'meeting_link'>> & {
      booking_status?: Exclude<MentorshipBookingStatus, 'rejected'>;
      duration_minutes?: 60;
    }
  ) => request<MentorshipBooking>(`/api/admin/mentorship/bookings/${encodeURIComponent(bookingId)}`, { method: 'PATCH', body, scope: 'admin' }),
  plans: () => request<Plan[]>('/api/admin/plans'),
  subscriptions: (limit: number, offset: number) =>
    request<AdminSubscription[]>(`/api/admin/subscriptions${query({ limit, offset })}`, { scope: 'admin' }),
  subscription: (subscriptionId: string) =>
    request<Subscription>(`/api/admin/subscriptions/${encodeURIComponent(subscriptionId)}`, { scope: 'admin' }),
  createPlan: (body: Omit<Plan, 'id'>) => request<Plan>('/api/admin/plans', { method: 'POST', body }),
  updatePlan: (planId: string, body: Partial<Pick<Plan, 'is_active' | 'price' | 'name'>>) =>
    request<Plan>(`/api/admin/plans/${planId}`, { method: 'PATCH', body }),
  payments: (limit = 100, offset?: number) =>
    request<Payment[]>(`/api/payments/admin${query({ limit, offset })}`, { scope: 'admin' }),
  refundPayment: (paymentId: string, reason: string) =>
    request<Payment>(`/api/payments/admin/${paymentId}/refund`, { method: 'POST', body: { reason } }),
};

/** Opens a KYC download link (S3 presigned URL, or a signed backend URL in local development). */
export const openDownload = (url: string): void => {
  window.open(apiUrl(url), '_blank', 'noopener,noreferrer');
};
