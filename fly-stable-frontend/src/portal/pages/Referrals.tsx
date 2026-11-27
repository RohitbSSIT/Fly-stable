import { Link } from 'react-router-dom';
import { ArrowLeft, Share2 } from 'lucide-react';
import { studentReferralApi } from '@/lib/studentReferralApi';
import ReferralInvitation from '../components/common/ReferralInvitation';
import { NotificationError, statusLabel } from '../components/notifications/Notifications';
import { useApi } from '../hooks/useApi';

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const date = (value: string) => dateFormat.format(new Date(value));
const money = (amount: string, currency: string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(amount));

const cardClass = 'space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8';

function ReferralRecords() {
  const { data, loading, error, reload } = useApi(() => Promise.all([
    studentReferralApi.overview(), studentReferralApi.history(), studentReferralApi.rewards(),
  ]));

  if (loading) return <p role="status" className="text-sm text-slate-600">Loading referral activity and rewards…</p>;
  if (error) return <NotificationError error={error} onRetry={reload} />;
  if (!data) return null;

  const [overview, history, rewards] = data;
  const credited = Object.entries(overview.total_rewards_earned).map(([currency, amount]) => money(amount, currency));
  const stats = [
    ['Total referrals', overview.total_referrals],
    ['Pending', overview.pending_referrals],
    ['Successful', overview.successful_referrals],
    ['Credited rewards', credited.join(' · ') || 'None yet'],
  ];

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4">
            <dt className="text-sm font-semibold text-slate-600">{label}</dt>
            <dd className="mt-1 text-lg font-black text-slate-950">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="referral-activity" className={cardClass}>
        <h2 id="referral-activity" className="text-xl font-bold text-slate-950">Referral activity</h2>
        {history.length ? (
          <ul className="divide-y divide-slate-200">
            {history.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm text-slate-600">
                <span>Registered <time dateTime={item.registered_at}>{date(item.registered_at)}</time></span>
                <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-800">{statusLabel(item.referral_status)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-600">No referrals yet.</p>}
      </section>

      <section aria-labelledby="referral-rewards" className={cardClass}>
        <h2 id="referral-rewards" className="text-xl font-bold text-slate-950">Rewards</h2>
        {rewards.length ? (
          <ul className="divide-y divide-slate-200">
            {rewards.map((reward) => (
              <li key={reward.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-bold text-slate-950">{money(reward.amount, reward.currency)}</p>
                  <p className="text-slate-600">Recorded <time dateTime={reward.created_at}>{date(reward.created_at)}</time></p>
                  {reward.credited_at && (
                    <p className="text-slate-600">Credited <time dateTime={reward.credited_at}>{date(reward.credited_at)}</time></p>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-800">{statusLabel(reward.reward_status)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-600">No rewards yet.</p>}
      </section>
    </>
  );
}

export default function Referrals() {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <Link to="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-blue-800 hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Back to Dashboard
        </Link>
        <section className={cardClass}>
          <Share2 className="size-7 text-amber-600" aria-hidden />
          <h1 className="font-display text-3xl font-black text-slate-950">Refer &amp; Earn</h1>
          <ReferralInvitation />
        </section>
        <ReferralRecords />
      </div>
    </div>
  );
}
