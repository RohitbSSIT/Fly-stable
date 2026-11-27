import { useEffect, useState } from 'react';
import { cmsApi, type AdminBook, type AdminModule } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { Field, inputClass } from './adminUi';

/** Where MCQ Practice questions are managed: a book, and optionally one of its chapters. */
export interface PracticeScope {
  book: AdminBook;
  /** null: questions placed directly in the book. */
  chapter: AdminModule | null;
  /** The book's chapters (for moving a question between the book and its chapters). */
  chapters: AdminModule[];
}

/** Subject → book → optional chapter selects; reports the chosen scope once a book is chosen. */
export default function ModulePicker({ onChange }: { onChange: (scope: PracticeScope | null) => void }) {
  const [subjectId, setSubjectId] = useState('');
  const [bookId, setBookId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const subjects = useApi(cmsApi.subjects);
  const books = useApi(() => (subjectId ? cmsApi.books(subjectId) : Promise.resolve([])), [subjectId]);
  const modules = useApi(() => (bookId ? cmsApi.modules(bookId) : Promise.resolve([])), [bookId]);
  // Only chapters of the selected book are offered, so a chapter from another book cannot be chosen.
  const book = (books.data ?? []).find((b) => b.id === bookId) ?? null;
  const chapters = book && modules.data?.every((m) => m.book_id === book.id) ? modules.data : null;
  const chapter = chapters?.find((m) => m.id === moduleId) ?? null;

  useEffect(() => {
    onChange(book && chapters ? { book, chapter, chapters } : null);
  }, [book, chapter, chapters, onChange]);

  return (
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
          <option value="">Choose…</option>
          {(subjects.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Book">
        <select
          className={inputClass}
          value={bookId}
          disabled={!subjectId}
          onChange={(e) => {
            setBookId(e.target.value);
            setModuleId('');
          }}
        >
          <option value="">Choose…</option>
          {(books.data ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
              {b.is_active ? '' : ' (inactive)'}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Chapter (optional)">
        <select className={inputClass} value={moduleId} disabled={!bookId} onChange={(e) => setModuleId(e.target.value)}>
          <option value="">No chapter (whole book)</option>
          {(chapters ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
