import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { adminApi } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { PageLoading } from '../../components/common/PageState';
import { NotificationError, RecordFields, rentalStatusLabel, statusLabel } from '../../components/notifications/Notifications';
import { card, date, rupees } from './adminUi';
import { rentalAmount, rentalDuration } from '../../lib/rentals';

async function loadSubscription(id: string) {
  const subscription = await adminApi.subscription(id);
  return { subscription, planName: subscription.plan_name };
}

function SubscriptionRecord({ id }: { id: string }) {
  const record = useApi(() => loadSubscription(id), [id]);
  if (record.error) return <NotificationError error={record.error} onRetry={record.reload} />;
  if (!record.data) return <PageLoading label="Loading subscription…" />;
  const { subscription, planName } = record.data;
  return <RecordFields fields={[
    ['Subscription ID', subscription.id], ['Plan', planName], ['Status', statusLabel(subscription.status)],
    ['Type', subscription.is_trial ? 'Trial' : 'Standard'],
    ['Subscription date', date(subscription.starts_at)], ['Expiry date', date(subscription.ends_at)],
  ]} />;
}

function RentalRecord({ id }: { id: string }) {
  const record = useApi(() => adminApi.rental(id), [id]);
  if (record.error) return <NotificationError error={record.error} onRetry={record.reload} />;
  if (!record.data) return <PageLoading label="Loading rental order…" />;
  const order = record.data;
  return <RecordFields fields={[
    ['Order number', order.order_number], ['Status', rentalStatusLabel(order.status)],
    ['Rental start', order.start_date], ['Rental end', order.end_date],
    ['Units', String(order.items.reduce((total, item) => total + item.quantity, 0))],
    ['Duration', `${rentalDuration(order)} days`], ['Rental amount', rupees(rentalAmount(order))], ['Refundable deposit', rupees(order.security_deposit)],
    ['Order total', order.rental_amount !== undefined ? rupees(order.total_amount) : ''], ['Payment status', order.payment_status ? statusLabel(order.payment_status) : ''],
    ['Shipping address', order.shipping_address ?? ''],
  ]} />;
}

function OrderRecord({ id }: { id: string }) {
  const record = useApi(async () => {
    const order = await adminApi.order(id);
    const planIds = (order.items ?? []).filter((item) => item.item_type === 'subscription_plan').map((item) => item.item_id);
    const plans = planIds.length ? (await adminApi.plans()).filter((plan) => planIds.includes(plan.id)) : [];
    return { order, plans };
  }, [id]);
  if (record.error) return <NotificationError error={record.error} onRetry={record.reload} />;
  if (!record.data) return <PageLoading label="Loading order…" />;
  const { order, plans } = record.data;
  return <RecordFields fields={[
    ['Order number', order.order_number], ['Order status', statusLabel(order.status)],
    ['Payment status', order.payment_status ? statusLabel(order.payment_status) : 'Not started'],
    ['Plan', plans.map((plan) => plan.name).join(', ')],
    ['Plan duration', plans.map((plan) => `${plan.duration_days} days`).join(', ')],
    ['Order amount', rupees(order.total_amount)], ['Created on', date(order.created_at ?? null)],
  ]} />;
}

export default function AdminNotificationRecord({ id, kind }: { id: string; kind: 'subscription' | 'rental' | 'order' }) {
  return (
    <section aria-labelledby="record-title" className="space-y-4">
      <Link to="/admin/notifications" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-800 hover:underline">
        <ChevronLeft className="size-4" aria-hidden /> Notifications
      </Link>
      <h2 id="record-title" className="font-display text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
        {kind === 'rental' ? 'Rental order' : kind === 'order' ? 'Order details' : 'Subscription'}
      </h2>
      <div className={`${card} max-w-3xl p-4 sm:p-6`}>
        {kind === 'rental' ? <RentalRecord id={id} /> : kind === 'order' ? <OrderRecord id={id} /> : <SubscriptionRecord id={id} />}
      </div>
    </section>
  );
}
