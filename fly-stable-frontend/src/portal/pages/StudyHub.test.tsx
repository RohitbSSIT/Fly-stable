import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import StudyHub from './StudyHub';
import { ApiError, type CurriculumSubject } from '@/lib/api';

const study = vi.hoisted(() => ({
  curriculum: vi.fn(),
  contentBlocks: vi.fn(),
  bookContent: vi.fn(),
  materials: vi.fn(),
  progress: vi.fn(),
  setProgress: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), studyApi: study }));
vi.mock('@/lib/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../components/calculator/cx3/CX3Widget', () => ({ CX3Widget: () => null }));
vi.mock('../hooks/useTTS', () => ({
  useTTS: () => ({ isPlaying: false, currentIdx: 0, autoFollowEnabled: false, autoHighlightEnabled: false, setAutoFollowEnabled: () => undefined }),
}));
vi.mock('../components/ui/TTSPlayer', () => ({ default: () => null }));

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
        description: 'Airbus systems',
        is_free: true,
        parts: [
          { id: 'p1', title: 'Airframe' },
          { id: 'p-empty', title: 'Avionics' },
        ],
        modules: [
          { id: 'm0', title: 'Introduction', description: null, is_free: true, part_id: null },
          { id: 'm1', title: 'Hydraulics', description: null, is_free: false, part_id: 'p1' },
        ],
      },
      { id: 'atr', name: 'ATR 72', description: null, is_free: false, parts: [], modules: [{ id: 'm2', title: 'Engines', description: null, is_free: false, part_id: null }] },
    ],
  },
];

