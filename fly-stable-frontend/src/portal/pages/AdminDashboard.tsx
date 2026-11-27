import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { Check as CheckIcon, ChevronDown, LogOut, ShieldCheck, X } from 'lucide-react';
import { cn } from '../lib/utils';
import {
  adminApi,
  adminAccessApi,
  profileApi,
  type MentorshipBooking,
  type MentorshipBookingStatus,
  type Payment,
  type AdminAccessRequest,
  type PortalNotification,
} from '@/lib/api';
import { useAuth } from '@/lib/auth/AuthContext';
import { leaveAfter } from '@/lib/auth/redirect';
import { useApi } from '../hooks/useApi';
import { useMentorshipRefresh } from '../hooks/useMentorshipRefresh';
import { MentorshipStatusBadge, formatMentorshipCompletion, mentorshipStatuses } from '../components/common/MentorshipStatus';
import { InlineMessage, PageError, PageLoading } from '../components/common/PageState';
import { PortalBrand } from '../components/layout/PortalBrand';
import { Check, Field, SectionTitle, actionButton, card, date, inputClass, primaryButton, rupees, useAction } from './admin/adminUi';
import { NotificationCenter, NotificationDropdown, NotificationError, RecordFields, statusLabel as notificationStatusLabel } from '../components/notifications/Notifications';
import { useNotifications } from '../components/notifications/useNotifications';
import AdminNotificationRecord from './admin/AdminNotificationRecord';
import RentalManagement from './admin/RentalManagement';
import StudentDetails from './admin/StudentDetails';
import StudentProfileDetails from './admin/StudentProfileDetails';
import AdminOverview from './admin/AdminOverview';

// Content tools are only needed by admins, so they load on demand.
const ContentManager = lazy(() => import('./admin/ContentManager'));
const QuestionBank = lazy(() => import('./admin/QuestionBank'));
const MockExamManager = lazy(() => import('./admin/MockExamManager'));
const PsychometricManager = lazy(() => import('./admin/PsychometricManager'));
const MentorshipPurposes = lazy(() => import('./admin/MentorshipPurposes'));

type Tab = 'overview' | 'notifications' | 'access requests' | 'content' | 'mcq practice' | 'exams' | 'psychometric' | 'students' | 'rentals' | 'mentors' | 'mentorship' | 'plans' | 'payments';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'access requests', label: 'Access Requests' },
  { id: 'content', label: 'Content' },
  { id: 'mcq practice', label: 'MCQ Practice' },
  { id: 'exams', label: 'Mock Exams' },
  { id: 'psychometric', label: 'Psychometric Test' },
  { id: 'students', label: 'Students' },
  { id: 'rentals', label: 'Rentals' },
  { id: 'mentors', label: 'Mentorship' },
  { id: 'mentorship', label: 'Tutors' },
  { id: 'plans', label: 'Plans' },
  { id: 'payments', label: 'Payments' },
];

export default function AdminDashboard() {
  const { user } = useAuth();
  return <CommandCenter key={`${user?.id}:${user?.role}`} />;
}

