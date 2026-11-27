import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import type { PsychometricAttempt } from '@/lib/api';
import Psychometric from './Psychometric';

const api = vi.hoisted(() => ({
  assessmentTypes: vi.fn(),
  assessments: vi.fn(),
  assessment: vi.fn(),
  start: vi.fn(),
  history: vi.fn(),
  attempt: vi.fn(),
  saveAnswers: vi.fn(),
  submit: vi.fn(),
  result: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  psychometricApi: {
    assessmentTypes: api.assessmentTypes,
    assessments: api.assessments,
    assessment: api.assessment,
    start: api.start,
    attempt: api.attempt,
    saveAnswers: api.saveAnswers,
    submit: api.submit,
    result: api.result,
    history: api.history,
  },
}));

const renderAssessment = (path: string) => render(
  <MemoryRouter initialEntries={[`/dashboard/psychometric${path}`]}>
    <Routes><Route path="/dashboard/psychometric/*" element={<Psychometric />} /></Routes>
  </MemoryRouter>,
);

const now = () => new Date().toISOString();
afterEach(() => vi.restoreAllMocks());
const catalog = [
  { id: 'physics-paper', assessment_type: 'physics', title: 'Forces and motion' },
  { id: 'math-paper', assessment_type: 'mathematics', title: 'Functions and equations' },
  { id: 'personality-paper', assessment_type: 'personality', title: 'Personal work style', provider_key: 'profile-provider' },
  { id: 'combined-paper', assessment_type: 'physics_math', title: 'Pilot aptitude' },
].map((item) => ({ ...item, description: `${item.title} syllabus`, question_count: 2, duration_minutes: 30, is_available: true }));

