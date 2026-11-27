import { Link, useLocation } from 'react-router-dom';
import { Loader2, Lock, RefreshCcw, Shield } from 'lucide-react';
import type { ApiError } from '@/lib/api';
import { loginUrlFor } from '@/lib/auth/redirect';

/** Full-height loading, error and locked-content states shared by the student and admin pages. */

export function PageLoading({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center bg-slate-50 p-12" role="status" aria-live="polite">
      <Loader2 className="w-10 h-10 text-fly-gold animate-spin mb-4" aria-hidden="true" />
      <p className="text-xs font-black uppercase tracking-widest text-slate-400">{label}</p>
    </div>
  );
}

const LOCKED_CTA =
  'bg-gradient-to-br from-fly-bronze to-fly-gold text-white px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[11px] hover:brightness-110 transition-all shadow-xl shadow-fly-gold/20';

/** Explains why paid content is unavailable and links to the plans page. */
export function LockedNotice({ signedIn = true }: { signedIn?: boolean }) {
  const location = useLocation();
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 bg-fly-gold/5 border border-fly-gold/20 rounded-3xl flex items-center justify-center mb-6">
        <Lock className="w-9 h-9 text-fly-gold" aria-hidden="true" />
      </div>
      <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">Premium Content</h2>
      <p className="text-slate-500 text-sm max-w-sm mx-auto mb-8">
        {signedIn
          ? 'This is part of Fly Stable Pro. Start a free trial or subscribe to unlock it.'
          : 'Sign in to open this content.'}
      </p>
      {signedIn ? (
        <Link to="/plans" className={LOCKED_CTA}>
          View Plans
        </Link>
      ) : (
        // The login page is outside the portal (full page load); it brings the visitor back here.
        <a href={loginUrlFor(`${location.pathname}${location.search}`)} className={LOCKED_CTA}>
          Sign In
        </a>
      )}
    </div>
  );
}

/** True when the backend refused paid content (as opposed to a role or ownership check). */
export const isPaywall = (error: ApiError): boolean =>
  error.status === 401 || (error.status === 403 && /subscription/i.test(error.message));

export function PageError({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  if (isPaywall(error)) return <LockedNotice signedIn={error.status === 403} />;
  const gone = error.status === 404 || error.status === 410;
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-12 text-center bg-slate-50" role="alert">
      <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mb-4 border border-rose-100">
        <Shield className="w-8 h-8" aria-hidden="true" />
      </div>
      <h2 className="text-2xl font-bold text-slate-900 mb-2">Unable to Load</h2>
      <p className="text-sm text-slate-500 max-w-md mb-6 whitespace-pre-line">{error.message}</p>
      {/* A record that is not there will not appear on a retry; other failures may pass (LOW-09). */}
      {gone && <p className="text-sm text-slate-500 max-w-md">It may have been removed, or you may not have access to it.</p>}
      {onRetry && !gone && (
        <button
          onClick={onRetry}
          className="flex items-center gap-2 px-6 py-3 bg-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-fly-blue transition-colors cursor-pointer"
        >
          <RefreshCcw className="w-4 h-4" aria-hidden="true" /> Retry
        </button>
      )}
    </div>
  );
}

/** Small inline error/success line for forms and actions. */
export function InlineMessage({ tone, children }: { tone: 'error' | 'success'; children: React.ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`text-xs font-semibold rounded-xl px-4 py-3 border whitespace-pre-line ${
        tone === 'error' ? 'bg-red-50 border-red-100 text-red-700' : 'bg-emerald-50 border-emerald-100 text-emerald-800'
      }`}
    >
      {children}
    </p>
  );
}
