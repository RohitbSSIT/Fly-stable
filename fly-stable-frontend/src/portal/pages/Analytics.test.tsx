import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Performance } from '@/lib/api';
import { initialTelemetryFilters, summarizeTelemetry, telemetrySubjects } from '../lib/telemetry';
import Analytics from './Analytics';

const api = vi.hoisted(() => ({ performance: vi.fn(), dashboard: vi.fn(), syllabus: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  practiceApi: { performance: api.performance },
}));
vi.mock('@/lib/studentAnalyticsApi', () => ({ studentAnalyticsApi: { performance: api.dashboard, syllabus: api.syllabus } }));

const record: Performance = {
  exams: [
    { attempt_id: 'three', exam_title: 'Unscored mock', subject_name: 'Weather', score: null, percentage: null, is_passed: null, submitted_at: '2026-11-19T00:00:00Z' },
    { attempt_id: 'two', exam_title: 'Weather mock', subject_name: 'Weather', score: 4, percentage: '40', is_passed: false, submitted_at: '2026-11-17T20:30:00Z' },
    { attempt_id: 'one', exam_title: 'Navigation mock', subject_name: 'Navigation', score: 8, percentage: '80', is_passed: true, submitted_at: '2026-11-17T00:00:00Z' },
  ],
  subjects: [
    { subject_id: 'wx', subject_name: 'Weather', practice_answers: 10, practice_correct: 4, modules_completed: 1 },
    { subject_id: 'nav', subject_name: 'Navigation', practice_answers: 20, practice_correct: 16, modules_completed: 2 },
  ],
};

const answerTotals = { overall_accuracy: 65, mcqs_attempted: 20, correct_answers: 13, incorrect_answers: 7 };
const weather = { subject_id: 'wx', subject_name: 'Weather', mcqs_attempted: 10, correct_answers: 4, incorrect_answers: 6, accuracy: 40 };
const navigation = { subject_id: 'nav', subject_name: 'Navigation', mcqs_attempted: 10, correct_answers: 9, incorrect_answers: 1, accuracy: 90 };
const open = () => render(<MemoryRouter><Analytics /></MemoryRouter>);

