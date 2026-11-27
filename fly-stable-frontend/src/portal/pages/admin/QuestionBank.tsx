import { useState, type FormEvent } from 'react';
import { CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { cmsApi, type AdminQuestion, type AdminQuestionOption, type Difficulty } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { InlineMessage, PageError, PageLoading } from '../../components/common/PageState';
import ModulePicker, { type PracticeScope } from './ModulePicker';
import { Empty, Field, SectionTitle, Toggle, actionButton, card, inputClass, primaryButton, useAction } from './adminUi';

const KEYS = ['A', 'B', 'C', 'D'] as const;

/**
 * MCQ Practice questions of a book: placed directly in the book (no chapter) or in one of its chapters.
 * Mock Exam questions are a separate set, managed in the Mock Exams tab.
 */
export default function QuestionBank() {
  const [scope, setScope] = useState<PracticeScope | null>(null);
  return (
    <div className="space-y-6">
      <div className={cn(card, 'p-5')}>
        <SectionTitle>Question bank</SectionTitle>
        <ModulePicker onChange={setScope} />
      </div>
      {scope && <Questions key={`${scope.book.id}:${scope.chapter?.id ?? 'book'}`} scope={scope} />}
    </div>
  );
}

function Questions({ scope }: { scope: PracticeScope }) {
  const { book, chapter } = scope;
  const questions = useApi(() => cmsApi.questions(book.id, chapter?.id ?? null), [book.id, chapter?.id]);
  const { busy, error, run } = useAction(questions.reload);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="grid lg:grid-cols-[1fr_24rem] gap-6 items-start">
      <div className={cn(card, 'p-5')}>
        <SectionTitle>
          {chapter ? chapter.title : `${book.name} · whole book`} · {(questions.data ?? []).length} questions
        </SectionTitle>
        {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
        {questions.loading && !questions.data ? (
          <PageLoading />
        ) : questions.error ? (
          <PageError error={questions.error} onRetry={questions.reload} />
        ) : (questions.data ?? []).length === 0 ? (
          <Empty>{chapter ? 'No questions for this chapter yet.' : 'No questions placed directly in this book yet.'}</Empty>
        ) : (
          <ol className="space-y-2">
            {(questions.data ?? []).map((q, index) => (
              <li key={q.id} className="border border-slate-100 rounded-xl p-3">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => setOpen(open === q.id ? null : q.id)} className="text-left text-sm font-semibold text-slate-900 min-w-0" aria-expanded={open === q.id}>
                    <span className="text-slate-400 mr-2">{index + 1}.</span>
                    {q.question_text}
                  </button>
                  <div className="flex flex-wrap gap-2 shrink-0 justify-end">
                    <Toggle on={q.is_active} onLabel="active" offLabel="hidden" disabled={busy === q.id} onClick={() => run(q.id, () => cmsApi.updateQuestion(q.id, { is_active: !q.is_active }))} />
                    <button
                      type="button"
                      aria-label="Edit question"
                      aria-expanded={editing === q.id}
                      disabled={busy === q.id}
                      onClick={() => setEditing(editing === q.id ? null : q.id)}
                      className={actionButton}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete question"
                      disabled={busy === q.id}
                      onClick={() => window.confirm('Delete this question?') && run(q.id, () => cmsApi.deleteQuestion(q.id))}
                      className={cn(actionButton, 'border-red-200 text-red-600')}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                {editing === q.id && (
                  <EditQuestion
                    question={q}
                    scope={scope}
                    busy={busy === q.id}
                    onSave={(changes) => run(q.id, () => cmsApi.updateQuestion(q.id, changes)).then((ok) => ok && setEditing(null))}
                  />
                )}
                {open === q.id && <Options question={q} />}
              </li>
            ))}
          </ol>
        )}
      </div>
      <NewQuestion scope={scope} onCreated={questions.reload} />
    </div>
  );
}

function Options({ question }: { question: AdminQuestion }) {
  const options = useApi(() => cmsApi.options(question.id), [question.id]);
  const { busy, error, run } = useAction(options.reload);

  const markCorrect = (option: AdminQuestionOption) =>
    run(option.id, async () => {
      for (const other of options.data ?? []) {
        if (other.is_correct && other.id !== option.id) await cmsApi.updateOption(other.id, { is_correct: false });
      }
      await cmsApi.updateOption(option.id, { is_correct: true });
    });

  return (
    <div className="mt-3 pl-6 space-y-1.5">
      {error && <InlineMessage tone="error">{error}</InlineMessage>}
      {options.loading && <p className="text-xs text-slate-400">Loading options…</p>}
      {[...(options.data ?? [])]
        .sort((a, b) => a.display_order - b.display_order)
        .map((o) => (
          <button
            key={o.id}
            type="button"
            disabled={busy !== null || o.is_correct}
            onClick={() => markCorrect(o)}
            title={o.is_correct ? 'Correct answer' : 'Mark as the correct answer'}
            className={cn(
              'w-full text-left flex items-center gap-2 text-xs px-3 py-2 rounded-lg border',
              o.is_correct ? 'border-emerald-200 bg-emerald-50 text-emerald-800 font-bold' : 'border-slate-100 text-slate-600 hover:border-slate-300'
            )}
          >
            <span className="font-black w-4">{o.option_key}</span>
            <span className="flex-1">{o.option_text}</span>
            {o.is_correct && <CheckCircle2 className="w-4 h-4" aria-hidden />}
          </button>
        ))}
      {question.explanation && <p className="text-xs text-slate-500 pt-1">Explanation: {question.explanation}</p>}
    </div>
  );
}

