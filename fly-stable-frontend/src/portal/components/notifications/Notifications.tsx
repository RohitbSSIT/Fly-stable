import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, CalendarClock, Check, ChevronLeft, CreditCard, Crown, Package, ShieldCheck } from 'lucide-react';
import { adminApi, mentorshipApi, type NotificationQuery, type PortalNotification, type ApiError } from '@/lib/api';
import { loginUrlFor } from '@/lib/auth/redirect';
import { useApi } from '../../hooks/useApi';
import { cn } from '../../lib/utils';
import { Field, card, inputClass, rupees } from '../../pages/admin/adminUi';
import { type NotificationFeed } from './useNotifications';
import { NotificationBell } from './NotificationBell';

const linkStyle = 'text-sm font-semibold text-blue-800 hover:underline disabled:text-slate-500 disabled:no-underline';
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const dateOnly = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });

const rentalStatuses: Record<string, string> = {
  pending: 'Request submitted', approved: 'Rental approved', shipped: 'Dispatched',
  returned: 'Returned', cancelled: 'Cancelled', rejected: 'Rejected',
};

export const statusLabel = (value: string) => value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
export const rentalStatusLabel = (status: string) => rentalStatuses[status] ?? statusLabel(status);
const paymentLabels: Record<string, string> = {
  paid: 'Payment successful', pending: 'Payment pending',
  failed: 'Payment failed', not_required: 'Payment not required', refunded: 'Refunded',
};
const metadataText = (item: PortalNotification, key: string) => {
  const value = item.metadata?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
};
const isPayment = (item: PortalNotification) => item.entity_type === 'payment' || item.event_type.includes('PAYMENT');
const isMentorship = (item: PortalNotification) => item.entity_type === 'mentorship_booking';
const isSubscription = (item: PortalNotification) => item.entity_type === 'subscription' || item.event_type === 'PLAN_SELECTED';
const isApproval = (item: PortalNotification) => item.entity_type === 'admin_access_request'
  || item.entity_type === 'student_application'
  || /(?:APPROV|REJECT|CONFIRM)/.test(item.event_type);

function metadataDate(item: PortalNotification, key: string, formatter = dateOnly) {
  const value = Date.parse(metadataText(item, key));
  return Number.isNaN(value) ? '' : formatter.format(value);
}

function productNames(item: PortalNotification) {
  const products = item.metadata?.products;
  return Array.isArray(products) ? products.flatMap((product) => (
    product && typeof product.product_name === 'string' ? [product.product_name] : []
  )).join(', ') : '';
}

function paymentLabel(item: PortalNotification) {
  const status = paymentStatusOf(item);
  return paymentLabels[status] ?? statusLabel(status);
}

function paymentStatusOf(item: PortalNotification) {
  const status = metadataText(item, 'payment_status').toLowerCase();
  return status === 'successful' ? 'paid' : status;
}

