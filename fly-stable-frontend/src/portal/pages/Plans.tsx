import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Crown, Sparkles } from 'lucide-react';
import { cn } from '../lib/utils';
import { subscriptionApi, type Plan, type Subscription } from '@/lib/api';
import { payOrder } from '../lib/razorpay';
import { useAuth } from '@/lib/auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { createRequestTicket } from '@/lib/requestTicket';
import { InlineMessage, PageError, PageLoading } from '../components/common/PageState';
import { RecordFields, statusLabel } from '../components/notifications/Notifications';

const FEATURES = ['All Library chapters', 'Full MCQ practice bank with explanations', 'Every timed mock exam', 'Progress and performance analytics'];

const activeSubscription = (subscriptions: Subscription[]) =>
  subscriptions.find((s) => s.status === 'active' && Date.parse(s.starts_at) <= Date.now() && Date.parse(s.ends_at) > Date.now());

export default function Plans() {
  const [params] = useSearchParams();
  const subscriptionId = params.get('subscription');
  const { user } = useAuth();
  const isStudent = user?.role === 'student';
  const plans = useApi(subscriptionApi.plans);
  const mine = useApi(() => (isStudent ? subscriptionApi.mine() : Promise.resolve([])), [isStudent]);
  const [busy, setBusy] = useState<string | null>(null);
  const [checkoutTicket] = useState(createRequestTicket);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  if (plans.loading) return <PageLoading label="Loading plans..." />;
  if (plans.error) return <PageError error={plans.error} onRetry={plans.reload} />;

  if (subscriptionId && isStudent) {
    if (mine.error) return <PageError error={mine.error} onRetry={mine.reload} />;
    if (!mine.data) return <PageLoading label="Loading your subscription…" />;
    const subscription = mine.data.find((item) => item.id === subscriptionId);
    return (
      <section aria-labelledby="subscription-title" className="mx-auto max-w-5xl space-y-4 px-4 py-8">
        <Link to="/plans" className="text-sm font-semibold text-blue-800 hover:underline">Back to plans</Link>
        <h1 id="subscription-title" className="font-display text-2xl font-black text-slate-950">Your subscription</h1>
        {subscription ? <div className="rounded-2xl border border-slate-200 bg-white p-6"><RecordFields fields={[
          ['Plan', subscription.plan_name], ['Status', statusLabel(subscription.status)],
          ['Starts', new Date(subscription.starts_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })],
          ['Expires', new Date(subscription.ends_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })],
        ]} /></div> : <p className="text-sm text-slate-700">Subscription not found.</p>}
      </section>
    );
  }
  const current = activeSubscription(mine.data ?? []);
  const usedTrial = (mine.data ?? []).some((s) => s.is_trial);

  const run = async (planId: string, action: () => Promise<string>) => {
    setBusy(planId);
    setMessage(null);
    try {
      setMessage({ tone: 'success', text: await action() });
      mine.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const subscribe = (plan: Plan) =>
    run(plan.id, async () => {
      // A retry for the same plan (payment closed or failed) reuses the same pending order.
      const order = await subscriptionApi.checkout(plan.id, checkoutTicket.keyFor({ plan_id: plan.id }));
      await payOrder(order.id, `${plan.name} subscription`, { name: user?.name, email: user?.email, contact: user?.phone });
      checkoutTicket.reset();
      return `Payment received. ${plan.name} is active.`;
    });

  const trial = (plan: Plan) =>
    run(plan.id, async () => {
      const subscription = await subscriptionApi.startTrial(plan.id);
      return `Your free trial is active until ${new Date(subscription.ends_at).toLocaleDateString()}.`;
    });

  return (
    <div className="min-h-screen bg-slate-50 py-20 px-6">
      <div className="max-w-5xl mx-auto text-center mb-16">
        <div className="inline-flex items-center gap-2 text-fly-gold font-black uppercase tracking-[0.3em] text-[10px] mb-6 bg-fly-gold/5 px-4 py-2 rounded-full border border-fly-gold/20">
          <Crown className="w-3.5 h-3.5" /> Fly Stable Pro
        </div>
        <h1 className="text-5xl lg:text-7xl font-display font-black text-slate-900 tracking-tighter mb-6 italic">Plans.</h1>
        <p className="text-lg text-slate-500 font-bold max-w-2xl mx-auto">
          Free modules stay free. Pro unlocks the complete DGCA preparation toolkit.
        </p>
      </div>

      <div className="max-w-5xl mx-auto space-y-6">
        {current && (
          <InlineMessage tone="success">
            {current.is_trial ? 'Free trial' : 'Subscription'} active until {new Date(current.ends_at).toLocaleDateString()}. Renewing adds time after this date.
          </InlineMessage>
        )}
        {message && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
      </div>

      <div className="max-w-5xl mx-auto mt-10 grid grid-cols-1 md:grid-cols-2 gap-8">
        {(plans.data ?? []).map((plan, idx) => (
          <div
            key={plan.id}
            className={cn(
              'bg-white rounded-[3rem] p-10 border-2 shadow-xl flex flex-col',
              idx === 0 ? 'border-fly-gold shadow-fly-gold/10' : 'border-slate-200 shadow-slate-200/50'
            )}
          >
            <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight mb-2">{plan.name}</h2>
            {plan.description && <p className="text-sm text-slate-500 mb-8">{plan.description}</p>}
            <div className="mb-8">
              <span className="text-5xl font-display font-black text-slate-900 tracking-tighter">₹{Number(plan.price).toLocaleString('en-IN')}</span>
              <span className="text-xs font-black uppercase tracking-widest text-slate-400 ml-2">/ {plan.duration_days} days</span>
            </div>
            <ul className="space-y-3 mb-10">
              {FEATURES.map((feature) => (
                <li key={feature} className="flex items-center gap-3 text-sm font-semibold text-slate-700">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" /> {feature}
                </li>
              ))}
            </ul>
            <div className="mt-auto space-y-3">
              {!user ? (
                <a
                  href="/login?next=%2Fplans"
                  className="block text-center bg-slate-900 text-white p-5 rounded-2xl font-black uppercase tracking-widest text-[10px]"
                >
                  Sign in to subscribe
                </a>
              ) : isStudent ? (
                <>
                  <button
                    onClick={() => subscribe(plan)}
                    disabled={busy !== null}
                    className="w-full bg-gradient-to-br from-fly-bronze to-fly-gold text-white p-5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:brightness-110 disabled:opacity-50"
                  >
                    {busy === plan.id ? 'Processing...' : current ? 'Extend with this plan' : 'Subscribe'}
                  </button>
                  {plan.trial_days > 0 && !mine.loading && !usedTrial && !current && (
                    <button
                      onClick={() => trial(plan)}
                      disabled={busy !== null}
                      className="w-full bg-white border-2 border-slate-200 text-slate-700 p-5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:border-fly-gold flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4 text-fly-gold" /> Start {plan.trial_days}-day free trial
                    </button>
                  )}
                </>
              ) : (
                <p className="text-center text-xs font-bold text-slate-400 uppercase tracking-widest">Admins manage plans in the admin panel</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