describe('Telemetry Analytics', () => {
  beforeEach(() => {
    api.performance.mockReset().mockResolvedValue(record);
    api.dashboard.mockReset().mockResolvedValue({
      ...answerTotals, subjects: [weather, navigation], weak_subjects: [weather],
      history: [{ date: '2026-11-18', accuracy: 75 }, { date: '2026-11-17', accuracy: 55 }],
    });
    api.syllabus.mockReset().mockResolvedValue([
      { subject: { id: 'wx', name: 'Weather' }, completed_chapters: 1, total_chapters: 4 },
      { subject: { id: 'nav', name: 'Navigation' }, completed_chapters: 2, total_chapters: 2 },
    ]);
  });

  it('uses scored attempts, genuine coverage data and subject-specific practice links', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Telemetry Analytics' })).toBeInTheDocument();
    expect(await screen.findByText('65%')).toBeInTheDocument();
    expect(screen.getByText('+20 pp vs prior active day')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Score progression.*#1 80%.*#2 40%/i })).toBeInTheDocument();
    expect(screen.getByText('Average 60%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Syllabus Coverage' })).toHaveAttribute('value', '50');
    expect(screen.getByRole('link', { name: 'Launch Diagnostic for Weather' })).toHaveAttribute('href', '/practice?subject=wx');
    expect(screen.queryByText('Unscored mock')).toBeNull();
  });

  it('applies subject and submitted-date filters to the score timeline', async () => {
    api.performance.mockResolvedValue({
      ...record,
      exams: [{ ...record.exams[0], attempt_id: 'four', exam_title: 'Unrated weather exam', score: 9, percentage: '90' }, ...record.exams],
    });
    const original = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
    const modal = Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); } },
    });
    try {
      open();
      await screen.findByRole('heading', { name: 'Score Progression' });
      fireEvent.click(screen.getByRole('button', { name: 'Filter Matrix' }));
      const dialog = screen.getByRole('dialog', { name: 'Filter Matrix' });
      fireEvent.change(within(dialog).getByLabelText('Subject'), { target: { value: 'wx' } });
      fireEvent.change(within(dialog).getByLabelText('From'), { target: { value: '2026-11-18' } });
      fireEvent.change(within(dialog).getByLabelText('Exam type'), { target: { value: 'rated' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Apply filters' }));
      expect(screen.getByRole('img', { name: /Score progression.*#1 40%/i })).toBeInTheDocument();
      expect(dialog).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Filter Matrix' }));
      const practiceDialog = screen.getByRole('dialog', { name: 'Filter Matrix' });
      fireEvent.change(within(practiceDialog).getByLabelText('Assessment type'), { target: { value: 'practice' } });
      fireEvent.click(within(practiceDialog).getByRole('button', { name: 'Apply filters' }));
      expect(screen.queryByRole('img', { name: /Score progression/i })).toBeNull();
      expect(screen.getByRole('link', { name: 'Launch Diagnostic for Weather' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Launch Diagnostic for Navigation' })).toBeNull();
    } finally {
      for (const method of ['showModal', 'close']) {
        if (original[method]) Object.defineProperty(modal, method, original[method]);
        else Reflect.deleteProperty(modal, method);
      }
    }
  });

  it('plots three real skill categories with their highest and lowest recorded results', async () => {
    const regulations = { ...weather, subject_id: 'air-law', subject_name: 'Air Law', accuracy: 62 };
    api.dashboard.mockResolvedValue({ ...answerTotals, subjects: [weather, regulations, navigation], weak_subjects: [weather, regulations], history: [] });
    open();
    const radar = await screen.findByRole('img', { name: /Skill blueprint.*Navigation 90%.*Air Law 62%.*Weather 40%/i });
    const panel = radar.closest('section')!;
    expect(within(panel).getByText('Navigation · 90%')).toBeInTheDocument();
    expect(within(panel).getByText('Weather · 40%')).toBeInTheDocument();
  });

  it('downloads a JSON snapshot containing the student scores and syllabus coverage', async () => {
    let file: Blob | undefined;
    let filename: string | undefined;
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL(blob: Blob) { file = blob; return 'blob:telemetry'; }
      static revokeObjectURL() {}
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      filename = this.download;
    });
    try {
      open();
      const exportButton = screen.getByRole('button', { name: 'Export Telemetry' });
      await waitFor(() => expect(exportButton).toBeEnabled());
      vi.useFakeTimers();
      fireEvent.click(exportButton);
      expect(filename).toBe('fly-stable-telemetry.json');
      expect(file?.type).toBe('application/json');
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
      const payload = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsText(file!);
      });
      expect(JSON.parse(payload)).toMatchObject({
        proficiency: 65, recentAverage: 60, readiness: { coverage: 50 },
        timeline: [{ value: 80 }, { value: 40 }],
      });
    } finally {
      vi.useRealTimers();
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('shows an empty state without inventing scores and retries a failed performance request', async () => {
    api.performance.mockRejectedValueOnce(new ApiError(503, 'Unavailable')).mockResolvedValue({ exams: [], subjects: [] });
    api.dashboard.mockRejectedValueOnce(new ApiError(503, 'Unavailable')).mockResolvedValue({ ...answerTotals, overall_accuracy: null, subjects: [], weak_subjects: [] });
    api.syllabus.mockRejectedValueOnce(new ApiError(503, 'Unavailable')).mockResolvedValue([]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No activity matches these filters.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export Telemetry' })).toBeDisabled();
    await waitFor(() => expect(api.performance).toHaveBeenCalledTimes(2));
  });

  it('still shows available proficiency and coverage when the mock and practice feed fails', async () => {
    api.performance.mockRejectedValue(new ApiError(503, 'Unavailable'));
    open();

    expect(await screen.findByText('65%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Syllabus Coverage' })).toHaveAttribute('value', '50');
    expect(screen.getByText('Mock exam scores are temporarily unavailable.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry missing telemetry' })).toBeEnabled();
  });

  it('keeps same-named practice subjects separate from exams identified by name alone', () => {
    const performance = {
      ...record,
      subjects: [...record.subjects, { ...record.subjects[0], subject_id: 'wx-advanced', practice_correct: 7 }],
    };
    const choices = telemetrySubjects(performance, null, null);
    const select = (subject: string) => summarizeTelemetry(performance, null, null, { ...initialTelemetryFilters, subject }, choices);

    expect(select('wx').practiceErrors.map(({ errors }) => errors)).toEqual([6]);
    expect(select('wx-advanced').practiceErrors.map(({ errors }) => errors)).toEqual([3]);
    expect(select('wx').timeline).toEqual([]);
    expect(select('exam:Weather').timeline.map(({ value }) => value)).toEqual([40]);
  });
});
