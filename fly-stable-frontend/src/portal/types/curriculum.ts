import type { ComponentType } from 'react';
import { Book, Shield, Play, Settings, Radio } from 'lucide-react';
import type { CurriculumBook, CurriculumModule, CurriculumSubject, StudyProgress } from '@/lib/api';

/**
 * View model of the Library tree: Subject -> Books -> book content, with optional Parts and Chapters.
 * A chapter is a backend "module". Books and chapters each have Free/Paid access settings.
 */
export interface Chapter {
  id: string;
  title: string;
  isFree: boolean;
}

/** Chapters under one part of a book; `id`/`title` are null for chapters directly under the book. */
export interface ChapterGroup {
  id: string | null;
  title: string | null;
  chapters: Chapter[];
}

export interface Book {
  id: string;
  title: string;
  description?: string | null;
  isFree: boolean;
  /** All chapters of the book, in the order they are shown. */
  chapters: Chapter[];
  /** Non-empty groups only: chapters directly under the book first, then each part with chapters. */
  groups: ChapterGroup[];
  /** The book has published content of its own, shown as soon as the book opens. */
  hasDirectContent: boolean;
  /** MCQ Practice questions placed directly in the book (no chapter). */
  directPracticeQuestions: number;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  books: Book[];
}

export type ProgressStatus = 'todo' | 'in-progress' | 'completed';

const toBook = (book: CurriculumBook): Book => {
  const partIds = new Set(book.parts.map((part) => part.id));
  const chapter = (module: CurriculumModule): Chapter => ({ id: module.id, title: module.title, isFree: module.is_free });
  const groups: ChapterGroup[] = [
    // A module whose part is unknown is shown under the book rather than hidden.
    { id: null, title: null, chapters: book.modules.filter((m) => !m.part_id || !partIds.has(m.part_id)).map(chapter) },
    ...book.parts.map((part) => ({
      id: part.id,
      title: part.title,
      chapters: book.modules.filter((m) => m.part_id === part.id).map(chapter),
    })),
  ].filter((group) => group.chapters.length > 0);
  return {
    id: book.id,
    title: book.name,
    description: book.description,
    isFree: book.is_free,
    chapters: groups.flatMap((group) => group.chapters),
    groups,
    hasDirectContent: Boolean(book.has_direct_content),
    directPracticeQuestions: book.direct_practice_questions ?? 0,
  };
};

export const toSubjects = (curriculum: CurriculumSubject[]): Subject[] =>
  curriculum.map((subject) => ({
    id: subject.id,
    code: subject.code,
    name: subject.name,
    description: subject.description,
    books: subject.books.map(toBook),
  }));

/** Backend progress ("started"/"completed") keyed by module id, in the UI's terms. */
export const toProgressMap = (records: StudyProgress[]): Record<string, ProgressStatus> =>
  Object.fromEntries(records.map((r) => [r.module_id, r.status === 'completed' ? 'completed' : 'in-progress']));

export function getSubjectIcon(code: string): ComponentType<{ className?: string }> {
  const key = code.toLowerCase();
  if (key.includes('reg')) return Book;
  if (key.includes('met')) return Shield;
  if (key.includes('nav')) return Play;
  if (key.includes('tech')) return Settings;
  if (key.includes('rt') || key.includes('radio')) return Radio;
  return Book;
}

export const isNavigationSubject = (subject: Subject | null): boolean =>
  Boolean(subject && (subject.code.toLowerCase().includes('nav') || subject.name.toLowerCase().includes('navigation')));

/** "2 Chapters", "1 Chapter"; a book with content of its own says so ("Book content · 2 Chapters"). */
export const chapterCount = (count: number) => `${count} ${count === 1 ? 'Chapter' : 'Chapters'}`;
export const bookSummary = (book: Book) =>
  book.hasDirectContent ? ['Book content', ...(book.chapters.length ? [chapterCount(book.chapters.length)] : [])].join(' · ') : chapterCount(book.chapters.length);

export const getSubjectChapters = (subject: Subject): Chapter[] => subject.books.flatMap((book) => book.chapters);

export function calculateSubjectProgress(chapters: Chapter[], progressMap: Record<string, ProgressStatus>): number {
  const count = chapters.length;
  if (count === 0) return 0;
  const completed = chapters.filter((ch) => progressMap[ch.id] === 'completed').length;
  const inProgress = chapters.filter((ch) => progressMap[ch.id] === 'in-progress').length;
  return Math.round(((completed + inProgress * 0.5) / count) * 100);
}
