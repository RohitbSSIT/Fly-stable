import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Book,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  Clock,
  ListChecks,
  Menu,
  Save,
  Send,
  Shield,
  Timer,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import MissionModal from '../components/ui/MissionModal';
import {
  ApiError,
  mockExamApi,
  type MockExamAttempt,
  type MockExamQuestion,
  type MockExamReviewItem,
  type MockExamSubject,
} from '@/lib/api';
import { useApi } from '../hooks/useApi';
import { InlineMessage, LockedNotice, PageError, PageLoading, isPaywall } from '../components/common/PageState';
import MultipleChoiceQuestion from '../components/common/MultipleChoiceQuestion';
import { playHapticFeedback } from '../lib/audio';
// The virtual CX-3 loads only when a page that offers it is opened.
const CX3Widget = lazy(() => import('../components/calculator/cx3/CX3Widget').then((m) => ({ default: m.CX3Widget })));

const formatClock = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mm = hours ? mins.toString().padStart(2, '0') : String(mins);
  return `${hours ? `${hours}:` : ''}${mm}:${secs.toString().padStart(2, '0')}`;
};

const formatDuration = (seconds: number | null) => {
  if (seconds === null) return '—';
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hours && `${hours}h`, (hours || mins) && `${mins}m`, `${secs}s`].filter(Boolean).join(' ');
};

const examTitle = (attempt: Pick<MockExamAttempt, 'subject_name' | 'book_name'>) =>
  attempt.book_name ? `${attempt.subject_name} · ${attempt.book_name}` : attempt.subject_name;

/**
 * Milliseconds left until the server's deadline. `offset` corrects for a device clock that differs
 * from the server's (server_time minus the local time when the attempt was fetched).
 */
const msLeft = (attempt: MockExamAttempt, offset: number) => Date.parse(attempt.expires_at) - (Date.now() + offset);

/** Whole seconds shown on the countdown: 0:00 appears only once the deadline has passed. */
const secondsLeft = (attempt: MockExamAttempt, offset: number) => Math.max(0, Math.ceil(msLeft(attempt, offset) / 1000));

// The automatic submit waits a moment past the deadline, so the server records it as "time ran
// out"; answers sent with it still count (the server allows a short network grace period).
const AUTO_SUBMIT_DELAY_MS = 1000;

const clockOffset = (attempt: MockExamAttempt) => Date.parse(attempt.server_time) - Date.now();

export default function MockExams() {
  return (
    <>
      <MockExamViews />
      <Suspense fallback={null}>
        <CX3Widget />
      </Suspense>
    </>
  );
}

/** Subjects and history; a running exam (also after a refresh); a finished exam's result (?attempt=). */
function MockExamViews() {
  const [params, setParams] = useSearchParams();
  const resultId = params.get('attempt');
  const data = useApi(() => Promise.all([mockExamApi.subjects(), mockExamApi.history(), mockExamApi.active()]));
  const [running, setRunning] = useState<MockExamAttempt | null>(null);
  const [selected, setSelected] = useState<MockExamSubject | null>(null);
  // Exams finished on this page, so a list loaded before the finish cannot reopen them.
  const [finishedIds, setFinishedIds] = useState<string[]>([]);
  const reload = data.reload;

  const showResult = useCallback(
    (attemptId: string | null) => {
      if (attemptId) setFinishedIds((ids) => [...ids, attemptId]);
      setRunning(null);
      setSelected(null);
      setParams(attemptId ? { attempt: attemptId } : {});
      reload();
    },
    [setParams, reload]
  );

  const active = running ?? data.data?.[2] ?? null;
  if (active && active.status === 'in_progress' && !finishedIds.includes(active.id)) {
    return <ExamSession key={active.id} initialAttempt={active} onFinished={(attempt) => showResult(attempt.id)} />;
  }
  if (resultId) return <ResultView attemptId={resultId} onBack={() => showResult(null)} />;
  if (data.loading && !data.data) return <PageLoading label="Loading mock exams..." />;
  if (data.error) return <PageError error={data.error} onRetry={data.reload} />;

  const [subjects, history] = data.data ?? [[], []];
  if (selected) {
    const fresh = subjects.find((s) => s.subject_id === selected.subject_id) ?? selected;
    return <SubjectDetail subject={fresh} onBack={() => setSelected(null)} onStarted={setRunning} />;
  }
  return <SubjectList subjects={subjects} history={history} onSelect={setSelected} onOpenResult={showResult} />;
}

