import { useId, useState, type FormEvent } from 'react';
import { Brain, CheckCircle2, ClipboardList, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import {
  psychometricAdminApi,
  type AssessmentType,
  type AdminPsychometricAssessment,
  type AdminPsychometricQuestion,
  type PsychometricAssessmentInput,
  type PsychometricAssessmentType,
  type PsychometricQuestionInput,
} from '@/lib/api';
import { useApi, type ApiState } from '../../hooks/useApi';
import { InlineMessage, PageError } from '../../components/common/PageState';
import { Field, SectionTitle, TableLoading, card, inputClass, primaryButton, useAction } from './adminUi';
import { assessmentTypes, assessmentTypeName } from '../../lib/assessmentTypes';
import PersonalityScoringEditor from './PersonalityScoringEditor';

const emptyAssessment = (type: PsychometricAssessmentType): PsychometricAssessmentInput => ({
  title: '',
  assessment_type: type,
  description: '',
  duration_minutes: 30,
  is_published: false,
});

interface NewQuestionForm {
  question_text: string;
  category: string;
  options: string[];
  keys?: (string | undefined)[];
  correct: number;
  marks: string;
}

const EMPTY_QUESTION: NewQuestionForm = {
  question_text: '',
  category: '',
  options: ['', ''],
  correct: 0,
  marks: '1',
};

export default function PsychometricManager() {
  const assessments = useApi(psychometricAdminApi.assessments);
  const [type, setType] = useState<AssessmentType>('personality');

  return <div className="space-y-4">
    <nav aria-label="Assessment management" className="flex flex-wrap gap-2">
      {assessmentTypes.map((value) => <button type="button" key={value} aria-pressed={type === value} onClick={() => setType(value)}
        className={`rounded-xl border px-3 py-2 text-sm font-semibold ${type === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>
        {assessmentTypeName(value)}
      </button>)}
    </nav>
    {assessments.error ? <PageError error={assessments.error} onRetry={assessments.reload} />
      : assessments.loading && !assessments.data ? <TableLoading label="Loading assessment management" />
      : <AssessmentManager key={type} type={type} assessments={assessments} />}
  </div>;
}

function questionPayload(form: NewQuestionForm, personality: boolean): PsychometricQuestionInput {
  return {
    prompt: form.question_text.trim(),
    category: form.category.trim(),
    ...(!personality && { marks: Number(form.marks) }),
    options: form.options.map((option, index) => ({
      ...(form.keys?.[index] !== undefined && { key: form.keys[index] }),
      text: option.trim(),
      is_correct: !personality && index === form.correct,
    })).filter((option) => option.text),
  };
}

function AssessmentManager({ type, assessments }: { type: AssessmentType; assessments: ApiState<AdminPsychometricAssessment[]> }) {
  const [form, setForm] = useState<PsychometricAssessmentInput>(() => emptyAssessment(type));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [questionAssessmentId, setQuestionAssessmentId] = useState<string | null>(null);
  const [firstQuestion, setFirstQuestion] = useState<NewQuestionForm>(EMPTY_QUESTION);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const personality = type === 'personality';
  const editingAssessment = assessments.data?.find((item) => item.id === editingId);
  const createDraft = (personality && !form.provider_key?.trim()) || (form.total_questions ?? 1) > 1;

  const resetForm = () => {
    setForm(emptyAssessment(type));
    setEditingId(null);
    setFirstQuestion(EMPTY_QUESTION);
    setMessage(null);
  };

  const edit = (assessment: AdminPsychometricAssessment) => {
    setForm({
      title: assessment.title,
      assessment_type: assessment.assessment_type,
      description: assessment.description,
      duration_minutes: assessment.duration_minutes,
      total_questions: assessment.question_count ?? null,
      is_published: assessment.is_published,
      ...(personality && { provider_key: assessment.provider_key }),
    });
    setEditingId(assessment.id);
    setMessage(null);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const body = personality ? { ...form, provider_key: form.provider_key?.trim() || null } : form;
      if (editingId) {
        await psychometricAdminApi.updateAssessment(editingId, body);
        setMessage({ tone: 'success', text: 'Assessment details saved.' });
      } else {
        const filledOptions = firstQuestion.options.filter((option) => option.trim());
        if (firstQuestion.question_text.trim().length < 5 || filledOptions.length < 2) {
          setMessage({ tone: 'error', text: 'Add a question and at least two answer options before publishing.' });
          setSaving(false);
          return;
        }
        if (!personality && !firstQuestion.options[firstQuestion.correct]?.trim()) {
          setMessage({ tone: 'error', text: 'Choose the correct answer before publishing this assessment.' });
          setSaving(false);
          return;
        }

        const created = await psychometricAdminApi.createAssessment({ ...body, assessment_type: type, is_published: false });
        setEditingId(created.id);
        try {
          await psychometricAdminApi.createQuestion(created.id, type, questionPayload(firstQuestion, personality));
        } catch (error) {
          setQuestionAssessmentId(created.id);
          assessments.reload();
          throw new Error(
            `Assessment was created, but its first question could not be saved: ${
              error instanceof Error ? error.message : 'Please try again.'
            }`
          );
        }
        if (createDraft) {
          setQuestionAssessmentId(created.id);
          setMessage({ tone: 'success', text: personality && !body.provider_key
            ? 'Draft saved. Configure personality scoring rules before publishing.' : 'Draft saved. Add the remaining questions before publishing.' });
        } else {
          try {
            await psychometricAdminApi.updateAssessment(created.id, { ...body, is_published: true });
          } catch (error) {
            throw new Error(`The question was saved, but the assessment could not be published: ${error instanceof Error ? error.message : 'Please try again.'}`);
          }
          setMessage({ tone: 'success', text: 'Assessment and first question published for students.' });
        }
      }
      setForm(emptyAssessment(type));
      setEditingId(null);
      setFirstQuestion(EMPTY_QUESTION);
      assessments.reload();
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Unable to save this assessment. Any incomplete assessment remains unpublished.',
      });
      assessments.reload();
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (assessment: AdminPsychometricAssessment) => {
    setSaving(true);
    setMessage(null);
    try {
      if (!assessment.is_published) {
        if (personality && !assessment.provider_key?.trim() && !assessment.scoring_rules) throw new Error('Configure personality scoring rules before publishing.');
        const questions = await psychometricAdminApi.questions(assessment.id, assessment.assessment_type);
        if (questions.length === 0) {
          setMessage({ tone: 'error', text: personality ? 'Add at least one question before publishing this test.' : 'Add at least one MCQ question before publishing this test.' });
          return;
        }
        if (assessment.question_count != null && questions.length < assessment.question_count) throw new Error(`Add at least ${assessment.question_count} questions before publishing.`);
      }
      await psychometricAdminApi.updateAssessment(assessment.id, {
        title: assessment.title,
        assessment_type: assessment.assessment_type,
        description: assessment.description,
        duration_minutes: assessment.duration_minutes,
        is_published: !assessment.is_published,
      });
      setMessage({
        tone: 'success',
        text: assessment.is_published ? 'Assessment moved to draft.' : 'Assessment published for students.',
      });
      assessments.reload();
    } catch (error) {
      setMessage({
        tone: 'error',
        text: `Could not ${assessment.is_published ? 'unpublish' : 'publish'} this test: ${
          error instanceof Error ? error.message : 'Please try again.'
        }`,
      });
    } finally {
      setSaving(false);
    }
  };

  const deleteAssessment = async (assessment: AdminPsychometricAssessment) => {
    if (!window.confirm(`Delete the draft assessment "${assessment.title}" and its questions?`)) return;
    setSaving(true);
    setMessage(null);
    try {
      await psychometricAdminApi.deleteAssessment(assessment.id);
      if (questionAssessmentId === assessment.id) setQuestionAssessmentId(null);
      if (editingId === assessment.id) {
        setForm(emptyAssessment(type));
        setEditingId(null);
      }
      setMessage({ tone: 'success', text: 'Assessment deleted.' });
      assessments.reload();
    } catch (error) {
      setMessage({
        tone: 'error',
        text: `Could not delete this assessment: ${error instanceof Error ? error.message : 'Please try again.'}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const items = (assessments.data ?? []).filter((assessment) => assessment.assessment_type === type);
  const publishedCount = items.filter((item) => item.is_published).length;
  const selectedAssessment = items.find((item) => item.id === questionAssessmentId) ?? null;

  return (
    <div className="space-y-6">
      <section className={`${card} p-5 sm:p-6`} aria-labelledby="psychometric-admin-heading">
        <SectionTitle>{assessmentTypeName(type)}</SectionTitle>
        <p id="psychometric-admin-heading" className="-mt-2 mb-5 text-xs leading-5 text-slate-500">
          {personality ? 'Configure local response scoring from Questions or enter the key of an external scoring provider.'
            : 'Set marks per question and configure how many questions each attempt includes.'}
        </p>

        <form onSubmit={save} className="space-y-4 rounded-xl border border-slate-100 p-4" aria-label={editingId ? 'Edit assessment' : 'Create assessment'}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assessment title">
              <input
                required
                maxLength={160}
                className={inputClass}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="e.g. Pilot Aptitude Assessment"
              />
            </Field>
            {personality && <Field label="Scoring provider key">
              <input maxLength={100} disabled={!!editingAssessment?.scoring_rules} placeholder="Optional for local scoring" className={inputClass} value={form.provider_key ?? ''} onChange={(event) => setForm({ ...form, provider_key: event.target.value })} />
            </Field>}
            <Field label="Total questions">
              <input type="number" min={1} max={10000} step={1} placeholder="All questions" className={inputClass} value={form.total_questions ?? ''} onChange={(event) => setForm({ ...form, total_questions: event.target.value === '' ? null : Number(event.target.value) })} />
            </Field>
            <Field label="Duration (minutes)">
              <input
                type="number"
                required
                min={1}
                max={600}
                className={inputClass}
                value={form.duration_minutes}
                onChange={(event) => setForm({ ...form, duration_minutes: Number(event.target.value) })}
              />
            </Field>
            <Field label="Description">
              <input
                required
                maxLength={1000}
                className={inputClass}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                placeholder="What students can expect from this assessment"
              />
            </Field>
          </div>
          {!editingId && (
            <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4" aria-labelledby="first-question-heading">
              <div>
                <h3 id="first-question-heading" className="text-[10px] font-black uppercase tracking-widest text-slate-800">
                  First question
                </h3>
              </div>
              <QuestionFields form={firstQuestion} onChange={setFirstQuestion} personality={personality} label="Question or personality statement" />
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <div className="flex gap-2">
              {editingId && (
                <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-600">
                  <X className="h-3.5 w-3.5" aria-hidden /> Cancel
                </button>
              )}
              <button type="submit" disabled={saving} className={primaryButton}>
                {saving ? 'Saving…' : editingId ? 'Save changes' : createDraft ? 'Create draft' : 'Create & publish'}
              </button>
            </div>
          </div>
        </form>

        {message && <div className="mt-4"><InlineMessage tone={message.tone}>{message.text}</InlineMessage></div>}
      </section>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="assessment-list-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>Assessment library</SectionTitle>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-800">
            {publishedCount} published
          </span>
        </div>
        <h2 id="assessment-list-heading" className="sr-only">Assessment library</h2>
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
            No assessments created yet. Use the form above to add your first assessment.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((assessment) => {
              const isPersonality = assessment.assessment_type === 'personality';
              const Icon = isPersonality ? Brain : Target;
              return (
                <li key={assessment.id} className="flex flex-col gap-4 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${isPersonality ? 'bg-violet-50 text-violet-700' : 'bg-amber-50 text-amber-700'}`}>
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-slate-900">{assessment.title}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {assessmentTypeName(assessment.assessment_type)} · {assessment.duration_minutes} min
                        {assessment.question_count !== undefined && ` · ${assessment.question_count} questions`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className={`rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest ${
                      assessment.is_published ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}>
                      {assessment.is_published ? 'Published' : 'Draft'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      <ClipboardList className="h-3.5 w-3.5" aria-hidden />
                      {assessment.question_count === undefined ? 'Questions' : `${assessment.question_count} questions`}
                    </span>
                    {!assessment.is_published && assessment.question_count === 0 && (
                      <span className="text-[10px] font-semibold text-amber-700">Add a question to publish</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setQuestionAssessmentId(questionAssessmentId === assessment.id ? null : assessment.id)}
                      disabled={saving}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ClipboardList className="h-3.5 w-3.5" aria-hidden /> Questions
                    </button>
                    <button
                      type="button"
                      onClick={() => edit(assessment)}
                      disabled={saving}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void togglePublished(assessment)}
                      disabled={saving}
                      className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-40 ${
                        assessment.is_published
                          ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      {assessment.is_published ? 'Unpublish' : <><Plus className="h-3.5 w-3.5" aria-hidden /> Publish test</>}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete assessment ${assessment.title}`}
                      title={assessment.is_published ? 'Unpublish before deleting this assessment' : 'Delete draft assessment'}
                      onClick={() => void deleteAssessment(assessment)}
                      disabled={saving || assessment.is_published}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 px-3 text-[10px] font-black uppercase tracking-widest text-red-700 hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {selectedAssessment && (
          <QuestionManager
            key={selectedAssessment.id}
            assessment={selectedAssessment}
            onChanged={assessments.reload}
          />
        )}
      </section>
    </div>
  );
}

function QuestionFields({ form, onChange, personality, label }: {
  form: NewQuestionForm;
  onChange: (form: NewQuestionForm) => void;
  personality: boolean;
  label: string;
}) {
  const correctGroup = useId();
  return <>
    <Field label={label}>
      <textarea required minLength={5} maxLength={3000} rows={3} className={inputClass} value={form.question_text}
        onChange={(event) => onChange({ ...form, question_text: event.target.value })} />
    </Field>
    <Field label="Category">
      <input maxLength={100} className={inputClass} value={form.category} onChange={(event) => onChange({ ...form, category: event.target.value })} />
    </Field>
    {!personality && <Field label="Marks">
      <input type="number" required min="0.01" max={100} step="0.01" value={form.marks} className={inputClass}
        onChange={(event) => onChange({ ...form, marks: event.target.value })} />
    </Field>}
    <fieldset className="space-y-2">
      <legend className="mb-2 text-xs font-bold text-slate-700">{personality ? 'Response options' : 'Answer options and correct answer'}</legend>
      {form.options.map((option, index) => {
        const label = String.fromCharCode(65 + index);
        return <div key={index} className="flex items-center gap-2">
          {!personality && <input type="radio" name={correctGroup} aria-label={`Option ${label} is correct`} checked={form.correct === index}
            onChange={() => onChange({ ...form, correct: index })} className="h-4 w-4 shrink-0 accent-emerald-700" />}
          <span className="w-4 shrink-0 text-xs font-bold text-slate-500">{label}.</span>
          <input required maxLength={2000} aria-label={`Option ${label}`} className={inputClass} value={option} onChange={(event) => {
            const options = form.options.map((text, position) => position === index ? event.target.value : text);
            onChange({ ...form, options });
          }} />
          <button type="button" aria-label={`Remove option ${label}`} disabled={form.options.length <= 2} className="rounded-lg p-2 text-slate-500 hover:text-red-600 disabled:opacity-30" onClick={() => {
            const correct = index === form.correct ? Math.max(0, index - 1) : index < form.correct ? form.correct - 1 : form.correct;
            onChange({ ...form, correct, options: form.options.filter((_, position) => position !== index), keys: form.keys?.filter((_, position) => position !== index) });
          }}><X className="size-4" aria-hidden /></button>
        </div>;
      })}
      {form.options.length < 20 && <button type="button" onClick={() => {
        const keys = form.keys;
        const nextKey = keys && Array.from({ length: 20 }, (_, position) => String.fromCharCode(65 + position)).find((key) => !keys.includes(key));
        onChange({ ...form, options: [...form.options, ''], keys: keys ? [...keys, nextKey] : undefined });
      }} className="inline-flex items-center gap-1 py-1 text-xs font-bold text-amber-800"><Plus className="size-4" aria-hidden /> Add option</button>}
    </fieldset>
  </>;
}

function QuestionManager({ assessment, onChanged }: { assessment: AdminPsychometricAssessment; onChanged: () => void }) {
  const { id, assessment_type: type } = assessment;
  const questions = useApi(() => psychometricAdminApi.questions(id, type), [id, type]);
  const { busy, error, run, setError } = useAction(() => {
    questions.reload();
    onChanged();
  });
  const [form, setForm] = useState<NewQuestionForm>(EMPTY_QUESTION);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showScoring, setShowScoring] = useState(false);
  const personality = type === 'personality';
  const localScoring = personality && !assessment.provider_key;
  const canSave = !localScoring || !assessment.is_published;

  const reset = () => {
    setForm(EMPTY_QUESTION);
    setEditingId(null);
    setError(null);
  };

  const edit = (question: AdminPsychometricQuestion) => {
    setError(null);
    setEditingId(question.id);
    setForm({
      question_text: question.question_text,
      category: question.category ?? '',
      options: question.options.map((option) => option.option_text),
      keys: question.options.map((option) => option.label),
      correct: question.options.findIndex((option) => option.is_correct),
      marks: String(question.marks ?? 1),
    });
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || busy !== null) return;
    const body = questionPayload(form, personality);
    if (body.prompt.length < 5 || body.options.length < 2 || (!personality && !body.options.some((option) => option.is_correct))) {
      setError(personality ? 'Enter a question and at least two responses.' : 'Enter a question and select the correct answer from at least two options.');
      return;
    }
    const saved = await run(editingId ?? 'create', () => editingId
      ? psychometricAdminApi.updateQuestion(id, editingId, body)
      : psychometricAdminApi.createQuestion(id, type, body));
    if (saved) reset();
  };

  if (questions.error) return <PageError error={questions.error} onRetry={questions.reload} />;
  if (questions.loading && !questions.data) return <TableLoading label="Loading assessment questions" />;
  const list = questions.data ?? [];

  return <section className="mt-6 border-t border-slate-200 pt-5" aria-label={`${assessment.title} questions`}>
    <SectionTitle>{assessment.title} · Questions ({list.length})</SectionTitle>
    {assessment.is_published && <p className="mb-4 text-xs text-slate-600">Unpublish this assessment to delete questions.</p>}
    {!canSave && <p className="mb-4 text-sm text-slate-600">Unpublish the assessment to change questions with local scoring.</p>}
    {error && <div className="mb-4"><InlineMessage tone="error">{error}</InlineMessage></div>}
    {list.length ? <ol className="mb-5 space-y-2">
      {list.map((question, index) => <li key={question.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 p-3">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-slate-900">{index + 1}. {question.question_text}</p>
          {question.category && <p className="mt-1 text-xs text-slate-500">{question.category}</p>}
          {!personality && question.marks !== undefined && <p className="mt-1 text-xs text-slate-500">Marks {question.marks}</p>}
          <ul className="mt-2 space-y-1 text-xs text-slate-700">{question.options.map((option) => <li key={option.id}>
            {option.label}. {option.option_text}{!personality && option.is_correct && <CheckCircle2 className="ml-1 inline size-4 text-emerald-800" aria-label="Correct answer" />}
          </li>)}</ul>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label={`Edit question ${index + 1}`} disabled={!canSave || busy !== null} onClick={() => edit(question)} className="rounded-lg border border-slate-200 p-2 text-slate-700 disabled:opacity-40"><Pencil className="size-4" aria-hidden /></button>
          <button type="button" aria-label={`Delete question ${index + 1}`} disabled={assessment.is_published || busy !== null} onClick={() => {
            if (window.confirm('Delete this question?')) void run(question.id, () => psychometricAdminApi.deleteQuestion(id, question.id)).then((deleted) => {
              if (deleted && editingId === question.id) reset();
            });
          }} className="rounded-lg border border-red-200 p-2 text-red-600 disabled:opacity-40"><Trash2 className="size-4" aria-hidden /></button>
        </div>
      </li>)}
    </ol> : <p className="mb-5 text-sm text-slate-600">No questions yet.</p>}
    {canSave && <form onSubmit={save} className="space-y-3 rounded-xl bg-slate-50 p-4" aria-label={editingId ? 'Edit assessment question' : 'Add assessment question'}>
      <QuestionFields form={form} onChange={setForm} personality={personality} label={personality ? 'Personality question' : 'Question'} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy !== null} className={primaryButton}>{editingId ? 'Save question' : 'Add question'}</button>
        {editingId && <button type="button" disabled={busy !== null} onClick={reset} className="text-sm font-semibold text-slate-700">Cancel question edit</button>}
      </div>
    </form>}
    {localScoring && <div className="mt-5 space-y-3">
      <button type="button" aria-expanded={showScoring} className="text-sm font-semibold text-blue-800 hover:underline" onClick={() => setShowScoring(!showScoring)}>Scoring rules</button>
      {showScoring && <PersonalityScoringEditor assessmentId={id} questions={list} saved={assessment.scoring_rules} onSaved={onChanged} />}
    </div>}
  </section>;
}
