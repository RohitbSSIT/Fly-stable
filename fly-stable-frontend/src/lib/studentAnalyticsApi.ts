import { request } from './api';

interface AnswerTotals {
  mcqs_attempted: number;
  correct_answers: number;
  incorrect_answers: number;
}

export interface SubjectAccuracy extends AnswerTotals {
  subject_id: string;
  subject_name: string;
  accuracy: number | null;
}

export interface StudentAnswerPerformance extends AnswerTotals {
  overall_accuracy: number | null;
  subjects: SubjectAccuracy[];
  weak_subjects: SubjectAccuracy[];
  history: (AnswerTotals & { date: string; accuracy: number | null })[];
}

export interface SyllabusProgress {
  subject: { id: string; name: string; code: string };
  completed_chapters: number;
  total_chapters: number;
  remaining_chapters: number;
  progress_percentage: number;
}

export const studentAnalyticsApi = {
  performance: () => request<StudentAnswerPerformance>('/api/students/dashboard/performance', { scope: 'student' }),
  syllabus: () => request<SyllabusProgress[]>('/api/students/dashboard/syllabus-progress', { scope: 'student' }),
};
