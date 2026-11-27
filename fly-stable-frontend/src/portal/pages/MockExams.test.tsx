import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import MockExams from './MockExams';
import type { MockExamAttempt, MockExamQuestion, MockExamReviewItem, MockExamSubject } from '@/lib/api';

const api = vi.hoisted(() => ({
  subjects: vi.fn(),
  history: vi.fn(),
  active: vi.fn(),
  start: vi.fn(),
  attempt: vi.fn(),
  questions: vi.fn(),
  saveAnswer: vi.fn(),
  submit: vi.fn(),
  result: vi.fn(),
  review: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), mockExamApi: api }));
vi.mock('../components/calculator/cx3/CX3Widget', () => ({ CX3Widget: () => null }));
vi.mock('../lib/audio', () => ({ playHapticFeedback: () => undefined }));

const navigation: MockExamSubject = {
  subject_id: 'nav',
  subject_name: 'Air Navigation',
  subject_code: 'NAV',
  per_book: false,
  total_questions: 100,
  duration_minutes: 180,
  available_questions: 120,
  can_start: true,
  books: [],
};
const technical: MockExamSubject = {
  ...navigation,
  subject_id: 'tech',
  subject_name: 'Technical Subject',
  subject_code: 'TECH',
  per_book: true,
  total_questions: 50,
  duration_minutes: 75,
  available_questions: 80,
  books: [
    { book_id: 'a320', book_name: 'A320', available_questions: 60, can_start: true },
    { book_id: 'atr', book_name: 'ATR 72', available_questions: 20, can_start: false },
  ],
};

const attempt = (changes: Partial<MockExamAttempt> = {}): MockExamAttempt => {
  const now = Date.now();
  return {
    id: 'att1',
    subject_id: 'nav',
    subject_name: 'Air Navigation',
    book_id: null,
    book_name: null,
    total_questions: 2,
    duration_minutes: 180,
    status: 'in_progress',
    started_at: new Date(now).toISOString(),
    expires_at: new Date(now + 90 * 60_000).toISOString(),
    submitted_at: null,
    server_time: new Date(now).toISOString(),
    answered_questions: 0,
    correct_answers: null,
    incorrect_answers: null,
    unanswered_questions: null,
    percentage: null,
    time_taken_seconds: null,
    ...changes,
  };
};

const question = (id: string, text: string): MockExamQuestion => ({
  question_id: id,
  question_order: id === 'q1' ? 1 : 2,
  question_text: text,
  options: ['A', 'B', 'C', 'D'].map((label) => ({ id: `${id}-${label}`, label, option_text: `${text} ${label}` })),
  selected_option_id: null,
});

const renderPage = (path = '/exams') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <MockExams />
    </MemoryRouter>
  );

