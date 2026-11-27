import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import { ApiError, type MentorshipBooking, type PortalNotification, type Role } from '@/lib/api';
import App from '../../App';
import { queryNotifications } from '@/test/notificationServer';

const mocks = vi.hoisted(() => {
  const inbox = () => ({
    notifications: vi.fn(), unreadCount: vi.fn(), notification: vi.fn(),
    markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
  });
  return {
    student: inbox(), admin: inbox(), booking: vi.fn(), updateBooking: vi.fn(), orders: vi.fn(),
    myBookings: vi.fn(), myBooking: vi.fn(), purposes: vi.fn(), goTo: vi.fn(), profile: vi.fn(), reviewApplication: vi.fn(),
    auth: { role: 'student' as Role | null },
  };
});

vi.mock('@/lib/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mocks.auth.role ? { id: 'current-user', name: 'Asha Rao', role: mocks.auth.role } : null,
    loading: false,
  }),
}));
vi.mock('@/lib/auth/redirect', async (original) => ({
  ...await original<typeof import('@/lib/auth/redirect')>(), goTo: mocks.goTo,
}));
vi.mock('@/lib/api', async (original) => {
  const api = await original<typeof import('@/lib/api')>();
  return {
    ...api, studentNotificationApi: mocks.student, adminAccessApi: { ...api.adminAccessApi, ...mocks.admin },
    adminApi: { ...api.adminApi, booking: mocks.booking, updateBooking: mocks.updateBooking, order: mocks.orders, reviewApplication: mocks.reviewApplication },
    profileApi: { ...api.profileApi, get: mocks.profile },
    mentorshipApi: { ...api.mentorshipApi, purposes: mocks.purposes, myBookings: mocks.myBookings, myBooking: mocks.myBooking },
  };
});

const booking: MentorshipBooking = {
  id: 'booking-1', student_id: 'current-user', student_name: 'Asha Rao', student_email: 'asha@example.test',
  student_mobile: '9000000001', purpose_id: 'purpose-1', purpose_name: 'Career Guidance', purpose_description: 'Flight career planning',
  amount: '1500', session_date: '2026-11-24', start_time: '10:00:00', end_time: '11:00:00',
  duration_minutes: 60, payment_status: 'not_required', booking_status: 'pending', meeting_link: null,
  created_at: '2026-11-20T07:00:00Z',
};

const notice: PortalNotification = {
  id: 'notification-1', event_type: 'MENTORSHIP_CONFIRMED', entity_type: 'mentorship_booking', entity_id: booking.id,
  title: 'Mentorship confirmed', message: 'Your mentorship session has been confirmed.', student_id: 'current-user',
  metadata: { purpose_name: booking.purpose_name, session_date: booking.session_date, start_time: booking.start_time, booking_status: 'confirmed' },
  created_at: '2026-11-20T09:00:00Z', read_at: null, is_read: false,
};

function serve(inbox: typeof mocks.student, initial: PortalNotification[]) {
  let items = initial;
  const read = (item: PortalNotification) => ({ ...item, read_at: '2026-11-20T10:00:00Z', is_read: true });
  inbox.notifications.mockImplementation(async (query = {}) => queryNotifications(items, query));
  inbox.unreadCount.mockImplementation(async () => ({ unread_count: items.filter((item) => !item.is_read).length }));
  inbox.notification.mockImplementation(async (id: string) => items.find((item) => item.id === id));
  inbox.markNotificationRead.mockImplementation(async (id: string) => { items = items.map((item) => item.id === id ? read(item) : item); });
  inbox.markAllNotificationsRead.mockImplementation(async () => { items = items.map(read); });
}

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

