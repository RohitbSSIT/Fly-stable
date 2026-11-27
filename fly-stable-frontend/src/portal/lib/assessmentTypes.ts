import type { AssessmentType, PsychometricAssessment, PsychometricAssessmentType } from '@/lib/api';

export const ASSESSMENTS_PATH = '/dashboard/psychometric';
export const assessmentTypes = ['physics', 'mathematics', 'personality'] as const;

const labels: Record<AssessmentType, string> = {
  physics: 'Physics Assessment',
  mathematics: 'Mathematics Assessment',
  personality: 'Personality Assessment',
};

export const assessmentTypeName = (type: PsychometricAssessmentType) => isAssessmentType(type) ? labels[type] : undefined;

export const isAssessmentType = (value: unknown): value is AssessmentType =>
  typeof value === 'string' && Object.hasOwn(labels, value);

export function assessmentCanStart(assessment: PsychometricAssessment) {
  return assessment.is_available && isAssessmentType(assessment.assessment_type);
}
