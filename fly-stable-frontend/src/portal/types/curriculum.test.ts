import { describe, it, expect } from 'vitest';
import { bookSummary, getSubjectChapters, toSubjects } from './curriculum';
import type { CurriculumSubject } from '@/lib/api';

const mod = (id: string, part_id: string | null, is_free = false) => ({ id, title: id, description: null, is_free, part_id });

const curriculum: CurriculumSubject[] = [
  {
    id: 'tech',
    name: 'Technical Subject',
    code: 'TECH',
    description: null,
    books: [
      {
        id: 'a320',
        name: 'A320',
        description: null,
        is_free: false,
        parts: [
          { id: 'p1', title: 'Airframe' },
          { id: 'empty', title: 'Empty part' },
          { id: 'p2', title: 'Engines' },
        ],
        modules: [mod('Intro', null, true), mod('Hydraulics', 'p1'), mod('Fuel', 'p2'), mod('Doors', 'p1')],
      },
      { id: 'atr', name: 'ATR 72', description: null, is_free: true, parts: [], modules: [mod('Overview', null)] },
    ],
  },
];

describe('toSubjects', () => {
  it('groups a book by part, skips empty parts and keeps modules without a part first', () => {
    const [subject] = toSubjects(curriculum);
    const [a320, atr] = subject.books;
    expect(a320.groups.map((g) => [g.title, g.chapters.map((c) => c.id)])).toEqual([
      [null, ['Intro']],
      ['Airframe', ['Hydraulics', 'Doors']],
      ['Engines', ['Fuel']],
    ]);
    expect(a320.chapters.map((c) => c.id)).toEqual(['Intro', 'Hydraulics', 'Doors', 'Fuel']);
    // A book without parts lists its modules directly, with no heading.
    expect(atr.groups).toEqual([{ id: null, title: null, chapters: [{ id: 'Overview', title: 'Overview', isFree: false }] }]);
    expect(getSubjectChapters(subject)).toHaveLength(5);
  });

  it('keeps each chapter Free/Paid setting', () => {
    const chapters = getSubjectChapters(toSubjects(curriculum)[0]);
    expect(chapters.filter((c) => c.isFree).map((c) => c.id)).toEqual(['Intro']);
  });

  it('keeps direct book content and book-level questions, with chapters optional', () => {
    const [subject] = toSubjects([{ id: 'ts', name: 'Technical Specific', code: 'TS', description: null, books: [
      { id: 'b1', name: 'Book 1', description: null, is_free: false, parts: [], modules: [], has_direct_content: true, direct_practice_questions: 4 },
      { id: 'b2', name: 'Book 2', description: null, is_free: true, parts: [], modules: [mod('One', null)], has_direct_content: true },
      { id: 'b3', name: 'Book 3', description: null, is_free: false, parts: [], modules: [mod('One', null), mod('Two', null)] },
    ] }]);
    const [direct, mixed, chaptersOnly] = subject.books;
    expect([direct.hasDirectContent, direct.directPracticeQuestions, direct.groups]).toEqual([true, 4, []]);
    expect(bookSummary(direct)).toBe('Book content');
    expect(bookSummary(mixed)).toBe('Book content · 1 Chapter');
    expect([chaptersOnly.hasDirectContent, chaptersOnly.directPracticeQuestions, bookSummary(chaptersOnly)]).toEqual([false, 0, '2 Chapters']);
  });
});