describe('two-way notification surfaces', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.role = 'student';
    mocks.purposes.mockResolvedValue([]);
    mocks.myBookings.mockResolvedValue([{ ...booking, booking_status: 'confirmed' }]);
    mocks.myBooking.mockImplementation(async (id: string) => {
      if (id !== booking.id) throw new ApiError(404, 'Booking not found.');
      return { ...booking, booking_status: 'confirmed' };
    });
  });

  it('does not add a Notifications menu to the student portal navigation', async () => {
    serve(mocks.student, [notice]);
    renderAt('/security');
    await screen.findByRole('navigation', { name: 'Portal navigation' });
    expect(screen.queryByRole('link', { name: 'Notifications' })).not.toBeInTheDocument();
  });

  it('shows the student badge, opens the related booking, and preserves server read state', async () => {
    serve(mocks.student, [notice]);
    const first = renderAt('/dashboard/notifications');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const dropdown = screen.getByRole('region', { name: 'Notifications' });
    expect(within(dropdown).getByRole('link', { name: 'View all notifications' })).toHaveAttribute('href', '/dashboard/notifications');
    fireEvent.click(within(dropdown).getByRole('link', { name: 'View booking' }));
    expect(await screen.findByRole('region', { name: 'My sessions' })).toHaveTextContent('Career Guidance');
    expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeInTheDocument();
    expect(mocks.student.markNotificationRead).toHaveBeenCalledWith(notice.id, expect.any(AbortSignal));
    expect(mocks.admin.notifications).not.toHaveBeenCalled();
    first.unmount();
    renderAt('/dashboard/notifications');
    expect(await screen.findByText('Read', { selector: 'span' })).toBeInTheDocument();
  });

  it('filters student activity and performs bulk read using the student inbox', async () => {
    serve(mocks.student, [notice, {
      ...notice, id: 'rental-notice', entity_type: 'rental_order', event_type: 'RENTAL_APPROVED',
      title: 'Rental approved', entity_id: 'rental-1', metadata: { rental_status: 'approved' },
    }]);
    renderAt('/dashboard/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    await within(center).findByText('Rental approved');
    fireEvent.change(within(center).getByLabelText('Notification type'), { target: { value: 'mentorship_booking' } });
    await waitFor(() => expect(within(center).queryByText('Rental approved')).not.toBeInTheDocument());
    expect(within(center).getByText(notice.title)).toBeInTheDocument();
    expect(mocks.student.notifications).toHaveBeenLastCalledWith(expect.objectContaining({
      category: 'mentorship_booking', created_after: expect.any(String), offset: 0,
    }));
    fireEvent.click(within(center).getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeInTheDocument();
    expect(mocks.student.markAllNotificationsRead).toHaveBeenCalledOnce();
  });

  it('shows read and unread Student history with a 30-day server cutoff', async () => {
    serve(mocks.student, [
      notice,
      { ...notice, id: 'read-notification', title: 'Earlier update', read_at: '2026-11-20T10:00:00Z', is_read: true },
    ]);
    renderAt('/dashboard/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    expect(await within(center).findByText('Earlier update')).toBeInTheDocument();
    // The list covers 30 days while the unread count covers everything, so the page says so (LOW-02).
    expect(within(center).getByText('Showing notifications from the last 30 days.')).toBeInTheDocument();
    expect(within(center).getByText('Read', { selector: 'span' })).toBeInTheDocument();
    expect(within(center).getByText('Unread', { selector: 'span' })).toBeInTheDocument();
    expect(mocks.student.notifications).toHaveBeenCalledWith(expect.objectContaining({
      created_after: expect.any(String), offset: 0,
    }));
  });

  it('returns signed-out students to their notification center after login', async () => {
    mocks.auth.role = null;
    renderAt('/dashboard/notifications');
    await waitFor(() => expect(mocks.goTo).toHaveBeenCalledWith('/login?next=%2Fdashboard%2Fnotifications', { replace: true }));
    expect(mocks.student.notifications).not.toHaveBeenCalled();
  });

  it('opens one booking directly, and says when it does not exist', async () => {
    renderAt(`/experts?booking=${booking.id}`);
    expect(await screen.findByText('Back to mentorship')).toBeInTheDocument();
    await waitFor(() => expect(mocks.myBooking).toHaveBeenCalledWith(booking.id));
    expect(mocks.myBookings).not.toHaveBeenCalled(); // no list scan
  });

  it('shows "Booking not found" for a booking that is not the student\'s', async () => {
    renderAt('/experts?booking=someone-elses');
    expect(await screen.findByText('Booking not found.')).toBeInTheDocument();
    expect(mocks.myBookings).not.toHaveBeenCalled();
  });

  it('opens an admin mentorship notification in the existing booking workflow', async () => {
    mocks.auth.role = 'sub_admin';
    serve(mocks.admin, [{ ...notice, title: 'New mentorship booking', event_type: 'MENTORSHIP_BOOKED', metadata: { ...notice.metadata, student_name: 'Asha Rao', booking_status: 'pending' } }]);
    mocks.booking.mockResolvedValue(booking);
    mocks.updateBooking.mockImplementation(async () => {
      mocks.booking.mockResolvedValue({ ...booking, booking_status: 'confirmed' });
      return { ...booking, booking_status: 'confirmed' };
    });
    renderAt('/admin/notifications');
    const link = await screen.findByRole('link', { name: 'View booking' });
    fireEvent.click(screen.getByText('View details'));
    expect(await screen.findByText(booking.student_email)).toBeInTheDocument();
    fireEvent.click(link);
    const details = await screen.findByRole('region', { name: 'Booking of Asha Rao' });
    fireEvent.click(within(details).getByRole('button', { name: 'confirm' }));
    await waitFor(() => expect(mocks.updateBooking).toHaveBeenCalledWith(booking.id, { booking_status: 'confirmed' }));
    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    expect(mocks.student.notifications).not.toHaveBeenCalled();
  });

  it('separates a pending plan selection from a verified payment and opens the actual order', async () => {
    mocks.auth.role = 'admin';
    serve(mocks.admin, [
      { ...notice, event_type: 'PLAN_SELECTED', entity_type: 'order', entity_id: 'order-1', title: 'New student plan selection', message: 'A student has selected Premium.',
        metadata: { plan_name: 'Premium', duration_days: 30, price: '499', payment_status: 'pending', subscription_status: 'not_created' } },
      { ...notice, id: 'payment-1', event_type: 'PAYMENT_SUCCESS', entity_type: 'payment', entity_id: 'payment-1', title: 'Payment received', message: 'A verified payment has been received.',
        metadata: { order_id: 'order-2', amount: '499', payment_status: 'paid' } },
    ]);
    mocks.orders.mockResolvedValue({ id: 'order-1', order_number: 'FS-101', total_amount: '499', status: 'pending', items: [], payment_status: 'failed' });
    renderAt('/admin/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    await within(center).findByText('Payment received');
    fireEvent.change(within(center).getByLabelText('Notification type'), { target: { value: 'subscription' } });
    await waitFor(() => expect(within(center).queryByText('Payment received')).not.toBeInTheDocument());
    // The row no longer repeats the selection-time "Payment pending"; the details show the order now (LOW-06).
    expect(within(center).queryByText('Payment pending')).not.toBeInTheDocument();
    fireEvent.click(within(center).getByText('View details'));
    const fields = await within(center).findByText('Payment status when selected');
    expect(fields.parentElement?.parentElement).toHaveTextContent('Payment statusPayment failed');
    expect(fields.nextElementSibling).toHaveTextContent('Payment pending');
    fireEvent.click(within(center).getByRole('link', { name: 'View plan selection' }));
    expect(await screen.findByText('FS-101')).toBeInTheDocument();
    expect(mocks.orders).toHaveBeenCalledWith('order-1');
  });

  it('shows the booking as it is now, keeps what it was, and says when it was deleted (LOW-06, MED-04)', async () => {
    serve(mocks.student, [
      { ...notice, metadata: { ...notice.metadata, booking_status: 'confirmed', session_date: '2026-11-24' } },
      { ...notice, id: 'gone-notice', entity_id: 'deleted-booking', title: 'Mentorship updated', event_type: 'MENTORSHIP_UPDATED' },
    ]);
    mocks.myBooking.mockImplementation(async (id: string) => {
      if (id !== booking.id) throw new ApiError(404, 'Booking not found.');
      return { ...booking, booking_status: 'cancelled', session_date: '2026-11-26' };
    });
    renderAt('/dashboard/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    const [live, gone] = await within(center).findAllByText('View details');
    fireEvent.click(live);
    const was = await within(center).findByText('Status when notified');
    expect(was.nextElementSibling).toHaveTextContent('Confirmed');
    const list = was.parentElement!.parentElement!;
    expect(list).toHaveTextContent('Booking statusCancelled');
    expect(list).toHaveTextContent('Session date26 Nov 2026');
    expect(list).toHaveTextContent('Session date when notified24 Nov 2026');
    fireEvent.click(gone);
    expect(await within(center).findByText(/This record no longer exists/)).toBeInTheDocument();
  });

  it('labels a student cancellation for admins and opens the booking (MED-04)', async () => {
    mocks.auth.role = 'admin';
    serve(mocks.admin, [{
      ...notice, event_type: 'MENTORSHIP_CANCELLED', title: 'Mentorship cancelled by student', message: 'Asha Rao cancelled their Career Guidance session.',
      metadata: { ...notice.metadata, booking_status: 'cancelled', cancelled_by: 'student', student_name: 'Asha Rao' },
    }]);
    mocks.booking.mockResolvedValue({ ...booking, booking_status: 'cancelled' });
    renderAt('/admin/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    expect(await within(center).findByText('Mentorship cancelled by student')).toBeInTheDocument();
    fireEvent.click(within(center).getByText('View details'));
    const by = await within(center).findByText('Cancelled by');
    expect(by.nextElementSibling).toHaveTextContent('Student');
    expect(within(center).getByRole('link', { name: 'View booking' })).toHaveAttribute('href', `/admin?booking=${booking.id}`);
  });

  it('marks single notifications read at once, side by side, without a stale poll undoing it (LOW-08)', async () => {
    const second = { ...notice, id: 'notification-2', title: 'Rental approved', entity_type: 'rental_order', event_type: 'RENTAL_APPROVED', entity_id: 'rental-1' };
    serve(mocks.student, [notice, second]);
    const pending: Array<() => void> = [];
    mocks.student.markNotificationRead.mockImplementation((id: string) => new Promise<void>((resolve) => pending.push(() => resolve(void id))));
    renderAt('/dashboard/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    await within(center).findByText('Rental approved');
    expect(await within(center).findByText('2 unread')).toBeInTheDocument();
    fireEvent.click(within(center).getByRole('button', { name: `Mark as read for ${notice.title}` }));
    fireEvent.click(within(center).getByRole('button', { name: `Mark as read for ${second.title}` }));
    // Both requests go out (one does not block the other) and the page shows them read before the replies.
    expect(mocks.student.markNotificationRead).toHaveBeenCalledTimes(2);
    expect(await within(center).findByText('0 unread')).toBeInTheDocument();
    expect(within(center).queryByRole('button', { name: /Mark as read for/ })).not.toBeInTheDocument();
    // A poll answered from the server's old state (both still unread) does not bring them back.
    fireEvent.focus(window);
    await waitFor(() => expect(mocks.student.unreadCount.mock.calls.length).toBeGreaterThan(1));
    expect(within(center).getByText('0 unread')).toBeInTheDocument();
    // Clicking again while a request runs sends nothing more.
    expect(mocks.student.markNotificationRead).toHaveBeenCalledTimes(2);
    pending.forEach((resolve) => resolve());
    await waitFor(() => expect(within(center).getAllByText('Read', { selector: 'span' })).toHaveLength(2));
    expect(within(center).getByText('0 unread')).toBeInTheDocument();
  });

  it('puts a notification back to unread when marking it fails (LOW-08)', async () => {
    serve(mocks.student, [notice]);
    mocks.student.markNotificationRead.mockRejectedValue(new ApiError(503, 'Service unavailable.'));
    renderAt('/dashboard/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    fireEvent.click(await within(center).findByRole('button', { name: `Mark as read for ${notice.title}` }));
    expect(await within(center).findByText(/Could not mark the notification as read. Service unavailable./)).toBeInTheDocument();
    expect(await within(center).findByText('1 unread')).toBeInTheDocument();
    expect(within(center).getByRole('button', { name: `Mark as read for ${notice.title}` })).toBeEnabled();
  });

  it('reloads the inbox when another tab marks notifications read (LOW-08)', async () => {
    serve(mocks.student, [notice]);
    renderAt('/dashboard/notifications');
    await screen.findByRole('region', { name: 'Notification Center' });
    await waitFor(() => expect(mocks.student.unreadCount).toHaveBeenCalled());
    const before = mocks.student.unreadCount.mock.calls.length;
    const otherTab = new BroadcastChannel('fly-stable:notifications:student');
    otherTab.postMessage('read');
    await waitFor(() => expect(mocks.student.unreadCount.mock.calls.length).toBeGreaterThan(before));
    otherTab.close();
  });

  it('opens the Notification Center with one history request (LOW-03)', async () => {
    serve(mocks.student, [notice]);
    renderAt('/dashboard/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    await within(center).findByText(notice.title);
    await waitFor(() => expect(mocks.student.unreadCount).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    const history = mocks.student.notifications.mock.calls.filter(([query]) => query?.offset === 0);
    expect(history).toHaveLength(1);
  });

  it('offers no retry for a record that does not exist, but does for other failures (LOW-09)', async () => {
    mocks.auth.role = 'admin';
    serve(mocks.admin, []);
    mocks.orders.mockRejectedValue(new ApiError(404, 'Order not found.'));
    const missing = renderAt('/admin?order=missing');
    expect(await screen.findByText('Order not found.')).toBeInTheDocument();
    expect(screen.getByText(/It may have been removed/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    missing.unmount();
    mocks.orders.mockRejectedValue(new ApiError(503, 'Service unavailable.'));
    renderAt('/admin?order=order-1');
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows the recorded application decision in the read-only admin and student views', async () => {
    const profile = { student_id: 'FS-1', application_status: 'approved' };
    mocks.profile.mockResolvedValue(profile);
    const application: PortalNotification = {
      ...notice, event_type: 'APPLICATION_SUBMITTED', entity_type: 'student_application',
      entity_id: 'application-1', title: 'New student application', metadata: { application_status: 'pending' },
    };
    mocks.auth.role = 'admin';
    serve(mocks.admin, [application]);
    const adminView = renderAt('/admin/notifications');
    fireEvent.click(await screen.findByRole('link', { name: 'View application' }));
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /approve application|reject application/i })).not.toBeInTheDocument();
    expect(mocks.reviewApplication).not.toHaveBeenCalled();
    expect(mocks.profile).toHaveBeenCalledWith('current-user', 'admin');
    adminView.unmount();

    mocks.auth.role = 'student';
    serve(mocks.student, [{ ...application, event_type: 'APPLICATION_APPROVED', title: 'Application approved', metadata: { application_status: 'approved' } }]);
    renderAt('/dashboard/notifications');
    fireEvent.click(await screen.findByRole('link', { name: 'View application' }));
    const decision = await screen.findByRole('region', { name: 'Application status' });
    expect(decision).toHaveTextContent('Approved');
  });
});
