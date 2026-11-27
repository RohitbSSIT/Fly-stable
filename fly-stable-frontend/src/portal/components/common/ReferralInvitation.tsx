import { useState } from 'react';
import { Copy, Share2 } from 'lucide-react';
import { studentReferralApi } from '@/lib/studentReferralApi';
import { useApi } from '../../hooks/useApi';
import { InlineMessage } from './PageState';
import { NotificationError } from '../notifications/Notifications';

const buttonClass = 'inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50';

export default function ReferralInvitation() {
  const { data, error, loading, reload } = useApi(studentReferralApi.invitation);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (loading) return <p role="status" className="text-sm text-slate-600">Loading your invitation…</p>;
  if (error) return <NotificationError error={error} onRetry={reload} />;
  if (!data) return null;

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage({ tone: 'success', text: `${label} copied.` });
    } catch {
      setMessage({ tone: 'error', text: 'Could not copy. Select the text to copy it manually.' });
    }
  };

  const share = async () => {
    setMessage(null);
    try {
      await navigator.share({ title: 'Join me on Fly Stable', url: data.referral_link });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        setMessage({ tone: 'error', text: 'Could not share the invitation. You can copy the link and send it directly.' });
      }
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Invite a friend to Fly Stable. Referrals can earn rewards after a qualifying subscription purchase and approval.</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <label className="min-w-0 space-y-1">
          <span className="text-sm font-semibold text-slate-700">Referral code</span>
          <input readOnly value={data.referral_code} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900" />
        </label>
        <label className="min-w-0 space-y-1">
          <span className="text-sm font-semibold text-slate-700">Invitation link</span>
          <input readOnly value={data.referral_link} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy(data.referral_code, 'Referral code')} className={buttonClass}>
          <Copy className="size-4" aria-hidden /> Copy referral code
        </button>
        <button type="button" onClick={() => void copy(data.referral_link, 'Invitation link')} className={buttonClass}>
          <Copy className="size-4" aria-hidden /> Copy invitation link
        </button>
        {typeof navigator.share === 'function' && (
          <button type="button" onClick={() => void share()} className={buttonClass}>
            <Share2 className="size-4" aria-hidden /> Share invitation
          </button>
        )}
      </div>
      {message && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
    </div>
  );
}
