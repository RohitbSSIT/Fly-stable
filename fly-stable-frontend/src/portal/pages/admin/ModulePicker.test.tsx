import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ModulePicker from './ModulePicker';

const cms = vi.hoisted(() => ({ subjects: vi.fn(), books: vi.fn(), modules: vi.fn() }));
vi.mock('@/lib/api', () => ({ cmsApi: cms }));

const chapter = (id: string, bookId: string) => ({ id, book_id: bookId, part_id: null, title: `Chapter ${id}`, description: null, display_order: 0, is_free: false, is_published: true });

describe('ModulePicker (MCQ Practice scope)', () => {
  it('needs a book, keeps the chapter optional and offers only that book\'s chapters', async () => {
    cms.subjects.mockResolvedValue([{ id: 's1', name: 'Technical Specific' }]);
    cms.books.mockResolvedValue([
      { id: 'b1', subject_id: 's1', name: 'Book 1', is_active: true },
      { id: 'b2', subject_id: 's1', name: 'Book 2', is_active: true },
    ]);
    cms.modules.mockImplementation(async (bookId: string) => (bookId === 'b1' ? [chapter('1', 'b1')] : [chapter('3', 'b2')]));
    const onChange = vi.fn();
    render(<ModulePicker onChange={onChange} />);
    fireEvent.change(await screen.findByLabelText('Subject'), { target: { value: 's1' } });
    await screen.findByRole('option', { name: 'Book 1' });
    fireEvent.change(screen.getByLabelText('Book'), { target: { value: 'b1' } });
    // A book alone is a complete scope: the chapter is optional.
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ book: expect.objectContaining({ id: 'b1' }), chapter: null })));
    const chapters = screen.getByLabelText('Chapter (optional)');
    expect(within(chapters).getAllByRole('option').map((o) => o.textContent)).toEqual(['No chapter (whole book)', 'Chapter 1']);
    fireEvent.change(chapters, { target: { value: '1' } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ chapter: expect.objectContaining({ id: '1' }) })));
    // Another book resets the chapter and offers only its own chapters.
    fireEvent.change(screen.getByLabelText('Book'), { target: { value: 'b2' } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ book: expect.objectContaining({ id: 'b2' }), chapter: null })));
    expect(within(screen.getByLabelText('Chapter (optional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['No chapter (whole book)', 'Chapter 3']);
  });
});