function SubjectList({
  subjects,
  history,
  onSelect,
  onOpenResult,
}: {
  subjects: MockExamSubject[];
  history: MockExamAttempt[];
  onSelect: (subject: MockExamSubject) => void;
  onOpenResult: (attemptId: string) => void;
}) {
  const finished = history.filter((attempt) => attempt.status !== 'in_progress');
  return (
    <div className="py-24 px-6 flex flex-col items-center min-h-screen bg-slate-50">
      <div className="max-w-4xl text-center mb-16">
        <h2 className="text-5xl font-display font-black text-slate-900 tracking-tighter mb-6">Mission Selection.</h2>
        <p className="text-slate-500 font-bold text-lg">
          Subject-wise DGCA mock exams. Every attempt draws a fresh random paper from the subject&apos;s question bank; the clock runs on the server and
          your answers are saved as you go.
        </p>
      </div>

      {subjects.length === 0 ? (
        <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">No mock exams are available yet.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 w-full max-w-6xl">
          {subjects.map((subject) => (
            <button
              key={subject.subject_id}
              type="button"
              onClick={() => onSelect(subject)}
              aria-label={`${subject.subject_name} mock exam`}
              className="bg-white border border-slate-200/80 hover:border-fly-gold/30 rounded-[2.5rem] p-8 hover:-translate-y-1 text-left group flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-300 min-h-[240px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <Book className="w-10 h-10 text-slate-800 group-hover:text-fly-gold" aria-hidden />
                </div>
                <h3 className="text-xl md:text-2xl font-bold text-slate-900 group-hover:text-fly-gold tracking-tight mb-2">{subject.subject_name}</h3>
                <p className="text-xs text-slate-500">
                  {subject.per_book ? `Choose one of ${subject.books.length} books` : 'Questions from the whole subject'}
                </p>
              </div>
              <div className="flex items-center gap-2 mt-6 text-sm font-semibold flex-wrap">
                <span className="text-slate-500">{subject.total_questions} Qs</span>
                <span className="text-slate-300">•</span>
                <span className="text-slate-500 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" aria-hidden /> {subject.duration_minutes} min
                </span>
                <span className="text-slate-300">•</span>
                <span className={cn('uppercase tracking-wider font-bold', subject.can_start ? 'text-fly-gold' : 'text-slate-400')}>
                  {subject.can_start ? 'Ready' : 'Questions coming soon'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {finished.length > 0 && (
        <div className="w-full max-w-6xl mt-20">
          <h3 className="text-xs font-black uppercase tracking-widest text-fly-gold mb-6">Results History</h3>
          <div className="bg-white border border-slate-200 rounded-[2rem] divide-y divide-slate-100 overflow-hidden">
            {finished.map((attempt) => (
              <button
                key={attempt.id}
                type="button"
                onClick={() => onOpenResult(attempt.id)}
                className="w-full flex flex-wrap items-center justify-between gap-4 px-8 py-5 text-left hover:bg-slate-50 transition-colors"
              >
                <div>
                  <div className="font-bold text-slate-900">{examTitle(attempt)}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString() : ''} · {attempt.correct_answers}/{attempt.total_questions}{' '}
                    correct{attempt.status === 'expired' ? ' · time ran out' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-lg font-black text-slate-900">{Number(attempt.percentage ?? 0)}%</span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-fly-blue">View result</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Instructions, the book choice for per-book subjects, and the start button. */
function SubjectDetail({
  subject,
  onBack,
  onStarted,
}: {
  subject: MockExamSubject;
  onBack: () => void;
  onStarted: (attempt: MockExamAttempt) => void;
}) {
  const [bookId, setBookId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const book = subject.books.find((b) => b.book_id === bookId) ?? null;
  const available = subject.per_book ? book?.available_questions ?? null : subject.available_questions;
  const ready = subject.per_book ? Boolean(book?.can_start) : subject.can_start;

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      onStarted(await mockExamApi.start(subject.subject_id, subject.per_book ? bookId : null));
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setStarting(false);
    }
  };

  if (error && isPaywall(error)) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <button onClick={onBack} className="text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900">
          ← Back to exams
        </button>
        <LockedNotice />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-16 px-6">
      <div className="max-w-3xl mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900 mb-8"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden /> Back to subjects
        </button>
        <div className="bg-white border border-slate-200 rounded-[2.5rem] p-8 md:p-12 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-widest text-fly-gold mb-3">Mock examination</p>
          <h2 className="text-4xl font-display font-black text-slate-900 tracking-tighter mb-8">{subject.subject_name}</h2>

          <dl className="grid grid-cols-2 gap-4 mb-10">
            {[
              ['Questions', String(subject.total_questions)],
              ['Time limit', `${subject.duration_minutes} min`],
            ].map(([label, value]) => (
              <div key={label} className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-center">
                <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</dt>
                <dd className="text-2xl font-display font-black text-slate-900 mt-1">{value}</dd>
              </div>
            ))}
          </dl>

          {subject.per_book && (
            <fieldset className="mb-10">
              <legend className="text-xs font-black uppercase tracking-widest text-slate-900 mb-4">Choose a book</legend>
              {subject.books.length === 0 ? (
                <p className="text-sm text-slate-500">No books are available for this subject yet.</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {subject.books.map((option) => (
                    <label
                      key={option.book_id}
                      className={cn(
                        'flex items-center justify-between gap-3 border-2 rounded-2xl px-5 py-4 cursor-pointer transition-all',
                        bookId === option.book_id ? 'border-fly-blue bg-blue-50/50' : 'border-slate-200 hover:border-slate-300'
                      )}
                    >
                      <span className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="book"
                          value={option.book_id}
                          checked={bookId === option.book_id}
                          onChange={() => setBookId(option.book_id)}
                          className="accent-slate-900 w-4 h-4"
                        />
                        <span className="font-bold text-slate-900">{option.book_name}</span>
                      </span>
                      <span className={cn('text-[10px] font-black uppercase tracking-widest', option.can_start ? 'text-emerald-600' : 'text-slate-400')}>
                        {option.available_questions} Qs
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}

          <div className="mb-10">
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-900 mb-4">Instructions</h3>
            <ul className="space-y-2 text-sm text-slate-600 list-disc pl-5">
              <li>
                You get {subject.total_questions} randomly chosen questions
                {subject.per_book ? ' from the book you choose' : ` from ${subject.subject_name}`}; every attempt draws a new set.
              </li>
              <li>The timer starts when you press Start and keeps running if you leave or refresh the page.</li>
              <li>Answers are saved as you choose them. You can move between questions and change answers until you submit.</li>
              <li>When the time runs out, the exam is submitted automatically with the answers you saved.</li>
              <li>Your score is the share of correct answers out of all {subject.total_questions} questions.</li>
            </ul>
          </div>

          {error && (
            <div className="mb-6">
              <InlineMessage tone="error">{error.message}</InlineMessage>
            </div>
          )}
          {!ready && (subject.per_book ? book !== null : true) && (
            <div className="mb-6">
              <InlineMessage tone="error">
                Not enough questions yet: this exam needs {subject.total_questions} questions and {available ?? 0} are available.
              </InlineMessage>
            </div>
          )}
          <button
            type="button"
            onClick={start}
            disabled={starting || !ready}
            className="w-full bg-slate-900 text-white px-8 py-5 rounded-2xl font-black uppercase tracking-widest text-[11px] hover:bg-fly-blue transition-all disabled:opacity-40 disabled:hover:bg-slate-900"
          >
            {starting ? 'Starting…' : subject.per_book && !bookId ? 'Choose a book to start' : 'Start exam'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ExamSession({ initialAttempt, onFinished }: { initialAttempt: MockExamAttempt; onFinished: (attempt: MockExamAttempt) => void }) {
  const attempt = initialAttempt;
  const offset = useMemo(() => clockOffset(initialAttempt), [initialAttempt]);
  const paper = useApi(() => mockExamApi.questions(attempt.id), [attempt.id]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(() => secondsLeft(initialAttempt, offset));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const submittedRef = useRef(false);

  // Answers saved earlier in this attempt (after a refresh or when resuming).
  useEffect(() => {
    if (!paper.data) return;
    setAnswers(
      Object.fromEntries(paper.data.filter((q) => q.selected_option_id).map((q) => [q.question_id, q.selected_option_id as string]))
    );
  }, [paper.data]);

  /** The exam was finalized (submitted here, or closed by the server when time ran out). */
  const finishFromServer = useCallback(async () => {
    try {
      onFinished(await mockExamApi.attempt(attempt.id));
    } catch (err) {
      setSaveError((err as Error).message);
    }
  }, [attempt.id, onFinished]);

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      onFinished(await mockExamApi.submit(attempt.id));
    } catch (err) {
      if ((err as ApiError).status === 409) {
        await finishFromServer();
        return;
      }
      submittedRef.current = false;
      setSaveError((err as Error).message);
    } finally {
      setSubmitting(false);
      setConfirmOpen(false);
    }
  }, [attempt.id, onFinished, finishFromServer]);

  // The countdown targets the server's deadline and submits when it runs out.
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeLeft(secondsLeft(attempt, offset));
      if (msLeft(attempt, offset) <= -AUTO_SUBMIT_DELAY_MS) submit();
    }, 250);
    return () => clearInterval(interval);
  }, [attempt, offset, submit]);

  useEffect(() => {
    const t = setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 50);
    return () => clearTimeout(t);
  }, [currentIdx]);

  const questions = paper.data ?? [];
  const current: MockExamQuestion | undefined = questions[currentIdx];

  const save = (questionId: string, optionId: string | null) => {
    const previous = answers[questionId];
    setAnswers((prev) => {
      const next = { ...prev };
      if (optionId) next[questionId] = optionId;
      else delete next[questionId];
      return next;
    });
    setSaveError(null);
    playHapticFeedback();
    mockExamApi.saveAnswer(attempt.id, questionId, optionId).catch((err: ApiError) => {
      setAnswers((prev) => {
        const next = { ...prev };
        if (previous) next[questionId] = previous;
        else delete next[questionId];
        return next;
      });
      setSaveError(err.message);
      if (err.status === 409) finishFromServer();
    });
  };

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);
  const title = examTitle(attempt);
  const finishedElsewhere = paper.error?.status === 409;

  // The exam was finished while this page was closed (time ran out): show its result.
  useEffect(() => {
    if (finishedElsewhere) finishFromServer();
  }, [finishedElsewhere, finishFromServer]);

  if (paper.loading && !paper.data) return <PageLoading label="Preparing your paper..." />;
  if (finishedElsewhere) return <PageLoading label="Opening your result..." />;
  if (paper.error) return <PageError error={paper.error} onRetry={paper.reload} />;
  if (!current) return <PageLoading label="Preparing your paper..." />;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      <header className="bg-white border-b border-slate-200 px-6 md:px-8 py-5 flex items-center justify-between sticky top-0 z-50 gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Shield className="w-5 h-5 text-fly-blue shrink-0" aria-hidden />
          <div className="flex flex-col min-w-0">
            <span className="text-[10px] font-black text-slate-900 uppercase tracking-[0.2em] leading-none truncate">{title}</span>
            <span className="text-[8px] font-bold text-slate-400 tracking-widest mt-1 uppercase">
              {answeredCount} of {questions.length} answered
            </span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div
            role="timer"
            aria-label="Time remaining"
            className={cn(
              'flex items-center gap-3 px-6 py-2.5 rounded-2xl shadow-xl border',
              timeLeft < 60 ? 'bg-red-600 border-red-600 text-white' : 'bg-slate-900 border-slate-800 text-white'
            )}
          >
            <Timer className="w-4 h-4 text-fly-gold" aria-hidden />
            <span className="text-2xl font-mono font-bold tabular-nums leading-none tracking-tight">{formatClock(timeLeft)}</span>
          </div>
          <button
            onClick={() => setConfirmOpen(true)}
            className="hidden md:block bg-slate-900 text-white hover:bg-emerald-600 px-8 py-3.5 rounded-2xl font-bold uppercase tracking-widest text-[10px] transition-all"
          >
            Submit Paper
          </button>
          <button onClick={() => setSidebarOpen(true)} aria-label="Open question map" className="lg:hidden p-3 bg-slate-100 rounded-xl">
            <Menu className="w-5 h-5 text-slate-900" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        {sidebarOpen && <div className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}
        <aside
          aria-label="Question map"
          className={cn(
            'absolute lg:static top-0 left-0 z-50 w-[320px] bg-white border-r border-slate-200 flex flex-col h-full overflow-y-auto transition-transform duration-300',
            sidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
          )}
        >
          <div className="p-8">
            <button className="lg:hidden absolute top-6 right-6 p-2 bg-slate-50 rounded-lg text-slate-400" onClick={() => setSidebarOpen(false)} aria-label="Close question map">
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center justify-between mb-6 pr-10 lg:pr-0">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Mission Map</span>
              <span className="text-[10px] font-black text-fly-blue uppercase tracking-widest">
                {currentIdx + 1} / {questions.length}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => (
                <button
                  key={q.question_id}
                  onClick={() => {
                    setCurrentIdx(idx);
                    setSidebarOpen(false);
                  }}
                  aria-label={`Question ${idx + 1}${answers[q.question_id] ? ', answered' : ', not answered'}${marked[q.question_id] ? ', marked for review' : ''}`}
                  aria-current={currentIdx === idx ? 'step' : undefined}
                  className={cn(
                    'h-11 rounded-xl text-[10px] font-black border transition-all',
                    currentIdx === idx
                      ? 'bg-fly-blue border-fly-blue text-white'
                      : marked[q.question_id]
                        ? 'bg-amber-400 border-amber-400 text-white'
                        : answers[q.question_id]
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-fly-blue'
                  )}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
            <div className="mt-8 space-y-3 text-[10px] font-bold text-slate-500">
              <div className="flex items-center gap-3"><div className="w-3 h-3 bg-fly-blue rounded" /> Current question</div>
              <div className="flex items-center gap-3"><div className="w-3 h-3 bg-slate-900 rounded" /> Answered (saved)</div>
              <div className="flex items-center gap-3"><div className="w-3 h-3 bg-amber-400 rounded" /> Marked for review</div>
              <div className="flex items-center gap-3"><div className="w-3 h-3 bg-white border border-slate-200 rounded" /> Not answered</div>
            </div>
            <button
              onClick={() => setConfirmOpen(true)}
              className="lg:hidden w-full mt-8 bg-slate-900 text-white px-8 py-4 rounded-2xl font-bold uppercase tracking-widest text-[10px] flex items-center justify-center gap-3"
            >
              <Send className="w-4 h-4" aria-hidden /> Submit Paper
            </button>
          </div>
        </aside>

        <div className="flex-1 overflow-y-auto bg-white">
          <div className="max-w-4xl mx-auto p-8 lg:p-20">
            {saveError && <p role="alert" className="mb-6 text-sm font-semibold text-red-600 whitespace-pre-line">{saveError}</p>}
            <MultipleChoiceQuestion
              question={current}
              position={currentIdx + 1}
              total={questions.length}
              selected={answers[current.question_id] ?? null}
              disabled={timeLeft === 0 || submitting}
              onAnswer={(optionId) => save(current.question_id, optionId)}
            />
          </div>
        </div>
      </div>

      <footer className="bg-white border-t border-slate-200 px-6 md:px-8 py-6 flex items-center justify-between z-40">
        <button
          onClick={() => setMarked((prev) => ({ ...prev, [current.question_id]: !prev[current.question_id] }))}
          className={cn(
            'flex items-center gap-3 px-6 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-widest border transition-all',
            marked[current.question_id] ? 'bg-amber-400 border-amber-400 text-white' : 'bg-white border-slate-200 text-slate-400 hover:border-amber-400 hover:text-amber-500'
          )}
        >
          <Save className="w-4 h-4" aria-hidden /> {marked[current.question_id] ? 'Marked' : 'Mark for Review'}
        </button>
        <div className="flex gap-4">
          <button
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            disabled={currentIdx === 0}
            className="p-4 bg-slate-50 rounded-2xl text-slate-400 border border-slate-100 disabled:opacity-30"
            aria-label="Previous question"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            onClick={currentIdx === questions.length - 1 ? () => setConfirmOpen(true) : () => setCurrentIdx((i) => i + 1)}
            className="flex items-center gap-4 bg-slate-900 text-white px-8 py-3.5 rounded-2xl font-bold uppercase tracking-widest text-[10px] hover:bg-fly-blue transition-all"
          >
            {currentIdx === questions.length - 1 ? 'Submit Paper' : 'Next'} <ChevronRight className="w-5 h-5" aria-hidden />
          </button>
        </div>
      </footer>

      <MissionModal
        isOpen={confirmOpen || (timeLeft === 0 && submitting)}
        onClose={() => setConfirmOpen(false)}
        onConfirm={submit}
        title={timeLeft === 0 ? 'Time is up' : 'Submit this paper?'}
        description={
          timeLeft === 0
            ? 'Submitting your saved answers…'
            : `You have answered ${answeredCount} of ${questions.length} questions${
                questions.length - answeredCount ? ` (${questions.length - answeredCount} not answered)` : ''
              }. Once submitted, answers can no longer be changed.`
        }
        isSaving={submitting}
      />
    </div>
  );
}

type ReviewFilter = 'all' | MockExamReviewItem['status'];

const STATUS_STYLE: Record<MockExamReviewItem['status'], { label: string; badge: string; icon: typeof CheckCircle2 }> = {
  correct: { label: 'Correct', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  incorrect: { label: 'Incorrect', badge: 'bg-red-50 text-red-600 border-red-200', icon: XCircle },
  not_attempted: { label: 'Not attempted', badge: 'bg-slate-100 text-slate-600 border-slate-200', icon: CircleSlash },
};

function ResultView({ attemptId, onBack }: { attemptId: string; onBack: () => void }) {
  const data = useApi(() => Promise.all([mockExamApi.result(attemptId), mockExamApi.review(attemptId)]), [attemptId]);
  const [filter, setFilter] = useState<ReviewFilter>('all');

  if (data.loading && !data.data) return <PageLoading label="Loading your result..." />;
  if (data.error) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <button onClick={onBack} className="text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900 mb-6">
          ← Back to mock exams
        </button>
        <PageError error={data.error} onRetry={data.reload} />
      </div>
    );
  }
  const [result, review] = data.data!;
  const percentage = Number(result.percentage ?? 0);
  const shown = filter === 'all' ? review : review.filter((item) => item.status === filter);
  const counts = {
    all: review.length,
    correct: result.correct_answers ?? 0,
    incorrect: result.incorrect_answers ?? 0,
    not_attempted: result.unanswered_questions ?? 0,
  };
  const stats: [string, number, string][] = [
    ['Total questions', result.total_questions, 'text-slate-900'],
    ['Correct', counts.correct, 'text-emerald-600'],
    ['Incorrect', counts.incorrect, 'text-red-500'],
    ['Not attempted', counts.not_attempted, 'text-slate-500'],
  ];

  return (
    <div className="min-h-screen bg-slate-50 py-16 px-6">
      <div className="max-w-4xl mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900 mb-8"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden /> Back to mock exams
        </button>

        <section aria-label="Result" className="bg-white border border-slate-200 rounded-[3rem] p-8 md:p-12 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-2 bg-fly-blue" />
          <div className="flex flex-wrap items-start justify-between gap-6 mb-10">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-400 mb-3">Mission Debrief</p>
              <h2 className="text-4xl font-display font-black text-slate-900 tracking-tighter">{result.subject_name}</h2>
              {result.book_name && <p className="text-sm font-bold text-slate-500 mt-1">Book: {result.book_name}</p>}
            </div>
            <span
              className={cn(
                'text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-full border',
                result.status === 'expired' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-50 text-slate-600 border-slate-200'
              )}
            >
              {result.status === 'expired' ? 'Auto-submitted · time ran out' : 'Submitted'}
            </span>
          </div>

          <div className="mb-10">
            <div className="flex items-end justify-between mb-3">
              <span className="text-6xl font-display font-black tracking-tighter text-slate-900">{percentage.toFixed(2)}%</span>
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                Score {result.correct_answers ?? 0} / {result.total_questions}
              </span>
            </div>
            <div
              className="h-3 rounded-full bg-slate-100 overflow-hidden"
              role="progressbar"
              aria-label="Correct answers"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percentage}
            >
              <div className="h-full rounded-full bg-fly-blue" style={{ width: `${Math.min(100, percentage)}%` }} />
            </div>
            <p className="text-xs text-slate-500 mt-2">Correct answers out of all {result.total_questions} questions.</p>
          </div>

          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {stats.map(([label, value, tone]) => (
              <div key={label} className="bg-slate-50 border border-slate-100 rounded-2xl p-5 text-center">
                <dd className={cn('text-3xl font-display font-black tracking-tighter', tone)}>{value}</dd>
                <dt className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">{label}</dt>
              </div>
            ))}
          </dl>
          <p className="text-xs font-bold text-slate-500">
            Time taken: {formatDuration(result.time_taken_seconds)} of {result.duration_minutes} min
            {result.submitted_at ? ` · ${new Date(result.submitted_at).toLocaleString()}` : ''}
          </p>
        </section>

        <section aria-labelledby="review-title" className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <h3 id="review-title" className="text-xs font-black uppercase tracking-widest text-fly-gold flex items-center gap-2">
              <ListChecks className="w-4 h-4" aria-hidden /> Answer Review
            </h3>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter questions">
              {(['all', 'correct', 'incorrect', 'not_attempted'] as ReviewFilter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    'text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg border',
                    filter === key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:text-slate-900'
                  )}
                >
                  {key === 'all' ? 'All' : STATUS_STYLE[key].label} ({counts[key]})
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-slate-400">No questions in this group.</p>
          ) : (
            <ol className="space-y-6">
              {shown.map((item) => (
                <ReviewCard key={item.question_id} item={item} />
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function ReviewCard({ item }: { item: MockExamReviewItem }) {
  const style = STATUS_STYLE[item.status];
  const Icon = style.icon;
  const label = (id: string | null) => item.options.find((o) => o.id === id)?.label ?? '—';
  return (
    <li className="bg-white border border-slate-200 rounded-[2rem] p-6 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <p className="font-bold text-slate-900 min-w-0 flex-1">
          <span className="text-slate-400 mr-2">Question {item.question_order}.</span>
          {item.question_text}
        </p>
        <span className={cn('inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full border shrink-0', style.badge)}>
          <Icon className="w-3.5 h-3.5" aria-hidden /> {style.label}
        </span>
      </div>
      <ul className="space-y-2 mb-4">
        {item.options.map((o) => {
          const isCorrect = o.id === item.correct_option_id;
          const isChosen = o.id === item.selected_option_id;
          return (
            <li
              key={o.id}
              className={cn(
                'px-4 py-2 rounded-xl text-sm border flex items-center justify-between gap-3',
                isCorrect
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-bold'
                  : isChosen
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-slate-100 text-slate-600'
              )}
            >
              <span>
                {o.label}. {o.option_text}
              </span>
              <span className="text-[9px] font-black uppercase tracking-widest shrink-0">
                {isCorrect && isChosen ? 'Your answer · correct' : isCorrect ? 'Correct answer' : isChosen ? 'Your answer' : ''}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs font-bold text-slate-500 mb-3">
        Your answer: {item.selected_option_id ? `Option ${label(item.selected_option_id)}` : 'Not attempted'} · Correct answer: Option {label(item.correct_option_id)}
      </p>
      {item.explanation && (
        <div className="bg-slate-50 border border-slate-100 rounded-xl p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Explanation</p>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{item.explanation}</p>
        </div>
      )}
    </li>
  );
}
