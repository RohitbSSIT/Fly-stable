/**
 * Where people go after signing in, and how the portal sends signed-out visitors to the login pages.
 *
 * The login pages (Next.js) and the portal (React Router) use different root layouts, so moving
 * between them is always a full page load. The `next` parameter is user-controlled, so it is only
 * honoured for known portal paths on this origin.
 */
import { isAdminRole, type Role } from '@/lib/api';

/** Portal sections, by the role that can use them (`null`: any signed-in account). */
const PORTAL_SECTIONS: Record<string, Role | null> = {
  '/dashboard': 'student',
  '/dashboard/notifications': 'student',
  '/dashboard/referrals': 'student',
  '/study': null,
  '/practice': 'student',
  '/exams': 'student',
  '/rentals': 'student',
  '/analytics': 'student',
  '/experts': null,
  '/profile': null,
  '/plans': null,
  '/privacy': null,
  '/security': null,
  '/admin': 'admin',
  '/admin/notifications': 'admin',
};

export const LOGIN_PATH = '/login';
export const ADMIN_LOGIN_PATH = '/admin/login';

const isPsychometricPath = (pathname: string) =>
  pathname === '/dashboard/psychometric' || pathname.startsWith('/dashboard/psychometric/');

export const isAdminRecordPath = (pathname: string) => /^\/admin\/(rentals|students|subscriptions)\/[\w-]+$/.test(pathname);

const requiredRoleForPath = (pathname: string): Role | null | undefined =>
  pathname in PORTAL_SECTIONS ? PORTAL_SECTIONS[pathname] : isAdminRecordPath(pathname) ? 'admin' : isPsychometricPath(pathname) ? 'student' : undefined;

/** The signed-in home of each role. */
export const homeFor = (role: Role): string => (isAdminRole(role) ? '/admin' : '/dashboard');

/** `next` if it is a portal path on this site (path, optional query and hash), otherwise null. */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || next.length > 512 || !next.startsWith('/') || next.startsWith('//') || /[\\\s]/.test(next)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(next, 'https://fly-stable.invalid');
  } catch {
    return null;
  }
  if (url.origin !== 'https://fly-stable.invalid' || requiredRoleForPath(url.pathname) === undefined) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Where to send a user who just signed in: a safe `next` their role can open, else their home. */
export function destinationAfterLogin(role: Role, next?: string | null): string {
  const path = safeNextPath(next);
  if (path) {
    const required = requiredRoleForPath(new URL(path, 'https://fly-stable.invalid').pathname);
    if (required !== undefined && (required === null || required === role || (required === 'admin' && isAdminRole(role)))) return path;
  }
  return homeFor(role);
}

/** The login page for a portal path, with the path to come back to. */
export function loginUrlFor(path: string): string {
  const pathname = path.split(/[?#]/)[0];
  const base = pathname === '/admin' || pathname.startsWith('/admin/') ? ADMIN_LOGIN_PATH : LOGIN_PATH;
  const next = safeNextPath(path);
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

/** Set once the page is leaving: later redirects (e.g. a route guard reacting to a sign-out) are ignored. */
let leaving = false;

function load(url: string, replace: boolean): void {
  leaving = true;
  if (replace) window.location.replace(url);
  else window.location.assign(url);
}

/** Full page load (the target uses a different root layout). Kept separate so tests can replace it. */
export function goTo(url: string, { replace = false }: { replace?: boolean } = {}): void {
  if (!leaving) load(url, replace);
}

/** Runs `task` (e.g. signing out), then loads `url`; route guards do not redirect in between. */
export async function leaveAfter(task: () => Promise<unknown>, url: string): Promise<void> {
  leaving = true;
  try {
    await task();
  } finally {
    load(url, true);
  }
}

/**
 * Reloads a page the browser restores from its back/forward cache: the session lives in memory and
 * may have changed (signed in or out) since the page was left. Returns the cleanup function.
 */
export function reloadWhenRestoredFromCache(): () => void {
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) window.location.reload();
  };
  window.addEventListener('pageshow', onPageShow);
  return () => window.removeEventListener('pageshow', onPageShow);
}
