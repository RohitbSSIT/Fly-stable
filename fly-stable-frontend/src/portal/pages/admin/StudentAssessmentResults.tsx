import { numericResultValue, psychometricReport, type AdminStudentAssessmentAttempt, type AssessmentType } from '@/lib/api';
import { RecordFields, statusLabel } from '../../components/notifications/Notifications';
import PersonalityResultValues from '../../components/common/PersonalityResultValues';
import { Empty, date } from './adminUi';

const resultValue = (value: unknown) => numericResultValue(value)?.toLocaleString('en-IN') ?? 'Unavailable';
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 2 });

function AttemptResult({ attempt }: { attempt: AdminStudentAssessmentAttempt }) {
  const { result } = attempt;
  const personality = attempt.assessment_type === 'personality';
  const report = result?.report ?? {};
  const profile = psychometricReport(report.score_type === 'raw' ? {} : report);
  const score = numericResultValue(result?.marks_obtained ?? result?.score);
  const maxScore = numericResultValue(result?.total_marks ?? result?.max_score);
  const reportedPercent = numericResultValue(result?.percentage);
  const percentage = reportedPercent !== null ? percent.format(reportedPercent / 100)
    : score !== null && maxScore !== null && maxScore > 0 ? percent.format(score / maxScore) : 'Unavailable';

  return <article className="space-y-2 rounded-xl border border-slate-200 p-4">
    <h4 className="font-semibold text-slate-950">{attempt.assessment_name}</h4>
    <RecordFields fields={[
      ['Assessment date', date(attempt.started_at)],
      ['Completion status', statusLabel(result?.status ?? attempt.status)],
      ...(!personality && result?.status === 'completed' ? [
        ['Total questions', resultValue(result.total_questions ?? report.total_questions)],
        ['Correct answers', resultValue(result.correct_answers ?? report.correct_answers)],
        ['Incorrect answers', resultValue(result.incorrect_answers ?? report.incorrect_answers)],
        ['Total marks', resultValue(maxScore)],
        ['Marks obtained', resultValue(score)],
        ['Percentage', percentage],
      ] as [string, string][] : []),
      ...(personality && result?.status === 'completed' && profile.summary ? [['Overall assessment result', profile.summary]] as [string, string][] : []),
    ]} />
    {personality && result?.status === 'completed' && <div className="space-y-2 pt-2 text-sm text-slate-700">
      <p className="font-semibold">Personality assessment results</p>
      {profile.category_scores.length ? <ul className="space-y-1">
        {profile.category_scores.map((category) => <li key={category.name}><strong>{category.name}</strong> · {category.score}{category.interpretation && ` · ${category.interpretation}`}</li>)}
      </ul> : !result.personality_results && <Empty>No personality breakdown is available.</Empty>}
      <PersonalityResultValues results={result.personality_results} overall={result.overall_result} />
      {!!profile.recommendations.length && <ul className="list-disc space-y-1 pl-5">{profile.recommendations.map((item) => <li key={item}>{item}</li>)}</ul>}
    </div>}
  </article>;
}

export default function StudentAssessmentResults({ type, attempts }: { type: AssessmentType; attempts: AdminStudentAssessmentAttempt[] }) {
  const records = attempts.filter((attempt) => attempt.assessment_type === type);
  return records.length ? records.map((attempt) => <AttemptResult key={attempt.attempt_id} attempt={attempt} />) : <Empty>No results available.</Empty>;
}