describe('Assessment types', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.assessmentTypes.mockResolvedValue(['physics', 'mathematics', 'personality']);
    api.assessments.mockImplementation(async (type) => catalog.filter((assessment) => assessment.assessment_type === type));
    api.assessment.mockImplementation(async (id) => catalog.find((assessment) => assessment.id === id));
    api.saveAnswers.mockResolvedValue([]);
  });

  it('shows exactly three cards, ignores combined papers, and allows a published locally scored personality assessment', async () => {
    api.assessments.mockResolvedValue([{ ...catalog[2], provider_key: null }, catalog[3]]);
    renderAssessment('');
    await screen.findByRole('heading', { name: 'Physics Assessment' });
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Physics Assessment', 'Mathematics Assessment', 'Personality Assessment']);
    for (const card of cards.slice(0, 2)) expect(within(card).getByRole('button', { name: 'Start assessment' })).toBeDisabled();
    expect(within(cards[2]).getByRole('link', { name: 'Start assessment' })).toHaveAttribute('href', '/dashboard/psychometric/instructions/personality-paper');
    expect(screen.queryByText('Pilot aptitude')).not.toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
  });

  it.each([
    ['physics', 'Physics Assessment', 'physics-paper', 'What causes acceleration?'],
    ['mathematics', 'Mathematics Assessment', 'math-paper', 'What is the slope?'],
  ] as const)('starts, answers, navigates and submits a %s paper using its own IDs', async (type, label, assessmentId, question) => {
    const attemptId = `${type}-attempt`;
    const resultId = `${type}-result`;
    const assessmentTitle = catalog.find((item) => item.id === assessmentId)!.title;
    const questions = [question, `Second ${type} question`].map((question_text, index) => ({
      question_id: `${type}-q${index}`, question_text, response_type: 'single_choice',
      options: [{ id: 'A', label: 'A', option_text: 'First response' }, { id: 'B', label: 'B', option_text: 'Second response' }],
      selected_option_id: null,
    }));
    api.start.mockResolvedValue({ id: attemptId });
    api.attempt.mockResolvedValue({ id: attemptId, assessment_id: assessmentId, assessment_title: assessmentTitle, assessment_type: type, status: 'in_progress', expires_at: new Date(Date.now() + 30 * 60_000).toISOString(), questions });
    api.submit.mockResolvedValue({ result_id: resultId });
    api.result.mockResolvedValue({ id: resultId, assessment_title: assessmentTitle, assessment_type: type, status: 'completed', completed_at: now(), percentage: 50, score: 1, max_score: 2, summary: 'One correct answer', category_scores: [], recommendations: [] });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderAssessment('');
    const card = (await screen.findByRole('heading', { name: label })).closest('article')!;
    fireEvent.click(within(card).getByRole('link', { name: 'Start assessment' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start assessment' }));
    expect(await screen.findByText(question)).toBeInTheDocument();
    expect(api.start).toHaveBeenCalledWith(assessmentId);
    expect(api.attempt).toHaveBeenCalledWith(attemptId);
    expect(await screen.findByText(/^(30:00|29:\d\d)$/)).toBeInTheDocument();
    expect(screen.getByText('2 unanswered')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /first response/i }));
    expect(await screen.findByText('1 unanswered')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^next$/i }));
    expect(screen.getByText(`Second ${type} question`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^previous$/i }));
    expect(screen.getByRole('radio', { name: /first response/i })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /submit assessment/i }));
    expect(api.submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /submit assessment/i }));
    expect(await screen.findByText('50%')).toBeInTheDocument();
    expect(api.submit).toHaveBeenCalledWith(attemptId, [{ question_id: `${type}-q0`, selected_option_id: 'A', response_value: null }]);
    expect(api.result).toHaveBeenCalledWith(resultId);
    confirm.mockRestore();
  });

  it('filters history by exact type and keeps previous personality reports accessible', async () => {
    api.history.mockResolvedValue(catalog.map((item) => ({ attempt_id: item.id, assessment_title: item.title, assessment_type: item.assessment_type, status: 'submitted', started_at: now(), percentage: null, result_id: `${item.id}-result` })));
    renderAssessment('/history?type=personality');
    expect(await screen.findByText('Personal work style')).toBeInTheDocument();
    expect(api.history).toHaveBeenCalledWith(26, 'personality', 0);
    expect(screen.queryByText('Forces and motion')).toBeNull();
    expect(screen.getByRole('link', { name: 'View result' })).toHaveAttribute('href', '/dashboard/psychometric/result/personality-paper-result');
    fireEvent.change(screen.getByLabelText('Assessment type'), { target: { value: 'mathematics' } });
    expect(await screen.findByText('Functions and equations')).toBeInTheDocument();
    expect(screen.queryByText('Personal work style')).toBeNull();
    const filter = screen.getByLabelText('Assessment type');
    expect(within(filter).queryByRole('option', { name: /combined/i })).toBeNull();
    fireEvent.change(filter, { target: { value: '' } });
    expect(await screen.findByText('Forces and motion')).toBeInTheDocument();
    expect(screen.queryByText('Pilot aptitude')).toBeNull();
  });

  it('starts a Personality attempt and displays its backend dimension and overall scores', async () => {
    const assessment = { ...catalog[2], provider_key: null };
    api.assessments.mockResolvedValue([assessment]);
    api.assessment.mockResolvedValue(assessment);
    api.start.mockResolvedValue({ id: 'personal-attempt' });
    api.attempt.mockResolvedValue({
      id: 'personal-attempt', assessment_id: assessment.id, assessment_title: assessment.title,
      assessment_type: 'personality', status: 'in_progress', expires_at: new Date(Date.now() + 60_000).toISOString(),
      questions: [{ question_id: 'personality-q1', question_text: 'How do you plan a change?', response_type: 'personality', options: [{ id: 'A', label: 'A', option_text: 'Plan first' }], selected_option_id: null }],
    });
    api.submit.mockResolvedValue({ result_id: 'personality-result' });
    api.result.mockResolvedValue({ id: 'personality-result', status: 'completed', assessment_title: assessment.title, assessment_type: 'personality', completed_at: now(), score: null, max_score: null, percentage: null, summary: null, category_scores: [], recommendations: [], personality_results: { dimension_scores: { Adaptability: '4.50' } }, overall_result: { weighted_score: '9.00' } });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAssessment(`/instructions/${assessment.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Start assessment' }));
    fireEvent.click(await screen.findByRole('radio', { name: /plan first/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit assessment' }));
    expect(await screen.findByText('Adaptability')).toBeInTheDocument();
    expect(screen.getByText('4.50')).toBeInTheDocument();
    expect(screen.getByText('9.00')).toBeInTheDocument();
    expect(screen.queryByText('Correct answers')).not.toBeInTheDocument();
    expect(api.submit).toHaveBeenCalledWith('personal-attempt', [{ question_id: 'personality-q1', selected_option_id: 'A', response_value: null }]);
    confirm.mockRestore();
  });
});

describe('Psychometric personality attempt', () => {
  let attempt: PsychometricAttempt;

  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    attempt = {
      id: 'attempt-1',
      assessment_id: 'assessment-1',
      assessment_title: 'Personality profile',
      assessment_type: 'personality',
      status: 'in_progress',
      duration_minutes: 30,
      started_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      answered_questions: 0,
      questions: [
        {
          question_id: 'question-1',
          question_order: 1,
          question_text: 'How do you approach a new challenge?',
          response_type: 'personality',
          options: [
            { id: 'option-1', label: 'A', option_text: 'I begin exploring right away.' },
            { id: 'option-2', label: 'B', option_text: 'I plan before I begin.' },
          ],
          selected_option_id: null,
          response_value: null,
        },
      ],
    };
    api.attempt.mockResolvedValue(attempt);
    api.saveAnswers.mockResolvedValue([]);
    api.submit.mockResolvedValue({ result_id: 'result-1' });
    api.result.mockResolvedValue({
      id: 'result-1',
      attempt_id: 'attempt-1',
      status: 'pending',
      assessment_title: 'Personality profile',
      assessment_type: 'personality',
      completed_at: new Date().toISOString(),
      score: null,
      max_score: null,
      percentage: null,
      summary: null,
      category_scores: [],
      recommendations: [],
    });
  });

  it('renders personality MCQs and saves a changed or cleared selection', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/psychometric/attempt/attempt-1']}>
        <Routes>
          <Route path="/dashboard/psychometric/*" element={<Psychometric />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Choose one answer')).toBeInTheDocument();
    expect(screen.getByText('Question 1 of 1')).toBeInTheDocument();
    const option = await screen.findByRole('radio', { name: /I plan before I begin/ });
    fireEvent.click(option);

    expect(option).toBeChecked();
    await waitFor(() =>
      expect(api.saveAnswers).toHaveBeenCalledWith('attempt-1', [
        { question_id: 'question-1', selected_option_id: 'option-2', response_value: null },
      ])
    );

    const otherOption = screen.getByRole('radio', { name: /I begin exploring right away/ });
    fireEvent.click(otherOption);
    expect(otherOption).toBeChecked();
    expect(option).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Clear answer' }));
    expect(otherOption).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Go to question 1, unanswered' })).toBeInTheDocument();
    await waitFor(() => {
      expect(api.saveAnswers).toHaveBeenNthCalledWith(2, 'attempt-1', [
        { question_id: 'question-1', selected_option_id: 'option-1', response_value: null },
      ]);
      expect(api.saveAnswers).toHaveBeenNthCalledWith(3, 'attempt-1', [
        { question_id: 'question-1', selected_option_id: null, response_value: null },
      ]);
    });
  });

  it('navigates to and displays the result after submitting an assessment', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.saveAnswers.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Could not clear answer'));
    await act(async () => {
      render(
        <MemoryRouter initialEntries={['/dashboard/psychometric/attempt/attempt-1']}>
          <Routes>
            <Route path="/dashboard/psychometric/*" element={<Psychometric />} />
          </Routes>
        </MemoryRouter>
      );
    });

    fireEvent.click(await screen.findByRole('radio', { name: /I plan before I begin/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear answer' }));
    expect(await screen.findByText('Could not clear answer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /submit assessment/i }));

    await waitFor(() => expect(api.submit).toHaveBeenCalledWith('attempt-1', [
      { question_id: 'question-1', selected_option_id: null, response_value: null },
    ]));
    await waitFor(() => expect(api.result).toHaveBeenCalledWith('result-1'));
    expect(await screen.findByRole('heading', { name: 'Personality profile' })).toBeInTheDocument();
    expect(await screen.findByText('Assessment submitted')).toBeInTheDocument();
    expect(await screen.findByText('Result pending')).toBeInTheDocument();
    confirm.mockRestore();
  });

  it('submits the saved paper when time expires', async () => {
    api.attempt.mockResolvedValue({
      ...attempt,
      expires_at: new Date(Date.now() - 1000).toISOString(),
      questions: [{ ...attempt.questions[0], selected_option_id: 'option-2' }],
    });
    render(
      <MemoryRouter initialEntries={['/dashboard/psychometric/attempt/attempt-1']}>
        <Routes>
          <Route path="/dashboard/psychometric/*" element={<Psychometric />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(api.submit).toHaveBeenCalledWith('attempt-1', []));
    expect(await screen.findByText('Assessment submitted')).toBeInTheDocument();
  });
});
