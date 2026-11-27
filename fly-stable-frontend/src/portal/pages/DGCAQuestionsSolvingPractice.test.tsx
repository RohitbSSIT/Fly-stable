import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import DGCAQuestionsSolvingPractice from './DGCAQuestionsSolvingPractice';
import type { CurriculumSubject, PracticeFeedback, PracticeQuestion } from '@/lib/api';

const study = vi.hoisted(() => ({ curriculum: vi.fn() }));
const practice = vi.hoisted(() => ({ questions: vi.fn(), bookQuestions: vi.fn(), answer: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  studyApi: study,
  practiceApi: practice,
}));
vi.mock('../components/calculator/cx3/CX3Widget', () => ({ CX3Widget: () => null }));
vi.mock('../lib/audio', () => ({ playHapticFeedback: () => undefined }));

const curriculum: CurriculumSubject[] = [
  {
    id: 'met',
    name: 'Meteorology',
    code: 'MET',
    description: null,
    books: [
      {
        id: 'b1',
        name: 'Book 1',
        description: null,
        is_free: false,
        parts: [{ id: 'p1', title: 'Part A' }],
        modules: [{ id: 'clouds', title: 'Clouds', description: null, is_free: true, part_id: 'p1' }],
      },
    ],
  },
];

const question: PracticeQuestion = {
  id: 'q1',
  question_text: 'Which cloud brings thunderstorms?',
  difficulty: 'medium',
  is_free: true,
  options: [
    { id: 'o-a', option_key: 'A', option_text: 'Cirrus' },
    { id: 'o-b', option_key: 'B', option_text: 'Cumulonimbus' },
  ],
};

const openQuestion = async () => {
  render(
    <MemoryRouter>
      <DGCAQuestionsSolvingPractice />
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole('button', { name: /Meteorology/ }));
  fireEvent.click(screen.getByRole('button', { name: /Book 1/ }));
  expect(screen.getByText('Part A')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Clouds/ }));
  await screen.findByText(question.question_text);
};