describe('StudyHub', () => {
  beforeEach(() => {
    Object.values(study).forEach((fn) => fn.mockReset());
    study.curriculum.mockResolvedValue(curriculum);
    study.contentBlocks.mockResolvedValue([]);
    study.bookContent.mockResolvedValue([]);
    study.materials.mockResolvedValue([]);
  });

  const block = (text: string) => ({ id: text, content_type: 'text' as const, title: null, description: null, content_text: text, file_url: null, external_url: null, table_data: null });
  const libraryWith = (books: CurriculumSubject['books']): CurriculumSubject[] => [
    { id: 'ts', name: 'Technical Specific', code: 'TS', description: null, books },
    { id: 'met', name: 'Meteorology', code: 'MET', description: null, books: [{ id: 'met-book', name: 'Met Book', description: null, is_free: false, parts: [], modules: [] }] },
  ];
  const openBook = async (name: string) => {
    render(<MemoryRouter><StudyHub /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Technical Specific/ }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
  };

  it('shows a subject\'s own books only, and a book\'s direct content as soon as it opens', async () => {
    study.curriculum.mockResolvedValue(libraryWith([
      { id: 'b1', name: 'Book 1', description: null, is_free: false, parts: [], modules: [], has_direct_content: true },
      { id: 'b2', name: 'Book 2', description: null, is_free: false, parts: [], modules: [], has_direct_content: true },
    ]));
    study.bookContent.mockResolvedValue([block('Direct lesson for Book 1')]);
    render(<MemoryRouter><StudyHub /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Technical Specific/ }));
    expect(screen.getByRole('button', { name: /Book 1/ })).toHaveTextContent('Book content');
    expect(screen.getByRole('button', { name: /Book 2/ })).toBeInTheDocument();
    expect(screen.queryByText('Met Book')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Book 1/ }));
    // No part or chapter to pick first, and no empty headings.
    expect(await screen.findByText('Direct lesson for Book 1')).toBeInTheDocument();
    expect(study.bookContent).toHaveBeenCalledWith('b1');
    expect(screen.queryByRole('region', { name: 'Chapters' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(/Library.*Technical Specific.*Book 1/);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Books' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Technical Specific' })).toBeInTheDocument();
  });

  it('lists the chapters after the direct content and returns to the book from a chapter', async () => {
    study.curriculum.mockResolvedValue(libraryWith([{
      id: 'b1', name: 'Book 1', description: null, is_free: true, has_direct_content: true,
      parts: [{ id: 'p1', title: 'Part I' }],
      modules: [
        { id: 'c1', title: 'Chapter 1', description: null, is_free: true, part_id: 'p1' },
        { id: 'c2', title: 'Chapter 2', description: null, is_free: true, part_id: null },
      ],
    }]));
    study.bookContent.mockResolvedValue([block('Book overview')]);
    study.contentBlocks.mockResolvedValue([block('Chapter 1 notes')]);
    await openBook('Book 1');
    expect(await screen.findByText('Book overview')).toBeInTheDocument();
    const chapters = screen.getByRole('region', { name: 'Chapters' });
    expect(within(chapters).getByRole('region', { name: 'Part I' })).toHaveTextContent('Chapter 1');
    fireEvent.click(within(chapters).getByRole('button', { name: /Chapter 1/ }));
    expect(await screen.findByText('Chapter 1 notes')).toBeInTheDocument();
    expect(screen.queryByText('Book overview')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Book' }));
    expect(await screen.findByText('Book overview')).toBeInTheDocument();
  });

  it('lists chapters without parts directly, and shows an empty state for a book with nothing yet', async () => {
    study.curriculum.mockResolvedValue(libraryWith([
      { id: 'b1', name: 'Book 1', description: null, is_free: true, parts: [], modules: [{ id: 'c1', title: 'Chapter 1', description: null, is_free: true, part_id: null }] },
      { id: 'b3', name: 'Book 3', description: null, is_free: false, parts: [], modules: [] },
    ]));
    await openBook('Book 1');
    expect(screen.getByRole('button', { name: /Chapter 1/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(study.bookContent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Books' }));
    fireEvent.click(screen.getByRole('button', { name: /Book 3/ }));
    expect(screen.getByText('No Content Yet')).toBeInTheDocument();
  });

  it('asks for a plan when the direct book content is paid', async () => {
    study.curriculum.mockResolvedValue(libraryWith([{ id: 'b1', name: 'Book 1', description: null, is_free: false, parts: [], modules: [], has_direct_content: true }]));
    study.bookContent.mockRejectedValue(new ApiError(403, 'This content needs an active subscription.'));
    await openBook('Book 1');
    await waitFor(() => expect(screen.getByText('Premium Content')).toBeInTheDocument());
  });

  it('goes Subject → Books → modules grouped by part, without empty part headings', async () => {
    render(<MemoryRouter><StudyHub /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Technical Subject/ }));

    // Books page: one card per book, with the same card design as the subjects.
    expect(screen.getByRole('heading', { level: 1, name: 'Technical Subject' })).toBeInTheDocument();
    const a320 = screen.getByRole('button', { name: /A320/ });
    expect(a320).toHaveTextContent('2 Chapters');
    expect(a320).toHaveTextContent('Free Book');
    expect(screen.getByRole('button', { name: /ATR 72/ })).toHaveTextContent('Paid Book');
    expect(screen.getByRole('button', { name: /ATR 72/ })).toBeInTheDocument();

    fireEvent.click(a320);
    expect(screen.getByRole('heading', { level: 1, name: 'A320' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Airframe' })).toBeInTheDocument();
    expect(screen.queryByText('Avionics')).not.toBeInTheDocument();
    const airframe = screen.getByRole('region', { name: 'Airframe' });
    expect(within(airframe).getByText('Hydraulics')).toBeInTheDocument();
    expect(within(airframe).getByText('Paid Chapter')).toBeInTheDocument();
    expect(screen.getByText('Free Chapter')).toBeInTheDocument();

    // A book without parts lists its modules directly.
    fireEvent.click(screen.getByRole('button', { name: 'Back to Books' }));
    fireEvent.click(screen.getByRole('button', { name: /ATR 72/ }));
    expect(screen.getByText('Engines')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('shows that a Paid Book gates chapters even when their individual setting is Free', async () => {
    study.curriculum.mockResolvedValue(libraryWith([{
      id: 'b1',
      name: 'Book 1',
      description: null,
      is_free: false,
      parts: [],
      modules: [{ id: 'c1', title: 'Sample Chapter', description: null, is_free: true, part_id: null }],
    }]));
    await openBook('Book 1');
    expect(screen.getByText('Paid Book · Free Chapter')).toBeInTheDocument();
    expect(screen.getByText('Technical Specific · Paid Book')).toBeInTheDocument();
  });
});