/** Edit a question; the chapter is optional (empty: the question belongs directly to the book). */
function EditQuestion({ question, scope, busy, onSave }: {
  question: AdminQuestion;
  scope: PracticeScope;
  busy: boolean;
  onSave: (changes: Pick<AdminQuestion, 'question_text' | 'explanation' | 'difficulty' | 'module_id'>) => void;
}) {
  const [form, setForm] = useState({
    text: question.question_text,
    explanation: question.explanation ?? '',
    difficulty: question.difficulty,
    chapterId: question.module_id ?? '',
  });
  return (
    <form
      aria-label="Edit question"
      className="mt-3 space-y-2 border-t border-slate-100 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          question_text: form.text.trim(),
          explanation: form.explanation.trim() || null,
          difficulty: form.difficulty,
          module_id: form.chapterId || null,
        });
      }}
    >
      <Field label="Question text">
        <textarea className={cn(inputClass, 'min-h-16 font-normal')} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} required minLength={5} />
      </Field>
      <Field label="Explanation">
        <textarea className={cn(inputClass, 'min-h-12 font-normal')} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />
      </Field>
      <div className="grid sm:grid-cols-2 gap-2">
        <Field label="Chapter (optional)">
          <select className={inputClass} value={form.chapterId} onChange={(e) => setForm({ ...form, chapterId: e.target.value })}>
            <option value="">No chapter (whole book)</option>
            {scope.chapters.map((m) => (
              <option key={m.id} value={m.id}>{m.title}</option>
            ))}
          </select>
        </Field>
        <Field label="Difficulty">
          <select className={inputClass} value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as Difficulty })}>
            <option value="easy">easy</option>
            <option value="medium">medium</option>
            <option value="hard">hard</option>
          </select>
        </Field>
      </div>
      <div className="flex justify-end">
        <button className={primaryButton} disabled={busy || form.text.trim().length < 5}>{busy ? 'Saving…' : 'Save question'}</button>
      </div>
    </form>
  );
}

function NewQuestion({ scope, onCreated }: { scope: PracticeScope; onCreated: () => void }) {
  const empty = { text: '', explanation: '', difficulty: 'medium' as Difficulty, options: ['', '', '', ''], correct: 0 };
  const [form, setForm] = useState(empty);
  const { busy, error, run } = useAction(onCreated);
  const filled = form.options.filter((o) => o.trim()).length;
  const valid = form.text.trim().length >= 5 && filled >= 2 && form.options[form.correct].trim() !== '';

  const create = (e: FormEvent) => {
    e.preventDefault();
    run('new', async () => {
      const question = await cmsApi.createQuestion({
        book_id: scope.book.id,
        // Optional: without a chapter the question belongs directly to the book.
        module_id: scope.chapter?.id ?? null,
        question_text: form.text.trim(),
        explanation: form.explanation.trim() || null,
        difficulty: form.difficulty,
        // MCQ Practice is free for every student; the flag no longer controls access.
        is_free: false,
        is_active: true,
      });
      let order = 0;
      for (const [index, text] of form.options.entries()) {
        if (!text.trim()) continue;
        await cmsApi.createOption({
          question_id: question.id,
          option_text: text.trim(),
          option_key: KEYS[order],
          is_correct: index === form.correct,
          display_order: order,
        });
        order += 1;
      }
    }).then((ok) => ok && setForm(empty));
  };

  return (
    <form onSubmit={create} className={cn(card, 'p-5 space-y-3')}>
      <SectionTitle>Add question</SectionTitle>
      <p className="text-xs text-slate-500">
        Adds to {scope.chapter ? <>the chapter <strong>{scope.chapter.title}</strong> of {scope.book.name}</> : <><strong>{scope.book.name}</strong> (no chapter)</>}.
      </p>
      {error && <InlineMessage tone="error">{error}</InlineMessage>}
      <Field label="Question">
        <textarea className={cn(inputClass, 'min-h-20 font-normal')} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} required minLength={5} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">Options (select the correct one)</legend>
        {form.options.map((option, index) => (
          <div key={KEYS[index]} className="flex items-center gap-2">
            <input
              type="radio"
              name="correct"
              aria-label={`Option ${KEYS[index]} is correct`}
              checked={form.correct === index}
              onChange={() => setForm({ ...form, correct: index })}
              className="accent-emerald-600 w-4 h-4"
            />
            <input
              className={inputClass}
              aria-label={`Option ${KEYS[index]}`}
              placeholder={`Option ${KEYS[index]}${index > 1 ? ' (optional)' : ''}`}
              value={option}
              onChange={(e) => setForm({ ...form, options: form.options.map((o, i) => (i === index ? e.target.value : o)) })}
            />
          </div>
        ))}
      </fieldset>
      <Field label="Explanation (shown after answering)">
        <textarea className={cn(inputClass, 'min-h-16 font-normal')} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />
      </Field>
      <select aria-label="Difficulty" className={cn(inputClass, 'w-auto')} value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as Difficulty })}>
        <option value="easy">easy</option>
        <option value="medium">medium</option>
        <option value="hard">hard</option>
      </select>
      <button className={cn(primaryButton, 'w-full py-3')} disabled={busy === 'new' || !valid}>
        {busy === 'new' ? 'Saving…' : 'Add question'}
      </button>
    </form>
  );
}