describe('MCQ practice', () => {
  beforeEach(() => {
    study.curriculum.mockReset().mockResolvedValue(curriculum);
    practice.questions.mockReset().mockResolvedValue([question]);
    practice.bookQuestions.mockReset().mockResolvedValue([]);
    practice.answer.mockReset();
  });

  it('opens the selected subject from an analytics diagnostic link and lets the student return to all subjects', async () => {
    render(<MemoryRouter initialEntries={['/practice?subject=met']}><DGCAQuestionsSolvingPractice /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Meteorology' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Book 1/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Subjects' }));
    expect(screen.getByRole('heading', { name: 'Select Practice Domain' })).toBeInTheDocument();
  });

  it('practises the questions placed directly in a book, with or without chapters', async () => {
    study.curriculum.mockResolvedValue([{
      ...curriculum[0],
      books: [
        { ...curriculum[0].books[0], direct_practice_questions: 1 },
        { id: 'b2', name: 'Book 2', description: null, is_free: false, parts: [], modules: [], direct_practice_questions: 1 },
        { id: 'b3', name: 'Book 3', description: null, is_free: false, parts: [], modules: [] },
      ],
    }]);
    practice.bookQuestions.mockResolvedValue([question]);
    render(<MemoryRouter><DGCAQuestionsSolvingPractice /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Meteorology/ }));
    expect(screen.getByRole('button', { name: /Book 2/ })).toHaveTextContent('Book questions · 0 Chapters');
    fireEvent.click(screen.getByRole('button', { name: /Book 1/ }));
    expect(screen.getByRole('button', { name: /Clouds/ })).toBeInTheDocument(); // chapters still listed
    fireEvent.click(screen.getByRole('button', { name: /Book questions/ }));
    expect(await screen.findByText(question.question_text)).toBeInTheDocument();
    expect(practice.bookQuestions).toHaveBeenCalledWith('b1', 100);
    expect(practice.questions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Back to Book/ }));
    fireEvent.click(screen.getByRole('button', { name: /Back to Books/ }));
    fireEvent.click(screen.getByRole('button', { name: /Book 3/ }));
    expect(screen.getByText('Chapters and questions for this book have not been published yet.')).toBeInTheDocument();
  });

  it('is free for every student: no Free/Paid labels, and a paid module opens its questions', async () => {
    study.curriculum.mockResolvedValue([
      { ...curriculum[0], books: [{ ...curriculum[0].books[0], modules: [{ ...curriculum[0].books[0].modules[0], is_free: false }] }] },
    ]);
    await openQuestion();
    expect(screen.queryByText(/Premium Content|Paid practice|Free practice/)).not.toBeInTheDocument();
    expect(practice.questions).toHaveBeenCalledWith('clouds', expect.any(Number));
  });

  it('shows "No Questions Yet" (never a lock) when a paid module has no questions', async () => {
    study.curriculum.mockResolvedValue([
      { ...curriculum[0], books: [{ ...curriculum[0].books[0], modules: [{ ...curriculum[0].books[0].modules[0], is_free: false }] }] },
    ]);
    practice.questions.mockResolvedValue([]);
    render(
      <MemoryRouter>
        <DGCAQuestionsSolvingPractice />
      </MemoryRouter>
    );
    fireEvent.click(await screen.findByRole('button', { name: /Meteorology/ }));
    fireEvent.click(screen.getByRole('button', { name: /Book 1/ }));
    expect(screen.queryByText(/Paid practice|Free practice/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Clouds/ }));
    expect(await screen.findByText('No Questions Yet')).toBeInTheDocument();
    expect(screen.queryByText('Premium Content')).not.toBeInTheDocument();
  });

  it('checks an answer only after Confirm, once, and then shows the correct option and explanation', async () => {
    let resolve: (value: PracticeFeedback) => void = () => undefined;
    practice.answer.mockReturnValue(new Promise<PracticeFeedback>((r) => (resolve = r)));
    await openQuestion();

    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /Cumulonimbus/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Cirrus/ }));
    // Choosing reveals nothing and sends nothing.
    expect(practice.answer).not.toHaveBeenCalled();
    expect(screen.queryByText(/Correct answer/)).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(practice.answer).toHaveBeenCalledTimes(1);
    expect(practice.answer).toHaveBeenCalledWith('q1', 'o-a');
    resolve({ question_id: 'q1', selected_option_id: 'o-a', is_correct: false, correct_option_id: 'o-b', explanation: 'CB clouds bring storms.' });

    expect(await screen.findByRole('status')).toHaveTextContent('Incorrect.');
    expect(screen.getByText('Correct answer: Option B · Cumulonimbus')).toBeInTheDocument();
    expect(screen.getByText('CB clouds bring storms.')).toBeInTheDocument();
    // The answer is locked after Confirm.
    expect(screen.getByRole('radio', { name: /Cumulonimbus/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
  });

  it('keeps working where window.scrollTo returns a Promise (current Chromium)', async () => {
    const scrollTo = window.scrollTo;
    window.scrollTo = vi.fn(() => Promise.resolve()) as unknown as typeof window.scrollTo;
    try {
      // Opening subject -> book -> chapter re-runs the scroll effects; a returned Promise used to crash the page.
      await openQuestion();
      fireEvent.click(screen.getByRole('button', { name: /Back to Chapters/ }));
      expect(await screen.findByRole('button', { name: /Clouds/ })).toBeInTheDocument();
    } finally {
      window.scrollTo = scrollTo;
    }
  });

  it('shows success and the explanation for a right answer', async () => {
    practice.answer.mockResolvedValue({ question_id: 'q1', selected_option_id: 'o-b', is_correct: true, correct_option_id: 'o-b', explanation: 'Right.' });
    await openQuestion();
    fireEvent.click(screen.getByRole('radio', { name: /Cumulonimbus/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Correct! Well done.'));
    expect(screen.getByText('Right.')).toBeInTheDocument();
    expect(screen.queryByText(/Correct answer:/)).not.toBeInTheDocument();
  });

  it('shows a failed check next to the question and lets the student try again', async () => {
    practice.answer
      .mockRejectedValueOnce(new Error('Cannot reach the Fly Stable server.'))
      .mockResolvedValueOnce({ question_id: 'q1', selected_option_id: 'o-b', is_correct: true, correct_option_id: 'o-b', explanation: 'Right.' });
    await openQuestion();
    fireEvent.click(screen.getByRole('radio', { name: /Cumulonimbus/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the Fly Stable server.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(confirm).toBeEnabled();

    fireEvent.click(confirm);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Correct! Well done.'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(practice.answer).toHaveBeenCalledTimes(2);
  });

  it('copes with a question that has no explanation or correct option on record', async () => {
    practice.answer.mockResolvedValue({ question_id: 'q1', selected_option_id: 'o-a', is_correct: false, correct_option_id: null, explanation: null });
    await openQuestion();
    fireEvent.click(screen.getByRole('radio', { name: /Cirrus/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Incorrect.');
    expect(screen.getByText('Review this topic in the Library.')).toBeInTheDocument();
    expect(screen.queryByText(/Correct answer:/)).not.toBeInTheDocument();
  });

  it('shows no earlier feedback on the next questions, and keeps answered ones when going back', async () => {
    const many: PracticeQuestion[] = Array.from({ length: 21 }, (_, i) => ({
      ...question,
      id: `q${i + 1}`,
      question_text: `Question number ${i + 1}?`,
      options: [
        { id: `q${i + 1}-a`, option_key: 'A', option_text: `Wrong ${i + 1}` },
        { id: `q${i + 1}-b`, option_key: 'B', option_text: `Right ${i + 1}` },
      ],
    }));
    practice.questions.mockResolvedValue(many);
    practice.answer.mockResolvedValue({ question_id: 'q1', selected_option_id: 'q1-a', is_correct: false, correct_option_id: 'q1-b', explanation: 'Explained.' });
    render(
      <MemoryRouter>
        <DGCAQuestionsSolvingPractice />
      </MemoryRouter>
    );
    fireEvent.click(await screen.findByRole('button', { name: /Meteorology/ }));
    fireEvent.click(screen.getByRole('button', { name: /Book 1/ }));
    fireEvent.click(screen.getByRole('button', { name: /Clouds/ }));
    await screen.findByText('Question number 1?');

    fireEvent.click(screen.getByRole('radio', { name: /Wrong 1$/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm' })[0]);
    expect(await screen.findByText('Explained.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question number 21?')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('Explained.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Explained.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Wrong 1$/ })).toBeDisabled();
  });

  it('ignores a check that comes back after "Practise Again"', async () => {
    let resolve: (value: PracticeFeedback) => void = () => undefined;
    practice.answer.mockReturnValue(new Promise<PracticeFeedback>((r) => (resolve = r)));
    await openQuestion();
    fireEvent.click(screen.getByRole('radio', { name: /Cirrus/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    fireEvent.click(await screen.findByRole('button', { name: /Practise Again/ }));
    await screen.findByText(question.question_text);

    resolve({ question_id: 'q1', selected_option_id: 'o-a', is_correct: false, correct_option_id: 'o-b', explanation: 'Late answer.' });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Late answer.')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Cirrus/ })).toBeEnabled();
  });
});
