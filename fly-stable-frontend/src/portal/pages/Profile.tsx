import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BadgeCheck, KeyRound, UserRound } from 'lucide-react';
import { authApi, paymentApi, profileApi, type StudentProfile } from '@/lib/api';
import { useAuth } from '@/lib/auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { InlineMessage, PageError, PageLoading } from '../components/common/PageState';
import { NotificationError, RecordFields, statusLabel } from '../components/notifications/Notifications';
import ReferralInvitation from '../components/common/ReferralInvitation';

type ProfileFields = Pick<StudentProfile, 'date_of_birth' | 'gender' | 'city' | 'state' | 'country' | 'aviation_goal'>;

const FIELDS: { key: keyof ProfileFields; label: string; type?: string }[] = [
  { key: 'date_of_birth', label: 'Date of birth', type: 'date' },
  { key: 'gender', label: 'Gender' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'aviation_goal', label: 'Aviation goal (e.g. CPL, ATPL)' },
];

const inputClass =
  'w-full bg-slate-50 border border-slate-200 p-4 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-fly-gold focus:border-transparent';

export default function Profile() {
  const [params] = useSearchParams();
  const paymentId = params.get('payment');
  const { user } = useAuth();
  const isStudent = user?.role === 'student';
  const profile = useApi(() => (isStudent && user ? profileApi.get(user.id) : Promise.resolve(null)), [user?.id, isStudent]);
  const [form, setForm] = useState<ProfileFields>({ date_of_birth: null, gender: null, city: null, state: null, country: null, aviation_goal: null });
  const [passwords, setPasswords] = useState({ current: '', next: '' });
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile.data) {
      const { date_of_birth, gender, city, state, country, aviation_goal } = profile.data;
      setForm({ date_of_birth, gender, city, state, country, aviation_goal });
    }
  }, [profile.data]);

  if (!user) return null;
  if (paymentId && isStudent) return <StudentPaymentRecord key={paymentId} id={paymentId} />;
  if (profile.loading) return <PageLoading label="Loading profile..." />;
  if (profile.error) return <PageError error={profile.error} onRetry={profile.reload} />;

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ tone: 'success', text: await action() });
    } catch (err) {
      setMessage({ tone: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const cleaned = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v?.trim() ? v.trim() : null])) as ProfileFields;
      profile.setData(await profileApi.update(user.id, cleaned));
      return 'Profile saved.';
    });
  };

  const changePassword = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await authApi.changePassword(passwords.current, passwords.next);
      setPasswords({ current: '', next: '' });
      return 'Password changed. Other devices have been signed out.';
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 py-20 px-6">
      <div className="max-w-3xl mx-auto space-y-10">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 rounded-3xl bg-fly-gold/10 border border-fly-gold/20 flex items-center justify-center">
            <UserRound className="w-10 h-10 text-fly-gold" />
          </div>
          <div>
            <h1 className="text-4xl font-display font-black text-slate-900 tracking-tighter">{user.name}</h1>
            <p className="text-sm font-semibold text-slate-500">
              {user.email} · {user.phone}
            </p>
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-1 mt-1">
              <BadgeCheck className="w-3.5 h-3.5" /> {user.role} · verified
              {profile.data?.student_id ? ` · ID ${profile.data.student_id}` : ''}
            </p>
          </div>
        </div>

        {message && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
        {isStudent && (
          <section aria-labelledby="profile-referrals-title" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 id="profile-referrals-title" className="font-display text-xl font-bold text-slate-950">Refer &amp; Earn</h2>
            <ReferralInvitation key={user.id} />
            <Link to="/dashboard/referrals" className="inline-block text-sm font-bold text-blue-800 hover:underline">
              View referral activity and rewards
            </Link>
          </section>
        )}
        {isStudent && profile.data?.application_status && (
          <section id="application" aria-labelledby="profile-application-title" className="scroll-mt-32 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 id="profile-application-title" className="font-display text-xl font-bold text-slate-950">Application status</h2>
            <RecordFields fields={[
              ['Status', statusLabel(profile.data.application_status)],
              ['Reviewed on', profile.data.application_reviewed_at ? new Date(profile.data.application_reviewed_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : ''],
            ]} />
          </section>
        )}

        {isStudent && (
          <form onSubmit={saveProfile} className="bg-white border border-slate-200 rounded-[2rem] p-8 md:p-10 space-y-6">
            <h2 className="text-xs font-black uppercase tracking-widest text-fly-gold">Student profile</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {FIELDS.map((field) => (
                <label key={field.key} className="block space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">{field.label}</span>
                  <input
                    type={field.type ?? 'text'}
                    value={form[field.key] ?? ''}
                    maxLength={field.key === 'aviation_goal' ? 255 : 100}
                    onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                    className={inputClass}
                  />
                </label>
              ))}
            </div>
            <button type="submit" disabled={busy} className="bg-slate-900 text-white px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[10px] disabled:opacity-50">
              Save profile
            </button>
          </form>
        )}

        <form onSubmit={changePassword} className="bg-white border border-slate-200 rounded-[2rem] p-8 md:p-10 space-y-6">
          <h2 className="text-xs font-black uppercase tracking-widest text-fly-gold flex items-center gap-2">
            <KeyRound className="w-4 h-4" /> Change password
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Current password"
              value={passwords.current}
              onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
              className={inputClass}
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="New password (8+ characters)"
              value={passwords.next}
              onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={busy || !passwords.current || passwords.next.length < 8}
            className="bg-slate-900 text-white px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[10px] disabled:opacity-50"
          >
            Update password
          </button>
        </form>
      </div>
    </div>
  );
}

function StudentPaymentRecord({ id }: { id: string }) {
  const payment = useApi(() => paymentApi.mine(id), [id]);
  const record = payment.data;
  return (
    <section aria-labelledby="student-payment-title" className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <Link to="/dashboard/notifications" className="text-sm font-semibold text-blue-800 hover:underline">Back to notifications</Link>
      <h1 id="student-payment-title" className="font-display text-2xl font-black text-slate-950">Payment details</h1>
      {payment.error && <NotificationError error={payment.error} onRetry={payment.reload} />}
      {!payment.error && !record && <PageLoading label="Loading payment…" />}
      {!payment.error && record && <div className="rounded-2xl border border-slate-200 bg-white p-6"><RecordFields fields={[
        ['Status', statusLabel(record.status)], ['Order reference', record.order_id],
        ['Amount', Number(record.amount).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })],
      ]} /></div>}
    </section>
  );
}
