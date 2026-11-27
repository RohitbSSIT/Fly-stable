import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import PsychometricManager from './PsychometricManager';
import type { AdminPsychometricAssessment } from '@/lib/api';

const adminApi = vi.hoisted(() => ({
  assessments: vi.fn(),
  createAssessment: vi.fn(),
  deleteAssessment: vi.fn(),
  updateAssessment: vi.fn(),
  createQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  setScoringRules: vi.fn(),
  questions: vi.fn(),
  deleteQuestion: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  psychometricAdminApi: adminApi,
}));

const draft: AdminPsychometricAssessment = {
  id: 'assessment-1',
  title: 'Pilot Aptitude',
  assessment_type: 'physics',
  description: 'Aptitude assessment for aspiring pilots.',
  instructions: 'Read carefully.',
  duration_minutes: 45,
  question_count: 1,
  is_published: false,
};

const savedQuestion = {
  id: 'question-1',
  question_order: 1,
  question_text: 'What is lift?',
  category: 'Physics',
  response_type: 'single_choice' as const,
  points: 1,
  options: [
    { id: 'q-a', label: 'original-key', option_text: 'Aerodynamic force', is_correct: true },
    { id: 'q-b', label: 'B', option_text: 'Drag', is_correct: false },
  ],
};

const openPhysics = () => {
  render(<PsychometricManager />);
  fireEvent.click(screen.getByRole('button', { name: 'Physics Assessment' }));
};

