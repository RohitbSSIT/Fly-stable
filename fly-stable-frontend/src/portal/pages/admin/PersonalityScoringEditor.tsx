import { useState, type FormEvent } from 'react';
import { psychometricAdminApi, type AdminPsychometricQuestion, type PersonalityScoringRules } from '@/lib/api';
import { InlineMessage } from '../../components/common/PageState';
import { Field, inputClass, primaryButton } from './adminUi';

type DraftScores = Record<string, Record<string, Record<string, string | number>>>;

function pointsFor(scores: DraftScores, question: string, option: string, dimension: string) {
  const dimensions = scores[question]?.[option];
  return dimensions && Object.hasOwn(dimensions, dimension) ? dimensions[dimension] : '';
}

export default function PersonalityScoringEditor({ assessmentId, questions, saved, onSaved }: {
  assessmentId: string;
  questions: AdminPsychometricQuestion[];
  saved?: PersonalityScoringRules | null;
  onSaved: () => void;
}) {
  const [weights, setWeights] = useState(saved?.overall_weights ?? {});
  const [scores, setScores] = useState<DraftScores>(saved?.option_scores ?? {});
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const dimensions = Object.keys(weights);

  const setPoints = (question: string, option: string, dimension: string, points: string) => {
    setScores((previous) => ({ ...previous, [question]: {
      ...previous[question], [option]: { ...previous[question]?.[option], [dimension]: points },
    } }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setSuccess(false);
    if (!dimensions.length || !dimensions.some((dimension) => Number(weights[dimension]) !== 0)) {
      setError('Add at least one scoring dimension with a nonzero overall weight.');
      return;
    }
    const optionScores = Object.fromEntries(questions.map((question) => [question.id, Object.fromEntries(
      question.options.map((option) => [option.label, Object.fromEntries(dimensions.map((dimension) => [
        dimension, pointsFor(scores, question.id, option.label, dimension) || 0,
      ]))]),
    )]));
    setBusy(true);
    try {
      await psychometricAdminApi.setScoringRules(assessmentId, { option_scores: optionScores, overall_weights: weights });
      setSuccess(true);
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the scoring rules.');
    } finally {
      setBusy(false);
    }
  };

  if (!questions.length) return <p className="text-sm text-slate-600">Add questions before configuring scoring rules.</p>;

  return <form onSubmit={save} aria-label="Personality scoring rules" className="space-y-4 border-t border-slate-200 pt-4">
    <p className="text-sm text-slate-600">Set the points each response contributes to a dimension and the weight of each dimension in the overall result. Blank response scores contribute zero.</p>
    <fieldset disabled={busy} className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="New dimension name"><input maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></Field>
        <button type="button" className={primaryButton} disabled={!name.trim() || Object.hasOwn(weights, name.trim()) || dimensions.length >= 50} onClick={() => {
          setWeights({ ...weights, [name.trim()]: '1' });
          setName('');
        }}>Add dimension</button>
      </div>
      {dimensions.map((dimension) => <div key={dimension} className="flex flex-wrap items-end gap-2">
        <Field label={`${dimension} overall weight`}>
          <input type="number" step="0.01" min={-10000} max={10000} required value={weights[dimension]} className={inputClass}
            onChange={(event) => setWeights({ ...weights, [dimension]: event.target.value })} />
        </Field>
        <button type="button" className="text-xs font-semibold text-red-700" onClick={() => setWeights(Object.fromEntries(
          Object.entries(weights).filter(([key]) => key !== dimension),
        ))}>Remove {dimension}</button>
      </div>)}
      {!!dimensions.length && questions.map((question, index) => <div key={question.id} className="rounded-xl border border-slate-200 p-3">
        <p className="break-words text-sm font-semibold text-slate-900">{index + 1}. {question.question_text}</p>
        {question.options.map((option) => <div key={option.id} className="mt-3 space-y-2">
          <p className="break-words text-xs font-semibold text-slate-700">{option.label}. {option.option_text}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dimensions.map((dimension) => <Field key={dimension} label={`Question ${index + 1} option ${option.label} ${dimension} points`}>
              <input type="number" step="0.01" min={-10000} max={10000} value={pointsFor(scores, question.id, option.label, dimension)} placeholder="0" className={inputClass}
                onChange={(event) => setPoints(question.id, option.label, dimension, event.target.value)} />
            </Field>)}
          </div>
        </div>)}
      </div>)}
      <button type="submit" className={primaryButton}>{busy ? 'Saving…' : 'Save scoring rules'}</button>
    </fieldset>
    {error && <InlineMessage tone="error">{error}</InlineMessage>}
    {success && <InlineMessage tone="success">Personality scoring rules saved.</InlineMessage>}
  </form>;
}
