import { useEffect } from 'react';
import { Outlet, useLocation, Link } from 'react-router-dom';
import { Shield, ShieldAlert } from 'lucide-react';
import { useAuth, type User } from '@/lib/auth/AuthContext';
import { isAdminRole } from '@/lib/api';
import { goTo, loginUrlFor } from '@/lib/auth/redirect';

interface ProtectedRouteProps {
  /** When set, signed-in users without this role see an access-denied screen. */
  requireRole?: User['role'];
}

export default function ProtectedRoute({ requireRole }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  const signedOut = !loading && !user;
  const returnTo = `${location.pathname}${location.search}${location.hash}`;

  useEffect(() => {
    // The login pages live outside the portal (Next.js), so this is a full page load.
    if (signedOut) goTo(loginUrlFor(returnTo), { replace: true });
  }, [signedOut, returnTo]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center" role="status" aria-live="polite" aria-busy="true">
        <div className="flex flex-col items-center">
          <Shield className="w-12 h-12 text-fly-gold mb-4 animate-pulse" aria-hidden="true" />
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Verifying Security Clearance...</p>
          <span className="sr-only">Loading authentication status, please wait.</span>
        </div>
      </div>
    );
  }

  // UI-level role gate only; the backend enforces access to the data itself.
  const hasRequiredRole = !requireRole || user.role === requireRole || (requireRole === 'admin' && isAdminRole(user.role));
  if (!hasRequiredRole) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 text-center" role="alert">
        <ShieldAlert className="w-12 h-12 text-fly-gold mb-4" aria-hidden="true" />
        <h1 className="text-xl font-display font-black text-slate-900 tracking-tight mb-2">Restricted Area</h1>
        <p className="text-sm font-semibold text-slate-500 mb-8 max-w-xs leading-relaxed">
          Your account does not have clearance for this section.
        </p>
        <Link
          to="/study"
          className="bg-slate-900 text-white px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[11px] hover:bg-slate-800 active:scale-95 transition-all"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return <Outlet />;
}
