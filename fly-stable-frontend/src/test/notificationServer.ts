import type { NotificationQuery, PortalNotification } from '@/lib/api';

/**
 * Test double of the inbox list endpoints: applies the Notification Center query the way the backend
 * does (read state, category, payment status, search, then offset/limit). `items` are newest first.
 */
export function queryNotifications<T extends PortalNotification>(items: T[], query: NotificationQuery = {}): T[] {
  const meta = (item: T, key: string) => {
    const value = item.metadata?.[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  };
  const approvals = (item: T) => ['admin_access_request', 'student_application'].includes(item.entity_type)
    || /APPROV|REJECT|CONFIRM/.test(item.event_type);
  const paymentEvent = (item: T) => item.entity_type === 'payment' || item.event_type.includes('PAYMENT');
  const subscription = (item: T) => item.entity_type === 'subscription' || item.event_type === 'PLAN_SELECTED';
  const categories: Record<string, (item: T) => boolean> = {
    approvals,
    payment: (item) => paymentEvent(item) || 'payment_id' in (item.metadata ?? {}),
    subscription,
    other: (item) => !approvals(item) && !paymentEvent(item) && !subscription(item)
      && !['mentorship_booking', 'rental_order'].includes(item.entity_type),
  };
  const search = query.q?.toLowerCase();
  const paid: (string | undefined)[] = query.payment_status === 'paid' ? ['paid', 'successful'] : [query.payment_status];
  const matches = items.filter((item) => (
    (!query.is_read || (query.is_read === 'true') === !!item.read_at)
    && (!query.category || (categories[query.category] ?? ((entry: T) => entry.entity_type === query.category))(item))
    && (!query.payment_status || paid.includes(meta(item, 'payment_status').toLowerCase()))
    && (!search || [
      item.title, item.message, item.request?.name, item.request?.email, JSON.stringify(item.metadata?.products ?? ''),
      ...['student_name', 'student_email', 'plan_name', 'order_number', 'purpose_name', 'mentor_name'].map((key) => meta(item, key)),
    ].some((value) => value?.toLowerCase().includes(search)))
  ));
  const offset = query.offset ?? 0;
  return matches.slice(offset, offset + (query.limit ?? 50));
}
