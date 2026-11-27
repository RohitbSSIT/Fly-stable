import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, type AdminStudentDetails, type AdminStudentPlan } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { NotificationError, RecordFields, statusLabel } from '../../components/notifications/Notifications';
import { rentalAmount, rentalDuration, rentalItems } from '../../lib/rentals';
import { Empty, TableLoading, card, date, rupees } from './adminUi';
import StudentAssessmentResults from './StudentAssessmentResults';

const sections = [
  ['personal', 'Personal Information'], ['academic', 'Academic / Student Profile'],
  ['subscription', 'Subscription Information'], ['rental', 'Rental Information'],
  ['physics', 'Physics Assessment'], ['mathematics', 'Mathematics Assessment'], ['personality', 'Personality Assessment'],
  ['exams', 'Mock Exam History'], ['learning', 'Learning Progress'], ['mentorship', 'Mentorship Sessions'],
] as const;

type Section = (typeof sections)[number][0];
const listed = (items: { name: string }[] | null) => items?.map(({ name }) => name).join(', ') || 'Unavailable';
const numberText = (value: number | null) => value == null ? 'Unavailable' : String(value);
const planFields = (plan: AdminStudentPlan): [string, string][] => [
  ['Plan', plan.plan.name], ['Duration', plan.duration_months == null ? `${plan.plan.duration_days} days` : `${plan.duration_months} months`],
  ['Starts', date(plan.starts_at)], ['Ends', date(plan.ends_at)], ['Status', statusLabel(plan.effective_status)], ['Trial', plan.is_trial ? 'Yes' : 'No'],
];

