import { useState } from 'react';
import { ArrowRight, Atom, Brain, Calculator } from 'lucide-react';
import { Link } from 'react-router-dom';
import { psychometricApi, type AssessmentType } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { ASSESSMENTS_PATH, assessmentCanStart, assessmentTypeName, assessmentTypes } from '../../lib/assessmentTypes';
import { NotificationError } from '../notifications/Notifications';

const icons = { physics: Atom, mathematics: Calculator, personality: Brain };

export default function AssessmentCards({
  headingLevel: Heading = 'h2',
  compact = false,
}: {
  headingLevel?: 'h2' | 'h3';
  compact?: boolean;
}) {
  const catalog = useApi(async () => {
    const types = await psychometricApi.assessmentTypes();
    const supported = assessmentTypes.filter((type) => types.includes(type));
    const assessments = (await Promise.all(supported.map(async (type) => (await psychometricApi.assessments(type))
      .filter((assessment) => assessment.assessment_type === type)))).flat();
    return { types: supported, assessments };
  });
  const [selectedType, setSelectedType] = useState<AssessmentType | ''>('');
  if (catalog.error) return <NotificationError error={catalog.error} onRetry={catalog.reload} />;
  if (catalog.loading && !catalog.data) return compact
    ? <div role="status" aria-busy="true" className="h-20 rounded-xl bg-slate-100 motion-safe:animate-pulse"><span className="sr-only">Loading assessments</span></div>
    : <div role="status" aria-busy="true" className="grid gap-4 md:grid-cols-3">
    <span className="sr-only">Loading assessments</span>
    {assessmentTypes.map((type) => <div key={type} aria-hidden className="h-48 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />)}
  </div>;

  if (compact) {
    const types = catalog.data?.types ?? [];
    const selected = selectedType && types.includes(selectedType) ? selectedType : types[0];
    const records = catalog.data?.assessments.filter((assessment) => assessment.assessment_type === selected) ?? [];
    const ready = records.filter(assessmentCanStart);
    const startPath = ready.length === 1
      ? `${ASSESSMENTS_PATH}/instructions/${encodeURIComponent(ready[0].id)}`
      : ready.length > 1 ? `${ASSESSMENTS_PATH}/type/${selected}` : null;

    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor="dashboard-assessment-type" className="mb-1.5 block text-xs font-bold text-slate-700">
            Select Assessment Type
          </label>
          <select
            id="dashboard-assessment-type"
            value={selected ?? ''}
            onChange={(event) => {
              const nextType = types.find((type) => type === event.currentTarget.value);
              if (nextType) setSelectedType(nextType);
            }}
            disabled={!types.length}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 shadow-sm outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 disabled:cursor-not-allowed disabled:bg-slate-50"
          >
            {!types.length && <option value="">No assessment types available</option>}
            {types.map((type) => <option key={type} value={type}>{assessmentTypeName(type)}</option>)}
          </select>
        </div>
        {startPath
          ? <Link to={startPath} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-800">
            Start Assessment <ArrowRight className="size-4" aria-hidden />
          </Link>
          : <button type="button" disabled className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-500">
            {records.length ? 'Assessment unavailable' : 'No assessment available'}
          </button>}
      </div>
    );
  }

  return <>
    <div className="grid gap-4 md:grid-cols-3">
      {assessmentTypes.map((type) => {
        const records = catalog.data?.assessments.filter((assessment) => assessment.assessment_type === type) ?? [];
        const ready = records.filter(assessmentCanStart);
        const assessment = ready[0] ?? records[0];
        const Icon = icons[type];
        return <article key={type} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <Icon className="size-6 text-amber-700" aria-hidden />
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${ready.length ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
              {ready.length ? 'Available' : 'Unavailable'}
            </span>
          </div>
          <Heading className="font-display text-xl font-black text-slate-950">{assessmentTypeName(type)}</Heading>
          {assessment && <>
            {assessment.title !== assessmentTypeName(type) && <p className="text-sm font-bold text-slate-800">{assessment.title}</p>}
            {assessment.description && <p className="break-words text-sm text-slate-600">{assessment.description}</p>}
            <dl className="grid gap-2 text-xs text-slate-600">
              <div><dt className="inline font-semibold">Questions </dt><dd className="inline">{assessment.question_count ?? 'Shown when started'}</dd></div>
              <div><dt className="inline font-semibold">Duration </dt><dd className="inline">{assessment.duration_minutes} minutes</dd></div>
            </dl>
          </>}
          {!ready.length && <p className="text-sm text-slate-600">{assessment ? 'This assessment is currently unavailable.' : 'No assessment is available for this type yet.'}</p>}
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
            {ready.length ? <Link to={ready.length === 1 ? `${ASSESSMENTS_PATH}/instructions/${encodeURIComponent(ready[0].id)}` : `${ASSESSMENTS_PATH}/type/${type}`} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-800">
              Start assessment <ArrowRight className="size-4" aria-hidden />
            </Link> : <button type="button" disabled className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-500">Start assessment</button>}
            <Link to={`${ASSESSMENTS_PATH}/history?type=${type}`} className="text-xs font-semibold text-amber-800 hover:underline">History</Link>
          </div>
        </article>;
      })}
    </div>
  </>;
}
