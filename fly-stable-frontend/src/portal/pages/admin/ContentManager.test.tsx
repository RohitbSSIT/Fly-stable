import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ContentManager from './ContentManager';
import type { AdminModule } from '@/lib/api';

const cms = vi.hoisted(() => ({
  subjects: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  books: vi.fn(),
  createBook: vi.fn(),
  updateBook: vi.fn(),
  parts: vi.fn(),
  createPart: vi.fn(),
  updatePart: vi.fn(),
  deletePart: vi.fn(),
  modules: vi.fn(),
  createModule: vi.fn(),
  updateModule: vi.fn(),
  deleteModule: vi.fn(),
  blocks: vi.fn(),
  createBlock: vi.fn(),
  updateBlock: vi.fn(),
  bookBlocks: vi.fn(),
  createBookBlock: vi.fn(),
  materials: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), cmsApi: cms }));

const hydraulics: AdminModule = {
  id: 'm1',
  book_id: 'a320',
  part_id: null,
  title: 'Hydraulics',
  description: null,
  display_order: 0,
  is_free: true,
  is_published: true,
};

const openBook = async () => {
  render(<ContentManager />);
  fireEvent.click(await screen.findByRole('button', { name: /Technical Subject/ }));
  fireEvent.click(await screen.findByRole('button', { name: /A320/ }));
  await screen.findByRole('button', { name: /Hydraulics/ });
};