function ProfileSection({ section, student }: { section: Section; student: AdminStudentDetails }) {
  const { profile, subscriptions, learning_progress: learning, mentorship } = student;
  switch (section) {
    case 'personal':
      return <RecordFields fields={[
        ['Full name', student.name], ['Student ID', student.student_id ?? student.id], ['Email', student.email], ['Phone', student.phone],
        ['Registration date', date(student.created_at)], ['Account status', statusLabel(student.status)], ['Last sign-in', date(student.last_login_at)],
        ['Email verification', student.email_verified ? 'Verified' : 'Unverified'], ['Mobile verification', student.phone_verified ? 'Verified' : 'Unverified'],
      ]} />;
    case 'academic':
      return <>
        {profile ? <RecordFields fields={[
          ['Date of birth', profile.date_of_birth ?? ''], ['Gender', profile.gender ?? ''],
          ['Location', [profile.city, profile.state, profile.country].filter(Boolean).join(', ')],
          ['Aviation goal', profile.aviation_goal ?? ''], ['Application status', profile.application_status ? statusLabel(profile.application_status) : 'Awaiting review'],
        ]} /> : <Empty>No student profile on file.</Empty>}
        <RecordFields fields={[['Enrolled courses', listed(learning.enrolled_courses)], ['Selected subjects', listed(learning.selected_subjects)]]} />
      </>;
    case 'subscription':
      return <>
        <h3 className="font-semibold">Current plan</h3>
        {subscriptions.current_plan ? <RecordFields fields={planFields(subscriptions.current_plan)} /> : <Empty>No current subscription.</Empty>}
        <h3 className="font-semibold">Plan history</h3>
        {subscriptions.history.length ? subscriptions.history.map((plan) => <Record key={plan.id} fields={planFields(plan)} />) : <Empty>No subscription history.</Empty>}
        <h3 className="font-semibold">Payment history</h3>
        {subscriptions.payment_history.length ? subscriptions.payment_history.map((payment) => <Record key={payment.id} fields={[
          ['Payment ID', payment.id], ['Amount', rupees(payment.amount)], ['Status', statusLabel(payment.status)], ['Paid on', date(payment.paid_at)],
        ]} />) : <Empty>No subscription payments.</Empty>}
      </>;
    case 'rental':
      return student.rentals.length ? student.rentals.map((order) => <Record key={order.id} title={order.order_number} fields={[
        ['Products', rentalItems(order, new Map())], ['Duration', `${rentalDuration(order)} days`], ['Start date', order.start_date], ['End date', order.end_date],
        ['Rental amount', rupees(rentalAmount(order))], ['Refundable deposit', rupees(order.security_deposit)],
        ['Order total', order.rental_amount !== undefined ? rupees(order.total_amount) : ''], ['Order status', statusLabel(order.status)],
        ['Payment status', order.payment_status ? statusLabel(order.payment_status) : 'Unavailable'], ['Shipping address', order.shipping_address ?? ''],
      ]} />) : <Empty>No rental orders.</Empty>;
    case 'physics':
      return <StudentAssessmentResults type="physics" attempts={student.physics_assessment_history} />;
    case 'mathematics':
      return <StudentAssessmentResults type="mathematics" attempts={student.mathematics_assessment_history} />;
    case 'personality':
      return <StudentAssessmentResults type="personality" attempts={student.personality_assessment_history} />;
    case 'exams':
      return student.mock_exams.length ? student.mock_exams.map((exam) => <Record key={exam.attempt_id} title={exam.exam_name} fields={[
        ['Subject', exam.subject_name], ['Status', statusLabel(exam.status)], ['Exam date', date(exam.exam_date)],
        ['Total questions', numberText(exam.total_questions)], ['Correct answers', numberText(exam.correct_answers)],
        ['Incorrect answers', numberText(exam.incorrect_answers)], ['Total marks', numberText(exam.total_marks)],
        ['Marks obtained', numberText(exam.marks_obtained)], ['Percentage', exam.percentage == null ? 'Unavailable' : `${exam.percentage}%`],
      ]} />) : <Empty>No mock exam attempts.</Empty>;
    case 'learning':
      return <>
        <RecordFields fields={[
          ['Studied subjects', listed(learning.studied_subjects)], ['Studied books', listed(learning.studied_books)],
          ['Completed modules', String(learning.completed_modules.length)], ['Practice answers', String(learning.study_activity.practice_answers)],
          ['Last practice', date(learning.study_activity.last_practice_at)], ['Last module access', date(learning.study_activity.last_module_access_at)],
        ]} />
        <h3 className="font-semibold">Module progress</h3>
        {learning.module_progress.length ? learning.module_progress.map((module) => <Record key={module.module_id} title={module.module_name} fields={[
          ['Status', statusLabel(module.status)], ['Started', date(module.started_at)], ['Completed', date(module.completed_at)],
          ['Last accessed', date(module.last_accessed_at)],
        ]} />) : <Empty>No module activity.</Empty>}
        <h3 className="font-semibold">Subject performance</h3>
        {learning.subject_performance.length ? learning.subject_performance.map((subject) => <Record key={subject.subject_id} title={subject.subject_name} fields={[
          ['Practice answers', String(subject.practice_answers)], ['Correct answers', String(subject.practice_correct)],
          ['Completed modules', String(subject.modules_completed)],
        ]} />) : <Empty>No subject performance data.</Empty>}
      </>;
    case 'mentorship':
      return <>
        <RecordFields fields={[[ 'Assigned tutor', mentorship.assigned_tutor?.name ?? 'Unavailable' ]]} />
        {mentorship.bookings.length ? mentorship.bookings.map((booking) => <Record key={booking.id} title={booking.purpose_name} fields={[
          ['Booked on', date(booking.created_at)], ['Session date', booking.session_date],
          ['Session time', `${booking.start_time.slice(0, 5)}–${booking.end_time.slice(0, 5)}`],
          ['Duration', `${booking.duration_minutes} minutes`], ['Status', statusLabel(booking.booking_status)],
          ['Amount', rupees(booking.amount)], ['Payment status', statusLabel(booking.payment_status)],
        ]} />) : <Empty>No mentorship bookings.</Empty>}
      </>;
  }
}

function Record({ title, fields }: { title?: string; fields: [string, string][] }) {
  return <article className="rounded-xl border border-slate-200 p-4">
    {title && <h3 className="break-words font-semibold">{title}</h3>}
    <RecordFields fields={fields} />
  </article>;
}

export default function StudentProfileDetails({ id }: { id: string }) {
  const state = useApi(() => adminApi.studentDetails(id), [id]);
  const [section, setSection] = useState<Section>('personal');

  return <section className="space-y-4" aria-labelledby="student-profile-title">
    <Link to="/admin?tab=student-details" className="text-sm font-semibold text-blue-800 hover:underline">Back to Student Information</Link>
    <h2 id="student-profile-title" className="font-display text-2xl font-black text-slate-900">{state.data?.name ?? 'Student profile'}</h2>
    {state.error ? <NotificationError error={state.error} onRetry={state.reload} /> : !state.data
      ? <TableLoading label="Loading student profile" /> : <>
        <nav aria-label="Student profile sections" className="flex flex-wrap gap-2">
          {sections.map(([value, label]) => <button key={value} type="button" aria-pressed={section === value} onClick={() => setSection(value)}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold ${section === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{label}</button>)}
        </nav>
        <section aria-labelledby="student-section-title" className={`${card} space-y-4 p-4 sm:p-6`}>
          <h3 id="student-section-title" className="font-display text-lg font-bold text-slate-900">{sections.find(([value]) => value === section)?.[1]}</h3>
          <ProfileSection section={section} student={state.data} />
        </section>
      </>}
  </section>;
}
