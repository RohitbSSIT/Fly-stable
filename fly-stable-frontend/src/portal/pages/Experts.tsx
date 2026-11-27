import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { m, AnimatePresence } from 'motion/react';
import { Calendar, X, CheckCircle2, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/utils';
import {
  ApiError,
  mentorshipApi,
  type MentorshipBooking,
  type MentorshipBookingWindow,
  type MentorshipPurpose,
} from '@/lib/api';
import { useAuth } from '@/lib/auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { useMentorshipRefresh } from '../hooks/useMentorshipRefresh';
import { createRequestTicket } from '@/lib/requestTicket';
import { MentorshipStatusBadge, formatMentorshipCompletion } from '../components/common/MentorshipStatus';
import { InlineMessage, PageError, PageLoading } from '../components/common/PageState';

const rupees = (value: string) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const time = (value: string) => {
  const [h, min] = value.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
// Dates are handled as YYYY-MM-DD strings (the booking window comes from the server in IST), so the
// browser's own time zone never shifts a day.
const parse = (iso: string) => {
  const [y, mo, d] = iso.split('-').map(Number);
  return { y, mo, d };
};
const iso = (y: number, mo: number, d: number) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const longDate = (value: string) => {
  const { y, mo, d } = parse(value);
  return new Date(Date.UTC(y, mo - 1, d)).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
const shortDate = (value: string) => {
  const { y, mo, d } = parse(value);
  return new Date(Date.UTC(y, mo - 1, d)).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const SESSION_DURATION_MINUTES = 60 as const;

/** One booking from a notification link: a missing one (or another student's) shows "Booking not found". */
async function findStudentBooking(id: string) {
  try {
    return [await mentorshipApi.myBooking(id)];
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

export default function Experts() {
  const [params] = useSearchParams();
  const bookingId = params.get('booking');
  const { user } = useAuth();
  const isStudent = user?.role === 'student';
  const purposes = useApi(mentorshipApi.purposes);
  const bookings = useApi(() => {
    if (!isStudent) return Promise.resolve([]);
    return bookingId ? findStudentBooking(bookingId) : mentorshipApi.myBookings();
  }, [isStudent, user?.id, bookingId]);
  useMentorshipRefresh(bookings.reload, isStudent, bookings.loading);
  const [selected, setSelected] = useState<MentorshipPurpose | null>(null);

  if (bookingId && isStudent) {
    if (bookings.error) return <PageError error={bookings.error} onRetry={bookings.reload} />;
    if (!bookings.data) return <PageLoading label="Loading your booking…" />;
    const booking = bookings.data.find((item) => item.id === bookingId);
    return (
      <section className="mx-auto max-w-5xl space-y-4 px-4 py-8">
        <Link to="/experts" className="text-sm font-semibold text-blue-800 hover:underline">Back to mentorship</Link>
        {booking
          ? <MyBookings bookings={[booking]} loading={false} error={null} onChanged={bookings.reload} />
          : <p className="text-sm text-slate-700">Booking not found.</p>}
      </section>
    );
  }
  if (purposes.loading) return <PageLoading label="Loading mentorship options..." />;
  if (purposes.error) return <PageError error={purposes.error} onRetry={purposes.reload} />;

  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      <section className="bg-white border-b border-slate-200 px-8 py-20 lg:py-24">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 text-fly-blue font-black uppercase tracking-[0.3em] text-[10px] mb-6 bg-blue-50 px-4 py-2 rounded-full border border-blue-100">
            One-to-one Sessions
          </div>
          <h1 className="text-5xl lg:text-7xl font-display font-black text-slate-900 tracking-tighter mb-8 italic">Elite Mentorship.</h1>
          <p className="text-xl text-slate-500 font-bold max-w-2xl mx-auto leading-relaxed border-l-4 border-fly-gold pl-8 text-left italic">
            Choose what you need help with, then pick a date in the next month and a time between 10 AM and 10 PM. We confirm every session personally.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 py-20 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
        {(purposes.data ?? []).map((purpose) => (
          <article
            key={purpose.id}
            aria-label={purpose.name}
            className="bg-white border border-slate-200 rounded-[3rem] p-10 group hover:border-fly-blue hover:shadow-2xl transition-all duration-500 flex flex-col"
          >
            <h3 className="text-3xl font-bold text-slate-900 mb-4 font-display tracking-tighter leading-none italic break-words">{purpose.name}</h3>
            <p className="text-sm text-slate-600 font-semibold mb-8 whitespace-pre-line">{purpose.description}</p>
            <div className="mt-auto pt-8 border-t border-slate-50 flex items-center justify-between gap-4">
              <div className="flex flex-col">
                <span className="text-3xl font-display font-black text-slate-900 tracking-tighter leading-none italic">{rupees(purpose.price)}</span>
                <span className="text-[9px] uppercase font-black text-slate-300 mt-1 tracking-widest">/ session</span>
              </div>
              {isStudent && (
                <button
                  onClick={() => setSelected(purpose)}
                  aria-label={`Book a ${purpose.name} session`}
                  className="bg-slate-900 text-white px-6 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center gap-3 hover:bg-fly-blue transition-all"
                >
                  <Calendar className="w-4 h-4" /> Book Session
                </button>
              )}
            </div>
          </article>
        ))}
        {(purposes.data ?? []).length === 0 && (
          <p className="col-span-full text-center text-slate-400 font-bold uppercase tracking-widest text-[10px]">
            No mentorship sessions are open for booking right now.
          </p>
        )}
      </div>

      {isStudent && (
        <MyBookings bookings={bookings.data ?? []} loading={bookings.loading} error={bookings.error?.message ?? null} onChanged={bookings.reload} />
      )}

      <AnimatePresence>
        {selected && <BookingModal purpose={selected} onClose={() => setSelected(null)} onBooked={bookings.reload} />}
      </AnimatePresence>
    </div>
  );
}

function BookingModal({ purpose, onClose, onBooked }: { purpose: MentorshipPurpose; onClose: () => void; onBooked: () => void }) {
  const bookingWindow = useApi(mentorshipApi.window);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [booked, setBooked] = useState<MentorshipBooking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slots = useApi(
    () => (day ? mentorshipApi.availability(purpose.id, day, SESSION_DURATION_MINUTES) : Promise.resolve([])),
    [purpose.id, day]
  );
  const slot = (slots.data ?? []).find((s) => s.start_time === start && s.available);

  const [ticket] = useState(createRequestTicket);

  const pickDay = (value: string) => {
    setDay(value);
    setStart(null);
    setConfirming(false);
  };
  const confirm = async () => {
    if (!day || !slot || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = { purpose_id: purpose.id, session_date: day, start_time: slot.start_time, duration_minutes: SESSION_DURATION_MINUTES };
      // Same ticket if this exact booking is retried (e.g. the reply was lost), so it is created once.
      setBooked(await mentorshipApi.book(body, ticket.keyFor(body)));
      ticket.reset();
      onBooked();
    } catch (err) {
      // Most often the time was taken a moment ago: show the fresh availability.
      setError((err as Error).message);
      setConfirming(false);
      setStart(null);
      slots.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <m.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="w-full max-w-2xl bg-white rounded-[2.5rem] p-6 md:p-10 shadow-2xl relative max-h-[92vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={`Book a ${purpose.name} session`}
      >
        <button onClick={onClose} className="absolute top-6 right-6 p-2 rounded-xl bg-slate-50 text-slate-400 hover:text-slate-900" aria-label="Close">
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-2xl font-display font-black text-slate-900 italic tracking-tight mb-1 pr-12">{purpose.name}</h3>
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-8">{rupees(purpose.price)} per session</p>

        {error && <div className="mb-6"><InlineMessage tone="error">{error}</InlineMessage></div>}

        {booked ? (
          <div className="text-center py-6" role="status">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-4" />
            <h4 className="text-xl font-black text-slate-900 mb-2">Session requested</h4>
            <p className="text-sm text-slate-600 mb-1">
              {booked.purpose_name} · {longDate(booked.session_date)} · {time(booked.start_time)} IST
            </p>
            <p className="text-sm text-slate-500 mb-8">We will confirm it, or email you to agree another time if the mentor is not available.</p>
            <button onClick={onClose} className="bg-slate-900 text-white px-10 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest">
              Done
            </button>
          </div>
        ) : bookingWindow.loading ? (
          <p className="text-sm text-slate-400">Loading dates...</p>
        ) : bookingWindow.error || !bookingWindow.data ? (
          <PageError error={bookingWindow.error!} onRetry={bookingWindow.reload} />
        ) : confirming && day && slot ? (
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-4">Check and confirm</div>
            <dl className="bg-slate-50 border border-slate-100 rounded-2xl p-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm mb-8">
              <dt className="font-black text-slate-400 uppercase text-[10px] tracking-widest pt-0.5">Purpose</dt>
              <dd className="font-bold text-slate-900">{purpose.name}</dd>
              <dt className="font-black text-slate-400 uppercase text-[10px] tracking-widest pt-0.5">Date</dt>
              <dd className="font-bold text-slate-900">{longDate(day)}</dd>
              <dt className="font-black text-slate-400 uppercase text-[10px] tracking-widest pt-0.5">Time</dt>
              <dd className="font-bold text-slate-900">
                {time(slot.start_time)} IST
              </dd>
              <dt className="font-black text-slate-400 uppercase text-[10px] tracking-widest pt-0.5">Price</dt>
              <dd className="font-bold text-slate-900">{rupees(purpose.price)}</dd>
            </dl>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => setConfirming(false)}
                disabled={busy}
                className="sm:w-40 bg-white border-2 border-slate-200 text-slate-700 p-4 rounded-2xl text-[10px] font-black uppercase tracking-widest"
              >
                Back
              </button>
              <button
                onClick={confirm}
                disabled={busy}
                className="flex-1 bg-slate-900 text-white p-4 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-fly-blue disabled:opacity-40"
              >
                {busy ? 'Booking...' : 'Confirm Booking'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-8 text-sm font-semibold text-slate-500">Each session is 60 minutes.</p>

            <MonthCalendar range={bookingWindow.data} selected={day} onSelect={pickDay} />

            {day && (
              <div className="mt-8">
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
                  Times on {shortDate(day)} (IST)
                </div>
                {slots.loading ? (
                  <p className="text-sm text-slate-400">Checking availability...</p>
                ) : slots.error ? (
                  <InlineMessage tone="error">{slots.error.message}</InlineMessage>
                ) : !(slots.data ?? []).some((s) => s.available) ? (
                  <p className="text-sm text-slate-500">No times are free on this day for a 60-minute session. Please choose another day.</p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Start time">
                    {(slots.data ?? []).map((s) => (
                      <button
                        key={s.start_time}
                        type="button"
                        role="radio"
                        aria-checked={start === s.start_time}
                        disabled={!s.available}
                        aria-label={`${time(s.start_time)}${s.available ? '' : ', unavailable'}`}
                        onClick={() => setStart(s.start_time)}
                        className={cn(
                          'p-3 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1',
                          !s.available
                            ? 'border-slate-50 bg-slate-50 text-slate-300 line-through cursor-not-allowed'
                            : start === s.start_time
                              ? 'border-fly-blue bg-blue-50 text-slate-900'
                              : 'border-slate-100 text-slate-600 hover:border-slate-300'
                        )}
                      >
                        <Clock className="w-3 h-3" aria-hidden /> {time(s.start_time)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={() => setConfirming(true)}
              disabled={!day || !slot}
              className="w-full mt-8 bg-slate-900 text-white p-5 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-fly-blue disabled:opacity-40"
            >
              {day && slot ? `Continue · ${shortDate(day)} at ${time(slot.start_time)}` : 'Choose a date and time'}
            </button>
          </>
        )}
      </m.div>
    </m.div>
  );
}

/** A month grid in which only the days of the booking window can be chosen. */
function MonthCalendar({ range, selected, onSelect }: { range: MentorshipBookingWindow; selected: string | null; onSelect: (day: string) => void }) {
  const first = parse(range.first_date);
  const last = parse(range.last_date);
  const [view, setView] = useState({ y: first.y, mo: first.mo });
  const months = useMemo(() => {
    const list: { y: number; mo: number }[] = [];
    for (let y = first.y, mo = first.mo; y < last.y || (y === last.y && mo <= last.mo); mo === 12 ? ((y += 1), (mo = 1)) : (mo += 1)) {
      list.push({ y, mo });
    }
    return list;
  }, [first.y, first.mo, last.y, last.mo]);
  const index = months.findIndex((month) => month.y === view.y && month.mo === view.mo);
  const daysInMonth = new Date(Date.UTC(view.y, view.mo, 0)).getUTCDate();
  const leading = (new Date(Date.UTC(view.y, view.mo - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const title = new Date(Date.UTC(view.y, view.mo - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => setView(months[index - 1])}
          disabled={index <= 0}
          aria-label="Previous month"
          className="p-2 rounded-xl border border-slate-200 text-slate-500 disabled:opacity-30"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-sm font-black text-slate-900" aria-live="polite">{title}</div>
        <button
          type="button"
          onClick={() => setView(months[index + 1])}
          disabled={index >= months.length - 1}
          aria-label="Next month"
          className="p-2 rounded-xl border border-slate-200 text-slate-500 disabled:opacity-30"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={`Choose a date, ${title}`}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name) => (
          <div key={name} className="text-[10px] font-black uppercase tracking-widest text-slate-400 py-1" aria-hidden>
            {name}
          </div>
        ))}
        {Array.from({ length: leading }, (_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const value = iso(view.y, view.mo, i + 1);
          const open = value >= range.first_date && value <= range.last_date;
          return (
            <button
              key={value}
              type="button"
              disabled={!open}
              aria-pressed={selected === value}
              aria-label={`${shortDate(value)}${open ? '' : ', not bookable'}`}
              onClick={() => onSelect(value)}
              className={cn(
                'aspect-square rounded-xl text-sm font-bold transition-all',
                !open
                  ? 'text-slate-200 cursor-not-allowed'
                  : selected === value
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-blue-50 border border-slate-100'
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MyBookings({
  bookings,
  loading,
  error: loadError,
  onChanged,
}: {
  bookings: MentorshipBooking[];
  loading: boolean;
  error: string | null;
  onChanged: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Read once per visit; the server decides whether a session can still be cancelled.
  const [now] = useState(() => Date.now());

  if (loading && bookings.length === 0) return null;
  if (!loadError && bookings.length === 0) return null;

  const cancel = async (bookingId: string) => {
    if (!window.confirm('Cancel this session?')) return;
    setBusyId(bookingId);
    setError(null);
    try {
      await mentorshipApi.cancel(bookingId);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4" aria-label="My sessions">
      <h3 className="text-xs font-black uppercase tracking-widest text-fly-gold mb-6">My Sessions</h3>
      {error && <div className="mb-4"><InlineMessage tone="error">{error}</InlineMessage></div>}
      {loadError && (
        <div className="mb-4 space-y-2">
          <InlineMessage tone="error">{loadError}</InlineMessage>
          <button type="button" onClick={onChanged} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-blue-800">Retry loading sessions</button>
        </div>
      )}
      <ul className="bg-white border border-slate-200 rounded-[2rem] divide-y divide-slate-100">
        {bookings.map((b) => {
          const upcoming = Date.parse(`${b.session_date}T${b.start_time}+05:30`) > now;
          const canCancel = upcoming && ['pending', 'unavailable', 'confirmed'].includes(b.booking_status);
          const completedOn = formatMentorshipCompletion(b);
          return (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-4 px-6 md:px-8 py-5">
              <div className="min-w-0">
                <div className="font-bold text-slate-900">{b.purpose_name}</div>
                <div className="text-xs text-slate-500 font-semibold">
                  {shortDate(b.session_date)} · {time(b.start_time)} IST · {rupees(b.amount)}
                </div>
                {completedOn && <p className="mt-1 text-xs text-slate-600">Completed on <time dateTime={b.completed_at ?? undefined}>{completedOn}</time></p>}
                {b.meeting_link && b.booking_status === 'confirmed' && (
                  <a href={b.meeting_link} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-fly-blue hover:underline">
                    Join Session
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <MentorshipStatusBadge status={b.booking_status} label={b.booking_status === 'unavailable' ? 'Mentor unavailable · we will email you' : undefined} />
                {canCancel && (
                  <button
                    onClick={() => cancel(b.id)}
                    disabled={busyId === b.id}
                    className="text-[10px] font-black uppercase tracking-widest text-red-600 hover:underline disabled:opacity-50"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
