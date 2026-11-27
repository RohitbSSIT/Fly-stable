import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import Experts from './Experts';
import { ApiError, type MentorshipBooking, type MentorshipPurpose } from '@/lib/api';

const api = vi.hoisted(() => ({ purposes: vi.fn(), window: vi.fn(), availability: vi.fn(), book: vi.fn(), myBookings: vi.fn(), cancel: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), mentorshipApi: api }));
vi.mock('@/lib/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'student', name: 'Asha', email: 'asha@example.com', phone: '9000000002' } }) }));

const guidance: MentorshipPurpose = { id: 'p1', name: 'Career Guidance', description: 'Guidance about aviation careers.', price: '1500.00', is_active: true };
const window = { first_date: '2026-11-17', last_date: '2026-12-17', day_start: '10:00:00', day_end: '22:00:00', slot_step_minutes: 60, durations: [60], timezone: 'Asia/Kolkata' };
const slots = [
  { start_time: '10:00:00', end_time: '11:00:00', available: true },
  { start_time: '11:00:00', end_time: '12:00:00', available: false },
  { start_time: '12:00:00', end_time: '13:00:00', available: true },
  { start_time: '13:00:00', end_time: '14:00:00', available: true },
];
const booking = (changes: Partial<MentorshipBooking> = {}): MentorshipBooking => ({
  id: 'b1', student_id: 'u1', student_name: 'Asha', student_email: 'asha@example.com', student_mobile: '9000000002',
  purpose_id: 'p1', purpose_name: 'Career Guidance', purpose_description: 'Guidance about aviation careers.', amount: '1500.00',
  session_date: '2026-11-20', start_time: '11:00:00', end_time: '12:00:00', duration_minutes: 60, booking_status: 'pending',
  payment_status: 'not_required', meeting_link: null, created_at: '2026-11-17T10:00:00+05:30', ...changes,
});

const openBooking = async () => {
  render(<MemoryRouter><Experts /></MemoryRouter>);
  const card = await screen.findByRole('article', { name: 'Career Guidance' });
  expect(within(card).getByText('Guidance about aviation careers.')).toBeInTheDocument();
  expect(within(card).getByText('₹1,500')).toBeInTheDocument();
  fireEvent.click(within(card).getByRole('button', { name: 'Book a Career Guidance session' }));
  return screen.findByRole('dialog', { name: 'Book a Career Guidance session' });
};

describe('Mentorship booking (student)', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.purposes.mockResolvedValue([guidance]);
    api.window.mockResolvedValue(window);
    api.availability.mockResolvedValue(slots);
    api.myBookings.mockResolvedValue([]);
  });

  it('offers only the booking window in the calendar and only free times', async () => {
    const dialog = await openBooking();
    expect(await within(dialog).findByText('November 2026')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /16 Nov, 2026, not bookable/ })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: /Tue, 17 Nov, 2026$/ })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Previous month' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next month' }));
    expect(within(dialog).getByRole('button', { name: /17 Dec, 2026$/ })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: /18 Dec, 2026, not bookable/ })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Next month' })).toBeDisabled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Previous month' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /20 Nov, 2026$/ }));
    await waitFor(() => expect(api.availability).toHaveBeenLastCalledWith('p1', '2026-11-20', 60));
    expect(await within(dialog).findByRole('radio', { name: '11:00 AM, unavailable' })).toBeDisabled();
    expect(within(dialog).queryByRole('radio', { name: /10:30 AM/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Choose a date and time' })).toBeDisabled();

    expect(within(dialog).getByText('Each session is 60 minutes.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radiogroup', { name: 'Session length' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: /\d+ min/ })).not.toBeInTheDocument();
  });

  it('shows the chosen date and time before booking and sends only the choice', async () => {
    api.book.mockResolvedValue(booking({ start_time: '13:00:00', end_time: '14:00:00' }));
    const dialog = await openBooking();
    fireEvent.click(await within(dialog).findByRole('button', { name: /20 Nov, 2026$/ }));
    fireEvent.click(await within(dialog).findByRole('radio', { name: '1:00 PM' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Continue · Fri, 20 Nov, 2026 at 1:00 PM/ }));

    expect(within(dialog).getByText('Friday, 20 November 2026')).toBeInTheDocument();
    expect(within(dialog).getByText('1:00 PM IST')).toBeInTheDocument();
    expect(api.book).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Booking' }));
    await waitFor(() => expect(api.book).toHaveBeenCalledWith(
      { purpose_id: 'p1', session_date: '2026-11-20', start_time: '13:00:00', duration_minutes: 60 },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Session requested');
    expect(within(dialog).getByRole('status')).toHaveTextContent('1:00 PM IST');
    expect(within(dialog).getByRole('status')).not.toHaveTextContent('12:00 PM');
    expect(api.myBookings).toHaveBeenCalledTimes(2); // the list reloads
  });

  it('retries the same booking with the same ticket, and a changed booking with a new one', async () => {
    api.book.mockRejectedValueOnce(new ApiError(0, 'Cannot reach the Fly Stable server.'))
      .mockRejectedValueOnce(new ApiError(0, 'Cannot reach the Fly Stable server.'))
      .mockResolvedValueOnce(booking({ start_time: '13:00:00', end_time: '14:00:00' }));
    const dialog = await openBooking();
    const choose = async (time: string) => {
      fireEvent.click(await within(dialog).findByRole('radio', { name: time }));
      fireEvent.click(within(dialog).getByRole('button', { name: /Continue/ }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Booking' }));
    };
    fireEvent.click(await within(dialog).findByRole('button', { name: /20 Nov, 2026$/ }));
    await choose('1:00 PM');
    await waitFor(() => expect(api.book).toHaveBeenCalledTimes(1));
    await choose('1:00 PM'); // the reply was lost: the same request again
    await waitFor(() => expect(api.book).toHaveBeenCalledTimes(2));
    await choose('10:00 AM'); // a different slot is a different request
    await waitFor(() => expect(api.book).toHaveBeenCalledTimes(3));
    const [first, retry, changed] = api.book.mock.calls.map((call) => call[1]);
    expect(retry).toBe(first);
    expect(changed).not.toBe(first);
  });

  it('explains a time that was just taken and refreshes the times', async () => {
    api.book.mockRejectedValue(new ApiError(409, 'You already have a mentorship session booked during this time. Please select another time slot.'));
    const dialog = await openBooking();
    fireEvent.click(await within(dialog).findByRole('button', { name: /20 Nov, 2026$/ }));
    fireEvent.click(await within(dialog).findByRole('radio', { name: '10:00 AM' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Continue/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Booking' }));
    expect(await within(dialog).findByText('You already have a mentorship session booked during this time. Please select another time slot.')).toBeInTheDocument();
    await waitFor(() => expect(api.availability).toHaveBeenCalledTimes(2));
    expect(within(dialog).getByRole('button', { name: 'Choose a date and time' })).toBeDisabled();
  });

  it('lists my sessions with their status and lets me cancel an upcoming one', async () => {
    api.myBookings.mockResolvedValue([
      booking({ id: 'b1', booking_status: 'unavailable', session_date: '2099-01-10' }),
      booking({ id: 'b2', booking_status: 'completed', session_date: '2020-01-10', purpose_name: 'Interview Preparation' }),
    ]);
    api.cancel.mockResolvedValue(booking({ booking_status: 'cancelled' }));
    vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    render(<MemoryRouter><Experts /></MemoryRouter>);
    const list = await screen.findByRole('region', { name: 'My sessions' });
    expect(within(list).getByText('Mentor unavailable · we will email you')).toBeInTheDocument();
    expect(within(list).getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
    fireEvent.click(within(list).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith('b1'));
  });

  it('removes Join Session and displays the server completion time after refresh', async () => {
    vi.useFakeTimers();
    try {
      api.myBookings.mockResolvedValue([booking({ booking_status: 'confirmed', meeting_link: 'https://example.com/session' })]);
      await act(async () => { render(<MemoryRouter><Experts /></MemoryRouter>); });
      const list = screen.getByRole('region', { name: 'My sessions' });
      expect(within(list).getByText('Confirmed')).toBeInTheDocument();
      expect(within(list).getByRole('link', { name: 'Join Session' })).toBeInTheDocument();

      api.myBookings.mockResolvedValue([{
        ...booking({ booking_status: 'completed', meeting_link: 'https://example.com/session' }),
        completed_at: '2026-11-20T06:30:00Z',
      }]);
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(within(list).getByText('Completed')).toBeInTheDocument();
      expect(within(list).getByText(/20 Nov 2026, 12:00 pm IST/i)).toBeInTheDocument();
      expect(within(list).queryByRole('link', { name: 'Join Session' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so when no purpose is open for booking', async () => {
    api.purposes.mockResolvedValue([]);
    render(<MemoryRouter><Experts /></MemoryRouter>);
    expect(await screen.findByText('No mentorship sessions are open for booking right now.')).toBeInTheDocument();
  });
});
