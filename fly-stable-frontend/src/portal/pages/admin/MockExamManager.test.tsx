import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import MockExamManager from './MockExamManager';
import type { MockExamConfiguration } from '@/lib/api';

const admin = vi.hoisted(() => ({
  configurations: vi.fn(),
  saveConfiguration: vi.fn(),
  questions: vi.fn(),
  createQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  deleteQuestion: vi.fn(),
}));
const cms = vi.hoisted(() => ({ modules: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  mockExamAdminApi: admin,
  cmsApi: cms,
}));

const technical: MockExamConfiguration = {
  subject_id: 'tech',
  subject_name: 'Technical Subject',
  subject_code: 'TECH',
  subject_is_active: true,
  configured: false,
  per_book: true,
  total_questions: 50,
  duration_minutes: 75,
  is_active: false,
  available_questions: 70,
  questions_without_book: 3,
  books: [
    { book_id: 'a320', book_name: 'A320', is_active: true, available_questions: 60 },
    { book_id: 'atr', book_name: 'ATR 72', is_active: true, available_questions: 10 },
  ],
  updated_at: null,
};

describe('MockExamManager', () => {
  beforeEach(() => {
    Object.values(admin).forEach((fn) => fn.mockReset());
    admin.configurations.mockResolvedValue([technical]);
    admin.questions.mockResolvedValue({ items: [], total: 0 });
    cms.modules.mockResolvedValue([{ id: 'm1', book_id: 'a320', title: 'Hydraulics', description: null, display_order: 0, is_free: false, is_published: true }]);
  });

  it('saves the question count, time limit and on/off for a subject', async () => {
    admin.saveConfiguration.mockResolvedValue(technical);
    render(<MockExamManager />);
    const form = await screen.findByRole('form', { name: 'Technical Subject settings' });
    expect(within(form).getByText('Not set up')).toBeInTheDocument();
    expect(within(form).queryByLabelText(/Pass mark/)).not.toBeInTheDocument();
    expect(within(form).getByText(/3 without a book \(not used per book\)/)).toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText('Questions'), { target: { value: '40' } });
    fireEvent.change(within(form).getByLabelText('Minutes'), { target: { value: '60' } });
    fireEvent.click(within(form).getByLabelText('Live for students'));
    expect(within(form).getByText(/Not enough questions for ATR 72/)).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Set up' }));

    await waitFor(() =>
      expect(admin.saveConfiguration).toHaveBeenCalledWith('tech', {
        per_book: true,
        total_questions: 40,
        duration_minutes: 60,
        is_active: true,
      })
    );
  });

  it('adds a book question with the chosen chapter and exactly one correct option', async () => {
    admin.createQuestion.mockResolvedValue({});
    render(<MockExamManager />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add question' }));
    const form = screen.getByRole('form', { name: 'Add question' });

    fireEvent.change(within(form).getByLabelText('Book'), { target: { value: 'a320' } });
    await waitFor(() => expect(within(form).getByRole('option', { name: 'Hydraulics' })).toBeInTheDocument());
    fireEvent.change(within(form).getByLabelText('Chapter (optional)'), { target: { value: 'm1' } });
    fireEvent.change(within(form).getByLabelText('Question'), { target: { value: 'Which pump powers the yellow system?' } });
    ['Engine 2 pump', 'Engine 1 pump', 'RAT', 'APU'].forEach((text, i) =>
      fireEvent.change(within(form).getByLabelText(`Option ${'ABCD'[i]}`), { target: { value: text } })
    );
    fireEvent.click(within(form).getByRole('button', { name: 'Remove option D' }));
    fireEvent.click(within(form).getByLabelText('Option A is correct'));
    fireEvent.change(within(form).getByLabelText('Explanation (shown after the exam)'), { target: { value: 'EDP on engine 2.' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add question' }));

    await waitFor(() =>
      expect(admin.createQuestion).toHaveBeenCalledWith({
        subject_id: 'tech',
        book_id: 'a320',
        module_id: 'm1',
        question_text: 'Which pump powers the yellow system?',
        explanation: 'EDP on engine 2.',
        difficulty: 'medium',
        is_free: false,
        is_active: true,
        options: [
          { option_text: 'Engine 2 pump', is_correct: true },
          { option_text: 'Engine 1 pump', is_correct: false },
          { option_text: 'RAT', is_correct: false },
        ],
      })
    );
  });

  it('requires a book for Technical Subject questions', async () => {
    render(<MockExamManager />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add question' }));
    const form = screen.getByRole('form', { name: 'Add question' });
    expect(within(form).getByText(/every question needs a book/)).toBeInTheDocument();
    expect(within(form).getByLabelText('Book')).toHaveValue('');
    fireEvent.change(within(form).getByLabelText('Question'), { target: { value: 'Q?' } });
    ['Yes', 'No'].forEach((text, i) => fireEvent.change(within(form).getByLabelText(`Option ${'AB'[i]}`), { target: { value: text } }));
    fireEvent.click(within(form).getByRole('button', { name: 'Remove option D' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Remove option C' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Add question' }));
    expect(await within(form).findByText('Choose a book: Technical Subject exams are taken one book at a time.')).toBeInTheDocument();
    expect(admin.createQuestion).not.toHaveBeenCalled();
  });

  it('saves a whole-subject question without a book for other subjects', async () => {
    admin.configurations.mockResolvedValue([{ ...technical, subject_id: 'nav', subject_name: 'Air Navigation', subject_code: 'NAV', per_book: false }]);
    admin.createQuestion.mockResolvedValue({});
    render(<MockExamManager />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add question' }));
    const form = screen.getByRole('form', { name: 'Add question' });
    expect(within(form).getByLabelText('Chapter (optional)')).toBeDisabled();
    fireEvent.change(within(form).getByLabelText('Question'), { target: { value: 'Q?' } });
    ['Yes', 'No'].forEach((text, i) => fireEvent.change(within(form).getByLabelText(`Option ${'AB'[i]}`), { target: { value: text } }));
    fireEvent.click(within(form).getByRole('button', { name: 'Remove option D' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Remove option C' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Add question' }));
    await waitFor(() =>
      expect(admin.createQuestion).toHaveBeenCalledWith(expect.objectContaining({ subject_id: 'nav', book_id: null, module_id: null, question_text: 'Q?' }))
    );
  });

  it('refuses to save a question with empty options', async () => {
    render(<MockExamManager />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add question' }));
    const form = screen.getByRole('form', { name: 'Add question' });
    fireEvent.change(within(form).getByLabelText('Book'), { target: { value: 'a320' } });
    fireEvent.change(within(form).getByLabelText('Question'), { target: { value: 'Q?' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add question' }));
    expect(await within(form).findByText('Fill in every option, or remove the empty ones.')).toBeInTheDocument();
    expect(admin.createQuestion).not.toHaveBeenCalled();
  });
});
