import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  cmsApi,
  mockExamAdminApi,
  type Difficulty,
  type MockExamBankQuestion,
  type MockExamConfiguration,
  type MockExamQuestionInput,
} from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { InlineMessage, PageError, PageLoading } from '../../components/common/PageState';
import { Check, Empty, Field, SectionTitle, actionButton, card, inputClass, primaryButton } from './adminUi';

const PAGE_SIZE = 25;
const LABELS = ['A', 'B', 'C', 'D'];

/** Subject-wise mock exams: per-subject settings and the question bank behind them. */
export default function MockExamManager() {
  const configs = useApi(mockExamAdminApi.configurations);
  if (configs.loading && !configs.data) return <PageLoading />;
  if (configs.error) return <PageError error={configs.error} onRetry={configs.reload} />;
  const list = configs.data ?? [];
  return (
    <div className="space-y-6">
      <Configurations configs={list} onSaved={configs.reload} />
      <QuestionBank configs={list} onChanged={configs.reload} />
    </div>
  );
}

/* ------------------------------------------------------------------ settings */

function Configurations({ configs, onSaved }: { configs: MockExamConfiguration[]; onSaved: () => void }) {
  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle>Mock exam settings</SectionTitle>
      <p className="text-xs text-slate-500 mb-4">
        Each new exam uses the settings saved here; exams already running keep the settings they started with. &ldquo;Ready&rdquo; counts the
        questions an exam can draw: active questions in published chapters with exactly one correct option.
      </p>
      {configs.length === 0 ? (
        <Empty>No subjects yet. Create subjects in the Content tab first.</Empty>
      ) : (
        <div className="space-y-3">
          {configs.map((config) => (
            <ConfigurationRow key={config.subject_id} config={config} onSaved={onSaved} />
          ))}
        </div>
      )}
    </div>
  );
}

