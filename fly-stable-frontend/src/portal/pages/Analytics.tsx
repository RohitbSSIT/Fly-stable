import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, Clock3, Download, Radar, SlidersHorizontal, Target, TriangleAlert, X } from 'lucide-react';
import { practiceApi } from '@/lib/api';
import { studentAnalyticsApi } from '@/lib/studentAnalyticsApi';
import { useApi } from '../hooks/useApi';
import { assessments, examTypes, initialTelemetryFilters, summarizeTelemetry, telemetrySubjects, type TelemetryFilters } from '../lib/telemetry';
import { PageError } from '../components/common/PageState';
import { ScoreLineChart, SkillRadarChart } from '../components/ui/Charts';

const card = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const secondary = `${button} border border-slate-200 bg-white text-slate-800 hover:bg-slate-100`;
const primary = `${button} bg-slate-900 text-white hover:bg-blue-900`;
const heading = 'font-display text-xl font-black tracking-tight text-slate-950';
const inputClass = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 disabled:bg-slate-100';
const displayPercent = (value: number | null) => value === null ? '—' : `${value}%`;

async function loadTelemetry() {
  const syllabusRequest = studentAnalyticsApi.syllabus().catch(() => null);
  const [performance] = await Promise.allSettled([practiceApi.performance()]);
  const [dashboard, syllabus] = await Promise.all([
    studentAnalyticsApi.performance().catch(() => null),
    syllabusRequest,
  ]);
  if (performance.status === 'rejected' && !dashboard && !syllabus) throw performance.reason;
  return {
    performance: performance.status === 'fulfilled' ? performance.value : null,
    dashboard,
    syllabus,
    partial: performance.status === 'rejected' || !dashboard || !syllabus,
  };
}