describe('ContentManager', () => {
  let saved: AdminModule;
  beforeEach(() => {
    Object.values(cms).forEach((fn) => fn.mockReset());
    saved = { ...hydraulics };
    cms.subjects.mockResolvedValue([{ id: 'tech', name: 'Technical Subject', code: 'TECH', description: null, display_order: 0, is_active: true }]);
    cms.books.mockResolvedValue([{ id: 'a320', subject_id: 'tech', name: 'A320', description: null, display_order: 0, is_active: true, is_free: false }]);
    cms.parts.mockResolvedValue([{ id: 'p1', book_id: 'a320', title: 'Airframe', display_order: 0 }]);
    cms.modules.mockImplementation(async () => [saved]);
    cms.updateModule.mockImplementation(async (_id: string, changes: Partial<AdminModule>) => (saved = { ...saved, ...changes }));
    cms.blocks.mockResolvedValue([]);
    cms.bookBlocks.mockResolvedValue([]);
    cms.materials.mockResolvedValue([]);
  });

  it('adds content directly to a book, with no part or chapter, and edits it in place', async () => {
    const direct = { id: 'c1', module_id: null, book_id: 'a320', content_type: 'text', title: 'Overview', description: null,
      content_text: 'Old text', file_url: null, thumbnail_url: null, external_url: null, table_data: null, display_order: 0, is_published: true };
    cms.bookBlocks.mockResolvedValue([direct]);
    cms.createBookBlock.mockResolvedValue({ ...direct, id: 'c2' });
    cms.updateBlock.mockResolvedValue({ ...direct, content_text: 'New text' });
    await openBook();
    // Selecting the book opens its own content: nothing else to pick first.
    expect(await screen.findByText('Book content · A320')).toBeInTheDocument();
    expect(cms.bookBlocks).toHaveBeenCalledWith('a320');
    fireEvent.change(screen.getByLabelText('Text (Markdown)'), { target: { value: 'Direct lesson' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add content' }));
    await waitFor(() => expect(cms.createBookBlock).toHaveBeenCalledWith('a320', expect.objectContaining({ content_type: 'text', content_text: 'Direct lesson' })));
    expect(cms.createBlock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Edit content' }));
    const editor = screen.getByRole('form', { name: 'Edit Overview' });
    fireEvent.change(within(editor).getByLabelText('Text (Markdown)'), { target: { value: 'New text' } });
    fireEvent.click(within(editor).getByRole('button', { name: 'Save content' }));
    await waitFor(() => expect(cms.updateBlock).toHaveBeenCalledWith('c1', { title: 'Overview', content_text: 'New text', file_url: null, external_url: null }));
  });

  it('switches between a chapter and the book content', async () => {
    await openBook();
    fireEvent.click(screen.getByRole('button', { name: /Hydraulics/ }));
    expect(await screen.findByText('Chapter content · Hydraulics')).toBeInTheDocument();
    expect(cms.blocks).toHaveBeenCalledWith('m1');
    fireEvent.click(screen.getByRole('button', { name: /^Book content/ }));
    expect(await screen.findByText('Book content · A320')).toBeInTheDocument();
  });

  it('has no Free/Paid setting for subjects', async () => {
    render(<ContentManager />);
    fireEvent.click(await screen.findByRole('button', { name: /Technical Subject/ }));
    expect(screen.queryByLabelText('Free subject')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(free|paid)$/ })).not.toBeInTheDocument();
  });

  it('creates and edits Books with a persisted Free/Paid setting', async () => {
    render(<ContentManager />);
    fireEvent.click(await screen.findByRole('button', { name: /Technical Subject/ }));
    fireEvent.click(await screen.findByRole('button', { name: /A320/ }));
    const editor = await screen.findByRole('form', { name: 'Edit book A320' });
    const savedBook = { id: 'a320', subject_id: 'tech', name: 'A320', description: null, display_order: 0, is_active: true, is_free: true };
    cms.updateBook.mockResolvedValue(savedBook);
    fireEvent.click(within(editor).getByLabelText('Free book'));
    fireEvent.click(within(editor).getByRole('button', { name: 'Save book' }));
    await waitFor(() => expect(cms.updateBook).toHaveBeenCalledWith('a320', { name: 'A320', is_free: true }));

    cms.createBook.mockResolvedValue({ ...savedBook, id: 'new-book', name: 'New book' });
    const addForm = screen.getByRole('form', { name: 'Add book' });
    fireEvent.change(within(addForm).getByLabelText('New book'), { target: { value: 'New book' } });
    fireEvent.click(within(addForm).getByLabelText('Free book'));
    fireEvent.click(within(addForm).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(cms.createBook).toHaveBeenCalledWith('tech', {
      name: 'New book',
      description: null,
      is_free: true,
    }));
  });

  it('edits a module from its saved values, including Free/Paid and its part', async () => {
    await openBook();
    fireEvent.click(screen.getByRole('button', { name: /Hydraulics/ }));
    const form = screen.getByRole('form', { name: 'Edit chapter Hydraulics' });
    expect(within(form).getByLabelText('Free chapter')).toBeChecked();
    expect(within(form).getByLabelText('Part')).toHaveValue('');

    fireEvent.click(within(form).getByLabelText('Free chapter'));
    fireEvent.change(within(form).getByLabelText('Part'), { target: { value: 'p1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save chapter' }));
    await waitFor(() =>
      expect(cms.updateModule).toHaveBeenCalledWith('m1', { title: 'Hydraulics', part_id: 'p1', display_order: 0, is_free: false, is_published: true })
    );
    // After the reload the form shows what was saved.
    await waitFor(() => expect(within(screen.getByRole('form', { name: 'Edit chapter Hydraulics' })).getByLabelText('Free chapter')).not.toBeChecked());
    await waitFor(() => expect(screen.getByRole('button', { name: /Hydraulics/ })).toHaveTextContent('Airframe · published · paid'));
    expect(within(screen.getByRole('form', { name: 'Edit chapter Hydraulics' })).getByLabelText('Part')).toHaveValue('p1');
  });

  it('adds and removes parts, and adds a module into a part', async () => {
    cms.createPart.mockResolvedValue({});
    cms.deletePart.mockResolvedValue({ message: 'Part deleted.', modules_moved_to_book: 0 });
    cms.createModule.mockResolvedValue({});
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openBook();

    const addPart = screen.getByRole('form', { name: 'Add part' });
    fireEvent.change(within(addPart).getByLabelText('New part'), { target: { value: 'Engines' } });
    fireEvent.click(within(addPart).getByRole('button', { name: 'Add part' }));
    await waitFor(() => expect(cms.createPart).toHaveBeenCalledWith('a320', { title: 'Engines', display_order: 1 }));

    fireEvent.click(screen.getByRole('button', { name: 'remove' }));
    await waitFor(() => expect(cms.deletePart).toHaveBeenCalledWith('p1'));

    const addModule = screen.getByRole('form', { name: 'Add chapter' });
    fireEvent.change(within(addModule).getByLabelText('New chapter (optional)'), { target: { value: 'Landing gear' } });
    fireEvent.change(within(addModule).getByLabelText('Part (optional)'), { target: { value: 'p1' } });
    fireEvent.click(within(addModule).getByLabelText('Free'));
    fireEvent.click(within(addModule).getByRole('button', { name: 'Add chapter' }));
    await waitFor(() =>
      expect(cms.createModule).toHaveBeenCalledWith('a320', {
        title: 'Landing gear',
        description: null,
        part_id: 'p1',
        display_order: 1,
        is_free: true,
        is_published: true,
      })
    );
  });
});
