import type { MentorshipBooking, MentorshipBookingStatus } from '@/lib/api';
import { cn } from '../../lib/utils';

export const mentorshipStatuses = {
  pending: { label: 'Pending', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  confirmed: { label: 'Confirmed', tone: 'bg-blue-50 text-blue-800 border-blue-200' },
  unavailable: { label: 'Mentor unavailable', tone: 'bg-red-50 text-red-800 border-red-200' },
  rejected: { label: 'Rejected', tone: 'bg-red-50 text-red-800 border-red-200' },
  cancelled: { label: 'Cancelled', tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  completed: { label: 'Completed', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
} satisfies Record<MentorshipBookingStatus, { label: string; tone: string }>;

export function MentorshipStatusBadge({ status, label }: { status: MentorshipBookingStatus; label?: string }) {
  const info = mentorshipStatuses[status];
  return (
    <span className={cn('inline-block rounded-full border px-2.5 py-1 text-xs font-semibold', info?.tone ?? 'bg-slate-100 text-slate-700 border-slate-200')}>
      {label ?? info?.label ?? status}
    </span>
  );
}

const completionDate = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

export function formatMentorshipCompletion(booking: Pick<MentorshipBooking, 'booking_status' | 'completed_at'>): string | null {
  if (booking.booking_status !== 'completed' || !booking.completed_at) return null;
  const timestamp = Date.parse(booking.completed_at);
  return Number.isFinite(timestamp) ? `${completionDate.format(timestamp)} IST` : null;
}