function downloadTelemetry(record: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fly-stable-telemetry.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Analytics() {
  const result = useApi(loadTelemetry);
  const [filters, setFilters] = useState<TelemetryFilters>(initialTelemetryFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [exportError, setExportError] = useState(false);
  const data = result.data;
  const subjects = data ? telemetrySubjects(data.performance, data.dashboard, data.syllabus) : [];
  const subjectName = subjects.find((subject) => subject.id === filters.subject)?.label;
  const summary = data ? summarizeTelemetry(data.performance, data.dashboard, data.syllabus, filters, subjects) : null;
  const hasExport = Boolean(summary && (summary.hasActivity || summary.readiness.totalChapters > 0));
  const activeFilters = [
    subjectName,
    filters.assessment !== 'all' && assessments[filters.assessment],
    filters.examType !== 'all' && examTypes[filters.examType],
    filters.from && `From ${filters.from}`,
    filters.to && `Through ${filters.to}`,
  ].filter(Boolean);

  const handleExport = () => {
    if (!summary) return;
    setExportError(false);
    try {
      const { exams, timeline, recentAverage, scoreChange, dailyAccuracyChange, proficiency, proficiencySource, weakSubjects, skills, readiness, practiceErrors, practice, answerStats } = summary;
      downloadTelemetry({ filters, subjectName, partial: data?.partial, proficiency, proficiencySource, exams, timeline, recentAverage, scoreChange, dailyAccuracyChange, skills, readiness, weakSubjects, practiceErrors, practice, answerStats });
    } catch {
      setExportError(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-orange-700"><Activity size={15} aria-hidden /> Operational Cockpit</p>
            <h1 className="font-display text-3xl font-black tracking-tight text-slate-950 sm:text-5xl">Telemetry Analytics</h1>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button type="button" className={secondary} onClick={() => setShowFilters(true)} disabled={!data || result.loading || Boolean(result.error)}>
              <SlidersHorizontal size={16} aria-hidden /> Filter Matrix
            </button>
            <button type="button" className={primary} onClick={handleExport} disabled={!hasExport || result.loading || Boolean(result.error)}>
              <Download size={16} aria-hidden /> Export Telemetry
            </button>
          </div>
        </header>

        {activeFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Active filters">
            {activeFilters.map((filter, index) => <span key={index} className="max-w-full break-words rounded-full bg-blue-50 px-2.5 py-1.5 font-semibold text-blue-900">{filter}</span>)}
            <button type="button" onClick={() => setFilters(initialTelemetryFilters)} className="min-h-9 px-2 font-bold text-slate-700 hover:underline">Clear filters</button>
          </div>
        )}
        {exportError && <p role="alert" className="text-sm font-semibold text-red-700">The telemetry export couldn’t be downloaded. Please try again.</p>}

        {result.loading ? <TelemetrySkeleton /> : result.error ? (
          <PageError error={result.error} onRetry={result.reload} />
        ) : summary && (
          <>
            {data?.partial && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950" role="status">
                Some telemetry is temporarily unavailable.
                <button type="button" onClick={result.reload} className="min-h-9 font-bold underline">Retry missing telemetry</button>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Overall Proficiency" value={displayPercent(summary.proficiency)} detail={summary.proficiency === null ? 'Complete practice or a mock exam' : summary.proficiencySource} icon={Target} tone="bg-blue-50 text-blue-700"
                comparison={summary.dailyAccuracyChange === null ? undefined : <ScoreTrend change={summary.dailyAccuracyChange} label="vs prior active day" />} />
              <Stat label="Average Time / Question" value="—" detail="Question timing unavailable" icon={Clock3} tone="bg-slate-100 text-slate-600" />
              <Stat label="Total Practice Hours" value="—" detail="Practice duration unavailable" icon={Activity} tone="bg-orange-50 text-orange-700" />
              <Stat label="Critical Weak Points" value={summary.weakSubjects?.length ?? '—'} detail={summary.weakSubjects === null ? 'Weak-subject indicators unavailable' : 'Subjects flagged by Fly Stable'} icon={TriangleAlert} tone={summary.weakSubjects?.length ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'} />
            </div>

            {!summary.hasActivity && !data?.partial && (
              <section className={`${card} text-center`}>
                <h2 className={heading}>No activity matches these filters.</h2>
                <p className="mt-2 text-sm text-slate-600">Practise questions or complete a mock exam to see your performance here.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Link to="/practice" className={primary}>Start practising</Link>
                  <Link to="/exams" className={secondary}>Take a mock exam</Link>
                </div>
              </section>
            )}

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
              <section className={`${card} xl:col-span-3`}>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className={heading}>Score Progression</h2>
                    <p className="mt-1 text-sm text-slate-600">Most recent eight scored mock exams</p>
                  </div>
                  {summary.scoreChange !== null && <ScoreTrend change={summary.scoreChange} label="across plotted attempts" />}
                </div>
                {summary.timeline.length ? (
                  <ScoreLineChart points={summary.timeline} average={summary.recentAverage ?? undefined} color="#2563eb" title="Score progression" />
                ) : (
                  <p className="py-8 text-sm text-slate-600">
                    {summary.practiceOnly ? 'Select mock exams to see score progression.'
                      : data?.performance ? 'There are no scored mock exams in this selection.' : 'Mock exam scores are temporarily unavailable.'}
                  </p>
                )}
              </section>
              <section className={`${card} xl:col-span-2`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className={heading}>Skill Blueprint</h2>
                  <Radar className="shrink-0 text-blue-700" size={22} aria-hidden />
                </div>
                <p className="mt-1 mb-3 text-sm text-slate-600">{summary.examsOnly ? 'Average score by subject' : 'Accuracy by subject'}</p>
                {summary.skills.length ? <SkillRadarChart points={summary.skills} title="Skill blueprint" /> : <p className="py-8 text-sm text-slate-600">Subject proficiency will appear after you record results.</p>}
                {summary.skills.length > 1 && (
                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                    <SkillExtreme label="Highest proficiency" point={summary.skills[0]} />
                    <SkillExtreme label="Lowest proficiency" point={summary.skills[summary.skills.length - 1]} />
                  </dl>
                )}
              </section>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
              <section className={`${card} xl:col-span-2`}>
                <h2 className={heading}>Mission Readiness Checklist</h2>
                <ul className="mt-4 space-y-3">
                  <ReadinessItem title="Score Consistency" value={summary.readiness.passRate}>
                    {summary.readiness.ratedAttempts > 0
                      ? `${summary.readiness.passedAttempts} of ${summary.readiness.ratedAttempts} scored attempts met their exam pass mark.`
                      : 'No scored attempts with a configured pass mark.'}
                  </ReadinessItem>
                  <ReadinessItem title="Syllabus Coverage" value={summary.readiness.coverage}>
                    {summary.readiness.totalChapters > 0
                      ? `${summary.readiness.completedChapters} of ${summary.readiness.totalChapters} published chapters completed overall.`
                      : 'Syllabus coverage data is unavailable.'}
                  </ReadinessItem>
                  <ReadinessItem title="Speed Margin" value={null}>Question timing is required to measure speed.</ReadinessItem>
                </ul>
              </section>

              <section className={`${card} xl:col-span-3`}>
                <h2 className={heading}>Personal Error Taxonomy Analysis</h2>
                <p className="mt-1 text-sm text-slate-600">Lifetime MCQ practice errors by subject</p>
                {summary.practiceErrors.length > 0 ? (
                  <ul className="mt-4 grid gap-3 lg:grid-cols-2">
                    {summary.practiceErrors.map((subject) => (
                      <li key={subject.id} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <h3 className="break-words text-sm font-black text-slate-900">{subject.name}</h3>
                        <dl className="mt-2 space-y-1 text-xs">
                          <div className="flex justify-between gap-2"><dt className="text-slate-600">Error volume</dt><dd className="font-bold text-red-700">{subject.errors}</dd></div>
                          <div className="flex justify-between gap-2"><dt className="text-slate-600">Stability</dt><dd className="font-semibold text-slate-600">Unavailable</dd></div>
                          <div className="flex justify-between gap-2"><dt className="text-slate-600">Current accuracy</dt><dd className="font-bold text-slate-900">{subject.accuracy}%</dd></div>
                        </dl>
                        <progress className="mt-1 h-2 w-full accent-blue-700" aria-label={`${subject.name} practice accuracy`} value={subject.accuracy} max={100} />
                        <Link to={`/practice?subject=${encodeURIComponent(subject.id)}`} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-blue-800 hover:underline" aria-label={`Launch Diagnostic for ${subject.name}`}>
                          Launch Diagnostic <ChevronRight size={15} aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="py-6 text-sm text-slate-600">
                  {summary.examsOnly ? 'Select MCQ practice to review practice errors.'
                    : !data?.performance ? 'Practice error records are temporarily unavailable.'
                    : summary.practice.length ? 'No practice errors recorded for this selection.' : 'Answer practice questions to see which subjects need attention.'}
                </p>}
              </section>
            </div>
          </>
        )}

        {showFilters && <FilterMatrix filters={filters} subjects={subjects} onClose={() => setShowFilters(false)} onApply={(next) => { setFilters(next); setExportError(false); }} />}
      </div>
    </div>
  );
}

function FilterMatrix({ filters, subjects, onClose, onApply }: {
  filters: TelemetryFilters;
  subjects: ReturnType<typeof telemetrySubjects>;
  onClose: () => void;
  onApply: (filters: TelemetryFilters) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(filters);
  const practice = draft.assessment === 'practice';

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();
    const page = document.documentElement;
    const previous = page.style.overflow;
    page.style.overflow = 'hidden';
    return () => { page.style.overflow = previous; };
  }, []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onApply(practice ? { ...draft, from: '', to: '', examType: 'all' } : draft);
    dialog.current?.close();
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="telemetry-filter-title" className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/40">
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="telemetry-filter-title" className={heading}>Filter Matrix</h2>
          <button type="button" aria-label="Close filters" onClick={() => dialog.current?.close()} className="grid size-11 place-items-center rounded-lg text-slate-700 hover:bg-slate-100"><X size={20} aria-hidden /></button>
        </div>
        <label className="block text-sm font-semibold">Subject
          <select className={inputClass} value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })}>
            <option value="">All subjects</option>
            {subjects.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Assessment type
          <select className={inputClass} value={draft.assessment} onChange={(event) => setDraft({ ...draft, assessment: event.target.value as TelemetryFilters['assessment'] })}>
            {Object.entries(assessments).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Exam type
          <select className={inputClass} disabled={practice} value={draft.examType} onChange={(event) => setDraft({ ...draft, examType: event.target.value as TelemetryFilters['examType'] })}>
            {Object.entries(examTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <fieldset disabled={practice} className="grid grid-cols-1 gap-3 min-[370px]:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold">Date range (IST)</legend>
          <label className="min-w-0 text-xs text-slate-700">From
            <input className={inputClass} type="date" value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
          </label>
          <label className="min-w-0 text-xs text-slate-700">To
            <input className={inputClass} type="date" value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
          </label>
        </fieldset>
        <p className="text-xs leading-5 text-slate-600">Date and exam type filter the latest 100 returned mock attempts. Syllabus coverage uses lifetime records.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setDraft(initialTelemetryFilters)} className={secondary}>Reset</button>
          <button type="submit" className={primary}>Apply filters</button>
        </div>
      </form>
    </dialog>
  );
}

function Stat({ label, value, detail, icon: Icon, tone, comparison }: { label: string; value: string | number; detail: string; icon: typeof Target; tone: string; comparison?: ReactNode }) {
  return (
    <section className={card}>
      <div className={`mb-3 grid size-9 place-items-center rounded-xl ${tone}`}><Icon size={18} aria-hidden /></div>
      <h2 className="text-sm font-bold text-slate-700">{label}</h2>
      <p className="my-1 font-display text-3xl font-black tabular-nums text-slate-950">{value}</p>
      <p className="text-xs text-slate-600">{detail}</p>
      {comparison && <div className="mt-2">{comparison}</div>}
    </section>
  );
}

function ReadinessItem({ title, value, children }: { title: string; value: number | null; children: ReactNode }) {
  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">Target unavailable</span>
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-600">{children}</p>
      {value !== null && <progress className="mt-1 h-2 w-full accent-blue-700" aria-label={title} value={value} max={100} />}
    </li>
  );
}

function SkillExtreme({ label, point }: { label: string; point: { label: string; value: number } }) {
  return <div className="min-w-0"><dt className="text-slate-600">{label}</dt><dd className="mt-1 break-words font-bold text-slate-900">{point.label} · {point.value}%</dd></div>;
}

function ScoreTrend({ change, label }: { change: number; label: string }) {
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : ArrowRight;
  const tone = change > 0 ? 'bg-emerald-50 text-emerald-800' : change < 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-bold ${tone}`}>
      <Icon size={14} className="shrink-0" aria-hidden /> {change > 0 ? '+' : ''}{change} pp {label}
    </span>
  );
}

function TelemetrySkeleton() {
  return (
    <div role="status" className="space-y-4">
      <p className="sr-only">Loading telemetry</p>
      <div aria-hidden className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 motion-safe:animate-pulse">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className={`${card} h-36 bg-slate-100`} />)}
      </div>
      <div aria-hidden className="grid gap-4 md:grid-cols-2 motion-safe:animate-pulse">
        <div className={`${card} h-64 bg-slate-100`} /><div className={`${card} h-64 bg-slate-100`} />
      </div>
    </div>
  );
}
