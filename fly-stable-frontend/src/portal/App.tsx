import React, {
  lazy,
  Suspense,
  Component,
  useEffect,
  useState,
  type ReactNode,
  type ComponentType,
  type ErrorInfo
} from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import ProtectedRoute from './components/auth/ProtectedRoute';
import ScrollToTop from './components/common/ScrollToTop';
import PrivacyConsent from './components/common/PrivacyConsent';
import { isAdminRecordPath } from '@/lib/auth/redirect';
import { useAuth } from '@/lib/auth/AuthContext';
import { studentNotificationApi, type PortalNotification } from '@/lib/api';
import { NotificationCenter, NotificationDropdown } from './components/notifications/Notifications';
import { useNotifications } from './components/notifications/useNotifications';

/* ────────────────────────────────────────────────────────────────────────────
   PRODUCTION-GRADE LAZY LOADING WITH RETRY
   If a chunk fails (e.g. user has an old tab open during a new deployment),
   we auto-reload once before surfacing a fatal error.
   ──────────────────────────────────────────────────────────────────────────── */

const RETRY_FLAG_KEY = 'fly_chunk_retry';
let isReloading = false;

const readRetryFlag = (): boolean => {
  try {
    const val = window.sessionStorage.getItem(RETRY_FLAG_KEY);
    if (!val) return false;
    const ts = parseInt(val, 10);
    // Expire old flag after 10 seconds to prevent permanent lockouts
    if (isNaN(ts) || Date.now() - ts > 10000) {
      window.sessionStorage.removeItem(RETRY_FLAG_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

const setRetryFlag = (): void => {
  try {
    window.sessionStorage.setItem(RETRY_FLAG_KEY, String(Date.now()));
  } catch {
    // Storage unavailable (private mode) — reload guard still works in-memory.
  }
};

const clearRetryFlag = (): void => {
  try {
    window.sessionStorage.removeItem(RETRY_FLAG_KEY);
  } catch {
    // Ignore.
  }
};

/** Heuristic for Vite/webpack dynamic-import failures or dual-bundle hook mismatches. */
const isChunkLoadError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return /loading chunk|failed to fetch dynamically imported module|error loading dynamically imported module|unable to preload|Cannot read properties of null \(reading 'useContext'\)|Invalid hook call/i.test(
    message
  );
};

const lazyWithRetry = <T extends ComponentType<any>>(
  componentImport: () => Promise<{ default: T }>
) => {
  return lazy(async () => {
    const canUseWindow = typeof window !== 'undefined';

    try {
      const component = await componentImport();
      if (canUseWindow) clearRetryFlag();
      return component;
    } catch (error) {
      if (canUseWindow && isChunkLoadError(error) && !readRetryFlag() && !isReloading) {
        isReloading = true;
        setRetryFlag();
        console.warn('[lazyWithRetry] Chunk load failure — reloading once to pick up the new deployment.');
        window.location.reload();
        // Keep the promise pending briefly so the boundary doesn't flash
        // before the reload actually begins.
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw error;
    }
  });
};

/* ── Lazy-loaded Pages ── */
const Dashboard = lazyWithRetry(() => import('./pages/Dashboard'));
const StudyHub = lazyWithRetry(() => import('./pages/StudyHub'));
const DGCAQuestionsSolvingPractice = lazyWithRetry(() => import('./pages/DGCAQuestionsSolvingPractice'));
const MockExams = lazyWithRetry(() => import('./pages/MockExams'));
const Psychometric = lazyWithRetry(() => import('./pages/Psychometric'));
const Rentals = lazyWithRetry(() => import('./pages/Rentals'));
const Analytics = lazyWithRetry(() => import('./pages/Analytics'));
const Experts = lazyWithRetry(() => import('./pages/Experts'));
const AdminDashboard = lazyWithRetry(() => import('./pages/AdminDashboard'));
const Plans = lazyWithRetry(() => import('./pages/Plans'));
const Profile = lazyWithRetry(() => import('./pages/Profile'));
const Referrals = lazyWithRetry(() => import('./pages/Referrals'));
const PrivacyPolicy = lazyWithRetry(() => import('./pages/PrivacyPolicy'));
const SecurityPolicy = lazyWithRetry(() => import('./pages/SecurityPolicy'));

/* ────────────────────────────────────────────────────────────────────────────
   ERROR BOUNDARY
   Catches failed chunk loads (or runtime render errors) inside Suspense so
   the entire application does not white-screen.
   ──────────────────────────────────────────────────────────────────────────── */
interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

class RouteErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Send to your logging service (Sentry, LogRocket, etc.)
    console.error('[RouteErrorBoundary] Chunk or render failure:', error, errorInfo);
    if (typeof window !== 'undefined' && isChunkLoadError(error) && !readRetryFlag() && !isReloading) {
      isReloading = true;
      setRetryFlag();
      console.warn('[RouteErrorBoundary] Module version or hook mismatch — synchronizing app state.');
      window.location.reload();
    }
  }

  private handleTryAgain = (): void => {
    this.setState({ hasError: false, isChunkError: false });
  };

  private handleReload = (): void => {
    clearRetryFlag();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const { isChunkError } = this.state;

      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] bg-[#FDFCFB] px-6 text-center">
          <div className="w-16 h-16 bg-red-50 border border-red-100 rounded-2xl flex items-center justify-center mb-6">
            <span className="text-2xl" role="img" aria-label="warning">
              ⚠️
            </span>
          </div>
          <h2 className="text-xl font-display font-black text-slate-900 tracking-tight mb-2">
            System Instability Detected
          </h2>
          <p className="text-sm font-semibold text-slate-500 mb-8 max-w-xs leading-relaxed">
            {isChunkError
              ? 'The requested flight module failed to load. This usually happens when the app has been updated.'
              : 'The requested flight module encountered an unexpected fault. Please try again.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {/* A reload is the only real fix for a rejected dynamic import. */}
            {!isChunkError && (
              <button
                onClick={this.handleTryAgain}
                className="bg-white border border-slate-200 text-slate-700 px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[11px] hover:bg-slate-50 active:scale-95 transition-all"
              >
                Try Again
              </button>
            )}
            <button
              onClick={this.handleReload}
              className="bg-slate-900 text-white px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[11px] hover:bg-slate-800 active:scale-95 transition-all shadow-xl shadow-slate-900/10"
            >
              Reinitialize Systems
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/* ────────────────────────────────────────────────────────────────────────────
   404 NOT FOUND (Inline — no extra chunk needed)
   ──────────────────────────────────────────────────────────────────────────── */
function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] bg-[#FDFCFB] px-6 text-center">
      <h1 className="text-6xl font-display font-black text-slate-900 tracking-tighter italic mb-4">404</h1>
      <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-8">Airspace Not Found</p>
      <a
        href="/"
        className="bg-gradient-to-br from-fly-bronze to-fly-gold text-white px-8 py-4 rounded-xl font-black uppercase tracking-widest text-[11px] hover:brightness-110 active:scale-95 transition-all shadow-xl shadow-fly-gold/20"
      >
        Return to Base
      </a>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   LOADING SKELETON
   Fully accessible: announces status to screen readers and respects
   prefers-reduced-motion.
   ──────────────────────────────────────────────────────────────────────────── */
function PageLoader() {
  return (
    <div
      className="flex flex-col items-center justify-center min-h-[60vh] bg-[#FDFCFB] text-slate-900 px-6"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="relative w-16 h-16 flex items-center justify-center mb-6">
        {/* Outer pulsating echo ring */}
        <div className="absolute inset-0 rounded-full border-2 border-fly-gold/10 animate-ping motion-reduce:animate-none" />
        {/* Swirling brand highlight circle */}
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-fly-gold border-r-fly-gold/40 animate-spin motion-reduce:animate-none" />
        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shadow-inner">
          <div className="w-2.5 h-2.5 rounded-full bg-fly-gold animate-pulse motion-reduce:animate-none" />
        </div>
      </div>
      <p className="font-display font-black text-xs uppercase tracking-[0.25em] text-slate-500 animate-pulse motion-reduce:animate-none">
        Stabilizing Systems...
      </p>
      <span className="sr-only">Loading page content, please wait.</span>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   SKIP LINK — visible only when focused (keyboard users / screen readers)
   ──────────────────────────────────────────────────────────────────────────── */
function SkipToContentLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:bg-slate-900 focus:text-white focus:px-5 focus:py-3 focus:rounded-xl focus:text-[11px] focus:font-black focus:uppercase focus:tracking-widest focus:shadow-xl"
    >
      Skip to main content
    </a>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   APP ROOT
   ──────────────────────────────────────────────────────────────────────────── */
export default function App() {
  const { user } = useAuth();
  const student = user?.role === 'student';
  return <PortalRoutes key={student ? user.id : 'portal'} student={student} />;
}

function PortalRoutes({ student }: { student: boolean }) {
  const location = useLocation();
  const studentNotifications = useNotifications(studentNotificationApi, student, 'student');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  useEffect(() => setNotificationsOpen(false), [location.pathname]);
  const openNotification = (item: PortalNotification) => {
    setNotificationsOpen(false);
    void studentNotifications.markRead(item);
  };
  const adminPage = location.pathname === '/admin' || location.pathname === '/admin/notifications' || isAdminRecordPath(location.pathname);

  return (
    <div className="flex flex-col min-h-screen bg-[#FDFCFB] text-slate-900 font-sans selection:bg-fly-gold/20 tracking-tight">
      <SkipToContentLink />
      <ScrollToTop />
      {!adminPage && <Navbar notifications={student && (
        <NotificationDropdown feed={studentNotifications} open={notificationsOpen} onOpenChange={setNotificationsOpen} onOpenItem={openNotification} />
      )} />}
      {studentNotifications.toast && !adminPage && (
        <p role="status" className="fixed bottom-4 right-4 z-50 rounded-xl border border-blue-200 bg-white px-4 py-3 text-sm font-semibold text-blue-900 shadow-lg">
          {studentNotifications.toast}
        </p>
      )}

      <main id="main-content" className="flex-grow" tabIndex={-1}>
        {student && !notificationsOpen && location.pathname !== '/dashboard/notifications' && studentNotifications.actionError && (
          <p role="alert" className="mx-auto max-w-7xl px-4 pt-3 text-sm text-red-800">{studentNotifications.actionError}</p>
        )}
        {/* The Command Center keeps its header and notification state across admin routes. */}
        <RouteErrorBoundary key={adminPage ? '/admin' : location.pathname}>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public Routes (home, login and sign-up are Next.js pages outside the portal) */}
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/security" element={<SecurityPolicy />} />
              <Route path="/plans" element={<Plans />} />

              {/* Protected Routes */}
              <Route element={<ProtectedRoute />}>
                <Route path="/study" element={<StudyHub />} />
                <Route path="/practice" element={<DGCAQuestionsSolvingPractice />} />
                <Route path="/exams" element={<MockExams />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/experts" element={<Experts />} />
                <Route path="/profile" element={<Profile />} />
              </Route>

              {/* Admin panel: UI gate only; the backend enforces data access. */}
              <Route element={<ProtectedRoute requireRole="student" />}>
                <Route path="/rentals" element={<Rentals />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/dashboard/referrals" element={<Referrals />} />
                <Route path="/dashboard/notifications" element={
                  <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
                    <NotificationCenter feed={studentNotifications} onOpenItem={openNotification} />
                  </div>
                } />
                <Route path="/dashboard/psychometric/*" element={<Psychometric />} />
              </Route>

              <Route element={<ProtectedRoute requireRole="admin" />}>
                <Route path="/admin" element={<AdminDashboard />}>
                  <Route path="notifications" element={null} />
                  <Route path="rentals/:id" element={null} />
                  <Route path="students/:id" element={null} />
                  <Route path="subscriptions/:id" element={null} />
                </Route>
              </Route>

              {/* Catch-all 404 — must be last */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </main>

      {!adminPage && <Footer />}
      {!adminPage && <PrivacyConsent />}
    </div>
  );
}
