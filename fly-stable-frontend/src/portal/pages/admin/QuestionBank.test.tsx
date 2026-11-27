import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import QuestionBank from './QuestionBank';

const book = { id: 'b1', subject_id: 's1', name: 'Book 1', description: null, display_order: 0, is_active: true, is_free: false };
const visionModule = { id: 'm1', book_id: 'b1', part_id: null, title: 'Vision', description: null, display_order: 0, is_free: false, is_published: true };
const cms = vi.hoisted(() => ({
  questions: vi.fn(),
  createQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  createOption: vi.fn(),
  options: vi.fn(),
}));

vi.mock('./ModulePicker', () => ({
  default: ({ onChange }: { onChange: (scope: unknown) => void }) => (
    <>
      <button type="button" onClick={() => onChange({ book, chapter: null, chapters: [visionModule] })}>pick book</button>
      <button type="button" onClick={() => onChange({ book, chapter: visionModule, chapters: [visionModule] })}>pick chapter</button>
    </>
  ),
}));
vi.mock('@/lib/api', () => ({ cmsApi: cms }));

const fillQuestion = async () => {
  fireEvent.change(await screen.findByLabelText('Question'), { target: { value: 'Which receptors work in low light?' } });
  fireEvent.change(screen.getByLabelText('Option A'), { target: { value: 'Cones' } });
  fireEvent.change(screen.getByLabelText('Option B'), { target: { value: 'Rods' } });
};

describe('QuestionBank', () => {
  afterEach(() => {
    cleanup();
    Object.values(cms).forEach((fn) => fn.mockReset());
  });

  it('saves the filled options with consecutive keys and the chosen correct answer', async () => {
    cms.questions.mockResolvedValue([]);
    cms.createQuestion.mockResolvedValue({ id: 'q1' });
    cms.createOption.mockResolvedValue({});
    render(<QuestionBank />);
    fireEvent.click(screen.getByRole('button', { name: 'pick chapter' }));

    await fillQuestion();
    fireEvent.change(screen.getByLabelText('Option D'), { target: { value: 'Lens' } }); // C left blank
    fireEvent.click(screen.getByLabelText('Option B is correct'));
    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));

    await waitFor(() => expect(cms.createOption).toHaveBeenCalledTimes(3));
    expect(cms.createQuestion).toHaveBeenCalledWith(expect.objectContaining({
      book_id: 'b1', module_id: 'm1', question_text: 'Which receptors work in low light?', is_free: false,
    }));
    expect(cms.createOption.mock.calls.map(([body]) => [body.option_key, body.option_text, body.is_correct])).toEqual([
      ['A', 'Cones', false],
      ['B', 'Rods', true],
      ['C', 'Lens', false],
    ]);
    await waitFor(() => expect(cms.questions).toHaveBeenCalledTimes(2)); // reloaded after saving
    expect(cms.questions).toHaveBeenCalledWith('b1', 'm1');
    // MCQ Practice is free for every student: there is no Free/Paid setting on practice questions.
    expect(screen.queryByLabelText('Free')).not.toBeInTheDocument();
  });

  it('adds a question directly to a book when no chapter is chosen', async () => {
    cms.questions.mockResolvedValue([]);
    cms.createQuestion.mockResolvedValue({ id: 'q1' });
    cms.createOption.mockResolvedValue({});
    render(<QuestionBank />);
    fireEvent.click(screen.getByRole('button', { name: 'pick book' }));
    expect(await screen.findByText('Book 1 · whole book · 0 questions')).toBeInTheDocument();
    expect(cms.questions).toHaveBeenCalledWith('b1', null);
    expect(screen.getByText('No questions placed directly in this book yet.')).toBeInTheDocument();
    await fillQuestion();
    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
    await waitFor(() => expect(cms.createQuestion).toHaveBeenCalledWith(expect.objectContaining({ book_id: 'b1', module_id: null })));
  });

  it('edits a question, moving it out of its chapter without losing its book', async () => {
    cms.questions.mockResolvedValue([
      { id: 'q1', book_id: 'b1', module_id: 'm1', question_text: 'Rods or cones?', explanation: null, difficulty: 'easy', is_free: false, is_active: true },
    ]);
    cms.updateQuestion.mockResolvedValue({});
    render(<QuestionBank />);
    fireEvent.click(screen.getByRole('button', { name: 'pick chapter' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit question' }));
    const form = screen.getByRole('form', { name: 'Edit question' });
    expect(within(form).getByLabelText('Chapter (optional)')).toHaveValue('m1');
    fireEvent.change(within(form).getByLabelText('Chapter (optional)'), { target: { value: '' } });
    fireEvent.change(within(form).getByLabelText('Question text'), { target: { value: 'Rods or cones at night?' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save question' }));
    await waitFor(() => expect(cms.updateQuestion).toHaveBeenCalledWith('q1', {
      question_text: 'Rods or cones at night?', explanation: null, difficulty: 'easy', module_id: null,
    }));
  });

  it('lists practice questions without a Free/Paid toggle', async () => {
    cms.questions.mockResolvedValue([
      { id: 'q1', book_id: 'b1', module_id: 'm1', question_text: 'Rods or cones?', explanation: null, difficulty: 'easy', is_free: false, is_active: true },
    ]);
    render(<QuestionBank />);
    fireEvent.click(screen.getByRole('button', { name: 'pick chapter' }));
    expect(await screen.findByText('Rods or cones?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'active' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(free|paid)$/ })).not.toBeInTheDocument();
  });

  it('needs a question, two options and a filled correct option', async () => {
    cms.questions.mockResolvedValue([]);
    render(<QuestionBank />);
    fireEvent.click(screen.getByRole('button', { name: 'pick chapter' }));
    fireEvent.change(await screen.findByLabelText('Question'), { target: { value: 'A valid question?' } });
    fireEvent.change(screen.getByLabelText('Option A'), { target: { value: 'Yes' } });
    expect(screen.getByRole('button', { name: 'Add question' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Option B'), { target: { value: 'No' } });
    fireEvent.click(screen.getByLabelText('Option C is correct'));
    expect(screen.getByRole('button', { name: 'Add question' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Option A is correct'));
    expect(screen.getByRole('button', { name: 'Add question' })).toBeEnabled();
  });
});