function CommandCenter() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const viewingNotifications = location.pathname === '/admin/notifications';
  const params = new URLSearchParams(location.pathname === '/admin' ? location.search : '');
  const bookingId = params.get('booking');
  const orderId = params.get('order');
  const applicationId = params.get('application');
  const studentId = useMatch('/admin/students/:id')?.params.id;
  const showingStudentDetails = params.get('tab') === 'student-details';
  const rental = useMatch('/admin/rentals/:id');
  const subscription = useMatch('/admin/subscriptions/:id');
  const record = rental?.params.id ? { id: rental.params.id, kind: 'rental' as const }
    : subscription?.params.id ? { id: subscription.params.id, kind: 'subscription' as const } : null;
  const viewingDetails = viewingNotifications || !!(record || bookingId || orderId || applicationId || studentId);
  const [tab, setTab] = useState<Tab>('overview');
  const activeTab = showingStudentDetails ? 'students' : tab;
  const showingOverview = !viewingDetails && activeTab === 'overview';
  const [accountOpen, setAccountOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [highlightRequest, setHighlightRequest] = useState<AdminAccessRequest | null>(null);
  const superAdmin = user?.role === 'super_admin' || user?.role === 'admin' || user?.is_super_admin === true;
  const notifications = useNotifications(adminAccessApi, !!user, 'admin');

  // Access-request review stays restricted to Super Admins.
  const availableTabs = TABS.filter((item) => item.id !== 'access requests' || superAdmin);

  const openNotification = (notification: PortalNotification) => {
    setNotificationsOpen(false);
    if (notification.request && superAdmin) {
      setHighlightRequest(notification.request);
      setTab('access requests');
      if (viewingDetails || showingStudentDetails) navigate('/admin');
    }
    void notifications.markRead(notification);
  };

  const refreshAfterReview = async (requestId: string) => {
    const notification = notifications.items.find((item) => item.request_id === requestId);
    setHighlightRequest(null);
    if (notification && !notification.read_at) await notifications.markRead(notification);
    else notifications.reload();
  };

  return (
    <div className={cn('min-h-screen', showingOverview ? 'bg-[#faf9f8]' : 'bg-[#F7F8FA]')}>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="relative z-10 max-w-7xl mx-auto min-h-16 px-4 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <PortalBrand label="Fly Stable Admin" title="Command Center" heading />
          <div className="flex items-center gap-2">
            <NotificationDropdown
              feed={notifications}
              open={notificationsOpen}
              onOpenChange={(open) => { setNotificationsOpen(open); if (open) setAccountOpen(false); }}
              onOpenItem={openNotification}
            />
            <div className="relative">
              <button type="button" aria-label="Account menu" aria-expanded={accountOpen} onClick={() => { setAccountOpen((open) => !open); setNotificationsOpen(false); }} className="h-11 px-3 rounded-xl border border-slate-200 bg-white flex items-center gap-2 text-left">
                <span className="hidden sm:block min-w-0"><span className="block max-w-40 truncate text-sm font-bold text-slate-900">{user?.name}</span><span className="block text-[10px] font-black uppercase tracking-wider text-slate-500">{superAdmin ? 'Super Admin' : 'Sub Admin'}</span></span>
                <ChevronDown className="size-4 text-slate-400" aria-hidden />
              </button>
              {accountOpen && <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                <p className="px-2 py-1 text-sm font-bold text-slate-900 truncate">{user?.email}</p>
                <button type="button" onClick={() => leaveAfter(logout, '/admin/login')} className="mt-2 w-full flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50"><LogOut className="size-4" aria-hidden />Sign out</button>
              </div>}
            </div>
          </div>
        </div>
        <nav aria-label="Admin navigation" className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="custom-scrollbar flex gap-2 overflow-x-auto px-1 py-2" role="tablist" aria-label="Command Center sections">
            {availableTabs.map((item) => {
              const selected = item.id === 'notifications'
                ? viewingNotifications
                : studentId ? item.id === 'students' : !viewingDetails && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    if (item.id === 'notifications') {
                      navigate('/admin/notifications');
                      setAccountOpen(false);
                      setNotificationsOpen(false);
                      return;
                    }
                    setTab(item.id);
                    setAccountOpen(false);
                    setNotificationsOpen(false);
                    if (viewingDetails || showingStudentDetails) navigate('/admin');
                  }}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition-colors',
                    selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-fly-gold/50 hover:bg-amber-50'
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>
      {!!notifications.toast && <p role="status" className="fixed bottom-4 right-4 z-50 rounded-xl border border-blue-200 bg-white px-4 py-3 text-sm font-semibold text-blue-900 shadow-lg">{notifications.toast}</p>}

      <div className={cn('mx-auto px-4 py-6 sm:px-8 sm:py-8', showingOverview ? 'max-w-[1660px] lg:py-12' : 'max-w-7xl')}>
        {!viewingNotifications && !notificationsOpen && notifications.actionError && <div className="mb-4"><InlineMessage tone="error">{notifications.actionError}</InlineMessage></div>}
        {viewingNotifications ? (
          <NotificationCenter feed={notifications} onOpenItem={openNotification} />
        ) : record ? (
          <AdminNotificationRecord key={location.pathname} {...record} />
        ) : studentId ? (
          <StudentProfileDetails key={studentId} id={studentId} />
        ) : orderId ? (
          <AdminNotificationRecord key={orderId} id={orderId} kind="order" />
        ) : applicationId ? (
          <StudentApplicationRecord key={applicationId} id={applicationId} />
        ) : bookingId ? (
          <section className="space-y-4">
            <Link to="/admin" onClick={() => setTab('mentorship')} className="text-sm font-semibold text-blue-800 hover:underline">
              Back to mentorship bookings
            </Link>
            <MentorshipBookingRecord key={bookingId} id={bookingId} />
          </section>
        ) : (
          <Suspense fallback={<PageLoading />}>
            {activeTab === 'overview' && <AdminOverview />}
            {activeTab === 'access requests' && superAdmin && <AdminAccessRequests highlight={highlightRequest} onChanged={refreshAfterReview} />}
            {activeTab === 'content' && <ContentManager />}
            {activeTab === 'mcq practice' && <QuestionBank />}
            {activeTab === 'exams' && <MockExamManager />}
            {activeTab === 'psychometric' && <PsychometricManager />}
            {activeTab === 'students' && <StudentDetails />}
            {activeTab === 'rentals' && <RentalManagement />}
            {activeTab === 'mentors' && <MentorshipPurposes />}
            {activeTab === 'mentorship' && <Mentorship />}
            {activeTab === 'plans' && <Plans />}
            {activeTab === 'payments' && <Payments highlight={null} />}
          </Suspense>
        )}
      </div>
    </div>
  );
}

function StudentApplicationRecord({ id }: { id: string }) {
  const profile = useApi(() => profileApi.get(id, 'admin'), [id]);
  const details = profile.data;
  return (
    <section aria-labelledby="application-title" className={cn(card, 'max-w-3xl space-y-3 p-6')}>
      <Link to="/admin/notifications" className="text-sm font-semibold text-blue-800 hover:underline">Back to notifications</Link>
      <h2 id="application-title" className="font-display text-2xl font-black text-slate-950">Student application</h2>
      {profile.error && <NotificationError error={profile.error} onRetry={profile.reload} />}
      {profile.loading && !details && <p role="status" className="text-sm text-slate-600">Loading application…</p>}
      {details && !profile.error && <>
        <RecordFields fields={[
          ['Status', details.application_status ? notificationStatusLabel(details.application_status) : 'Awaiting review'],
          ['Student ID', details.student_id ?? ''], ['City', details.city ?? ''],
          ['Country', details.country ?? ''], ['Aviation goal', details.aviation_goal ?? ''],
          ['Reviewed on', details.application_reviewed_at ? date(details.application_reviewed_at) : ''],
        ]} />
      </>}
    </section>
  );
}

function AdminAccessRequests({ highlight, onChanged }: { highlight: AdminAccessRequest | null; onChanged: (requestId: string) => void | Promise<void> }) {
  const selectedView = highlight?.status === 'pending' ? 'pending' : 'history';
  const [view, setView] = useState<'pending' | 'history'>(highlight ? selectedView : 'pending');
  const requests = useApi(() => adminAccessApi.list(view), [view]);
  const reloadRequests = requests.reload;

  useEffect(() => {
    if (view !== 'pending') return;
    const interval = window.setInterval(() => {
      if (!document.hidden) reloadRequests();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [view, reloadRequests]);
  const [decision, setDecision] = useState<{ request: AdminAccessRequest; status: 'approved' | 'rejected' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const items = requests.data?.items ?? [];
  const visible = highlight && selectedView === view && !items.some((item) => item.id === highlight.id)
    ? [highlight, ...items]
    : items;

  useEffect(() => {
    if (highlight) setView(selectedView);
  }, [highlight, selectedView]);

  useEffect(() => {
    if (!highlight || view !== selectedView) return;
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById(`access-request-row-${highlight.id}`);
      const card = document.getElementById(`access-request-card-${highlight.id}`);
      const visibleRequest = row?.getClientRects().length ? row : card;
      visibleRequest?.scrollIntoView?.({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [highlight, view, selectedView, requests.data]);

  const confirmDecision = async () => {
    if (!decision) return;
    setSaving(true);
    setMessage(null);
    try {
      await adminAccessApi.review(decision.request.id, decision.status);
      setMessage({ tone: 'success', text: `${decision.request.name} was ${decision.status === 'approved' ? 'approved' : 'rejected'}.` });
      setDecision(null);
      requests.reload();
      await onChanged(decision.request.id);
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'The request could not be updated. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  return <section aria-labelledby="admin-access-title" className="space-y-4">
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div><h2 id="admin-access-title" className="font-display text-2xl font-black tracking-tight text-slate-950">Admin Access Requests</h2><p className="mt-1 text-sm text-slate-500">Review applicants and keep an audit history of every decision.</p></div>
      <div role="tablist" aria-label="Access request views" className="inline-flex self-start rounded-xl bg-slate-200/70 p-1">
        {(['pending', 'history'] as const).map((item) => <button key={item} role="tab" aria-selected={view === item} onClick={() => setView(item)} className={cn('rounded-lg px-4 py-2 text-xs font-black capitalize', view === item ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600')}>{item}</button>)}
      </div>
    </div>
    {message && <div role={message.tone === 'error' ? 'alert' : 'status'} className={cn('rounded-xl border px-4 py-3 text-sm font-semibold', message.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}>{message.text}</div>}
    {requests.loading && !requests.data && <PageLoading label="Loading access requests…" />}
    {requests.error && <PageError error={requests.error} onRetry={requests.reload} />}
    {!requests.loading && !requests.error && visible.length === 0 && <div className={cn(card, 'p-8 text-center')}><ShieldCheck className="mx-auto size-8 text-slate-300" aria-hidden /><p className="mt-3 font-bold text-slate-700">{view === 'pending' ? 'No pending requests' : 'No reviewed requests yet'}</p><p className="mt-1 text-sm text-slate-500">{view === 'pending' ? 'New applications will appear here.' : 'Completed decisions will appear here.'}</p></div>}
    {visible.length > 0 && <>
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs font-black uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-4">Applicant</th><th className="px-5 py-4">Submitted</th><th className="px-5 py-4">Status</th>{view === 'history' && <><th className="px-5 py-4">Reviewer</th><th className="px-5 py-4">Reviewed</th></>}<th className="px-5 py-4 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{visible.map((request) => <RequestRow key={request.id} request={request} history={view === 'history'} highlighted={highlight?.id === request.id} onDecision={(status) => setDecision({ request, status })} />)}</tbody>
        </table>
      </div>
      <div className="md:hidden space-y-3">{visible.map((request) => <RequestCard key={request.id} request={request} history={view === 'history'} highlighted={highlight?.id === request.id} onDecision={(status) => setDecision({ request, status })} />)}</div>
    </>}
    {decision && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.currentTarget === event.target && !saving) setDecision(null); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="decision-title" aria-describedby="decision-description" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <h3 id="decision-title" className="font-display text-xl font-black text-slate-950">{decision.status === 'approved' ? 'Approve' : 'Reject'} admin access?</h3>
        <p id="decision-description" className="mt-2 text-sm leading-6 text-slate-600">This will mark the request from <strong>{decision.request.name}</strong> as {decision.status}. The server will record you as the reviewer.</p>
        <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2"><button autoFocus disabled={saving} onClick={() => setDecision(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-50">Cancel</button><button disabled={saving} onClick={confirmDecision} className={cn('rounded-xl px-4 py-2.5 text-sm font-black text-white disabled:cursor-wait disabled:opacity-60', decision.status === 'approved' ? 'bg-emerald-700' : 'bg-red-700')}>{saving ? 'Saving…' : `Confirm ${decision.status === 'approved' ? 'approval' : 'rejection'}`}</button></div>
      </div>
    </div>}
  </section>;
}

const statusLabel = (request: AdminAccessRequest) => <span className={cn('inline-flex rounded-full border px-2.5 py-1 text-xs font-black capitalize', request.status === 'pending' ? 'border-amber-300 bg-amber-50 text-amber-800' : request.status === 'approved' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800')}>{request.status}</span>;
const RequestActions = ({ request, onDecision }: { request: AdminAccessRequest; onDecision: (status: 'approved' | 'rejected') => void }) => request.status === 'pending' ? <div className="flex flex-wrap justify-end gap-2">{request.phone && !request.email_verified_at && <span className="self-center text-xs text-slate-500">Awaiting email verification</span>}<button disabled={Boolean(request.phone && !request.email_verified_at)} onClick={() => onDecision('approved')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-3 py-2 text-xs font-black text-emerald-800 enabled:hover:bg-emerald-50 disabled:opacity-50"><CheckIcon className="size-3.5" aria-hidden />Approve</button><button onClick={() => onDecision('rejected')} className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-xs font-black text-red-800 hover:bg-red-50"><X className="size-3.5" aria-hidden />Reject</button></div> : <span className="text-xs text-slate-400">Completed</span>;

function RequestRow({ request, history, highlighted, onDecision }: { request: AdminAccessRequest; history: boolean; highlighted: boolean; onDecision: (status: 'approved' | 'rejected') => void }) {
  return <tr id={`access-request-row-${request.id}`} className={cn(highlighted && 'bg-amber-50 ring-2 ring-inset ring-amber-300')}><td className="px-5 py-4"><strong className="block text-slate-900">{request.name}</strong><span className="block text-slate-500">{request.email}</span>{request.phone && <span className="block text-xs text-slate-400">+91 {request.phone}</span>}</td><td className="px-5 py-4 text-slate-600">{date(request.submitted_at)}</td><td className="px-5 py-4">{statusLabel(request)}</td>{history && <><td className="px-5 py-4 text-slate-600">{request.reviewer_name ?? '—'}</td><td className="px-5 py-4 text-slate-600">{date(request.reviewed_at)}</td></>}<td className="px-5 py-4 text-right"><RequestActions request={request} onDecision={onDecision} /></td></tr>;
}

function RequestCard({ request, history, highlighted, onDecision }: { request: AdminAccessRequest; history: boolean; highlighted: boolean; onDecision: (status: 'approved' | 'rejected') => void }) {
  return <article id={`access-request-card-${request.id}`} className={cn(card, 'p-4', highlighted && 'ring-2 ring-amber-400')}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-black text-slate-900">{request.name}</h3><a className="block truncate text-sm text-slate-600 underline" href={`mailto:${request.email}`}>{request.email}</a>{request.phone && <a className="block text-xs text-slate-500" href={`tel:+91${request.phone}`}>+91 {request.phone}</a>}</div>{statusLabel(request)}</div><dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs font-bold text-slate-400">Submitted</dt><dd className="mt-1 text-slate-700">{date(request.submitted_at)}</dd></div>{history && <><div><dt className="text-xs font-bold text-slate-400">Reviewer</dt><dd className="mt-1 text-slate-700">{request.reviewer_name ?? '—'}</dd></div><div><dt className="text-xs font-bold text-slate-400">Reviewed</dt><dd className="mt-1 text-slate-700">{date(request.reviewed_at)}</dd></div></>}</dl><div className="mt-4 border-t border-slate-100 pt-4"><RequestActions request={request} onDecision={onDecision} /></div></article>;
}

const BOOKING_FILTERS = ['pending', 'confirmed', 'unavailable', 'completed', 'cancelled'] as const;
// Mirrors the backend's allowed booking status changes.
const BOOKING_ACTIONS: Record<MentorshipBookingStatus, { to: typeof BOOKING_FILTERS[number]; label: string }[]> = {
  pending: [
    { to: 'confirmed', label: 'confirm' },
    { to: 'unavailable', label: 'mentor unavailable' },
    { to: 'cancelled', label: 'cancel' },
  ],
  unavailable: [
    { to: 'confirmed', label: 'confirm' },
    { to: 'pending', label: 'back to pending' },
    { to: 'cancelled', label: 'cancel' },
  ],
  confirmed: [
    { to: 'completed', label: 'complete' },
    { to: 'unavailable', label: 'mentor unavailable' },
    { to: 'cancelled', label: 'cancel' },
  ],
  completed: [],
  cancelled: [],
  rejected: [],
};
const BOOKINGS_PAGE = 25;
const BOOKING_COLUMNS = ['Student Name', 'Email', 'Mobile Number', 'Purpose', 'Description', 'Price', 'Date', 'Time', 'Status', 'Action'] as const;
const bookingCell = 'min-w-0 py-1 xl:py-3 xl:pr-3 max-xl:grid max-xl:grid-cols-[6.5rem_minmax(0,1fr)] max-xl:gap-2 max-xl:before:font-bold max-xl:before:text-slate-500 max-xl:before:content-[attr(data-label)]';
const clock = (value: string) => value.slice(0, 5);
const day = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// Start times every 30 minutes from 10:00 (the server checks the session ends by 22:00).
const START_TIMES = Array.from({ length: 12 }, (_, i) => `${String(10 + i).padStart(2, '0')}:00`);

/** Every student's mentorship booking, with their contact details for arranging sessions by email. */
function Mentorship() {
  const [status, setStatus] = useState<typeof BOOKING_FILTERS[number] | ''>('');
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const closeBooking = useCallback(() => setOpenId(null), []);
  const bookings = useApi(async () => ({
    ...await adminApi.bookings(status, offset, BOOKINGS_PAGE),
    status,
    offset,
  }), [status, offset]);
  useMentorshipRefresh(bookings.reload, true, bookings.loading);
  const page = bookings.data?.status === status && bookings.data.offset === offset ? bookings.data : null;
  const items = page?.items ?? [];
  const total = page?.total ?? 0;

  return (
    <div className="space-y-6">
      <div className={cn(card, 'p-4 sm:p-6')}>
        <SectionTitle
          action={
            <select
              aria-label="Filter by status"
              className={cn(inputClass, 'w-auto max-w-full py-1.5 text-xs')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as typeof status);
                setOffset(0);
                setOpenId(null);
              }}
            >
              <option value="">All statuses</option>
              {BOOKING_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {mentorshipStatuses[s].label}
                </option>
              ))}
            </select>
          }
        >
          Mentorship bookings
        </SectionTitle>
        <p className="text-xs text-slate-500 -mt-2 mb-4">
          When a mentor is not available, mark the booking &ldquo;mentor unavailable&rdquo;, email the student yourself to agree another time, then move the booking to that time. No email is sent automatically.
        </p>
        {bookings.error && page && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" role="status">
            <span>Bookings could not be refreshed.</span>
            <button type="button" onClick={bookings.reload} className={cn(actionButton, 'border-slate-200')}>Retry</button>
          </div>
        )}
        {bookings.loading && !page ? (
          <PageLoading />
        ) : bookings.error && !page ? (
          <PageError error={bookings.error} onRetry={bookings.reload} />
        ) : items.length === 0 ? (
          <div className="space-y-3 text-sm text-slate-500">
            <p>{offset ? 'No bookings on this page.' : status ? 'No bookings with this status.' : 'No bookings yet.'}</p>
            {offset > 0 && <button className={cn(actionButton, 'border-slate-200')} onClick={() => setOffset(Math.max(0, offset - BOOKINGS_PAGE))}>Previous</button>}
          </div>
        ) : (
          <>
            <div className="min-w-0">
              <table aria-label="Mentorship bookings" className="w-full text-sm text-left max-xl:block">
                <thead className="max-xl:sr-only">
                  <tr className="text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100">
                    {BOOKING_COLUMNS.map((h) => (
                      <th key={h} scope="col" className="py-2 pr-4 font-black">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="max-xl:block max-xl:space-y-3">
                  {items.map((b) => {
                    const completedOn = formatMentorshipCompletion(b);
                    const values = {
                      'Student Name': <strong className="text-slate-900">{b.student_name}</strong>,
                      Email: <a href={`mailto:${b.student_email}`} className="break-all text-fly-blue hover:underline">{b.student_email}</a>,
                      'Mobile Number': b.student_mobile ?? '—',
                      Purpose: <strong>{b.purpose_name}</strong>,
                      Description: <span className="line-clamp-2 text-slate-500" title={b.purpose_description}>{b.purpose_description}</span>,
                      Price: rupees(b.amount),
                      Date: day(b.session_date),
                      Time: `${clock(b.start_time)}–${clock(b.end_time)}`,
                      Status: <div>
                        <MentorshipStatusBadge status={b.booking_status} />
                        {completedOn && <time dateTime={b.completed_at ?? undefined} className="mt-1 block text-xs text-slate-500">{completedOn}</time>}
                      </div>,
                      Action: <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`View booking of ${b.student_name}`}
                        onClick={(event) => { event.currentTarget.focus(); setOpenId(b.id); }}
                        className={cn(actionButton, 'min-h-11 w-fit border-slate-200 text-slate-600')}
                      >
                        View
                      </button>,
                    };
                    return (
                      <tr key={b.id} className={cn('border-b border-slate-100 align-top max-xl:grid max-xl:gap-x-4 max-xl:rounded-xl max-xl:border max-xl:p-3 md:max-xl:grid-cols-2', openId === b.id && 'bg-amber-50/40')}>
                        {BOOKING_COLUMNS.map((column) => (
                          <td key={column} data-label={column} className={cn(bookingCell, 'wrap-break-word')}>{values[column]}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 mt-4 text-xs text-slate-500">
              <span>
                {offset + 1}–{offset + items.length} of {total}
              </span>
              <div className="flex gap-2">
                <button className={cn(actionButton, 'border-slate-200')} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - BOOKINGS_PAGE))}>
                  previous
                </button>
                <button className={cn(actionButton, 'border-slate-200')} disabled={offset + BOOKINGS_PAGE >= total} onClick={() => setOffset(offset + BOOKINGS_PAGE)}>
                  next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      {openId && (
        <BookingDetailsModal onClose={closeBooking}>
          <MentorshipBookingRecord key={openId} id={openId} onChanged={bookings.reload} inModal />
        </BookingDetailsModal>
      )}
    </div>
  );
}

function BookingDetailsModal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const backdropPointer = useRef(false);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const controls = Array.from(
        panel.current.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
      ).filter((control) => !control.matches(':disabled') && control.tabIndex >= 0);
      const active = document.activeElement;
      if (!controls.includes(active as HTMLElement) || active === (event.shiftKey ? controls[0] : controls.at(-1))) {
        event.preventDefault();
        (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 p-3 sm:p-6"
      onPointerDown={(event) => { backdropPointer.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (backdropPointer.current && event.target === event.currentTarget) onClose();
        backdropPointer.current = false;
      }}
    >
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="booking-modal-title" className="flex max-h-[90dvh] w-full min-w-0 max-w-3xl flex-col rounded-2xl bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
          <h2 id="booking-modal-title" className="font-display text-xl font-black text-slate-950">Mentorship booking</h2>
          <button ref={closeButton} type="button" onClick={onClose} aria-label="Close booking details" className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-slate-100">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">{children}</div>
        <footer className="flex shrink-0 justify-end border-t border-slate-200 px-4 py-3 sm:px-6">
          <button type="button" onClick={onClose} className={cn(actionButton, 'min-h-11 border-slate-200 px-5 text-slate-700 hover:bg-slate-100')}>Close</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function MentorshipBookingRecord({ id, onChanged, inModal = false }: { id: string; onChanged?: () => void; inModal?: boolean }) {
  const booking = useApi(() => adminApi.booking(id), [id]);
  useMentorshipRefresh(booking.reload, true, booking.loading);
  if (booking.error) return <NotificationError error={booking.error} onRetry={booking.reload} />;
  if (!booking.data) return inModal
    ? <p role="status" className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">Loading booking…</p>
    : <PageLoading label="Loading booking…" />;
  const record = booking.data;
  return (
    <BookingDetails
      key={`${record.id}-${record.booking_status}-${record.session_date}-${record.start_time}-${record.meeting_link}`}
      booking={record}
      inModal={inModal}
      onChanged={() => { booking.reload(); onChanged?.(); }}
    />
  );
}

type BookingUpdate = Parameters<typeof adminApi.updateBooking>[1];

function BookingDetails({ booking: b, onChanged, inModal }: { booking: MentorshipBooking; onChanged: () => void; inModal: boolean }) {
  const { busy, error, run, setError } = useAction(onChanged);
  const [link, setLink] = useState(b.meeting_link ?? '');
  const [move, setMove] = useState({ session_date: b.session_date, start_time: clock(b.start_time) });
  const [pendingUpdate, setPendingUpdate] = useState<{ body: BookingUpdate; question: string } | null>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const updateTrigger = useRef<HTMLElement | null>(null);
  const canMove = ['pending', 'unavailable', 'confirmed'].includes(b.booking_status);
  const completedOn = formatMentorshipCompletion(b);
  const update = (body: BookingUpdate) => run(b.id, () => adminApi.updateBooking(b.id, body));

  useEffect(() => {
    if (pendingUpdate) backButton.current?.focus();
  }, [pendingUpdate]);

  const requestUpdate = (body: BookingUpdate, question: string) => {
    if (busy) return;
    if (!inModal) {
      if (body.booking_status !== 'cancelled' || window.confirm(question)) void update(body);
      return;
    }
    updateTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError(null);
    setPendingUpdate({ body, question });
  };

  const dismissConfirmation = () => {
    setPendingUpdate(null);
    setError(null);
    updateTrigger.current?.focus();
  };

  return (
    <section aria-label={`Booking of ${b.student_name}`} className={cn('space-y-5', !inModal && [card, 'p-4 sm:p-6'])}>
      <SectionTitle action={<MentorshipStatusBadge status={b.booking_status} />}>Booking details</SectionTitle>
      {error && !pendingUpdate && <InlineMessage tone="error">{error}</InlineMessage>}
      <dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3 text-sm">
        {(
          [
            ['Student', b.student_name],
            ['Email', b.student_email],
            ['Mobile', b.student_mobile],
            ['Mentor', b.mentor?.name],
            ['Booked on', date(b.created_at)],
            ['Purpose', b.purpose_name],
            ['Price', rupees(b.amount)],
            ['Date', day(b.session_date)],
            ['Time', `${clock(b.start_time)}–${clock(b.end_time)} IST (${b.duration_minutes} min)`],
            ['Payment', b.payment_status === 'not_required' ? 'No online payment' : b.payment_status],
            ['Completed on', completedOn],
          ]
        ).filter(([, value]) => value).map(([label, value]) => (
          <div key={label}>
            <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</dt>
            <dd className="font-semibold text-slate-900 wrap-break-word">{value}</dd>
          </div>
        ))}
        <div className="sm:col-span-2 lg:col-span-4">
          <dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">Description</dt>
          <dd className="text-slate-700 whitespace-pre-line wrap-break-word">{b.purpose_description}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2">
        <a href={`mailto:${b.student_email}`} className={cn(actionButton, 'border-slate-200 text-slate-600')}>
          email student
        </a>
        {(BOOKING_ACTIONS[b.booking_status] ?? []).map((action) => (
          <button
            type="button"
            key={action.to}
            disabled={busy === b.id}
            onClick={() => requestUpdate(
              { booking_status: action.to },
              action.to === 'cancelled' ? 'Cancel this booking?' : `Change the status to ${mentorshipStatuses[action.to].label}?`,
            )}
            className={cn(
              actionButton,
              action.to === 'cancelled' || action.to === 'unavailable' ? 'border-red-200 text-red-600' : 'border-emerald-200 text-emerald-700'
            )}
          >
            {action.label}
          </button>
        ))}
      </div>

      {canMove && (
        <form
          aria-label="Move booking"
          className="grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end border-t border-slate-100 pt-4"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            requestUpdate(
              { session_date: move.session_date, start_time: `${move.start_time}:00` },
              `Move this booking to ${day(move.session_date)} at ${move.start_time} IST?`,
            );
          }}
        >
          <Field label="New date">
            <input type="date" required className={inputClass} value={move.session_date} onChange={(e) => setMove({ ...move, session_date: e.target.value })} />
          </Field>
          <Field label="Start time (IST)">
            <select className={inputClass} value={move.start_time} onChange={(e) => setMove({ ...move, start_time: e.target.value })}>
              {START_TIMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Length</div>
            <div className="min-h-11 flex items-center text-sm font-semibold text-slate-600">60 minutes</div>
          </div>
          <button className={primaryButton} disabled={busy === b.id}>
            Move booking
          </button>
        </form>
      )}

      {canMove && (
        <form
          aria-label="Meeting link"
          className="flex flex-wrap gap-3 items-end"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const meetingLink = link.trim() || null;
            requestUpdate({ meeting_link: meetingLink }, meetingLink ? `Save this meeting link? ${meetingLink}` : 'Remove the meeting link?');
          }}
        >
          <Field label="Meeting link" className="flex-1 min-w-56">
            <input type="url" className={inputClass} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://meet.google.com/..." />
          </Field>
          <button className={cn(actionButton, 'border-slate-200 text-slate-600 py-2')} disabled={busy === b.id}>
            save link
          </button>
        </form>
      )}

      {pendingUpdate && (
        <div aria-labelledby="booking-update-title" role="region" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 id="booking-update-title" className="text-sm font-bold text-slate-900">Confirm booking update</h3>
          <p id="booking-update-question" className="text-sm text-slate-700 wrap-break-word">{pendingUpdate.question}</p>
          {error && <InlineMessage tone="error">{error}</InlineMessage>}
          <div className="flex flex-wrap justify-end gap-2">
            <button ref={backButton} type="button" aria-describedby="booking-update-question" onClick={dismissConfirmation} disabled={Boolean(busy)} className={cn(actionButton, 'min-h-11 border-slate-200 px-4')}>
              Go back
            </button>
            <button type="button" aria-describedby="booking-update-question" onClick={async () => { if (!busy && await update(pendingUpdate.body)) dismissConfirmation(); }} disabled={Boolean(busy)} className={cn(primaryButton, 'min-h-11')}>
              {busy ? 'Saving…' : 'OK'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Plans() {
  const plans = useApi(adminApi.plans);
  const { busy, error, run } = useAction(plans.reload);
  if (plans.loading && !plans.data) return <PageLoading />;
  if (plans.error) return <PageError error={plans.error} onRetry={plans.reload} />;
  return (
    <div className="grid lg:grid-cols-[1fr_22rem] gap-6 items-start">
      <div className={cn(card, 'p-6 space-y-4')}>
        {error && <InlineMessage tone="error">{error}</InlineMessage>}
        {(plans.data ?? []).map((plan) => (
          <div key={plan.id} className="flex flex-wrap items-center justify-between gap-4 border border-slate-100 rounded-xl p-5">
            <div className="text-sm">
              <div className="font-black text-slate-900">
                {plan.name} <span className="text-slate-400 font-bold">({plan.code})</span>
              </div>
              <div className="text-slate-500">
                {rupees(plan.price)} · {plan.duration_days} days · {plan.trial_days ? `${plan.trial_days}-day trial` : 'no trial'}
              </div>
            </div>
            <button
              disabled={busy === plan.id}
              onClick={() => run(plan.id, () => adminApi.updatePlan(plan.id, { is_active: !plan.is_active }))}
              className={cn(actionButton, plan.is_active ? 'border-emerald-200 text-emerald-700 bg-emerald-50' : 'border-slate-200 text-slate-500')}
            >
              {plan.is_active ? 'active' : 'inactive'}
            </button>
          </div>
        ))}
        {(plans.data ?? []).length === 0 && <p className="text-sm text-slate-400">No plans yet.</p>}
      </div>
      <NewPlan onCreated={plans.reload} />
    </div>
  );
}

function NewPlan({ onCreated }: { onCreated: () => void }) {
  const empty = { code: '', name: '', description: '', price: '', duration_days: '30', trial_days: '0', is_active: true };
  const [form, setForm] = useState(empty);
  const { busy, error, run } = useAction(onCreated);

  const create = (e: FormEvent) => {
    e.preventDefault();
    run('new', () =>
      adminApi.createPlan({
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: form.price,
        duration_days: Number(form.duration_days),
        trial_days: Number(form.trial_days),
        is_active: form.is_active,
      })
    ).then((ok) => ok && setForm(empty));
  };

  return (
    <form onSubmit={create} className={cn(card, 'p-5 space-y-3')}>
      <SectionTitle>New plan</SectionTitle>
      {error && <InlineMessage tone="error">{error}</InlineMessage>}
      <div className="grid grid-cols-3 gap-2">
        <Field label="Code">
          <input className={inputClass} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required placeholder="PRO-YEARLY" />
        </Field>
        <Field label="Name" className="col-span-2">
          <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Pro Yearly" />
        </Field>
      </div>
      <Field label="Description">
        <input className={inputClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Price (₹)">
          <input type="number" min={0} step="0.01" className={inputClass} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
        </Field>
        <Field label="Days">
          <input type="number" min={1} className={inputClass} value={form.duration_days} onChange={(e) => setForm({ ...form, duration_days: e.target.value })} required />
        </Field>
        <Field label="Trial days">
          <input type="number" min={0} className={inputClass} value={form.trial_days} onChange={(e) => setForm({ ...form, trial_days: e.target.value })} required />
        </Field>
      </div>
      <Check label="Active (shown on Plans)" checked={form.is_active} onChange={(is_active) => setForm({ ...form, is_active })} />
      <button className={cn(primaryButton, 'w-full py-3')} disabled={busy === 'new' || !form.code.trim() || !form.name.trim() || form.price === ''}>
        Create plan
      </button>
    </form>
  );
}

function Payments({ highlight }: { highlight: string | null }) {
  const payments = useApi(adminApi.payments);
  const { busy, error, run } = useAction(payments.reload);
  const [refunding, setRefunding] = useState<string | null>(highlight);
  const [reason, setReason] = useState('');

  if (payments.loading && !payments.data) return <PageLoading />;
  if (payments.error) return <PageError error={payments.error} onRetry={payments.reload} />;

  const refund = (payment: Payment) => {
    if (!window.confirm(`Refund ${rupees(payment.amount)} through Razorpay? This also ends what the payment bought.`)) return;
    run(payment.id, () => adminApi.refundPayment(payment.id, reason.trim())).then((ok) => {
      if (ok) {
        setRefunding(null);
        setReason('');
      }
    });
  };

  return (
    <div className={cn(card, 'p-6 overflow-x-auto')}>
      {error && <div className="mb-4"><InlineMessage tone="error">{error}</InlineMessage></div>}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] font-black uppercase tracking-widest text-slate-400">
            <th className="py-3 pr-4">Created</th>
            <th className="py-3 pr-4">Amount</th>
            <th className="py-3 pr-4">Status</th>
            <th className="py-3 pr-4">Paid at</th>
            <th className="py-3">Refund</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {(payments.data ?? []).map((p) => (
            <tr key={p.id} className={cn(p.id === highlight && 'bg-amber-50/60')}>
              <td className="py-3 pr-4 text-slate-600">{date(p.created_at)}</td>
              <td className="py-3 pr-4 font-bold text-slate-900">{rupees(p.amount)}</td>
              <td className="py-3 pr-4 uppercase text-[10px] font-black tracking-widest text-slate-500">{p.status}</td>
              <td className="py-3 pr-4 text-slate-600">{date(p.paid_at)}</td>
              <td className="py-3 text-slate-600 min-w-56">
                {p.status === 'refunded' ? (
                  <span className="text-xs">
                    {date(p.refunded_at)}
                    <br />
                    <span className="text-slate-400">{p.refund_reason}</span>
                  </span>
                ) : p.status === 'paid' && refunding === p.id ? (
                  <div className="flex flex-wrap gap-2">
                    <input
                      aria-label="Refund reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={500}
                      placeholder="Reason (sent to Razorpay)"
                      className="bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg text-xs w-48"
                    />
                    <button disabled={busy === p.id || reason.trim().length < 3} onClick={() => refund(p)} className={cn(actionButton, 'border-red-200 text-red-600')}>
                      {busy === p.id ? 'refunding…' : 'confirm refund'}
                    </button>
                    <button onClick={() => setRefunding(null)} className={cn(actionButton, 'border-slate-200 text-slate-500')}>
                      cancel
                    </button>
                  </div>
                ) : p.status === 'paid' ? (
                  <button onClick={() => setRefunding(p.id)} className={cn(actionButton, 'border-slate-200 text-slate-600')}>
                    refund
                  </button>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(payments.data ?? []).length === 0 && <p className="text-sm text-slate-400 py-6">No payments yet.</p>}
    </div>
  );
}
