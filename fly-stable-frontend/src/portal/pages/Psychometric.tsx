import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Brain,
  CheckCircle2,
  Clock3,
  FileQuestion,
  History,
  Loader2,
  Send,
  Sparkles,
  Target,
} from 'lucide-react';
import { Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ApiError,
  psychometricApi,
  type PsychometricAnswer,
  type PsychometricAttempt,
  type PsychometricHistoryItem,
} from '@/lib/api';
import { useApi } from '../hooks/useApi';
import { InlineMessage, PageError, PageLoading } from '../components/common/PageState';
import MultipleChoiceQuestion from '../components/common/MultipleChoiceQuestion';
import AssessmentCards from '../components/common/AssessmentCards';
import PersonalityResultValues from '../components/common/PersonalityResultValues';
import { ASSESSMENTS_PATH as BASE_PATH, assessmentCanStart, assessmentTypeName, assessmentTypes, isAssessmentType } from '../lib/assessmentTypes';

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[65vh] bg-[#FDFCFB] px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">{children}</div>
    </div>
  );
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <header className="mb-8">
      <p className="mb-2 text-[10px] font-black uppercase tracking-[0.22em] text-amber-700">{eyebrow}</p>
      <h1 className="font-display text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{description}</p>
    </header>
  );
}

function AssessmentOverview() {
  return (
    <PageShell>
      <div className="mb-5 flex flex-wrap justify-between gap-3">
        <Link to="/dashboard" className="text-sm font-semibold text-amber-800 hover:underline">Dashboard</Link>
        <Link to={`${BASE_PATH}/history`} className="text-sm font-semibold text-amber-800 hover:underline">Assessment history</Link>
      </div>
      <h1 className="mb-6 font-display text-3xl font-black text-slate-950">Psychometric Assessments</h1>
      <AssessmentCards />
    </PageShell>
  );
}

