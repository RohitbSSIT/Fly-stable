import { Link, NavLink, useLocation } from 'react-router-dom';
import { LogOut, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { FlyStableLogo } from '@/components/FlyStableLogo';
import { PortalBrand } from './PortalBrand';
import { useAuth } from '@/lib/auth/AuthContext';
import { isAdminRole } from '@/lib/api';
import { goTo, leaveAfter, loginUrlFor } from '@/lib/auth/redirect';

interface NavItem {
  name: string;
  path: string;
  priority?: boolean;
  /** Student-only pages (their APIs refuse other roles). */
  studentOnly?: boolean;
}

const NAV_LINKS: NavItem[] = [
  { name: 'Dashboard', path: '/dashboard', studentOnly: true },
  { name: 'Library', path: '/study' },
  { name: 'MCQ Practice', path: '/practice', studentOnly: true },
  { name: 'Mock Exams', path: '/exams', studentOnly: true },
  { name: 'Psychometric Test', path: '/dashboard/psychometric', studentOnly: true },
  { name: 'Rentals', path: '/rentals', studentOnly: true },
  { name: 'Analytics', path: '/analytics', studentOnly: true },
  { name: 'Mentorship', path: '/experts' },
  { name: 'Plans', path: '/plans' }
];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold/70';

export default function Navbar({ notifications }: { notifications?: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const role = user?.role;
  const student = role === 'student';
  const activeLinks = role && isAdminRole(role)
    ? [...NAV_LINKS.filter((link) => !link.studentOnly), { name: 'Command Center', path: '/admin', priority: true }]
    : role ? NAV_LINKS : NAV_LINKS.filter((link) => !['Library', 'Mentorship', 'Plans'].includes(link.name));

  return (
    <header className="sticky top-0 z-50 border-b border-fly-gold/20 bg-white pt-[var(--sat)]">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-8">
        <div className="relative z-10 flex min-h-16 items-center justify-between gap-2">
          <a href="/" aria-label="Fly Stable — home" className={`flex min-w-0 items-center rounded-sm ${FOCUS_RING}`}>
            {student ? (
              <PortalBrand label="Fly Stable Student" title="Student Dashboard" />
            ) : (
              <div className="flex items-center gap-2">
                <FlyStableLogo size={52} className="size-11 shrink-0 object-contain sm:size-[52px]" />
                <span className="font-display text-lg font-black tracking-tight text-slate-950">Fly Stable</span>
              </div>
            )}
          </a>
          {user ? (
            <div className="flex shrink-0 items-center gap-2">
              {student && notifications}
              <Link to="/profile" aria-label="My Profile" className={`flex min-h-10 items-center gap-2 rounded-xl px-2 text-slate-700 hover:text-fly-bronze ${FOCUS_RING}`}>
                <User className="size-5" aria-hidden />
                <span className="hidden max-w-40 truncate text-xs font-bold sm:block">{user.name}</span>
              </Link>
              <button
                type="button"
                aria-label="Secure logout"
                className={`grid size-10 place-items-center rounded-xl bg-slate-50 text-slate-700 hover:bg-red-50 hover:text-red-700 ${FOCUS_RING}`}
                onClick={() => void leaveAfter(() => logout().catch(() => undefined), '/')}
              >
                <LogOut className="size-4" aria-hidden />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => goTo(loginUrlFor(`${location.pathname}${location.search}`))}
              className={`shrink-0 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white ${FOCUS_RING}`}
            >
              Portal Access
            </button>
          )}
        </div>

        <nav aria-label="Portal navigation" className="custom-scrollbar flex gap-2 overflow-x-auto px-1 py-2">
          {activeLinks.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.path === '/dashboard'}
              className={({ isActive }) => `shrink-0 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${FOCUS_RING} ${
                isActive ? 'border-slate-900 bg-slate-900 text-white'
                  : link.priority ? 'border-red-100 text-red-700 hover:bg-red-50'
                  : 'border-slate-200 text-slate-700 hover:border-fly-gold/50 hover:bg-amber-50'
              }`}
            >
              {link.name}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}
