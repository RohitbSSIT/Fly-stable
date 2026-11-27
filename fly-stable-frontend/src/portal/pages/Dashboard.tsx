import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { m } from 'motion/react';
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ClipboardList, Crown, Target, Trophy, Flame, Bookmark, UserRound, Megaphone, LifeBuoy, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { mentorshipApi, practiceApi, profileApi, psychometricApi, rentalApi, studyApi, subscriptionApi, type Subscription } from '@/lib/api';
import { useApi } from '../hooks/useApi';
import { useMentorshipRefresh } from '../hooks/useMentorshipRefresh';
import { PageError, PageLoading } from '../components/common/PageState';
import { MentorshipStatusBadge, formatMentorshipCompletion } from '../components/common/MentorshipStatus';
import { getSubjectIcon } from '../types/curriculum';
import { rentalDuration, rentalProductDetails } from '../lib/rentals';
import { NotificationError, statusLabel } from '../components/notifications/Notifications';
import AssessmentCards from '../components/common/AssessmentCards';
import { isAssessmentType } from '../lib/assessmentTypes';

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const day = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** The subscription giving access right now, if any. */
const currentAccess = (subscriptions: Subscription[]): Subscription | undefined => {
  const now = Date.now();
  return subscriptions.find((s) => s.status === 'active' && Date.parse(s.starts_at) <= now && Date.parse(s.ends_at) > now);
};