function ConfigurationRow({ config, onSaved }: { config: MockExamConfiguration; onSaved: () => void }) {
  const [form, setForm] = useState({
    per_book: config.per_book,
    total_questions: String(config.total_questions),
    duration_minutes: String(config.duration_minutes),
    is_active: config.is_active,
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const total = Number(form.total_questions);
  const shortBooks = config.books.filter((b) => b.is_active && b.available_questions < total);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await mockExamAdminApi.saveConfiguration(config.subject_id, {
        per_book: form.per_book,
        total_questions: Number(form.total_questions),
        duration_minutes: Number(form.duration_minutes),
        is_active: form.is_active,
      });
      setMessage({ tone: 'success', text: 'Saved.' });
      onSaved();
    } catch (err) {
      setMessage({ tone: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const withoutBook = config.questions_without_book;
  const ready = form.per_book
    ? `${config.books.filter((b) => b.is_active).length} books · ${config.books.map((b) => `${b.book_name}: ${b.available_questions}`).join(', ') || 'no books'}` +
      (withoutBook ? ` · ${withoutBook} without a book (not used per book)` : '')
    : `${config.available_questions} ready`;

  return (
    <form onSubmit={save} aria-label={`${config.subject_name} settings`} className="border border-slate-100 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <span className="font-bold text-slate-900">{config.subject_name}</span>
          <span className="ml-2 text-xs text-slate-400">{ready}</span>
        </div>
        <span
          className={cn(
            'text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border',
            !config.configured
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : config.is_active
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-50 text-slate-500 border-slate-200'
          )}
        >
          {!config.configured ? 'Not set up' : config.is_active ? 'Live' : 'Off'}
          {!config.subject_is_active ? ' · subject inactive' : ''}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(2,minmax(0,8rem))_1fr_auto] gap-3 items-end">
        <Field label="Questions">
          <input
            type="number"
            min={1}
            max={500}
            required
            className={inputClass}
            value={form.total_questions}
            onChange={(e) => setForm({ ...form, total_questions: e.target.value })}
          />
        </Field>
        <Field label="Minutes">
          <input
            type="number"
            min={1}
            max={600}
            required
            className={inputClass}
            value={form.duration_minutes}
            onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
          />
        </Field>
        <div className="flex flex-wrap gap-4 pb-2">
          <Check label="One book per exam" checked={form.per_book} onChange={(per_book) => setForm({ ...form, per_book })} />
          <Check label="Live for students" checked={form.is_active} onChange={(is_active) => setForm({ ...form, is_active })} />
        </div>
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? 'Saving…' : config.configured ? 'Save' : 'Set up'}
        </button>
      </div>
      {form.is_active && total > 0 && (form.per_book ? shortBooks.length > 0 : config.available_questions < total) && (
        <p className="mt-2 text-xs font-semibold text-amber-700">
          {form.per_book
            ? `Not enough questions for ${shortBooks.map((b) => b.book_name).join(', ')}: students cannot start those books until each has ${total}.`
            : `Only ${config.available_questions} of ${total} questions are ready: students cannot start this exam yet.`}
        </p>
      )}
      {message && (
        <div className="mt-2">
          <InlineMessage tone={message.tone}>{message.text}</InlineMessage>
        </div>
      )}
    </form>
  );
}

/* ------------------------------------------------------------------ question bank */

interface Filter {
  subject_id: string;
  book_id: string;
  search: string;
  status: '' | 'true' | 'false';
}

function QuestionBank({ configs, onChanged }: { configs: MockExamConfiguration[]; onChanged: () => void }) {
  const [filter, setFilter] = useState<Filter>({ subject_id: configs[0]?.subject_id ?? '', book_id: '', search: '', status: '' });
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<MockExamBankQuestion | 'new' | null>(null);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const subject = configs.find((c) => c.subject_id === filter.subject_id) ?? null;

  const questions = useApi(
    () =>
      filter.subject_id
        ? mockExamAdminApi.questions({
            subject_id: filter.subject_id,
            book_id: filter.book_id || undefined,
            search: filter.search || undefined,
            is_active: filter.status || undefined,
            limit: PAGE_SIZE,
            offset: page * PAGE_SIZE,
          })
        : Promise.resolve({ items: [], total: 0 }),
    [filter, page]
  );

  const update = (changes: Partial<Filter>) => {
    setFilter((prev) => ({ ...prev, ...changes }));
    setPage(0);
    setEditing(null);
  };

  const remove = async (question: MockExamBankQuestion) => {
    if (!window.confirm('Delete this question? A question that appears in students’ results is deactivated instead.')) return;
    setBusy(question.id);
    setNotice(null);
    try {
      const result = await mockExamAdminApi.deleteQuestion(question.id);
      setNotice({ tone: 'success', text: result.detail });
      questions.reload();
      onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const saved = (text: string) => {
    setEditing(null);
    setNotice({ tone: 'success', text });
    questions.reload();
    onChanged();
  };

  const data = questions.data ?? { items: [], total: 0 };
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle
        action={
          <button type="button" className={cn(primaryButton, 'flex items-center gap-1.5')} onClick={() => setEditing('new')} disabled={!subject}>
            <Plus className="w-3.5 h-3.5" aria-hidden /> Add question
          </button>
        }
      >
        Mock exam question bank
      </SectionTitle>
      <p className="text-xs text-slate-500 -mt-2 mb-4">
        These questions are used only in mock exams. MCQ Practice questions are a separate set, managed in the Questions tab.
      </p>

      <form
        className="grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.5fr_10rem] gap-3 mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          update({ search: searchText.trim() });
        }}
      >
        <Field label="Subject">
          <select className={inputClass} value={filter.subject_id} onChange={(e) => update({ subject_id: e.target.value, book_id: '' })}>
            {configs.map((c) => (
              <option key={c.subject_id} value={c.subject_id}>
                {c.subject_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Book">
          <select className={inputClass} value={filter.book_id} onChange={(e) => update({ book_id: e.target.value })} disabled={!subject}>
            <option value="">All books</option>
            {(subject?.books ?? []).map((b) => (
              <option key={b.book_id} value={b.book_id}>
                {b.book_name} ({b.available_questions} ready){b.is_active ? '' : ' · inactive'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Search">
          <input
            type="search"
            className={inputClass}
            value={searchText}
            placeholder="Question or explanation text"
            onChange={(e) => setSearchText(e.target.value)}
            onBlur={() => searchText.trim() !== filter.search && update({ search: searchText.trim() })}
          />
        </Field>
        <Field label="Status">
          <select className={inputClass} value={filter.status} onChange={(e) => update({ status: e.target.value as Filter['status'] })}>
            <option value="">All</option>
            <option value="true">Active</option>
            <option value="false">Deactivated</option>
          </select>
        </Field>
      </form>

      {subject?.per_book && !filter.book_id && (
        <p className="text-xs text-slate-500 mb-3">
          {subject.subject_name} exams draw from one book at a time: each book&apos;s questions form a separate bank.
        </p>
      )}
      {notice && (
        <div className="mb-3">
          <InlineMessage tone={notice.tone}>{notice.text}</InlineMessage>
        </div>
      )}

      {editing && subject && (
        <QuestionForm
          key={editing === 'new' ? 'new' : editing.id}
          configs={configs}
          initial={editing === 'new' ? null : editing}
          defaults={{ subject_id: subject.subject_id, book_id: filter.book_id }}
          onCancel={() => setEditing(null)}
          onSaved={saved}
        />
      )}

      {questions.loading && !questions.data ? (
        <PageLoading />
      ) : questions.error ? (
        <PageError error={questions.error} onRetry={questions.reload} />
      ) : data.items.length === 0 ? (
        <Empty>{filter.search ? 'No questions match this search.' : 'No questions in this bank yet. Use “Add question”.'}</Empty>
      ) : (
        <>
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">{data.total} questions</p>
          <ol className="space-y-2">
            {data.items.map((q, index) => (
              <li key={q.id} className="border border-slate-100 rounded-xl p-3">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setOpen(open === q.id ? null : q.id)}
                    aria-expanded={open === q.id}
                    className="text-left text-sm font-semibold text-slate-900 min-w-0"
                  >
                    <span className="text-slate-400 mr-2">{page * PAGE_SIZE + index + 1}.</span>
                    {q.question_text}
                    <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">
                      {[q.book_name ?? 'No book', q.module_title ?? 'No chapter'].join(' · ')}
                      {!q.is_active && ' · deactivated'}
                      {q.is_active && !q.eligible && ' · not in exams (draft chapter or no single correct option)'}
                    </span>
                  </button>
                  <div className="flex gap-2 shrink-0">
                    <button type="button" aria-label="Edit question" className={cn(actionButton, 'border-slate-200 text-slate-500')} onClick={() => setEditing(q)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete question"
                      disabled={busy === q.id}
                      className={cn(actionButton, 'border-red-200 text-red-500')}
                      onClick={() => remove(q)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {open === q.id && (
                  <div className="mt-3 space-y-1.5">
                    {q.options.map((o) => (
                      <div
                        key={o.id}
                        className={cn('text-sm px-3 py-1.5 rounded-lg flex items-center gap-2', o.is_correct ? 'bg-emerald-50 text-emerald-800 font-bold' : 'text-slate-600')}
                      >
                        {o.is_correct && <CheckCircle2 className="w-4 h-4" aria-label="Correct answer" />}
                        {o.option_key}. {o.option_text}
                      </div>
                    ))}
                    {q.explanation && <p className="text-xs text-slate-500 pt-2 whitespace-pre-line">{q.explanation}</p>}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {pages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <button type="button" className={cn(actionButton, 'border-slate-200 text-slate-600')} disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span className="text-xs font-bold text-slate-500">
                Page {page + 1} of {pages}
              </span>
              <button type="button" className={cn(actionButton, 'border-slate-200 text-slate-600')} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ add / edit */

interface OptionDraft {
  text: string;
  correct: boolean;
}

function QuestionForm({
  configs,
  initial,
  defaults,
  onCancel,
  onSaved,
}: {
  configs: MockExamConfiguration[];
  initial: MockExamBankQuestion | null;
  defaults: { subject_id: string; book_id: string };
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [subjectId, setSubjectId] = useState(initial?.subject_id ?? defaults.subject_id);
  const [bookId, setBookId] = useState(initial ? initial.book_id ?? '' : defaults.book_id);
  const [moduleId, setModuleId] = useState(initial?.module_id ?? '');
  const [text, setText] = useState(initial?.question_text ?? '');
  const [explanation, setExplanation] = useState(initial?.explanation ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? 'medium');
  const [active, setActive] = useState(initial?.is_active ?? true);
  const [options, setOptions] = useState<OptionDraft[]>(
    initial ? initial.options.map((o) => ({ text: o.option_text, correct: o.is_correct })) : LABELS.map((_, i) => ({ text: '', correct: i === 0 }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const subject = configs.find((c) => c.subject_id === subjectId);
  const modules = useApi(() => (bookId ? cmsApi.modules(bookId) : Promise.resolve([])), [bookId]);

  // A chapter belongs to one book: changing the book clears a chapter from another book.
  useEffect(() => {
    if (modules.data && moduleId && !modules.data.some((m) => m.id === moduleId)) setModuleId('');
  }, [modules.data, moduleId]);

  const setOption = (index: number, change: Partial<OptionDraft>) =>
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, ...change } : change.correct ? { ...o, correct: false } : o)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const filled = options.map((o) => ({ option_text: o.text.trim(), is_correct: o.correct }));
    if (!subjectId) return setError('Choose the subject.');
    if (subject?.per_book && !bookId) return setError(`Choose a book: ${subject.subject_name} exams are taken one book at a time.`);
    if (moduleId && !bookId) return setError('Choose the chapter’s book too.');
    if (!text.trim()) return setError('Enter the question text.');
    if (filled.some((o) => !o.option_text)) return setError('Fill in every option, or remove the empty ones.');
    if (filled.filter((o) => o.is_correct).length !== 1) return setError('Mark exactly one option as the correct answer.');
    const body: MockExamQuestionInput = {
      subject_id: subjectId,
      book_id: bookId || null,
      module_id: (bookId && moduleId) || null,
      question_text: text.trim(),
      explanation: explanation.trim() || null,
      difficulty,
      is_free: initial?.is_free ?? false,
      is_active: active,
      options: filled,
    };
    setSaving(true);
    try {
      if (initial) await mockExamAdminApi.updateQuestion(initial.id, body);
      else await mockExamAdminApi.createQuestion(body);
      onSaved(initial ? 'Question updated.' : 'Question added.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} aria-label={initial ? 'Edit question' : 'Add question'} className="border-2 border-slate-900 rounded-2xl p-5 mb-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-900">{initial ? 'Edit question' : 'Add question'}</h3>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-900">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Subject">
          <select
            className={inputClass}
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setBookId('');
              setModuleId('');
            }}
          >
            {configs.map((c) => (
              <option key={c.subject_id} value={c.subject_id}>
                {c.subject_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={subject?.per_book ? 'Book' : 'Book (optional)'}>
          <select
            className={inputClass}
            value={bookId}
            onChange={(e) => {
              setBookId(e.target.value);
              setModuleId('');
            }}
          >
            <option value="">{subject?.per_book ? 'Choose…' : 'No book (whole subject)'}</option>
            {(subject?.books ?? []).map((b) => (
              <option key={b.book_id} value={b.book_id}>
                {b.book_name}
                {b.is_active ? '' : ' (inactive)'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Chapter (optional)">
          <select className={inputClass} value={moduleId} disabled={!bookId} onChange={(e) => setModuleId(e.target.value)}>
            <option value="">No chapter</option>
            {(modules.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
                {m.is_published ? '' : ' (draft: not used in exams)'}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {subject?.per_book && (
        <p className="text-xs font-semibold text-slate-500">
          {subject.subject_name} exams are taken one book at a time, so every question needs a book.
        </p>
      )}
      <Field label="Question">
        <textarea className={cn(inputClass, 'min-h-[5rem]')} value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} required />
      </Field>
      <fieldset>
        <legend className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">Options (select the correct answer)</legend>
        <div className="space-y-2">
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                type="radio"
                name="correct"
                checked={option.correct}
                onChange={() => setOption(index, { correct: true })}
                aria-label={`Option ${LABELS[index]} is correct`}
                className="accent-emerald-600 w-4 h-4 shrink-0"
              />
              <span className="text-xs font-black text-slate-500 w-4">{LABELS[index]}</span>
              <input
                className={inputClass}
                value={option.text}
                onChange={(e) => setOption(index, { text: e.target.value })}
                aria-label={`Option ${LABELS[index]}`}
                maxLength={2000}
              />
              <button
                type="button"
                aria-label={`Remove option ${LABELS[index]}`}
                disabled={options.length <= 2}
                onClick={() => setOptions((prev) => prev.filter((_, i) => i !== index))}
                className="p-2 text-slate-400 hover:text-red-500 disabled:opacity-30"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
        {options.length < 4 && (
          <button
            type="button"
            onClick={() => setOptions((prev) => [...prev, { text: '', correct: false }])}
            className="mt-2 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900"
          >
            + Add option
          </button>
        )}
      </fieldset>
      <Field label="Explanation (shown after the exam)">
        <textarea className={cn(inputClass, 'min-h-[4rem]')} value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={5000} />
      </Field>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Difficulty" className="w-40">
          <select className={inputClass} value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </Field>
        <div className="pb-2">
          <Check label="Active (in the bank)" checked={active} onChange={setActive} />
        </div>
      </div>
      {error && <InlineMessage tone="error">{error}</InlineMessage>}
      <div className="flex gap-3">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? 'Saving…' : initial ? 'Save changes' : 'Add question'}
        </button>
        <button type="button" onClick={onCancel} className={cn(actionButton, 'border-slate-200 text-slate-600')}>
          Cancel
        </button>
      </div>
    </form>
  );
}