describe('PsychometricManager', () => {
  beforeEach(() => {
    Object.values(adminApi).forEach((fn) => fn.mockReset());
    adminApi.assessments.mockResolvedValue([draft]);
    adminApi.createAssessment.mockResolvedValue(draft);
    adminApi.updateAssessment.mockResolvedValue({ ...draft, is_published: true });
    adminApi.createQuestion.mockResolvedValue({
      id: 'question-1',
      question_order: 1,
      question_text: 'What is lift?',
      category: 'Physics',
      response_type: 'single_choice',
      points: 1,
      options: [],
    });
    adminApi.questions.mockResolvedValue([savedQuestion]);
  });

  it('creates the first question and publishes the assessment in one action', async () => {
    openPhysics();
    const form = await screen.findByRole('form', { name: 'Create assessment' });

    fireEvent.change(within(form).getByLabelText('Assessment title'), { target: { value: 'Flight Aptitude' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'A new aptitude test.' } });
    fireEvent.change(within(form).getByLabelText('Duration (minutes)'), { target: { value: '40' } });
    fireEvent.change(within(form).getByLabelText('Question or personality statement'), { target: { value: 'What is lift?' } });
    fireEvent.change(within(form).getByLabelText('Option A'), { target: { value: 'Force perpendicular to airflow' } });
    fireEvent.change(within(form).getByLabelText('Option B'), { target: { value: 'Drag' } });
    fireEvent.click(within(form).getByLabelText('Option A is correct'));
    fireEvent.click(within(form).getByRole('button', { name: 'Create & publish' }));

    await waitFor(() =>
      expect(adminApi.createAssessment).toHaveBeenCalledWith({
        title: 'Flight Aptitude',
        assessment_type: 'physics',
        description: 'A new aptitude test.',
        duration_minutes: 40,
        is_published: false,
      })
    );
    await waitFor(() =>
      expect(adminApi.createQuestion).toHaveBeenCalledWith('assessment-1', 'physics', {
        prompt: 'What is lift?',
        category: '',
        marks: 1,
        options: [
          { text: 'Force perpendicular to airflow', is_correct: true },
          { text: 'Drag', is_correct: false },
        ],
      })
    );
    await waitFor(() =>
      expect(adminApi.updateAssessment).toHaveBeenCalledWith('assessment-1', {
        title: 'Flight Aptitude',
        assessment_type: 'physics',
        description: 'A new aptitude test.',
        duration_minutes: 40,
        is_published: true,
      })
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Assessment and first question published for students.');
  });

  it('publishes an existing draft from the assessment library', async () => {
    openPhysics();
    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    expect(item).not.toBeNull();
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: /publish/i }));

    await waitFor(() =>
      expect(adminApi.questions).toHaveBeenCalledWith('assessment-1', 'physics')
    );
    await waitFor(() =>
      expect(adminApi.updateAssessment).toHaveBeenCalledWith('assessment-1', {
        title: draft.title,
        assessment_type: draft.assessment_type,
        description: draft.description,
        duration_minutes: draft.duration_minutes,
        is_published: true,
      })
    );
  });

  it('unpublishes a published assessment', async () => {
    adminApi.assessments.mockResolvedValue([{ ...draft, is_published: true }]);
    openPhysics();
    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: /unpublish/i }));

    await waitFor(() =>
      expect(adminApi.updateAssessment).toHaveBeenCalledWith('assessment-1', {
        title: draft.title,
        assessment_type: draft.assessment_type,
        description: draft.description,
        duration_minutes: draft.duration_minutes,
        is_published: false,
      })
    );
  });

  it('deletes a draft assessment after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    openPhysics();
    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: 'Delete assessment Pilot Aptitude' }));

    await waitFor(() => expect(adminApi.deleteAssessment).toHaveBeenCalledWith('assessment-1'));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Assessment deleted.');
    confirm.mockRestore();
  });

  it('lets an admin add questions to an existing draft before publishing', async () => {
    adminApi.assessments.mockResolvedValue([{ ...draft, question_count: 0 }]);
    adminApi.questions.mockResolvedValue([]);
    openPhysics();

    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: /questions/i }));

    const form = await screen.findByRole('form', { name: 'Add assessment question' });
    fireEvent.change(within(form).getByLabelText('Question'), { target: { value: 'What is lift?' } });
    fireEvent.change(within(form).getByLabelText('Option A'), { target: { value: 'Aerodynamic force' } });
    fireEvent.change(within(form).getByLabelText('Option B'), { target: { value: 'Drag' } });
    fireEvent.click(within(form).getByLabelText('Option A is correct'));
    fireEvent.click(within(form).getByRole('button', { name: 'Add question' }));

    await waitFor(() =>
      expect(adminApi.createQuestion).toHaveBeenCalledWith('assessment-1', 'physics', {
        prompt: 'What is lift?',
        category: '',
        marks: 1,
        options: [
          { text: 'Aerodynamic force', is_correct: true },
          { text: 'Drag', is_correct: false },
        ],
      })
    );
  });

  it('deletes a draft question after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    openPhysics();

    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: /questions/i }));
    await screen.findByText(/What is lift\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Delete question 1' }));

    await waitFor(() => expect(adminApi.deleteQuestion).toHaveBeenCalledWith('assessment-1', 'question-1'));
    expect(confirm).toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('creates provider-scored personality responses without a correct option', async () => {
    render(<PsychometricManager />);
    const form = await screen.findByRole('form', { name: 'Create assessment' });

    fireEvent.change(within(form).getByLabelText('Assessment title'), { target: { value: 'Personality Profile' } });
    fireEvent.change(within(form).getByLabelText('Scoring provider key'), { target: { value: 'profile-provider' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'Explore your work style.' } });
    fireEvent.change(within(form).getByLabelText('Question or personality statement'), { target: { value: 'How do you respond to a sudden change?' } });
    fireEvent.change(within(form).getByLabelText('Option A'), { target: { value: 'I quickly adapt.' } });
    fireEvent.change(within(form).getByLabelText('Option B'), { target: { value: 'I prefer to review my options.' } });

    expect(within(form).queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Create & publish' }));

    await waitFor(() =>
      expect(adminApi.createAssessment).toHaveBeenCalledWith(
        expect.objectContaining({ assessment_type: 'personality', provider_key: 'profile-provider', is_published: false })
      )
    );
    await waitFor(() =>
      expect(adminApi.createQuestion).toHaveBeenCalledWith('assessment-1', 'personality', {
        prompt: 'How do you respond to a sudden change?',
        category: '',
        options: [
          { text: 'I quickly adapt.', is_correct: false },
          { text: 'I prefer to review my options.', is_correct: false },
        ],
      })
    );
  });

  it('adds responses to an existing provider-scored personality assessment', async () => {
    adminApi.assessments.mockResolvedValue([
      { ...draft, assessment_type: 'personality', provider_key: 'profile-provider', question_count: 0 },
    ]);
    adminApi.questions.mockResolvedValue([]);
    render(<PsychometricManager />);

    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: /questions/i }));
    const form = await screen.findByRole('form', { name: 'Add assessment question' });

    expect(within(form).queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Personality question'), {
      target: { value: 'How do you respond to a new challenge?' },
    });
    fireEvent.change(within(form).getByLabelText('Option A'), { target: { value: 'Plan first' } });
    fireEvent.change(within(form).getByLabelText('Option B'), { target: { value: 'Act quickly' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add question' }));

    await waitFor(() =>
      expect(adminApi.createQuestion).toHaveBeenCalledWith('assessment-1', 'personality', {
        prompt: 'How do you respond to a new challenge?',
        category: '',
        options: [
          { text: 'Plan first', is_correct: false },
          { text: 'Act quickly', is_correct: false },
        ],
      })
    );
  });

  it('keeps the management sections separate and scopes edits and marks to the selected assessment', async () => {
    adminApi.assessments.mockResolvedValue([{ ...draft, assessment_type: 'physics_math' }, { ...draft, id: 'phy-1', title: 'Physics Paper', assessment_type: 'physics' }]);
    render(<PsychometricManager />);
    fireEvent.click(screen.getByRole('button', { name: 'Mathematics Assessment' }));
    expect(await screen.findByRole('form', { name: 'Create assessment' })).toBeInTheDocument();
    expect(screen.queryByText('Physics Paper')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Physics Assessment' }));
    expect(await screen.findByText('Physics Paper')).toBeInTheDocument();
    expect(screen.queryByText('Pilot Aptitude')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Questions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit question 1' }));
    const form = screen.getByRole('form', { name: 'Edit assessment question' });
    fireEvent.change(within(form).getByLabelText('Option A'), { target: { value: 'Force upward' } });
    fireEvent.change(within(form).getByLabelText('Marks'), { target: { value: '3.5' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save question' }));
    await waitFor(() => expect(adminApi.updateQuestion).toHaveBeenCalledWith('phy-1', 'question-1', {
      prompt: 'What is lift?', category: 'Physics', marks: 3.5, options: [
        { key: 'original-key', text: 'Force upward', is_correct: true }, { key: 'B', text: 'Drag', is_correct: false },
      ],
    }));
  });

  it('creates a separate Mathematics draft with its configured question limit', async () => {
    adminApi.createAssessment.mockResolvedValue({ ...draft, id: 'm1', assessment_type: 'mathematics' });
    render(<PsychometricManager />);
    fireEvent.click(screen.getByRole('button', { name: 'Mathematics Assessment' }));
    const form = await screen.findByRole('form', { name: 'Create assessment' });
    fireEvent.change(within(form).getByLabelText('Assessment title'), { target: { value: 'Functions' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'Mathematics paper' } });
    fireEvent.change(within(form).getByLabelText('Total questions'), { target: { value: '5' } });
    fireEvent.change(within(form).getByLabelText('Question or personality statement'), { target: { value: 'What is a function?' } });
    fireEvent.change(within(form).getByLabelText('Option A'), { target: { value: 'An assignment of a unique output' } });
    fireEvent.change(within(form).getByLabelText('Option B'), { target: { value: 'A slope' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(adminApi.createAssessment).toHaveBeenCalledWith(expect.objectContaining({ assessment_type: 'mathematics', total_questions: 5, is_published: false })));
    expect(await screen.findByText('Draft saved. Add the remaining questions before publishing.')).toBeInTheDocument();
    expect(adminApi.createQuestion).toHaveBeenCalledWith('m1', 'mathematics', expect.objectContaining({ marks: 1 }));
    expect(adminApi.updateAssessment).not.toHaveBeenCalled();
  });

  it('persists local Personality scoring for the question and option IDs returned by the API', async () => {
    adminApi.assessments.mockResolvedValue([{ ...draft, assessment_type: 'personality', provider_key: null, scoring_rules: null }]);
    render(<PsychometricManager />);
    fireEvent.click(await screen.findByRole('button', { name: 'Questions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Scoring rules' }));
    const form = screen.getByRole('form', { name: 'Personality scoring rules' });
    fireEvent.change(within(form).getByLabelText('New dimension name'), { target: { value: 'Adaptability' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add dimension' }));
    fireEvent.change(within(form).getByLabelText('Adaptability overall weight'), { target: { value: '2' } });
    fireEvent.change(within(form).getByLabelText('Question 1 option original-key Adaptability points'), { target: { value: '4.5' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save scoring rules' }));
    await waitFor(() => expect(adminApi.setScoringRules).toHaveBeenCalledWith('assessment-1', {
      overall_weights: { Adaptability: '2' },
      option_scores: { 'question-1': { 'original-key': { Adaptability: '4.5' }, B: { Adaptability: 0 } } },
    }));
  });

  it('does not send a publish request when the assessment has no questions', async () => {
    adminApi.assessments.mockResolvedValue([{ ...draft, question_count: 0 }]);
    adminApi.questions.mockResolvedValue([]);
    openPhysics();

    const item = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!item) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(item).getByRole('button', { name: /publish test/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Add at least one MCQ question before publishing this test.');
    expect(adminApi.updateAssessment).not.toHaveBeenCalled();
  });

  it('allows the admin to add an MCQ option and remove an unused option', async () => {
    adminApi.assessments.mockResolvedValue([{ ...draft, question_count: 0 }]);
    adminApi.questions.mockResolvedValue([]);
    openPhysics();

    const row = await screen.findByText('Pilot Aptitude').then((title) => title.closest('li'));
    if (!row) throw new Error('Assessment row was not rendered.');
    fireEvent.click(within(row).getByRole('button', { name: /questions/i }));

    const questionForm = await screen.findByRole('form', { name: 'Add assessment question' });
    expect(within(questionForm).getByLabelText('Option A')).toBeInTheDocument();
    expect(within(questionForm).getByLabelText('Option B')).toBeInTheDocument();
    expect(within(questionForm).queryByLabelText('Option C')).not.toBeInTheDocument();

    fireEvent.click(within(questionForm).getByRole('button', { name: 'Add option' }));
    expect(within(questionForm).getByLabelText('Option C')).toBeInTheDocument();
    fireEvent.click(within(questionForm).getByRole('button', { name: 'Remove option C' }));
    expect(within(questionForm).queryByLabelText('Option C')).not.toBeInTheDocument();
  });
});
