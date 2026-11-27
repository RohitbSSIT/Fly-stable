import type { ReactNode } from 'react';

function renderValue(value: unknown): ReactNode {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return <ul className="list-disc space-y-1 pl-5">{value.map((item, index) => <li key={index}>{renderValue(item)}</li>)}</ul>;
  if (value && typeof value === 'object') return <ResultValues values={Object.entries(value)} />;
  return 'Unavailable';
}

function ResultValues({ values }: { values: [string, unknown][] }) {
  return <dl className="space-y-2 break-words text-sm text-slate-700">
    {values.map(([label, value]) => <div key={label}>
      <dt className="font-semibold capitalize">{label.replaceAll('_', ' ')}</dt>
      <dd>{renderValue(value)}</dd>
    </div>)}
  </dl>;
}

export default function PersonalityResultValues({ results, overall }: {
  results?: Record<string, unknown> | null;
  overall?: Record<string, unknown> | null;
}) {
  const dimensionScores = results?.dimension_scores;
  const values = dimensionScores && typeof dimensionScores === 'object' && !Array.isArray(dimensionScores) ? Object.entries(dimensionScores) : [];
  const additional = Object.entries(results ?? {}).filter(([key]) => !['score_type', 'dimension_scores', 'summary', 'category_scores', 'recommendations', 'overall_result'].includes(key));
  const overallValues = Object.entries(overall ?? {});
  return <>
    {!!values.length && <div className="space-y-2"><p className="text-sm font-bold text-slate-900">Dimension scores</p><ResultValues values={values} /></div>}
    {!!additional.length && <ResultValues values={additional} />}
    {!!overallValues.length && <div className="space-y-2"><p className="text-sm font-bold text-slate-900">Overall result</p><ResultValues values={overallValues} /></div>}
  </>;
}