export function RecordFields({ fields }: { fields: [string, string][] }) {
  return (
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 wrap-break-word text-sm text-slate-700">
      {fields.filter(([, value]) => value).map(([label, value]) => (
        <div key={label} className="contents"><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

/** A live record behind a notification: the record now, `missing` when it was deleted, null if unavailable. */
type Live<T> = T | 'missing' | null;

async function live<T>(load: () => Promise<T>): Promise<Live<T>> {
  try {
    return await load();
  } catch (error) {
    if (isGone(error as ApiError)) return 'missing';
    if ((error as ApiError)?.status === 401) throw error;
    return null; // shown from the notification itself, marked as possibly out of date
  }
}

const isGone = (error: ApiError | null | undefined) => error?.status === 404 || error?.status === 410;

const PAYMENT_STATUS_NONE = 'Not started';

function NotificationDetails({ preview, feed }: { preview: PortalNotification; feed: NotificationFeed }) {
  const { source, audience } = feed;
  const details = useApi(async () => {
    const item = await source.notification(preview.id);
    const [booking, order] = await Promise.all([
      isMentorship(item)
        ? live(() => (audience === 'admin' ? adminApi.booking(item.entity_id) : mentorshipApi.myBooking(item.entity_id)))
        : Promise.resolve(null),
      audience === 'admin' && item.event_type === 'PLAN_SELECTED'
        ? live(() => adminApi.order(item.entity_id))
        : Promise.resolve(null),
    ]);
    return { item, booking, order };
  }, [preview.id, source, audience]);
  if (details.error) return <NotificationError error={details.error} onRetry={details.reload} />;
  if (!details.data) return <p role="status" className="mt-2 text-sm text-slate-600">Loading details…</p>;
  const { item } = details.data;
  const booking = typeof details.data.booking === 'object' ? details.data.booking : null;
  const order = typeof details.data.order === 'object' ? details.data.order : null;
  const missing = details.data.booking === 'missing' || details.data.order === 'missing';
  const stale = (isMentorship(item) && details.data.booking === null) || (audience === 'admin' && item.event_type === 'PLAN_SELECTED' && details.data.order === null);
  if (audience === 'admin' && item.request) {
    return <RecordFields fields={[
      ['Applicant', item.request.name], ['Email', item.request.email], ['Request status', statusLabel(item.request.status)],
    ]} />;
  }
  const amount = metadataText(item, 'amount') || metadataText(item, 'price');
  // What the record looked like when the notification was sent, shown next to its state now.
  const then = (key: string, now: string) => {
    const value = statusLabel(metadataText(item, key));
    return value && value !== now ? value : '';
  };
  const fields: [string, string][] = [
    ['Student', audience === 'admin' ? (booking?.student_name || metadataText(item, 'student_name')) : ''],
    ['Email', audience === 'admin' ? booking?.student_email ?? '' : ''],
    ['Phone', audience === 'admin' ? booking?.student_mobile ?? '' : ''],
    ['Amount', amount && Number.isFinite(Number(amount)) ? rupees(amount) : ''],
  ];
  if (item.event_type === 'PLAN_SELECTED' && audience === 'admin') {
    const paymentNow = order ? (order.payment_status ? paymentLabels[order.payment_status] ?? statusLabel(order.payment_status) : PAYMENT_STATUS_NONE) : '';
    fields.push(
      ['Plan', metadataText(item, 'plan_name')], ['Plan duration', daysLabel(metadataText(item, 'duration_days'))],
      ['Order status', order ? statusLabel(order.status) : ''], ['Payment status', paymentNow || paymentLabel(item)],
      ['Payment status when selected', order && paymentLabel(item) !== paymentNow ? paymentLabel(item) : ''],
      ['Selected on', metadataDate(item, 'selected_at', dateTime)], ['Order reference', item.entity_id],
    );
  } else if (isSubscription(item)) {
    const duration = durationInDays(item, 'starts_at', 'ends_at');
    fields.push(
      ['Payment status', paymentLabel(item)],
      ['Plan', metadataText(item, 'plan_name')], ['Subscription date', metadataDate(item, 'starts_at')],
      ['Expiry date', metadataDate(item, 'ends_at')], ['Subscription status', statusLabel(metadataText(item, 'subscription_status'))],
      ['Plan duration', daysLabel(duration)], ['Selected or purchased', metadataDate(item, 'selected_at') || metadataDate(item, 'purchased_at')],
    );
  } else if (isMentorship(item)) {
    const statusNow = booking ? statusLabel(booking.booking_status) : statusLabel(metadataText(item, 'booking_status'));
    const sessionDate = booking ? dateOnly.format(Date.parse(`${booking.session_date}T00:00:00+05:30`)) : metadataDate(item, 'session_date');
    const start = booking?.start_time ?? metadataText(item, 'start_time');
    const end = booking?.end_time ?? metadataText(item, 'end_time');
    fields.push(
      ['Mentor', metadataText(item, 'mentor_name')],
      ['Session type', booking?.purpose_name || metadataText(item, 'session_type') || metadataText(item, 'purpose_name')],
      ['Session date', sessionDate],
      ['Session time (IST)', [start.slice(0, 5), end.slice(0, 5)].filter(Boolean).join('–')],
      ['Booking status', statusNow],
      ['Status when notified', booking ? then('booking_status', statusNow) : ''],
      ['Session date when notified', booking && metadataDate(item, 'session_date') !== sessionDate ? metadataDate(item, 'session_date') : ''],
      ['Cancelled by', statusLabel(metadataText(item, 'cancelled_by'))],
      ['Booked on', booking ? dateTime.format(new Date(booking.created_at)) : metadataDate(item, 'created_at', dateTime) || dateTime.format(new Date(item.created_at))],
    );
  } else if (item.entity_type === 'rental_order') {
    const duration = metadataText(item, 'duration_days');
    fields.push(
      ['Payment status', paymentLabel(item)],
      ['Order', metadataText(item, 'order_number')], ['Product', productNames(item)],
      ['Duration', daysLabel(duration)],
      ['Rental start', metadataDate(item, 'start_date')], ['Rental end', metadataDate(item, 'end_date')],
      ['Rental status', rentalStatusLabel(metadataText(item, 'rental_status'))],
    );
  } else if (item.entity_type === 'student_application') {
    fields.push(['Application status', statusLabel(metadataText(item, 'application_status'))]);
  } else if (isPayment(item)) {
    fields.push(
      ['Payment status', paymentLabel(item)],
      ['Verified on', metadataDate(item, 'paid_at', dateTime)], ['Order reference', metadataText(item, 'order_id')],
    );
  } else {
    fields.push(['Payment status', paymentLabel(item)]);
  }
  fields.push(['Activity reference', item.entity_id]);
  return (
    <>
      {missing && <p className="mt-2 text-sm text-amber-800">This record no longer exists. The details below are from when the notification was sent.</p>}
      {stale && <p className="mt-2 text-sm text-slate-600">The current details could not be loaded. The details below are from when the notification was sent.</p>}
      <RecordFields fields={fields} />
    </>
  );
}

const daysLabel = (days: string) => days ? `${days} ${days === '1' ? 'day' : 'days'}` : '';

function durationInDays(item: PortalNotification, startKey: string, endKey: string) {
  const duration = metadataText(item, 'duration_days');
  if (duration) return duration;
  const days = (Date.parse(metadataText(item, endKey)) - Date.parse(metadataText(item, startKey))) / 86_400_000;
  return Number.isInteger(days) && days > 0 ? String(days) : '';
}

export function NotificationError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const { pathname, search, hash } = useLocation();
  return (
    <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-800">
      <p>{error.message}</p>
      {error.status === 401
        ? <a className={linkStyle} href={loginUrlFor(`${pathname}${search}${hash}`)}>Sign in again</a>
        // A record that is not there will not appear on a retry (LOW-09); other failures may pass.
        : isGone(error) ? <p className="mt-1 text-red-900">It may have been removed, or you may not have access to it.</p>
          : <button type="button" className={linkStyle} onClick={onRetry}>Try again</button>}
    </div>
  );
}

function NotificationItem({ item, feed, onOpen, showDetails = false }: {
  item: PortalNotification;
  feed: NotificationFeed;
  onOpen: (item: PortalNotification) => void;
  showDetails?: boolean;
}) {
  const unread = !item.read_at;
  const [expanded, setExpanded] = useState(false);
  const Icon = isMentorship(item) ? CalendarClock : isPayment(item) ? CreditCard : isSubscription(item) ? Crown
    : item.entity_type === 'rental_order' ? Package : isApproval(item) ? ShieldCheck : Bell;
  const related = relatedActivity(item, feed.audience);
  const student = feed.audience === 'admin' ? (item.request?.name || metadataText(item, 'student_name')) : '';
  const subject = isMentorship(item) ? metadataText(item, 'purpose_name')
    : item.entity_type === 'rental_order' ? productNames(item) : metadataText(item, 'plan_name');
  const payment = item.event_type === 'PLAN_SELECTED' ? '' : paymentLabel(item);
  const paymentStatus = paymentStatusOf(item);
  return (
    <li className={cn('rounded-xl border border-slate-200 p-3 sm:p-4', unread ? 'bg-blue-50/70' : 'bg-white')}>
      <div className="flex items-start gap-3">
        <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-blue-800" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h3 className="text-sm font-bold text-slate-950">{item.title}</h3>
            <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', unread ? 'bg-blue-100 text-blue-900' : 'bg-slate-100 text-slate-700')}>
              {unread ? 'Unread' : 'Read'}
            </span>
          </div>
          <p className="mt-1 text-xs font-bold text-slate-600">{activityLabel(item)}</p>
          <p className="mt-0.5 wrap-break-word text-sm text-slate-700">{item.message}</p>
          {(student || subject) && <p className="mt-1 wrap-break-word text-sm font-semibold text-slate-800">{[student, subject].filter(Boolean).join(' · ')}</p>}
          {payment && <p className={cn('mt-1 text-xs font-semibold', paymentStatus === 'failed' ? 'text-red-800' : paymentStatus === 'pending' ? 'text-amber-800' : 'text-slate-700')}>{payment}</p>}
          <time className="mt-1 block text-xs text-slate-600" dateTime={item.created_at}>{dateTime.format(new Date(item.created_at))}</time>
          {(showDetails || related || feed.audience === 'student') && (
            <details className="mt-3 text-sm text-slate-700" onToggle={(event) => setExpanded(event.currentTarget.open)}>
              <summary className={cn(linkStyle, 'w-fit cursor-pointer')}>View details</summary>
              {expanded && <NotificationDetails preview={item} feed={feed} />}
            </details>
          )}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {feed.audience === 'admin' && item.request && <button type="button" className={linkStyle} aria-label={`View access request for ${item.request.name}`} onClick={() => onOpen(item)}>View access request</button>}
            {related && <Link to={related.path} className={linkStyle} onClick={() => onOpen(item)}>{related.label}</Link>}
            {unread && <button type="button" className={linkStyle} aria-label={`Mark as read for ${student || item.title}`} disabled={feed.busy} onClick={() => void feed.markRead(item)}>Mark as read</button>}
          </div>
        </div>
      </div>
    </li>
  );
}

function activityLabel(item: PortalNotification) {
  if (isMentorship(item)) return 'Mentorship';
  if (isSubscription(item)) return 'Subscription';
  if (item.entity_type === 'rental_order') return 'Rental';
  if (isApproval(item)) return 'Approval';
  if (isPayment(item)) return 'Payment';
  return statusLabel(item.entity_type);
}

function relatedActivity(item: PortalNotification, audience: NotificationFeed['audience']) {
  const id = encodeURIComponent(item.entity_id);
  const admin = audience === 'admin';
  if (isMentorship(item)) return { path: admin ? `/admin?booking=${id}` : `/experts?booking=${id}`, label: 'View booking' };
  if (item.entity_type === 'subscription') return { path: admin ? `/admin/subscriptions/${id}` : `/plans?subscription=${id}`, label: 'View subscription' };
  if (item.entity_type === 'rental_order') return { path: admin ? `/admin/rentals/${id}` : `/rentals?order=${id}`, label: 'View rental order' };
  if (admin && item.event_type === 'PLAN_SELECTED') return { path: `/admin?order=${id}`, label: 'View plan selection' };
  if (item.entity_type === 'student_application') {
    return admin
      ? item.student_id ? { path: `/admin?application=${encodeURIComponent(item.student_id)}`, label: 'View application' } : null
      : { path: '/profile#application', label: 'View application' };
  }
  if (isPayment(item)) {
    const order = metadataText(item, 'order_id');
    return admin
      ? order ? { path: `/admin?order=${encodeURIComponent(order)}`, label: 'View order' } : null
      : { path: `/profile?payment=${id}`, label: 'View payment' };
  }
  return null;
}

function MarkAllButton({ feed, onMarkedRead }: { feed: NotificationFeed; onMarkedRead?: () => void }) {
  return (
    <button
      type="button"
      className={cn(linkStyle, 'inline-flex items-center gap-1.5')}
      disabled={feed.busy || !feed.unread}
      onClick={() => {
        void feed.markRead().then((marked) => {
          if (marked) onMarkedRead?.();
        });
      }}
    >
      <Check className="size-4" aria-hidden /> Mark all as read
    </button>
  );
}

export function NotificationDropdown({ feed, open, onOpenChange, onOpenItem }: {
  feed: NotificationFeed;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenItem: (item: PortalNotification) => void;
}) {
  const unreadItems = feed.items.filter((item) => !item.read_at).slice(0, 6);
  const handleOpenChange = (nextOpen: boolean) => {
    // Closing the panel marks what it showed as read (MED-01); unread items it did not show stay unread.
    if (open && !nextOpen) unreadItems.forEach((item) => void feed.markRead(item));
    onOpenChange(nextOpen);
  };

  return (
    <NotificationBell
      unread={feed.unread}
      open={open}
      onOpenChange={handleOpenChange}
      onViewAll={() => onOpenChange(false)}
      onRefresh={() => { if (!feed.loading && !feed.busy) feed.reload(); }}
      centerPath={feed.audience === 'admin' ? '/admin/notifications' : '/dashboard/notifications'}
      actions={<MarkAllButton feed={feed} onMarkedRead={() => onOpenChange(false)} />}
    >
      {feed.error && <NotificationError error={feed.error} onRetry={feed.reload} />}
      {feed.actionError && <p role="alert" className="p-2 text-sm text-red-800">{feed.actionError}</p>}
      {feed.loading && <p role="status" className="p-2 text-sm text-slate-600">Loading notifications…</p>}
      {!feed.loading && !feed.error && !unreadItems.length && <p className="p-2 text-sm text-slate-600">You are all caught up.</p>}
      {!!unreadItems.length && (
        <ul className="space-y-2 py-1">
          {unreadItems.map((item) => <NotificationItem key={item.id} item={item} feed={feed} onOpen={onOpenItem} />)}
        </ul>
      )}
    </NotificationBell>
  );
}

const PAGE_SIZE = 10;
// The API returns at most 200 items per request: a refresh re-reads at most this many.
const MAX_REFRESH = 199;
const SEARCH_DELAY = 300;

type CenterPage = { key: string; items: PortalNotification[]; hasMore: boolean; error: ApiError | null };

/**
 * The Notification Center list: the newest page first, more on request, filtered on the server so a
 * filter searches the whole inbox. A change in the feed (a new item, something marked read) refreshes
 * the pages already shown in one request.
 */
function useNotificationPages(source: NotificationFeed['source'], filters: NotificationQuery, revision: string) {
  const key = JSON.stringify(filters);
  const [page, setPage] = useState<CenterPage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const shown = useRef({ key: '', count: 0 });
  const latest = useRef(0);
  const lastRequest = useRef({ key: '', source, revision, attempt: -1 });

  useEffect(() => {
    const previous = lastRequest.current;
    lastRequest.current = { key, source, revision, attempt };
    // The feed finishing its first load is not a change: the page requested meanwhile is just as fresh.
    if (previous.revision === 'loading' && previous.key === key && previous.source === source && previous.attempt === attempt) return;
    const id = ++latest.current;
    const count = shown.current.key === key ? shown.current.count : 0;
    const limit = Math.min(Math.max(count, PAGE_SIZE), MAX_REFRESH) + 1;
    source.notifications({ ...(JSON.parse(key) as NotificationQuery), limit, offset: 0 }).then(
      (rows) => {
        if (id !== latest.current) return;
        const items = rows.slice(0, limit - 1);
        shown.current = { key, count: items.length };
        setPage({ key, items, hasMore: rows.length === limit, error: null });
      },
      (error: ApiError) => {
        if (id === latest.current) setPage((current) => ({ key, items: current?.key === key ? current.items : [], hasMore: false, error }));
      },
    );
  }, [key, source, revision, attempt]);

  const loadMore = async () => {
    if (!page || page.key !== key || loadingMore) return;
    const id = ++latest.current;
    setLoadingMore(true);
    try {
      const rows = await source.notifications({ ...filters, limit: PAGE_SIZE + 1, offset: page.items.length });
      if (id !== latest.current) return;
      const seen = new Set(page.items.map((item) => item.id));
      const items = [...page.items, ...rows.slice(0, PAGE_SIZE).filter((item) => !seen.has(item.id))];
      shown.current = { key, count: items.length };
      setPage({ key, items, hasMore: rows.length > PAGE_SIZE, error: null });
    } catch (error) {
      if (id === latest.current) setPage({ ...page, error: error as ApiError });
    } finally {
      setLoadingMore(false);
    }
  };

  const current = page?.key === key ? page : null;
  return {
    items: current?.items ?? [], hasMore: !!current?.hasMore, error: current?.error ?? null, loading: !current,
    loadingMore, loadMore, reload: () => setAttempt((value) => value + 1),
  };
}

export function NotificationCenter({ feed, onOpenItem }: {
  feed: NotificationFeed;
  onOpenItem: (item: PortalNotification) => void;
}) {
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [createdAfter] = useState(() => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput.trim()), SEARCH_DELAY);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const filters: NotificationQuery = {
    created_after: createdAfter,
    q: query || undefined,
    is_read: status === 'all' ? undefined : status === 'read' ? 'true' : 'false',
    category: category === 'all' ? undefined : category as NotificationQuery['category'],
    payment_status: paymentStatus === 'all' ? undefined : paymentStatus as NotificationQuery['payment_status'],
  };
  // Until the feed has loaded its revision means nothing: its first value must not trigger a second fetch.
  const pages = useNotificationPages(feed.source, filters, feed.unread === null && !feed.error ? 'loading' : feed.historyRevision);
  const filtered = status !== 'all' || category !== 'all' || paymentStatus !== 'all' || !!query;
  const error = pages.error ?? feed.error;
  const restricted = [401, 403].includes(pages.error?.status ?? 0) || [401, 403].includes(feed.error?.status ?? 0);
  const visible = restricted ? [] : feed.withLocalReads(pages.items);

  return (
    <section aria-labelledby="notification-center-title" className="space-y-4">
      <Link to={feed.audience === 'admin' ? '/admin' : '/dashboard'} className={cn(linkStyle, 'inline-flex items-center gap-1')}>
        <ChevronLeft className="size-4" aria-hidden /> {feed.audience === 'admin' ? 'Command Center' : 'Student Dashboard'}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="notification-center-title" className="font-display text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">Notification Center</h2>
          {feed.unread !== null && <p className="mt-1 text-sm text-slate-600">{feed.unread} unread</p>}
          {/* The list covers the last 30 days, while the unread count covers everything (LOW-02). */}
          <p className="mt-0.5 text-xs text-slate-500">Showing notifications from the last 30 days.</p>
        </div>
        <MarkAllButton feed={feed} />
      </div>
      <div className={cn(card, 'grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]')}>
        <Field label="Search notifications" className="sm:col-span-3 lg:col-span-1">
          <input type="search" className={inputClass} value={queryInput} onChange={(event) => setQueryInput(event.target.value)} />
        </Field>
        <Field label="Notification type">
          <select className={inputClass} value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All types</option>
            <option value="mentorship_booking">Mentorship</option>
            <option value="subscription">Subscriptions</option>
            <option value="rental_order">Rentals</option>
            <option value="approvals">Approvals</option>
            <option value="payment">Payments</option>
            {feed.audience === 'admin' && <option value="admin_access_request">Access requests</option>}
            <option value="other">Other activities</option>
          </select>
        </Field>
        <Field label="Read status">
          <select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All notifications</option>
            <option value="unread">Unread</option>
            <option value="read">Read</option>
          </select>
        </Field>
        <Field label="Payment status">
          <select className={inputClass} value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}>
            <option value="all">Any payment status</option>
            <option value="paid">Successful</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="not_required">Not required</option>
            <option value="refunded">Refunded</option>
          </select>
        </Field>
      </div>
      {pages.loading && !error && <p role="status" className="py-4 text-sm text-slate-600">Loading notifications…</p>}
      {error && <NotificationError error={error} onRetry={() => { pages.reload(); feed.reload(); }} />}
      {feed.actionError && <p role="alert" className="text-sm text-red-800">{feed.actionError}</p>}
      {!!visible.length && (
        <ul className="space-y-2">
          {visible.map((item) => <NotificationItem key={item.id} item={item} feed={feed} onOpen={onOpenItem} showDetails />)}
        </ul>
      )}
      {!pages.loading && !error && !restricted && !visible.length && (
        <p className={cn(card, 'p-6 text-center text-sm text-slate-600')}>{filtered ? 'No notifications match your filters.' : 'No notifications yet.'}</p>
      )}
      {pages.hasMore && !restricted && (
        <div className="flex justify-center">
          <button type="button" className={cn(linkStyle, 'rounded-xl border border-slate-200 bg-white px-4 py-2')} disabled={pages.loadingMore} onClick={() => void pages.loadMore()}>
            {pages.loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </section>
  );
}