describe('MockExams', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.subjects.mockResolvedValue([navigation, technical]);
    api.history.mockResolvedValue([]);
    api.active.mockResolvedValue(null);
  });

  it('asks for a book for Technical Subject and only starts books with enough questions', async () => {
    api.start.mockResolvedValue(attempt({ subject_id: 'tech', book_id: 'a320', book_name: 'A320' }));
    api.questions.mockResolvedValue([question('q1', 'Hydraulics')]);
    renderPage();

    // Mock exams are free for everyone: no Free / Pro badge and no pass mark.
    await screen.findByRole('button', { name: 'Technical Subject mock exam' });
    expect(screen.queryByText(/^(Free|Pro)$/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Technical Subject mock exam' }));
    expect(screen.queryByText('Pass mark')).not.toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Choose a book to start' });
    expect(start).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: /ATR 72/ }));
    expect(screen.getByText(/needs 50 questions and 20 are available/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start exam' })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: /A320/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start exam' }));
    await waitFor(() => expect(api.start).toHaveBeenCalledWith('tech', 'a320'));
    expect(await screen.findByText('Hydraulics')).toBeInTheDocument();
  });

  it('resumes a running exam, saves, changes and clears answers, and submits after confirming', async () => {
    api.active.mockResolvedValue(attempt());
    api.questions.mockResolvedValue([question('q1', 'Rhumb line?'), { ...question('q2', 'Great circle?'), selected_option_id: 'q2-C' }]);
    api.saveAnswer.mockResolvedValue([]);
    api.submit.mockResolvedValue(attempt({ status: 'submitted' }));
    api.result.mockResolvedValue(attempt({ status: 'submitted', correct_answers: 1, incorrect_answers: 0, unanswered_questions: 1, percentage: '50.00', time_taken_seconds: 75 }));
    api.review.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('Rhumb line?')).toBeInTheDocument();
    // The countdown follows the server's deadline (about 90 minutes left).
    expect(screen.getByRole('timer')).toHaveTextContent(/1:(29|30):\d\d/);
    expect(await screen.findByText('1 of 2 answered')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Rhumb line\? B/ }));
    expect(api.saveAnswer).toHaveBeenLastCalledWith('att1', 'q1', 'q1-B');
    fireEvent.click(screen.getByRole('radio', { name: /Rhumb line\? D/ }));
    expect(api.saveAnswer).toHaveBeenLastCalledWith('att1', 'q1', 'q1-D');
    fireEvent.click(screen.getByRole('button', { name: 'Clear answer' }));
    expect(api.saveAnswer).toHaveBeenLastCalledWith('att1', 'q1', null);

    // Navigation by number keeps the saved answer of question 2.
    fireEvent.click(screen.getByRole('button', { name: 'Question 2, answered' }));
    expect(screen.getByRole('radio', { name: /Great circle\? C/ })).toBeChecked();

    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Paper' })[0]);
    expect(screen.getByText(/answered 1 of 2 questions \(1 not answered\)/)).toBeInTheDocument();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('shows the result out of all questions and a question-wise review', async () => {
    api.result.mockResolvedValue(
      attempt({
        status: 'expired',
        subject_name: 'Technical Subject',
        book_name: 'A320',
        total_questions: 3,
        correct_answers: 1,
        incorrect_answers: 1,
        unanswered_questions: 1,
        percentage: '33.33',
        time_taken_seconds: 4500,
        submitted_at: new Date().toISOString(),
      })
    );
    const review: MockExamReviewItem[] = [
      { ...question('q1', 'Q one'), selected_option_id: 'q1-A', correct_option_id: 'q1-A', status: 'correct', explanation: 'Because one.' },
      { ...question('q2', 'Q two'), selected_option_id: 'q2-B', correct_option_id: 'q2-A', status: 'incorrect', explanation: 'Because two.' },
      { ...question('q3', 'Q three'), selected_option_id: null, correct_option_id: 'q3-C', status: 'not_attempted', explanation: null },
    ];
    api.review.mockResolvedValue(review);
    renderPage('/exams?attempt=att1');

    expect(await screen.findByText('33.33%')).toBeInTheDocument();
    expect(screen.getByText('Book: A320')).toBeInTheDocument();
    expect(screen.getByText('Auto-submitted · time ran out')).toBeInTheDocument();
    expect(screen.getByText('Score 1 / 3')).toBeInTheDocument();
    // There is no pass mark: no passed / not passed verdict anywhere.
    expect(screen.queryByText(/pass mark|not passed|passed/i)).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Correct answers' })).toHaveAttribute('aria-valuenow', '33.33');
    expect(screen.getByText(/Time taken: 1h 15m 0s/)).toBeInTheDocument();

    const items = screen.getAllByRole('listitem').filter((li) => li.textContent?.includes('Question '));
    expect(items).toHaveLength(3);
    expect(within(items[1]).getByText('Incorrect')).toBeInTheDocument();
    expect(within(items[1]).getByText(/Your answer: Option B · Correct answer: Option A/)).toBeInTheDocument();
    expect(within(items[1]).getByText('Because two.')).toBeInTheDocument();
    expect(within(items[2]).getByText(/Your answer: Not attempted · Correct answer: Option C/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Incorrect (1)' }));
    expect(screen.queryByText('Q one')).not.toBeInTheDocument();
    expect(screen.getByText('Q two')).toBeInTheDocument();
  });
});