function DashboardMentorship({ studentId }: { studentId?: string }) {
  const bookings = useApi(async () => ({
    items: studentId ? await mentorshipApi.myBookings() : [],
    observedAt: Date.now(),
  }), [studentId]);
  useMentorshipRefresh(bookings.reload, Boolean(studentId), bookings.loading);

  const ordered = [...(bookings.data?.items ?? [])].sort((a, b) =>
    `${a.session_date}T${a.start_time}`.localeCompare(`${b.session_date}T${b.start_time}`)
  );
  const observedAt = bookings.data?.observedAt ?? 0;
  const upcoming = ordered.find((item) =>
    (item.booking_status === 'pending' || item.booking_status === 'confirmed') &&
    Date.parse(`${item.session_date}T${item.end_time}+05:30`) > observedAt
  );
  const booking = upcoming ?? ordered.reverse().find((item) => item.booking_status === 'completed');
  const completedAt = booking ? formatMentorshipCompletion(booking) : null;

  return (
    <section aria-labelledby="mentorship-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 id="mentorship-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Upcoming Mentorship Sessions</h2>
      {bookings.error && !bookings.data ? (
        <NotificationError error={bookings.error} onRetry={bookings.reload} />
      ) : bookings.loading && !bookings.data ? (
        <div role="status" className="mt-4 h-12 rounded-lg bg-slate-100 motion-safe:animate-pulse">
          <span className="sr-only">Loading mentorship sessions</span>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {!upcoming && <p className="text-sm text-slate-600">No upcoming session.</p>}
          {booking && (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-black text-slate-900">{booking.purpose_name}</p>
                <MentorshipStatusBadge status={booking.booking_status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">{day(`${booking.session_date}T${booking.start_time}`)} · {booking.duration_minutes} min</p>
              {completedAt && <p className="mt-1 text-xs text-slate-600">Completed on {completedAt}</p>}
            </div>
          )}
          {upcoming?.booking_status === 'confirmed' && upcoming.meeting_link && (
            <a href={upcoming.meeting_link} target="_blank" rel="noreferrer" className="inline-flex rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">Join Session</a>
          )}
          {!upcoming && (
            <Link to="/experts" className="inline-flex rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
              {booking ? 'View Mentorship Sessions' : 'Book a Session'}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function DashboardRentals() {
  const navigate = useNavigate();
  const history = useApi(async () => {
    const orders = await rentalApi.myOrders();
    const products = await rentalProductDetails(orders, 'student', [], true);
    const names = new Map([...products].map(([id, product]) => [id, product.name]));
    return {
      orders: [...orders].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
      names,
      products,
    };
  });
  const openOrder = (orderId: string) => navigate(`/rentals?order=${encodeURIComponent(orderId)}`);

  return (
    <section aria-labelledby="dashboard-rentals" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="dashboard-rentals" className="font-display text-lg font-black text-slate-900">Rental Orders</h2>
          <p className="mt-1 text-xs text-slate-500">Manage your aviation equipment rentals.</p>
        </div>
        {history.data && history.data.orders.length > 3 && (
          <button type="button" onClick={() => navigate('/rentals')} className="text-xs font-bold text-blue-800 hover:underline">
            View All
          </button>
        )}
      </div>
      {history.error ? <NotificationError error={history.error} onRetry={history.reload} /> : history.loading || !history.data
        ? <div role="status" aria-busy="true" className="h-14 rounded-lg bg-slate-100 motion-safe:animate-pulse"><span className="sr-only">Loading rental orders</span></div>
        : history.data.orders.length ? <ul className="divide-y divide-slate-100">
          {history.data.orders.slice(0, 3).map((order) => {
            const firstItem = order.items[0];
            const products = history.data?.products;
            const product = firstItem ? products?.get(firstItem.product_id) : undefined;
            const firstProductName = firstItem?.product_name ?? product?.name ?? firstItem?.product_id ?? 'Rental equipment';
            const productName = order.items.length > 1 ? `${firstProductName} + ${order.items.length - 1} more` : firstProductName;
            const quantity = order.items.reduce((total, item) => total + item.quantity, 0);
            const badgeStyle = {
              pending: 'bg-amber-50 text-amber-800',
              confirmed: 'bg-emerald-50 text-emerald-800',
              approved: 'bg-emerald-50 text-emerald-800',
              shipped: 'bg-blue-50 text-blue-800',
              returned: 'bg-slate-100 text-slate-700',
              cancelled: 'bg-rose-50 text-rose-800',
              rejected: 'bg-rose-50 text-rose-800',
            }[order.status] ?? 'bg-slate-100 text-slate-700';
            const status = order.status === 'approved' ? 'Confirmed' : statusLabel(order.status);
            return (
              <li key={order.id} className="flex flex-wrap items-center gap-3 py-3">
                <button
                  type="button"
                  onClick={() => openOrder(order.id)}
                  aria-label={`View ${productName} order ${order.order_number}`}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none transition hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  <img
                    src={product?.image_url || '/cx3/calculator-background.png'}
                    alt=""
                    className="size-12 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-contain p-1"
                    loading="lazy"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-900">{productName}</span>
                    <span className="mt-1 block truncate text-xs text-slate-600">
                      Order {order.order_number} · Qty {quantity} · {rentalDuration(order)} days
                    </span>
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <CalendarDays className="size-3" aria-hidden />{day(order.created_at)}
                    </span>
                  </span>
                </button>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${badgeStyle}`}>{status}</span>
                <button type="button" onClick={() => openOrder(order.id)} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-blue-800 transition hover:border-blue-200 hover:bg-blue-50">
                  View Details
                </button>
              </li>
            );
          })}
        </ul> : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-3">
            <p className="text-sm text-slate-600">No rental orders yet.</p>
            <button type="button" onClick={() => navigate('/rentals')} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-800">
              Browse Rentals
            </button>
          </div>
        )}
    </section>
  );
}

/** Student home after sign-in: plan status, study progress, practice and mock exam results, next steps. */
export default function Dashboard() {
  const { user } = useAuth();
  const data = useApi(() => Promise.all([
    studyApi.curriculum(),
    studyApi.progress(),
    practiceApi.performance(),
    subscriptionApi.mine(),
  ]));
  const profile = useApi(() => user?.id ? profileApi.get(user.id) : Promise.resolve(null), [user?.id]);
  const psychometricHistory = useApi(async () => {
    const history = (await psychometricApi.history(20)).filter((item) => isAssessmentType(item.assessment_type));
    const completed = history.filter((item) => item.status === 'submitted' && item.result_id);
    return completed.sort((a, b) => Date.parse(b.submitted_at ?? b.started_at) - Date.parse(a.submitted_at ?? a.started_at));
  });

  const summary = useMemo(() => {
    if (!data.data) return null;
    const [curriculum, progress, performance, subscriptions] = data.data;
    const completed = new Set(progress.filter((p) => p.status === 'completed').map((p) => p.module_id));
    const subjects = curriculum.map((subject) => {
      const moduleIds = subject.books.flatMap((book) => book.modules.map((module) => module.id));
      return {
        id: subject.id,
        name: subject.name,
        code: subject.code,
        total: moduleIds.length,
        done: moduleIds.filter((id) => completed.has(id)).length,
      };
    });
    const answers = performance.subjects.reduce((sum, s) => sum + s.practice_answers, 0);
    const correct = performance.subjects.reduce((sum, s) => sum + s.practice_correct, 0);
    const scores = performance.exams.map((e) => Number(e.percentage ?? 0));
    let lastStudy: { subject: string; chapter: string; progress: number; accessedAt: string; subjectId: string; bookId: string; moduleId: string } | null = null;
    const latest = [...progress].sort((a, b) => Date.parse(b.last_accessed_at) - Date.parse(a.last_accessed_at))[0];
    if (latest) {
      for (const subject of curriculum) {
        for (const book of subject.books) {
          const chapter = book.modules.find((item) => item.id === latest.module_id);
          if (chapter) {
            lastStudy = {
              subject: subject.name,
              chapter: chapter.title,
              progress: latest.status === 'completed' ? 100 : 50,
              accessedAt: latest.last_accessed_at,
              subjectId: subject.id,
              bookId: book.id,
              moduleId: chapter.id,
            };
            break;
          }
        }
        if (lastStudy) break;
      }
    }
    return {
      subjects,
      modulesDone: subjects.reduce((sum, s) => sum + s.done, 0),
      modulesTotal: subjects.reduce((sum, s) => sum + s.total, 0),
      answers,
      accuracy: percent(correct, answers),
      exams: performance.exams,
      best: scores.length ? Math.max(...scores) : null,
      access: currentAccess(subscriptions),
      lastStudy,
    };
  }, [data.data]);

  if (data.loading && !data.data) return <PageLoading label="Loading your dashboard..." />;
  if (data.error || !summary) return <PageError error={data.error!} onRetry={data.reload} />;

  const firstName = user?.name.split(' ')[0] ?? 'Cadet';
  const tiles = [
    { label: 'Chapters completed', value: `${summary.modulesDone}/${summary.modulesTotal}`, icon: BookOpen },
    { label: 'Practice accuracy', value: summary.answers ? `${summary.accuracy}%` : '—', icon: Target },
    { label: 'Mock exams taken', value: String(summary.exams.length), icon: ClipboardList },
    { label: 'Best exam score', value: summary.best === null ? '—' : `${summary.best}%`, icon: Trophy },
  ];
  const actions = [
    { to: '/study', title: 'Library', text: 'Continue your DGCA syllabus notes.', icon: BookOpen },
    { to: '/practice', title: 'MCQ Practice', text: 'Practise questions with instant feedback.', icon: Target },
    { to: '/exams', title: 'Mock Exams', text: 'Take a timed paper under exam conditions.', icon: ClipboardList },
  ];

  return (
    <div className="min-h-screen bg-[#FDFCFB] px-4 sm:px-8 py-10">
      <div className="max-w-7xl mx-auto space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-600 mb-2">Dashboard</p>
            <h1 className="text-3xl sm:text-4xl font-display font-black text-slate-900 tracking-tight">Welcome, {firstName}.</h1>
          </div>
          {summary.access ? (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              <Crown className="w-4 h-4" aria-hidden />
              {summary.access.is_trial ? 'Free trial' : 'Fly Stable Pro'} until {day(summary.access.ends_at)}
            </div>
          ) : (
            <Link to="/plans" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-100">
              <Crown className="w-4 h-4" aria-hidden /> Free access · Unlock everything with Pro <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </Link>
          )}
        </header>

        <section aria-label="Your numbers" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {tiles.map((tile, index) => (
            <m.div
              key={tile.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.04 }}
              className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm"
            >
              <tile.icon className="w-5 h-5 text-amber-600 mb-3" aria-hidden />
              <div className="text-2xl sm:text-3xl font-display font-black text-slate-900">{tile.value}</div>
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1">{tile.label}</div>
            </m.div>
          ))}
        </section>

        <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          <section aria-labelledby="continue-learning-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="continue-learning-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Continue Learning</h2>
            {summary.lastStudy ? (
              <div className="mt-4">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-700">{summary.lastStudy.subject}</p>
                <p className="mt-1 text-sm font-black text-slate-900">{summary.lastStudy.chapter}</p>
                <p className="mt-2 text-xs text-slate-500">Last accessed {day(summary.lastStudy.accessedAt)}</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Learning progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={summary.lastStudy.progress}>
                  <div className="h-full rounded-full bg-gradient-to-r from-fly-bronze to-fly-gold" style={{ width: `${summary.lastStudy.progress}%` }} />
                </div>
                <Link
                  to={`/study?subject=${encodeURIComponent(summary.lastStudy.subjectId)}&book=${encodeURIComponent(summary.lastStudy.bookId)}&chapter=${encodeURIComponent(summary.lastStudy.moduleId)}`}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
                >
                  Continue Learning <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between gap-3">
                <p className="text-sm text-slate-600">No learning activity yet.</p>
                <Link to="/study" className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-50">Open Library</Link>
              </div>
            )}
          </section>

          <section aria-labelledby="performance-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="performance-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Performance Analytics</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-2xl font-black text-slate-900">{summary.answers ? `${summary.accuracy}%` : '—'}</p><p className="mt-1 text-[10px] font-bold uppercase text-slate-500">Overall accuracy</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-2xl font-black text-slate-900">{summary.answers}</p><p className="mt-1 text-[10px] font-bold uppercase text-slate-500">MCQs attempted</p></div>
            </div>
            <Link to="/analytics" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-amber-800 hover:underline">
              View Full Analytics <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </section>

          <DashboardMentorship key={user?.id} studentId={user?.id} />
        </div>

        <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
          <section aria-labelledby="progress-title" className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <h2 id="progress-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Syllabus progress</h2>
              <Link to="/study" className="text-[10px] font-black uppercase tracking-widest text-amber-700 hover:underline">Open Library</Link>
            </div>
            <ul className="space-y-4">
              {summary.subjects.map((subject) => {
                const Icon = getSubjectIcon(subject.code);
                const value = percent(subject.done, subject.total);
                return (
                  <li key={subject.id}>
                    <div className="flex items-center justify-between gap-3 text-sm mb-1.5">
                      <span className="flex items-center gap-2 font-bold text-slate-800 min-w-0">
                        <Icon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
                        <span className="truncate">{subject.name}</span>
                      </span>
                      <span className="text-xs font-bold text-slate-500 shrink-0">
                        {subject.done}/{subject.total}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full bg-slate-100 overflow-hidden"
                      role="progressbar"
                      aria-label={`${subject.name} chapters completed`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={value}
                    >
                      <div className="h-full rounded-full bg-gradient-to-r from-fly-bronze to-fly-gold" style={{ width: `${value}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="exams-title" className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <h2 id="exams-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Recent mock exams</h2>
              <Link to="/analytics" className="text-[10px] font-black uppercase tracking-widest text-amber-700 hover:underline">Full analytics</Link>
            </div>
            {summary.exams.length === 0 ? (
              <div className="text-sm text-slate-500">
                No mock exams yet.{' '}
                <Link to="/exams" className="font-bold text-amber-700 hover:underline">
                  Take your first paper
                </Link>
                .
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {summary.exams.slice(0, 5).map((exam) => (
                  <li key={exam.attempt_id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{exam.exam_title}</div>
                      <div className="text-xs text-slate-500">{day(exam.submitted_at)}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-xs font-black text-slate-900">{Number(exam.percentage ?? 0)}%</span>
                      <Link to={`/exams?attempt=${encodeURIComponent(exam.attempt_id)}`} className="text-[10px] font-black uppercase text-blue-800 hover:underline">View Result</Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section aria-label="Next steps" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {actions.map((action) => (
            <Link
              key={action.title}
              to={action.to}
              className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-amber-200 transition-all"
            >
              <action.icon className="w-5 h-5 text-amber-600 mb-3" aria-hidden />
              <div className="font-black text-slate-900 flex items-center gap-2">
                {action.title}
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 transition-colors" aria-hidden />
              </div>
              <p className="text-xs text-slate-500 mt-1">{action.text}</p>
            </Link>
          ))}
        </section>

        <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          <section aria-labelledby="referrals-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="referrals-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Refer &amp; Earn</h2>
            <p className="mt-3 text-sm text-slate-600">Invite friends and track your referral rewards.</p>
            <Link to="/dashboard/referrals" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800">
              <Users className="size-3.5" aria-hidden /> View All Referrals
            </Link>
          </section>

          <section aria-labelledby="subscription-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="subscription-title" className="text-xs font-black uppercase tracking-widest text-slate-900">Subscription Overview</h2>
            {summary.access ? (
              <div className="mt-3 space-y-1 text-sm">
                <p className="font-black text-slate-900">{summary.access.plan_name}</p>
                <p className="text-slate-600">Purchased {day(summary.access.starts_at)}</p>
                <p className="text-slate-600">Expires {day(summary.access.ends_at)}</p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">No active plan. Your dashboard progress and past results remain available.</p>
            )}
            <Link to="/plans" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-amber-800 hover:underline">
              {summary.access ? 'Manage or Upgrade Plan' : 'Upgrade Plan'} <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </section>

          <section aria-labelledby="profile-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="profile-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-900">
              <UserRound className="size-4 text-amber-600" aria-hidden /> Profile Completion
            </h2>
            {profile.data ? (() => {
              const fields = [profile.data.date_of_birth, profile.data.gender, profile.data.city, profile.data.state, profile.data.country, profile.data.aviation_goal];
              const completed = fields.filter((value) => Boolean(value?.trim())).length;
              const value = percent(completed, fields.length);
              return <div className="mt-4">
                <p className="text-2xl font-black text-slate-900">{value}%</p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Profile completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><div className="h-full rounded-full bg-fly-blue" style={{ width: `${value}%` }} /></div>
                <Link to="/profile" className="mt-4 inline-flex text-xs font-bold text-blue-800 hover:underline">Complete Profile</Link>
              </div>;
            })() : <p className="mt-3 text-sm text-slate-600">{profile.error ? 'Profile information could not be loaded.' : 'Loading profile completion…'}</p>}
          </section>

          <section aria-labelledby="streak-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="streak-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-900"><Flame className="size-4 text-amber-600" aria-hidden /> Study Streak</h2>
            <p className="mt-3 text-sm text-slate-600">Streak and weekly learning indicators require daily learning-history records from the backend.</p>
          </section>

          <section aria-labelledby="saved-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="saved-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-900"><Bookmark className="size-4 text-amber-600" aria-hidden /> Saved Questions</h2>
            <p className="mt-3 text-sm text-slate-600">No saved-question API is available in the current platform.</p>
            <Link to="/practice" className="mt-4 inline-flex text-xs font-bold text-blue-800 hover:underline">Open MCQ Practice</Link>
          </section>

          <section aria-labelledby="support-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="support-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-900"><LifeBuoy className="size-4 text-amber-600" aria-hidden /> Help &amp; Support</h2>
            <p className="mt-3 text-sm text-slate-600">A support ticket and FAQ API has not been connected.</p>
            <Link to="/security" className="mt-4 inline-flex text-xs font-bold text-blue-800 hover:underline">Technical Assistance</Link>
          </section>
        </div>

        <section aria-labelledby="announcements-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 id="announcements-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-900"><Megaphone className="size-4 text-amber-600" aria-hidden /> Announcements</h2>
          <p className="mt-3 text-sm text-slate-600">No announcement API is available. Student notifications remain in the notification panel in the header.</p>
        </section>

        <div className="grid items-start gap-4 md:grid-cols-2">
          <section aria-labelledby="assessments-title" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div>
              <h2 id="assessments-title" className="font-display text-lg font-black text-slate-900">Psychometric Assessment</h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">Evaluate your aptitude, personality and aviation-related abilities.</p>
            </div>
            <AssessmentCards compact />
          </section>

          <section aria-labelledby="psychometric-results-title" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="psychometric-results-title" className="font-display text-lg font-black text-slate-900">Assessment Results</h2>
              {!!psychometricHistory.data && psychometricHistory.data.length > 1 && (
                <Link to="/dashboard/psychometric/history" className="text-xs font-bold text-blue-800 hover:underline">
                  View All Results <ArrowRight className="inline size-3.5" aria-hidden />
                </Link>
              )}
            </div>
            {psychometricHistory.loading && !psychometricHistory.data ? (
              <p role="status" className="mt-3 text-sm text-slate-500">Loading assessment results...</p>
            ) : psychometricHistory.error ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
                <span>Assessment results could not be loaded.</span>
                <button type="button" onClick={psychometricHistory.reload} className="font-bold text-blue-800 hover:underline">
                  Try again
                </button>
              </div>
            ) : psychometricHistory.data?.[0]?.result_id ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  {psychometricHistory.data[0].percentage !== null
                    ? <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-sm font-black text-blue-800">
                      {Math.round(psychometricHistory.data[0].percentage)}%
                    </span>
                    : <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden />}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{psychometricHistory.data[0].assessment_title}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {day(psychometricHistory.data[0].submitted_at ?? psychometricHistory.data[0].started_at)}
                      {' · '}Completed
                      {psychometricHistory.data[0].percentage !== null && ` · ${Math.round(psychometricHistory.data[0].percentage)}% overall`}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/dashboard/psychometric/result/${encodeURIComponent(psychometricHistory.data[0].result_id)}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-800"
                >
                  View Result <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-3">
                <p className="text-sm text-slate-600">No assessment results available yet.</p>
                <Link to="/dashboard/psychometric" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-800">
                  Start Assessment
                </Link>
              </div>
            )}
          </section>

          <DashboardRentals />
        </div>
      </div>
    </div>
  );
}
