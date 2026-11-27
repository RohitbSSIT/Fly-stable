import type { Performance } from '@/lib/api';
import type { StudentAnswerPerformance, SyllabusProgress } from '@/lib/studentAnalyticsApi';

export const assessments = { all: 'All assessments', practice: 'MCQ practice', exams: 'Mock exams' } as const;
export const examTypes = { all: 'All mock exams', rated: 'With a pass mark', unrated: 'Without a pass mark' } as const;
export const initialTelemetryFilters = { subject: '', from: '', to: '', assessment: 'all', examType: 'all' } satisfies TelemetryFilters;

export interface TelemetryFilters {
  subject: string;
  from: string;
  to: string;
  assessment: keyof typeof assessments;
  examType: keyof typeof examTypes;
}

const dateInIndia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
function submissionDate(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Map(dateInIndia.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

const percent = (part: number, total: number) => total > 0 ? Math.round(100 * part / total) : null;
const round = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

export function telemetrySubjects(performance: Performance | null, dashboard: StudentAnswerPerformance | null, syllabus: SyllabusProgress[] | null) {
  const byId = new Map<string, { name: string; code?: string }>();
  performance?.subjects.forEach((subject) => byId.set(subject.subject_id, { name: subject.subject_name }));
  dashboard?.subjects.forEach((subject) => byId.set(subject.subject_id, { name: subject.subject_name }));
  syllabus?.forEach(({ subject }) => byId.set(subject.id, subject));
  const counts = new Map<string, number>();
  for (const { name } of byId.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  const choices = Array.from(byId, ([id, { name, code }]) => counts.get(name) === 1
    ? { id, label: name, examName: name }
    : { id, label: `${name} (${code ?? id})`, examName: null });
  const examNames = new Set(performance?.exams.map((exam) => exam.subject_name));
  for (const name of examNames) {
    if (counts.get(name) === 1) continue;
    choices.push({ id: `exam:${name}`, label: counts.has(name) ? `${name} (shared exam records)` : name, examName: name });
  }
  return choices.sort((a, b) => a.label.localeCompare(b.label));
}

export function summarizeTelemetry(
  performance: Performance | null,
  dashboard: StudentAnswerPerformance | null,
  syllabus: SyllabusProgress[] | null,
  filters: TelemetryFilters,
  choices: ReturnType<typeof telemetrySubjects>,
) {
  const includeSubject = (id: string) => !filters.subject || id === filters.subject;
  const subject = choices.find(({ id }) => id === filters.subject);
  const labels = new Map(choices.map(({ id, label }) => [id, label]));
  const examsOnly = filters.assessment === 'exams' || Boolean(filters.from || filters.to || filters.examType !== 'all');
  const practiceOnly = filters.assessment === 'practice';
  const exams = practiceOnly ? [] : (performance?.exams ?? []).filter((exam) => {
    if (filters.subject && exam.subject_name !== subject?.examName) return false;
    if (filters.examType === 'rated' && exam.is_passed === null) return false;
    if (filters.examType === 'unrated' && exam.is_passed !== null) return false;
    if (!filters.from && !filters.to) return true;
    const submitted = submissionDate(exam.submitted_at);
    return submitted !== null && (!filters.from || submitted >= filters.from) && (!filters.to || submitted <= filters.to);
  });
  const scored = exams.flatMap((exam) => {
    if (exam.percentage == null || !String(exam.percentage).trim()) return [];
    const score = Number(exam.percentage);
    return Number.isFinite(score) ? [{ ...exam, scorePercentage: score }] : [];
  });
  const recentScores = scored.slice(0, 8).reverse();
  const timeline = recentScores.map((exam, index) => {
    const date = submissionDate(exam.submitted_at);
    return {
      label: `#${scored.length - recentScores.length + index + 1}`,
      value: round(exam.scorePercentage),
      detail: date ? `${exam.exam_title} · ${date}` : exam.exam_title,
    };
  });
  const recentAverage = mean(recentScores.map((exam) => exam.scorePercentage));
  const scoreChange = timeline.length > 1 ? round(timeline[timeline.length - 1].value - timeline[0].value) : null;
  const ratedExams = scored.filter((exam) => exam.is_passed !== null);
  const passedExams = ratedExams.filter((exam) => exam.is_passed).length;
  const practice = examsOnly ? [] : (performance?.subjects ?? []).filter((subject) => includeSubject(subject.subject_id) && subject.practice_answers > 0);
  const answerStats = examsOnly || practiceOnly ? [] : dashboard?.subjects.filter((subject) => includeSubject(subject.subject_id)) ?? [];
  const syllabusSubjects = syllabus?.filter(({ subject }) => includeSubject(subject.id)) ?? [];
  const totalChapters = syllabusSubjects.reduce((sum, subject) => sum + subject.total_chapters, 0);
  const completedChapters = syllabusSubjects.reduce((sum, subject) => sum + subject.completed_chapters, 0);
  const practiceAccuracy = percent(
    practice.reduce((sum, subject) => sum + subject.practice_correct, 0),
    practice.reduce((sum, subject) => sum + subject.practice_answers, 0),
  );
  const combinedAccuracy = filters.subject ? answerStats[0]?.accuracy ?? null : dashboard?.overall_accuracy ?? null;
  const proficiency = examsOnly ? mean(scored.map((exam) => exam.scorePercentage))
    : practiceOnly ? practiceAccuracy : combinedAccuracy ?? practiceAccuracy;
  const proficiencySource = examsOnly ? 'Average mock exam score'
    : practiceOnly || combinedAccuracy === null ? 'Lifetime practice accuracy' : 'Lifetime MCQ accuracy';
  const [latestDay, previousDay] = !filters.subject && !practiceOnly && !examsOnly ? dashboard?.history ?? [] : [];
  const dailyAccuracyChange = latestDay?.accuracy != null && previousDay?.accuracy != null
    ? round(latestDay.accuracy - previousDay.accuracy)
    : null;

  const examScoresBySubject = new Map<string, number[]>();
  scored.forEach((exam) => {
    const values = examScoresBySubject.get(exam.subject_name) ?? [];
    values.push(exam.scorePercentage);
    examScoresBySubject.set(exam.subject_name, values);
  });
  const skills = examsOnly
    ? Array.from(examScoresBySubject, ([label, scores]) => ({ label, value: mean(scores)! }))
    : answerStats.length > 0
      ? answerStats.flatMap((subject) => subject.accuracy === null ? [] : [{ label: labels.get(subject.subject_id) ?? subject.subject_name, value: subject.accuracy }])
      : practice.flatMap((subject) => {
        const accuracy = percent(subject.practice_correct, subject.practice_answers);
        return accuracy === null ? [] : [{ label: labels.get(subject.subject_id) ?? subject.subject_name, value: accuracy }];
      });
  skills.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const weakSubjects = answerStats.length ? dashboard?.weak_subjects.filter((subject) => includeSubject(subject.subject_id)) ?? null : null;
  const practiceErrors = practice.flatMap((subject) => {
    const errors = subject.practice_answers - subject.practice_correct;
    const accuracy = percent(subject.practice_correct, subject.practice_answers);
    return errors > 0 && accuracy !== null ? [{ id: subject.subject_id, name: labels.get(subject.subject_id) ?? subject.subject_name, errors, accuracy }] : [];
  }).sort((a, b) => a.accuracy - b.accuracy || b.errors - a.errors);

  return {
    exams, timeline, recentAverage, scoreChange, skills, proficiency, proficiencySource, dailyAccuracyChange,
    weakSubjects, practiceErrors, practice, examsOnly, practiceOnly, answerStats,
    readiness: {
      ratedAttempts: ratedExams.length,
      passedAttempts: passedExams,
      passRate: percent(passedExams, ratedExams.length),
      completedChapters,
      totalChapters,
      coverage: percent(completedChapters, totalChapters),
    },
    hasActivity: exams.length > 0 || practice.length > 0 || answerStats.length > 0 || completedChapters > 0,
  };
}