function AssessmentTypeOverview() {
  const { type } = useParams();
  const catalog = useApi(() => isAssessmentType(type) ? psychometricApi.assessments(type) : Promise.resolve([]), [type]);
  if (!isAssessmentType(type)) return <Navigate to={BASE_PATH} replace />;
  if (catalog.error) return <PageError error={catalog.error} onRetry={catalog.reload} />;
  if (catalog.loading && !catalog.data) return <PageLoading label="Loading assessments..." />;
  const records = catalog.data?.filter((assessment) => assessment.assessment_type === type) ?? [];
  return (
    <PageShell>
      <Link to={BASE_PATH} className="text-sm font-semibold text-amber-800 hover:underline">All assessments</Link>
      <h1 className="my-5 font-display text-3xl font-black text-slate-950">{assessmentTypeName(type)}</h1>
      {records.length ? <ul className="space-y-3">
        {records.map((assessment) => <li key={assessment.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">{assessment.title}</h2>
          <p className="text-sm text-slate-600">{assessment.description}</p>
          <p className="text-xs text-slate-600">{assessment.duration_minutes} minutes · {assessment.question_count === undefined ? 'Questions shown when started' : `${assessment.question_count} questions`}</p>
          {assessmentCanStart(assessment) ? <Link to={`${BASE_PATH}/instructions/${encodeURIComponent(assessment.id)}`} className="text-sm font-semibold text-amber-800 hover:underline">Start assessment</Link>
            : <p className="text-sm font-semibold text-slate-600">Currently unavailable</p>}
        </li>)}
      </ul> : <p className="text-sm text-slate-600">No assessments are available for this type yet.</p>}
    </PageShell>
  );
}

function AssessmentInstructions() {
  const { assessmentId = '' } = useParams();
  const navigate = useNavigate();
  const details = useApi(() => psychometricApi.assessment(assessmentId), [assessmentId]);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (details.error) return <PageError error={details.error} onRetry={details.reload} />;
  if (details.loading) return <PageLoading label="Loading instructions..." />;
  const assessment = details.data?.id === assessmentId ? details.data : null;
  if (!assessment) return <PageError error={new ApiError(404, 'This assessment could not be found.')} />;
  if (!isAssessmentType(assessment.assessment_type)) return <Navigate to={BASE_PATH} replace />;

  const start = async () => {
    if (!assessmentCanStart(assessment)) return;
    setStarting(true);
    setError(null);
    try {
      const attempt = await psychometricApi.start(assessment.id);
      navigate(`${BASE_PATH}/attempt/${encodeURIComponent(attempt.id)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to start this assessment. Please try again.');
      setStarting(false);
    }
  };

  return (
    <PageShell>
      <Link to={BASE_PATH} className="mb-6 inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-500 hover:text-amber-700">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All assessments
      </Link>
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          {assessment.assessment_type === 'personality' ? <Brain className="h-6 w-6" aria-hidden /> : <Target className="h-6 w-6" aria-hidden />}
        </div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700">{assessmentTypeName(assessment.assessment_type)}</p>
        <h1 className="mt-2 font-display text-3xl font-black tracking-tight text-slate-950">{assessment.title}</h1>
        <p className="mt-4 text-sm leading-6 text-slate-600">{assessment.description}</p>

        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-slate-50 p-4">
            <Clock3 className="mb-2 h-5 w-5 text-amber-700" aria-hidden />
            <p className="text-sm font-black text-slate-900">{assessment.duration_minutes} minutes</p>
            <p className="mt-1 text-xs text-slate-500">The timer starts when you begin.</p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <FileQuestion className="mb-2 h-5 w-5 text-amber-700" aria-hidden />
            <p className="text-sm font-black text-slate-900">
              {assessment.question_count === undefined ? 'Questions shown when started' : `${assessment.question_count} questions`}
            </p>
            <p className="mt-1 text-xs text-slate-500">Your progress is saved as you answer.</p>
          </div>
        </div>

        <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50/60 p-5" aria-labelledby="instructions-title">
          <h2 id="instructions-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Before you begin</h2>
          {assessment.instructions ? (
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{assessment.instructions}</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
              <li>Choose a quiet place and allow enough uninterrupted time.</li>
              <li>Your assessment is timed; the timer continues if you navigate away.</li>
              <li>Submit your answers before time runs out. You can review your answers first.</li>
              <li>For the personality assessment, respond honestly; there are no right or wrong answers.</li>
            </ul>
          )}
        </section>

        {error && <div className="mt-5"><InlineMessage tone="error">{error}</InlineMessage></div>}
        <button
          type="button"
          onClick={start}
          disabled={starting || !assessmentCanStart(assessment)}
          className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-xs font-black uppercase tracking-widest text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {starting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowRight className="h-4 w-4" aria-hidden />}
          {starting ? 'Preparing assessment...' : assessmentCanStart(assessment) ? 'Start assessment' : 'Assessment unavailable'}
        </button>
      </div>
    </PageShell>
  );
}

function AssessmentAttempt() {
  const { attemptId = '' } = useParams();
  const attemptState = useApi(() => psychometricApi.attempt(attemptId), [attemptId]);
  const attempt = attemptState.data?.id === attemptId ? attemptState.data : null;
  if (attemptState.error) return <PageError error={attemptState.error} onRetry={attemptState.reload} />;
  if (!attempt) return <PageLoading label="Loading your assessment..." />;
  if (!isAssessmentType(attempt.assessment_type)) return <Navigate to={`${BASE_PATH}/history`} replace />;
  return <AssessmentAttemptSession key={attempt.id} attempt={attempt} />;
}

function AssessmentAttemptSession({ attempt }: { attempt: PsychometricAttempt }) {
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<Record<string, string | null>>(() => Object.fromEntries(
    attempt.questions.flatMap((question) => {
      const value = question.selected_option_id ?? question.response_value;
      return value ? [[question.question_id, value]] : [];
    }),
  ));
  const [current, setCurrent] = useState(0);
  const [now, setNow] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const submittingRef = useRef(false);

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const timer = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const questions = attempt.questions;
  const question = questions[current];
  const answeredCount = questions.filter(({ question_id }) => answers[question_id] != null).length;
  const deadline = Date.parse(attempt.expires_at);
  const secondsLeft = Number.isFinite(deadline) && now !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timeLabel = secondsLeft === null ? '--:--' : `${Math.floor(secondsLeft / 60).toString().padStart(2, '0')}:${(secondsLeft % 60).toString().padStart(2, '0')}`;

  const saveAnswer = (questionId: string, optionId: string | null) => {
    const answer: PsychometricAnswer = {
      question_id: questionId,
      selected_option_id: optionId,
      response_value: null,
    };
    setAnswers((previous) => ({ ...previous, [questionId]: optionId }));
    setSaveState('saving');
    setSaveError(null);
    const saving = saveQueue.current
      .then(() => psychometricApi.saveAnswers(attempt.id, [answer]))
      .then(() => {
        if (saveQueue.current === saving) setSaveState('saved');
      })
      .catch((reason: unknown) => {
        if (saveQueue.current !== saving) return;
        setSaveState('error');
        setSaveError(reason instanceof Error ? reason.message : 'Your answer could not be saved.');
      });
    saveQueue.current = saving;
  };

  const submitAttempt = async (automatic = false) => {
    if (attempt.status !== 'in_progress' || submittingRef.current) return;
    if (!automatic && !window.confirm('Submit this assessment now? You will not be able to change your answers.')) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await saveQueue.current;
      // The server stops accepting answer writes after the deadline. Submit the saved paper at that point.
      const payload = Date.now() >= deadline ? [] : questions.flatMap(({ question_id }) => {
        const selected_option_id = answers[question_id];
        return selected_option_id === undefined ? [] : [{ question_id, selected_option_id, response_value: null }];
      });
      const result = await psychometricApi.submit(attempt.id, payload);
      navigate(`${BASE_PATH}/result/${encodeURIComponent(result.result_id)}`, { replace: true });
    } catch (reason) {
      submittingRef.current = false;
      setSubmitting(false);
      setSubmitError(reason instanceof Error ? reason.message : 'Unable to submit your assessment. Please try again.');
    }
  };

  useEffect(() => {
    if (secondsLeft === 0 && attempt.status === 'in_progress') void submitAttempt(true);
    // submitAttempt uses the current answer snapshot when the timer reaches zero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, attempt]);

  if (attempt.status !== 'in_progress') {
    return (
      <PageShell>
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto mb-4 h-10 w-10 text-emerald-600" aria-hidden />
          <h1 className="font-display text-2xl font-black text-slate-950">This assessment is no longer active</h1>
          <p className="mt-2 text-sm text-slate-600">Open your history to view the submitted assessment or resume an active attempt.</p>
          <Link to={`${BASE_PATH}/history`} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-xs font-black uppercase tracking-widest text-white">
            Assessment history <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </PageShell>
    );
  }

  if (!question) {
    return (
      <PageShell>
        <InlineMessage tone="error">This assessment does not contain any questions. Please contact support.</InlineMessage>
      </PageShell>
    );
  }

  const personality = question.response_type === 'personality';

  return (
    <PageShell>
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-700">{isAssessmentType(attempt.assessment_type) && assessmentTypeName(attempt.assessment_type)}</p>
            <h1 className="mt-1 font-display text-xl font-black text-slate-950 sm:text-2xl">{attempt.assessment_title}</h1>
          </div>
          <div className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-black tabular-nums ${secondsLeft !== null && secondsLeft < 60 ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-800'}`} aria-live="polite">
            <Clock3 className="h-4 w-4" aria-hidden /> {timeLabel}
          </div>
        </div>

        <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap gap-3 text-xs font-bold text-slate-600">
            <span>{answeredCount} answered</span>
            <span>{questions.length - answeredCount} unanswered</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Assessment progress" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answeredCount}>
            <div className="h-full rounded-full bg-gradient-to-r from-amber-600 to-amber-400 transition-all" style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2" aria-label="Question navigation">
            {questions.map((item, index) => (
              <button
                key={item.question_id}
                type="button"
                onClick={() => setCurrent(index)}
                aria-label={`Go to question ${index + 1}${answers[item.question_id] ? ', answered' : ', unanswered'}`}
                aria-current={current === index ? 'step' : undefined}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-black transition ${
                  current === index
                    ? 'border-slate-950 bg-slate-950 text-white'
                    : answers[item.question_id]
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300'
                }`}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8" aria-label="Assessment question">
          {personality && <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-violet-700">Choose one answer</p>}
          <MultipleChoiceQuestion
            question={question}
            position={current + 1}
            total={questions.length}
            selected={answers[question.question_id] ?? null}
            disabled={secondsLeft === 0 || submitting}
            onAnswer={(optionId) => saveAnswer(question.question_id, optionId)}
          />

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <span className={`text-xs font-semibold ${saveState === 'error' ? 'text-red-700' : 'text-slate-500'}`} role={saveState === 'error' ? 'alert' : 'status'}>
              {saveState === 'saving' && 'Saving answer...'}
              {saveState === 'saved' && 'Progress saved'}
              {saveState === 'error' && 'Could not save your latest answer'}
              {saveState === 'idle' && 'Answers save automatically'}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCurrent((index) => Math.max(0, index - 1))}
                disabled={current === 0}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden /> Previous
              </button>
              {current < questions.length - 1 && (
                <button
                  type="button"
                  onClick={() => setCurrent((index) => Math.min(questions.length - 1, index + 1))}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-xs font-black text-white hover:bg-amber-700"
                >
                  Next <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              )}
              <button
                type="button"
                onClick={() => void submitAttempt()}
                disabled={submitting}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-black text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                Submit assessment
              </button>
            </div>
          </div>
        </section>
        {submitError && <div className="mt-4"><InlineMessage tone="error">{submitError}</InlineMessage></div>}
        {saveError && <div className="mt-4"><InlineMessage tone="error">{saveError}</InlineMessage></div>}
      </div>
    </PageShell>
  );
}

function AssessmentResult() {
  const { resultId = '' } = useParams();
  const resultState = useApi(() => psychometricApi.result(resultId), [resultId]);
  const result = resultState.data?.id === resultId ? resultState.data : null;

  useEffect(() => {
    if (result?.status !== 'pending') return;
    const timer = window.setInterval(resultState.reload, 5000);
    return () => window.clearInterval(timer);
  }, [result?.status, resultState.reload]);

  if (resultState.loading && !result) return <PageLoading label="Loading your result..." />;
  if (resultState.error) return <PageError error={resultState.error} onRetry={resultState.reload} />;
  if (!result) return <PageLoading label="Preparing your result..." />;
  if (!isAssessmentType(result.assessment_type)) return <Navigate to={`${BASE_PATH}/history`} replace />;

  const score = result.percentage === null ? null : Math.max(0, Math.min(100, result.percentage));
  const pending = result.status === 'pending';
  const personality = result.assessment_type === 'personality';
  const profileAvailable = !!(result.summary || result.category_scores.length || result.recommendations.length || result.personality_results || result.overall_result);
  return (
    <PageShell>
      <div className="mx-auto max-w-4xl">
        <Link to={`${BASE_PATH}/history`} className="mb-6 inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-500 hover:text-amber-700">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Assessment history
        </Link>
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-slate-950 px-6 py-8 text-white sm:px-10">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-amber-300">
              {pending ? (
                <Clock3 className="h-6 w-6" aria-hidden />
              ) : result.assessment_type === 'personality' ? (
                <Brain className="h-6 w-6" aria-hidden />
              ) : (
                <Award className="h-6 w-6" aria-hidden />
              )}
            </div>
            <p className="mt-5 text-[10px] font-black uppercase tracking-[0.22em] text-amber-300">
              {pending ? 'Assessment submitted' : 'Assessment complete'}
            </p>
            <h1 className="mt-2 font-display text-3xl font-black tracking-tight">{result.assessment_title}</h1>
            <p className="mt-2 text-sm text-slate-300">
              {pending ? 'Submitted' : 'Completed'} {formatDate(result.completed_at)}
            </p>
          </div>
          <div className="grid gap-8 p-6 sm:p-10 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <section className="rounded-2xl bg-slate-50 p-6 text-center">
              {pending ? (
                <Clock3 className="mx-auto mb-3 h-7 w-7 text-amber-600" aria-hidden />
              ) : (
                <CheckCircle2 className="mx-auto mb-3 h-7 w-7 text-emerald-600" aria-hidden />
              )}
              {pending ? (
                <p className="font-display text-2xl font-black text-slate-900">Result pending</p>
              ) : score === null ? (
                <p className="font-display text-2xl font-black text-slate-900">{profileAvailable ? 'Profile ready' : 'Result details unavailable'}</p>
              ) : (
                <>
                  <p className="font-display text-5xl font-black tracking-tight text-slate-950">{score}%</p>
                  <p className="mt-2 text-xs font-black uppercase tracking-widest text-slate-500">Overall score</p>
                </>
              )}
              {result.score !== null && result.max_score !== null && (
                <p className="mt-3 text-xs font-semibold text-slate-500">{result.score} of {result.max_score} points</p>
              )}
            </section>
            <div>
              <section>
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-900">Your summary</h2>
                <p className="mt-3 text-sm leading-6 text-slate-600">
                  {pending
                    ? 'Your answers have been submitted. The personality profile is being prepared and this page will update when the result is ready.'
                    : result.summary || (profileAvailable ? 'Review your assessment results below.' : 'This result does not include a report.')}
                </p>
              </section>
              {!pending && personality && <div className="mt-5 space-y-4"><PersonalityResultValues results={result.personality_results} overall={result.overall_result} /></div>}
              {!pending && !personality && result.total_questions != null && <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="font-semibold">Total questions</dt><dd>{result.total_questions}</dd></div>
                <div><dt className="font-semibold">Correct answers</dt><dd>{result.correct_answers ?? 'Unavailable'}</dd></div>
                <div><dt className="font-semibold">Incorrect answers</dt><dd>{result.incorrect_answers ?? 'Unavailable'}</dd></div>
                <div><dt className="font-semibold">Unanswered</dt><dd>{result.unanswered_questions ?? 'Unavailable'}</dd></div>
              </dl>}
              {result.category_scores.length > 0 && (
                <section className="mt-7">
                  <h2 className="text-xs font-black uppercase tracking-widest text-slate-900">Profile breakdown</h2>
                  <ul className="mt-4 space-y-4">
                    {result.category_scores.map((category) => (
                      <li key={category.name}>
                        <div className="mb-1.5 flex items-center justify-between gap-4 text-xs">
                          <span className="font-bold text-slate-800">{category.name}</span>
                          <span className="font-black tabular-nums text-slate-700">{category.score}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(0, Math.min(100, category.score))}%` }} />
                        </div>
                        {category.interpretation && <p className="mt-1 text-xs leading-5 text-slate-500">{category.interpretation}</p>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            {result.recommendations.length > 0 && (
              <section className="md:col-span-2">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-900">Suggested next steps</h2>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {result.recommendations.map((recommendation) => (
                    <li key={recommendation} className="flex gap-3 rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-700">
                      <Sparkles className="mt-1 h-4 w-4 shrink-0 text-amber-600" aria-hidden /> {recommendation}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          {pending && (
            <button
              type="button"
              onClick={resultState.reload}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-xs font-black uppercase tracking-widest text-slate-700 hover:border-amber-300"
            >
              Check for result
            </button>
          )}
          <Link to={BASE_PATH} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-5 text-xs font-black uppercase tracking-widest text-white hover:bg-amber-700">
            Explore assessments <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link to={`${BASE_PATH}/history`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-xs font-black uppercase tracking-widest text-slate-700 hover:border-amber-300">
            <History className="h-4 w-4" aria-hidden /> View history
          </Link>
        </div>
      </div>
    </PageShell>
  );
}

function AssessmentHistory() {
  const [params, setParams] = useSearchParams();
  const type = params.get('type');
  const filter = isAssessmentType(type) ? type : undefined;
  const page = Math.max(0, Number.parseInt(params.get('page') ?? '', 10) || 0);
  const pageSize = 25;
  const historyState = useApi(() => psychometricApi.history(pageSize + 1, filter, page * pageSize), [filter, page]);
  const history = (historyState.data ?? []).slice(0, pageSize).filter((item) => isAssessmentType(item.assessment_type) && (!filter || item.assessment_type === filter));

  if (historyState.error) return <PageError error={historyState.error} onRetry={historyState.reload} />;

  const changePage = (next: number) => {
    const query = new URLSearchParams(params);
    query.set('page', String(next));
    setParams(query);
  };

  return (
    <PageShell>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to={BASE_PATH} className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-500 hover:text-amber-700">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Assessments
        </Link>
      </div>
      <SectionHeading
        eyebrow="Your progress"
        title="Assessment history"
        description="Review completed results or continue an assessment that is still in progress."
      />
      <label className="mb-4 flex w-fit flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">
        Assessment type
        <select className="rounded-lg border border-slate-200 bg-white px-3 py-2" value={isAssessmentType(type) ? type : ''} onChange={(event) => setParams(event.target.value ? { type: event.target.value } : {})}>
          <option value="">All types</option>
          {assessmentTypes.map((value) => <option key={value} value={value}>{assessmentTypeName(value)}</option>)}
        </select>
      </label>

      {historyState.loading ? <PageLoading label="Loading your history..." /> : history.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <History className="mx-auto mb-4 h-8 w-8 text-slate-400" aria-hidden />
          <h2 className="font-display text-xl font-black text-slate-900">{isAssessmentType(type) ? `No results for ${assessmentTypeName(type)}` : 'No assessments yet'}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">When you complete or start an assessment, it will appear here.</p>
          <Link to={BASE_PATH} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-5 text-xs font-black uppercase tracking-widest text-white hover:bg-amber-700">
            Browse assessments <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead className="bg-slate-50">
                <tr className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  <th scope="col" className="px-5 py-4">Assessment</th>
                  <th scope="col" className="px-5 py-4">Started</th>
                  <th scope="col" className="px-5 py-4">Status</th>
                  <th scope="col" className="px-5 py-4">Result</th>
                  <th scope="col" className="px-5 py-4"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item: PsychometricHistoryItem) => (
                  <tr key={item.attempt_id} className="text-sm">
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{item.assessment_title}</div>
                      <div className="mt-1 text-xs text-slate-500">{assessmentTypeName(item.assessment_type)}</div>
                    </td>
                    <td className="px-5 py-4 text-xs font-semibold text-slate-600">{formatDate(item.started_at)}</td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex rounded-full px-3 py-1 text-[10px] font-black capitalize ${
                        item.status === 'submitted' ? 'bg-emerald-50 text-emerald-800' : item.status === 'in_progress' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {item.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs font-black text-slate-800">
                      {item.percentage === null ? '—' : `${item.percentage}%`}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {item.status === 'in_progress' ? (
                        <Link to={`${BASE_PATH}/attempt/${encodeURIComponent(item.attempt_id)}`} className="whitespace-nowrap text-xs font-black text-amber-800 hover:underline">
                          Continue <ArrowRight className="inline h-3.5 w-3.5" aria-hidden />
                        </Link>
                      ) : item.result_id ? (
                        <Link to={`${BASE_PATH}/result/${encodeURIComponent(item.result_id)}`} className="whitespace-nowrap text-xs font-black text-amber-800 hover:underline">
                          View result <ArrowRight className="inline h-3.5 w-3.5" aria-hidden />
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400">No result</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!historyState.loading && (page > 0 || (historyState.data?.length ?? 0) > pageSize) && <nav aria-label="Assessment history pages" className="mt-4 flex items-center gap-4 text-sm">
        <button type="button" disabled={page === 0} className="font-semibold text-amber-800 disabled:opacity-40" onClick={() => changePage(page - 1)}>Previous page</button>
        <span>Page {page + 1}</span>
        <button type="button" disabled={(historyState.data?.length ?? 0) <= pageSize} className="font-semibold text-amber-800 disabled:opacity-40" onClick={() => changePage(page + 1)}>Next page</button>
      </nav>}
    </PageShell>
  );
}

export default function Psychometric() {
  return (
    <Routes>
      <Route index element={<AssessmentOverview />} />
      <Route path="history" element={<AssessmentHistory />} />
      <Route path="type/:type" element={<AssessmentTypeOverview />} />
      <Route path="instructions/:assessmentId" element={<AssessmentInstructions />} />
      <Route path="attempt/:attemptId" element={<AssessmentAttempt />} />
      <Route path="result/:resultId" element={<AssessmentResult />} />
      <Route path="*" element={<Navigate to={BASE_PATH} replace />} />
    </Routes>
  );
}
