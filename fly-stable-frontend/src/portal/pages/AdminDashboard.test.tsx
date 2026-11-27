import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import AdminDashboard from './AdminDashboard';
import App from '../App';
import { ApiError, type AdminNotification, type AdminStudent, type MentorshipBooking, type RentalOrder } from '@/lib/api';
import { queryNotifications } from '@/test/notificationServer';

const admin = vi.hoisted(() => ({ overview: vi.fn(), bookings: vi.fn(), booking: vi.fn(), updateBooking: vi.fn(), rental: vi.fn(), rentals: vi.fn(), setRentalStatus: vi.fn(), studentDetails: vi.fn(), students: vi.fn(), subscriptions: vi.fn(), subscription: vi.fn(), plans: vi.fn(), payments: vi.fn(), studentAssessmentAttempts: vi.fn() }));
const reads = vi.hoisted(() => ({ profile: vi.fn(), product: vi.fn() }));
const access = vi.hoisted(() => ({
  list: vi.fn(), review: vi.fn(), notifications: vi.fn(), notification: vi.fn(), unreadCount: vi.fn(),
  markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: { id: 'admin-1', name: 'Ada Admin', email: 'ada@example.com', phone: '9876543210', role: 'admin', status: 'active', email_verified: true, phone_verified: true, permissions: undefined as string[] | undefined } }));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, ...admin }, adminAccessApi: access, profileApi: { ...actual.profileApi, get: reads.profile }, rentalApi: { ...actual.rentalApi, product: reads.product } };
});
vi.mock('@/lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, logout: vi.fn() }),
}));

const booking = (changes: Partial<MentorshipBooking> = {}): MentorshipBooking => ({
  id: 'b1', student_id: 'u1', student_name: 'Asha Rao', student_email: 'asha@example.com', student_mobile: '9000000002',
  purpose_id: 'p1', purpose_name: 'Career Guidance', purpose_description: 'Guidance about aviation careers.', amount: '1500.00',
  session_date: '2026-11-20', start_time: '11:00:00', end_time: '12:00:00', duration_minutes: 60, booking_status: 'pending',
  payment_status: 'not_required', meeting_link: null, created_at: '2026-11-17T10:00:00+05:30', ...changes,
});

const renderDashboard = () => render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
const openAdminRoute = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

const notification = (index: number, read = false): AdminNotification => ({
  id: `n${index}`,
  request_id: `r${index}`,
  event_type: 'ADMIN_ACCESS_REQUEST_CREATED', entity_type: 'admin_access_request', entity_id: `r${index}`,
  title: 'New admin access request', message: `Applicant ${index} requested admin access.`, metadata: {}, student_id: null,
  created_at: new Date(Date.UTC(2026, 10, 19, 0, index)).toISOString(),
  read_at: read ? '2026-11-20T00:00:00Z' : null,
  is_read: read,
  request: {
    id: `r${index}`, name: `Applicant ${index}`, email: `applicant${index}@example.com`, phone: null,
    submitted_at: '2026-11-19T00:00:00Z', status: 'pending', reviewer_id: null, reviewer_name: null,
    reviewed_at: null, admin_account_id: null, email_verified_at: null,
  },
});

const student: AdminStudent = { id: 'u1', name: 'Asha Rao', email: 'asha@example.com', phone: '9000000002', status: 'active', email_verified: true, phone_verified: false, created_at: '2026-11-17T10:00:00+05:30', last_login_at: null };
const rentalOrder: RentalOrder = { id: 'rental-1', order_number: 'REN-101', student_id: 'u1', start_date: '2026-11-20', end_date: '2026-11-22', status: 'confirmed', payment_status: 'unpaid', duration_days: 3, rental_amount: '600.00', total_amount: '850.00', security_deposit: '250.00', shipping_address: 'Aviation Road, Delhi', created_at: '2026-11-18', items: [{ product_id: 'cx3', product_name: 'CX-3 Flight Computer', quantity: 1, price_per_day: '200.00', total_amount: '600.00' }] };

function serveNotifications(initial: AdminNotification[]) {
  let items = initial;
  access.notifications.mockImplementation(async (query = {}) => queryNotifications(items, query));
  access.notification.mockImplementation(async (id: string) => items.find((item) => item.id === id));
  access.unreadCount.mockImplementation(async () => ({ unread_count: items.filter((item) => !item.read_at).length }));
  access.markNotificationRead.mockImplementation(async (id: string) => {
    items = items.map((item) => item.id === id ? { ...item, is_read: true, read_at: '2026-11-20T00:00:00Z' } : item);
  });
  access.markAllNotificationsRead.mockImplementation(async () => {
    items = items.map((item) => ({ ...item, is_read: true, read_at: '2026-11-20T00:00:00Z' }));
  });
  return { replace: (next: AdminNotification[]) => { items = next; } };
}

const openSessions = async () => {
  renderDashboard();
  fireEvent.click(screen.getByRole('tab', { name: 'Tutors' }));
  return screen.findByText('Mentorship bookings');
};

describe('Admin mentorship sessions', () => {
  beforeEach(() => {
    Object.values(admin).forEach((fn) => fn.mockReset());
    Object.values(access).forEach((fn) => fn.mockReset());
    Object.values(reads).forEach((fn) => fn.mockReset());
    admin.overview.mockResolvedValue({ students: 0, active_subscriptions: 0, revenue: '0', pending_rentals: 0, pending_bookings: 0, active_questions: 0, live_mock_exams: 0 });
    access.list.mockResolvedValue({ items: [], total: 0 });
    access.review.mockResolvedValue(undefined);
    access.notifications.mockResolvedValue([]);
    access.unreadCount.mockResolvedValue({ unread_count: 0 });
    access.markNotificationRead.mockResolvedValue(undefined);
    auth.user = { id: 'admin-1', name: 'Ada Admin', email: 'ada@example.com', phone: '9876543210', role: 'admin', status: 'active', email_verified: true, phone_verified: true, permissions: undefined };
  });

  it('moves server-confirmed rentals through shipped and returned with exactly three filters', async () => {
    admin.students.mockResolvedValue([student]);
    let order = rentalOrder;
    admin.rentals.mockImplementation(async (status) => status === order.status ? [order] : []);
    admin.setRentalStatus.mockImplementation(async (id, status) => {
      expect(id).toBe(rentalOrder.id);
      order = { ...order, status };
      return order;
    });
    renderDashboard();
    fireEvent.click(screen.getByRole('tab', { name: 'Rentals' }));
    expect(await screen.findByText('CX-3 Flight Computer × 1')).toBeInTheDocument();
    const filters = within(screen.getByRole('group', { name: 'Filter rental orders' }));
    expect(filters.getAllByRole('button').map((button) => button.textContent?.trim())).toEqual(['Confirmed', 'Shipped', 'Returned']);
    expect(admin.rentals).toHaveBeenCalledWith('confirmed', { limit: 21, offset: 0 });
    expect(screen.getByText('Asha Rao')).toBeInTheDocument();
    expect(screen.getByText('Unpaid')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(approve|reject|cancel|mark returned)$/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Mark shipped' }));
    expect(await screen.findByText('REN-101 was marked shipped.')).toBeInTheDocument();
    expect(await screen.findByText('No rental orders.')).toBeInTheDocument();
    fireEvent.click(filters.getByRole('button', { name: 'Shipped' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark returned' }));
    expect(await screen.findByText('REN-101 was marked returned.')).toBeInTheDocument();
    await screen.findByText('No rental orders.');
    fireEvent.click(filters.getByRole('button', { name: 'Returned' }));
    expect(await screen.findByText('REN-101')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark (shipped|returned)/i })).toBeNull();
    expect(admin.setRentalStatus.mock.calls).toEqual([[rentalOrder.id, 'shipped'], [rentalOrder.id, 'returned']]);
  });

  it('filters, sorts and pages Student Information on the server and reads a single student details response', async () => {
    auth.user = { ...auth.user, role: 'sub_admin' };
    const directoryStudent = { ...student, student_id: 'FS-401', subscription_status: 'active', latest_rental_status: 'confirmed', assessment_attempts: 3, last_assessment_at: '2026-11-18' };
    const others = Array.from({ length: 20 }, (_, i) => ({ ...directoryStudent, id: 'other-' + i, student_id: 'FS-' + i, name: 'Cadet ' + i }));
    admin.students.mockImplementation(async (search, offset, limit) => (search ? [directoryStudent] : [directoryStudent, ...others]).slice(offset, offset + limit));
    const completed = { assessment_id: 'paper-1', status: 'submitted', started_at: '2026-11-18T10:00:00Z', submitted_at: '2026-11-18T10:25:00Z', completed_at: '2026-11-18T10:25:00Z' };
    const raw = { status: 'completed', score: '3', max_score: '4', total_questions: 4, correct_answers: 3, incorrect_answers: 1, percentage: '75.00', report: { score_type: 'raw' } };
    admin.studentDetails.mockResolvedValue({
      ...directoryStudent,
      profile: { student_id: 'FS-401', aviation_goal: 'Commercial pilot' },
      rentals: [rentalOrder],
      subscriptions: { current_plan: { plan: { name: 'Fly Stable Monthly', duration_days: 30 }, effective_status: 'active' }, history: [], payment_history: [] },
      physics_assessment_history: [{ ...completed, attempt_id: 'p1', assessment_name: 'Flight dynamics', assessment_type: 'physics', result: raw }],
      mathematics_assessment_history: [{ ...completed, attempt_id: 'm1', assessment_name: 'Equations', assessment_type: 'mathematics', result: raw }],
      personality_assessment_history: [{ ...completed, attempt_id: 'p2', assessment_name: 'Work Style', assessment_type: 'personality', result: { status: 'completed', personality_results: { dimension_scores: { Adaptability: '72' } }, overall_result: { weighted_score: '80' } } }],
      mock_exams: [{ attempt_id: 'm2', exam_name: 'Air Navigation Mock', subject_name: 'Navigation', percentage: '72', exam_date: completed.started_at, status: 'completed' }],
      learning_progress: { enrolled_courses: null, selected_subjects: [], studied_books: [{ id: 'b1', name: 'Flight manuals' }], studied_subjects: [], completed_modules: [], module_progress: [], subject_performance: [], study_activity: { practice_answers: 8, last_practice_at: null, last_module_access_at: null } },
      mentorship: { assigned_tutor: { id: 't1', name: 'Captain Desai' }, bookings: [booking()] },
    });
    openAdminRoute('/admin');
    fireEvent.click(await screen.findByRole('tab', { name: 'Students' }));
    await screen.findByRole('heading', { name: 'Student Information' });
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Cadet 19')).toBeInTheDocument();
    expect(admin.students).toHaveBeenLastCalledWith('', 20, 21, { sort_by: 'created_at', sort_order: 'desc' });
    const search = screen.getByRole('searchbox', { name: 'Search students' });
    for (const keyword of ['FS-401', 'Asha', 'asha@example.com', '9000000002']) {
      fireEvent.change(search, { target: { value: keyword } });
      fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
      expect(await screen.findByRole('link', { name: 'View details for Asha Rao' })).toBeInTheDocument();
      expect(admin.students).toHaveBeenLastCalledWith(keyword, 0, 21, { sort_by: 'created_at', sort_order: 'desc' });
    }
    fireEvent.change(screen.getByLabelText('Registered from'), { target: { value: '2026-11-17' } });
    fireEvent.change(screen.getByLabelText('Registered to'), { target: { value: '2026-11-19' } });
    for (const [label, value] of [['Account status', 'active'], ['Subscription status', 'active'], ['Rental status', 'confirmed'], ['Assessment activity', 'completed'], ['Assessment type', 'physics'], ['Sort by', 'name'], ['Sort order', 'asc']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(admin.students).toHaveBeenLastCalledWith('9000000002', 0, 21, {
      registered_from: '2026-11-17', registered_to: '2026-11-19', account_status: 'active', subscription_status: 'active',
      rental_status: 'confirmed', assessment_activity: 'completed', assessment_type: 'physics', sort_by: 'name', sort_order: 'asc',
    });
    fireEvent.click(await screen.findByRole('link', { name: 'View details for Asha Rao' }));
    const profile = await screen.findByRole('region', { name: 'Asha Rao' });
    expect(within(profile).getByText('FS-401')).toBeInTheDocument();
    expect(profile.querySelector('input, select, textarea, [contenteditable], form')).toBeNull();
    expect(within(profile).queryByRole('button', { name: /edit|update|delete|combined/i })).toBeNull();
    for (const [label, value] of [
      ['Academic / Student Profile', 'Commercial pilot'], ['Rental Information', 'CX-3 Flight Computer × 1'],
      ['Subscription Information', 'Fly Stable Monthly'], ['Mock Exam History', 'Air Navigation Mock'],
      ['Physics Assessment', '75%'], ['Mathematics Assessment', 'Equations'], ['Personality Assessment', '80'],
      ['Learning Progress', 'Flight manuals'], ['Mentorship Sessions', 'Captain Desai'],
    ]) {
      fireEvent.click(within(profile).getByRole('button', { name: label }));
      expect(within(profile).getByText(value)).toBeInTheDocument();
    }
    expect(admin.studentDetails).toHaveBeenCalledExactlyOnceWith('u1');
    expect(admin.studentAssessmentAttempts).not.toHaveBeenCalled();
  }, 12000);

  it('keeps the profile route restricted to administrators', async () => {
    auth.user = { ...auth.user, role: 'student' };
    openAdminRoute('/admin/students/u1');
    expect(await screen.findByRole('heading', { name: 'Restricted Area' })).toBeInTheDocument();
    expect(admin.students).not.toHaveBeenCalled();
  });

  it('opens a notification at its request and approves it after confirmation', async () => {
    const request = { id: 'r1', name: 'Asha Rao', email: 'asha@example.com', phone: '9876543210', email_verified_at: '2026-11-19T10:02:00+05:30', submitted_at: '2026-11-19T10:00:00+05:30', status: 'pending', reviewer_name: null, reviewed_at: null };
    access.list.mockResolvedValue({ items: [], total: 0 });
    access.notifications.mockResolvedValue([{ ...notification(1), request }]);
    access.unreadCount.mockResolvedValue({ unread_count: 1 });
    access.review.mockResolvedValue({ ...request, status: 'approved' });
    renderDashboard();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(screen.getByRole('button', { name: 'View access request for Asha Rao' }));
    expect(access.markNotificationRead).toHaveBeenCalledWith('n1', expect.any(AbortSignal));
    expect(await screen.findByRole('heading', { name: 'Admin Access Requests' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve' })[0]);
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /confirm approval/i }));
    await waitFor(() => expect(access.review).toHaveBeenCalledWith('r1', 'approved'));
    expect(await screen.findByRole('status')).toHaveTextContent('Asha Rao was approved.');
  });

  it('rejects a pending request after confirmation', async () => {
    const request = { id: 'r2', name: 'Ravi Shah', email: 'ravi@example.com', phone: '9876543211', submitted_at: '2026-11-19T11:00:00+05:30', status: 'pending', reviewer_name: null, reviewed_at: null };
    access.list.mockResolvedValue({ items: [request], total: 1 });
    access.review.mockResolvedValue({ ...request, status: 'rejected' });
    renderDashboard();
    fireEvent.click(await screen.findByRole('tab', { name: 'Access Requests' }));
    expect((await screen.findAllByRole('button', { name: 'Approve' }))[0]).toBeDisabled();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Reject' }))[0]);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /confirm rejection/i }));
    await waitFor(() => expect(access.review).toHaveBeenCalledWith('r2', 'rejected'));
    expect(await screen.findByRole('status')).toHaveTextContent('Ravi Shah was rejected.');
  });

  it('gives a Sub Admin notifications and every operational menu but no access-request controls', () => {
    auth.user = { ...auth.user, role: 'sub_admin', permissions: ['students'] };
    renderDashboard();
    const navigation = within(screen.getByRole('navigation', { name: 'Admin navigation' }));
    const tabs = navigation.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual([
      'Overview', 'Notifications', 'Content', 'MCQ Practice', 'Mock Exams', 'Psychometric Test', 'Students',
      'Rentals', 'Mentorship', 'Tutors', 'Plans', 'Payments',
    ]);
    expect(screen.queryByRole('tab', { name: 'Access Requests' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Notifications/i })).toBeInTheDocument();
  });

  it('lists every booking with the student contact, purpose, price, date, time and status', async () => {
    admin.bookings.mockResolvedValue({ items: [booking()], total: 1 });
    await openSessions();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Student Name', 'Email', 'Mobile Number', 'Purpose', 'Description', 'Price', 'Date', 'Time', 'Status', 'Action']);
    const row = screen.getAllByRole('row')[1];
    for (const text of ['Asha Rao', 'asha@example.com', '9000000002', 'Career Guidance', 'Guidance about aviation careers.', '₹1,500', '20 Nov 2026', '11:00–12:00', 'Pending']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(within(row).getByRole('link', { name: 'asha@example.com' })).toHaveAttribute('href', 'mailto:asha@example.com');
    expect(admin.bookings).toHaveBeenCalledWith('', 0, 25);
  });

  it('marks a mentor unavailable and moves the booking to the agreed time', async () => {
    admin.bookings.mockResolvedValue({ items: [booking()], total: 1 });
    admin.booking.mockResolvedValue(booking());
    admin.updateBooking.mockResolvedValue(booking({ booking_status: 'unavailable' }));
    await openSessions();
    fireEvent.click(screen.getByRole('button', { name: 'View booking of Asha Rao' }));
    const details = await screen.findByRole('region', { name: 'Booking of Asha Rao' });
    expect(within(details).getByText('No online payment')).toBeInTheDocument();
    expect(within(details).getByRole('link', { name: 'email student' })).toHaveAttribute('href', 'mailto:asha@example.com');

    fireEvent.click(within(details).getByRole('button', { name: 'mentor unavailable' }));
    expect(admin.updateBooking).not.toHaveBeenCalled();
    fireEvent.click(within(details).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(admin.updateBooking).toHaveBeenCalledWith('b1', { booking_status: 'unavailable' }));
    await waitFor(() => expect(within(details).queryByRole('button', { name: 'OK' })).not.toBeInTheDocument());

    const move = within(details).getByRole('form', { name: 'Move booking' });
    fireEvent.change(within(move).getByLabelText('New date'), { target: { value: '2026-11-22' } });
    fireEvent.change(within(move).getByLabelText('Start time (IST)'), { target: { value: '19:00' } });
    expect(within(move).getByText('60 minutes')).toBeInTheDocument();
    expect(within(move).queryByRole('combobox', { name: 'Length' })).not.toBeInTheDocument();
    fireEvent.click(within(move).getByRole('button', { name: 'Move booking' }));
    expect(admin.updateBooking).toHaveBeenCalledTimes(1);
    fireEvent.click(within(details).getByRole('button', { name: 'OK' }));
    await waitFor(() =>
      expect(admin.updateBooking).toHaveBeenLastCalledWith('b1', { session_date: '2026-11-22', start_time: '19:00:00' })
    );
  });

  it('shows the server reason when the agreed time is taken', async () => {
    admin.bookings.mockResolvedValue({ items: [booking({ booking_status: 'unavailable' })], total: 1 });
    admin.booking.mockResolvedValue(booking({ booking_status: 'unavailable' }));
    admin.updateBooking.mockRejectedValue(new ApiError(409, 'Another booking of this purpose already holds that time.'));
    await openSessions();
    fireEvent.click(screen.getByRole('button', { name: 'View booking of Asha Rao' }));
    const details = await screen.findByRole('region', { name: 'Booking of Asha Rao' });
    fireEvent.click(within(within(details).getByRole('form', { name: 'Move booking' })).getByRole('button', { name: 'Move booking' }));
    fireEvent.click(within(details).getByRole('button', { name: 'OK' }));
    expect(await within(details).findByText('Another booking of this purpose already holds that time.')).toBeInTheDocument();
    expect(within(details).getByRole('button', { name: 'OK' })).toBeEnabled();
  });

  it('discards a popup update when the admin chooses Go back or closes the popup', async () => {
    admin.bookings.mockResolvedValue({ items: [booking()], total: 1 });
    admin.booking.mockResolvedValue(booking());
    await openSessions();
    const view = screen.getByRole('button', { name: 'View booking of Asha Rao' });
    fireEvent.click(view);

    const dialog = screen.getByRole('dialog', { name: 'Mentorship booking' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'confirm' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Go back' }));
    expect(within(dialog).queryByRole('button', { name: 'OK' })).not.toBeInTheDocument();

    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Meeting link' }), { target: { value: 'https://meet.example.test/session' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'save link' }));
    expect(within(dialog).getByRole('button', { name: 'OK' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(admin.updateBooking).not.toHaveBeenCalled();
  });

  it('saves the meeting link after OK and refreshes the booking', async () => {
    const meeting_link = 'https://meet.example.test/session';
    admin.bookings.mockResolvedValue({ items: [booking()], total: 1 });
    admin.booking.mockResolvedValue(booking());
    admin.updateBooking.mockImplementation(async () => {
      admin.booking.mockResolvedValue(booking({ meeting_link }));
      return booking({ meeting_link });
    });
    await openSessions();
    fireEvent.click(screen.getByRole('button', { name: 'View booking of Asha Rao' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Mentorship booking' }));
    fireEvent.change(await dialog.findByRole('textbox', { name: 'Meeting link' }), { target: { value: meeting_link } });
    fireEvent.click(dialog.getByRole('button', { name: 'save link' }));
    expect(admin.updateBooking).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(dialog.queryByRole('region', { name: 'Confirm booking update' })).not.toBeInTheDocument());
    expect(dialog.getByRole('textbox', { name: 'Meeting link' })).toHaveValue(meeting_link);
    expect(admin.updateBooking).toHaveBeenCalledExactlyOnceWith('b1', { meeting_link });
  });

  it('loads the chosen booking inside a modal and returns focus when closed', async () => {
    admin.bookings.mockResolvedValue({ items: [booking()], total: 1 });
    admin.booking.mockRejectedValueOnce(new ApiError(500, 'Server error')).mockResolvedValue(booking());
    await openSessions();
    const view = screen.getByRole('button', { name: 'View booking of Asha Rao' });
    view.focus();
    fireEvent.click(view);

    const dialog = screen.getByRole('dialog', { name: 'Mentorship booking' });
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    expect(within(dialog).getByRole('status')).toBeInTheDocument();
    fireEvent.click(await within(dialog).findByRole('button', { name: /try again/i }));
    const details = await within(dialog).findByRole('region', { name: 'Booking of Asha Rao' });
    expect(screen.getAllByRole('region', { name: 'Booking of Asha Rao' })).toEqual([details]);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Booking of Asha Rao' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(view).toHaveFocus();

    fireEvent.click(view);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close booking details' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(view);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(view);
    const reopened = screen.getByRole('dialog');
    const backdrop = reopened.parentElement!;
    fireEvent.pointerDown(reopened);
    fireEvent.click(backdrop);
    expect(reopened).toBeInTheDocument();
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('refreshes the admin list and open record with the server completion status', async () => {
    const confirmed = booking({ booking_status: 'confirmed' });
    const completed = { ...booking({ booking_status: 'completed' }), completed_at: '2026-11-20T06:30:00Z' };
    admin.bookings.mockResolvedValue({ items: [confirmed], total: 1 });
    admin.booking.mockResolvedValue(confirmed);
    await openSessions();
    fireEvent.click(screen.getByRole('button', { name: 'View booking of Asha Rao' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('Confirmed')).toBeInTheDocument();

    admin.bookings.mockResolvedValue({ items: [completed], total: 1 });
    admin.booking.mockResolvedValue(completed);
    fireEvent(window, new Event('focus'));
    expect(await within(screen.getByRole('table')).findByText('Completed')).toBeInTheDocument();
    expect(await within(dialog).findByText('20 Nov 2026, 12:00 pm IST', { exact: false })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'complete' })).not.toBeInTheDocument();

    admin.bookings.mockRejectedValueOnce(new ApiError(503, 'Unavailable'));
    fireEvent(window, new Event('focus'));
    expect(await screen.findByText('Bookings could not be refreshed.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: 'View booking of Asha Rao' })).toHaveFocus();
    expect(within(screen.getByRole('table')).getByText('Completed')).toBeInTheDocument();
  });

  it('filters by status, pages through long lists and handles empty and failed loads', async () => {
    admin.bookings.mockResolvedValue({ items: Array.from({ length: 25 }, (_, i) => booking({ id: `b${i}`, student_name: `Student ${i}` })), total: 30 });
    await openSessions();
    expect(screen.getByText('1–25 of 30')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'next' }));
    await waitFor(() => expect(admin.bookings).toHaveBeenLastCalledWith('', 25, 25));

    admin.bookings.mockResolvedValue({ items: [], total: 0 });
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'unavailable' } });
    await waitFor(() => expect(admin.bookings).toHaveBeenLastCalledWith('unavailable', 0, 25));
    expect(await screen.findByText('No bookings with this status.')).toBeInTheDocument();

    admin.bookings.mockRejectedValue(new ApiError(500, 'Server error'));
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'confirmed' } });
    expect(await screen.findByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('opens the center from the Admin navigation and searches the last-month paginated history', async () => {
    serveNotifications(Array.from({ length: 105 }, (_, index) => notification(105 - index, index > 0)));
    openAdminRoute('/admin');
    fireEvent.click(await screen.findByRole('tab', { name: 'Notifications' }));
    expect(await screen.findByRole('region', { name: 'Notification Center' })).toBeInTheDocument();
    expect(access.notifications).toHaveBeenLastCalledWith(expect.objectContaining({ created_after: expect.any(String) }));
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const dropdown = screen.getByRole('region', { name: 'Notifications' });
    expect(within(dropdown).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(within(dropdown).getByRole('link', { name: 'View all notifications' }));
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    // The newest 10 first; "Load more" adds the next 10 without reloading the first ones.
    await waitFor(() => expect(within(center).getAllByRole('listitem')).toHaveLength(10));
    fireEvent.click(within(center).getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(within(center).getAllByRole('listitem')).toHaveLength(20));
    expect(access.notifications).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 10, limit: 11 }));
    // Search runs on the server, so it finds an item that was never loaded on the page.
    fireEvent.change(within(center).getByRole('searchbox'), { target: { value: 'applicant1@example.com' } });
    await waitFor(() => expect(within(center).getAllByRole('listitem')).toHaveLength(1));
    expect(access.notifications).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'applicant1@example.com', offset: 0 }));
    expect(within(center).queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    fireEvent.click(within(center).getByText('View details'));
    expect(await within(center).findByText('applicant1@example.com')).toBeVisible();
    expect(access.notification).toHaveBeenCalledWith('n1');
    fireEvent.click(within(center).getByRole('button', { name: 'View access request for Applicant 1' }));
    expect(await screen.findByRole('heading', { name: 'Admin Access Requests' })).toBeInTheDocument();
    expect((await screen.findAllByText('applicant1@example.com')).length).toBeGreaterThan(0);
  });

  it('updates the badge and reloads persisted read state from the API', async () => {
    const items = [notification(2), notification(1)];
    serveNotifications(items);
    const first = openAdminRoute('/admin/notifications');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read for Applicant 2' }));
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
    first.unmount();
    openAdminRoute('/admin/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    expect(await within(center).findByText('Read', { selector: 'span' })).toBeInTheDocument();
    fireEvent.change(within(center).getByLabelText('Read status'), { target: { value: 'unread' } });
    await waitFor(() => expect(within(center).queryByText('Applicant 2 requested admin access.')).not.toBeInTheDocument());
    expect(within(center).getByText('Applicant 1 requested admin access.')).toBeInTheDocument();
  });

  it('marks all unread items across API pages using the bulk endpoint', async () => {
    serveNotifications(Array.from({ length: 101 }, (_, index) => notification(101 - index, index !== 0 && index !== 100)));
    openAdminRoute('/admin');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' })); });
    expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 0 unread' }));
    const dropdown = screen.getByRole('region', { name: 'Notifications' });
    expect(within(dropdown).queryByRole('listitem')).not.toBeInTheDocument();
    expect(within(dropdown).getByText('You are all caught up.')).toBeInTheDocument();
    fireEvent.click(within(dropdown).getByRole('link', { name: 'View all notifications' }));
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    expect(await within(center).findAllByText('Read', { selector: 'span' })).toHaveLength(10);
    expect(access.markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(access.markNotificationRead).not.toHaveBeenCalled();
  });

  it('marks only the notifications the popup showed as read when it is dismissed (MED-01)', async () => {
    // Eight unread: the popup shows the newest six; the other two were never shown and stay unread.
    serveNotifications(Array.from({ length: 8 }, (_, i) => notification(8 - i)));
    openAdminRoute('/admin');
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 8 unread' }));
    expect(within(screen.getByRole('region', { name: 'Notifications' })).getAllByRole('listitem')).toHaveLength(6);

    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
    expect(access.markAllNotificationsRead).not.toHaveBeenCalled();
    expect(access.markNotificationRead.mock.calls.map(([id]) => id).sort()).toEqual(['n3', 'n4', 'n5', 'n6', 'n7', 'n8']);
  });

  it('keeps unread state after a failed bulk action and retries the endpoint', async () => {
    serveNotifications([notification(2), notification(1)]);
    access.markAllNotificationsRead.mockRejectedValueOnce(new ApiError(0, 'Check your connection.'));
    renderDashboard();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection.');
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeInTheDocument();
    expect(access.markAllNotificationsRead).toHaveBeenCalledTimes(2);
  });

  it('polls for new notifications, deduplicates the preview and announces new arrivals', async () => {
    vi.useFakeTimers();
    try {
      const existing = notification(1, true);
      const added = notification(2);
      const server = serveNotifications([existing]);
      await act(async () => { renderDashboard(); });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Notifications, 0 unread' })); });
      server.replace([added, added, existing]);
      access.unreadCount.mockResolvedValue({ unread_count: 1 });
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
      expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
      expect(screen.getAllByText('Applicant 2 requested admin access.')).toHaveLength(1);
      expect(screen.getByText('New admin notification')).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      // Closing marks the notification the panel showed as read (MED-01), and focus returns to the bell.
      expect(screen.getByRole('button', { name: 'Notifications, 0 unread' })).toHaveFocus();
      expect(access.markNotificationRead).toHaveBeenCalledWith('n2', expect.any(AbortSignal));
    } finally {
      vi.useRealTimers();
    }
  });

  it('blocks direct notification access for students', async () => {
    auth.user = { ...auth.user, role: 'student' };
    openAdminRoute('/admin/notifications');
    expect(await screen.findByRole('alert')).toHaveTextContent('Restricted Area');
    expect(access.notifications).not.toHaveBeenCalled();
  });

  it('shows verified subscription and CX-3 rental data and links to their records for a Sub Admin', async () => {
    auth.user = { ...auth.user, role: 'sub_admin' };
    const subscription: AdminNotification = {
      ...notification(3), request_id: null, request: null, student_id: 'u3',
      event_type: 'SUBSCRIPTION_CREATED', entity_type: 'subscription', entity_id: 'subscription-1',
      title: 'New student subscription', message: 'A student has successfully subscribed to Premium.',
      metadata: {
        student_name: 'Asha Rao', plan_name: 'Premium', amount: '1500', payment_status: 'paid', payment_id: 'payment-1',
        starts_at: '2026-11-19T00:00:00Z', ends_at: '2026-12-19T00:00:00Z', subscription_status: 'active',
      },
    };
    const rental: AdminNotification = {
      ...notification(2), request_id: null, request: null, student_id: 'u2',
      event_type: 'RENTAL_REQUEST_CREATED', entity_type: 'rental_order', entity_id: 'rental-1',
      title: 'New CX-3 Flight Computer rental', message: 'A student has requested a CX-3 Flight Computer rental.',
      metadata: {
        student_name: 'Ravi Shah', order_number: 'CX3-12', products: [{ product_name: 'CX-3 Flight Computer' }],
        duration_days: 3, start_date: '2026-11-20', end_date: '2026-11-22', amount: '600',
        payment_status: 'not_required', rental_status: 'pending',
      },
    };
    serveNotifications([subscription, rental]);
    admin.subscription.mockResolvedValue({
      id: 'subscription-1', plan_id: 'plan-1', plan_name: 'Premium', status: 'active', is_trial: false,
      starts_at: '2026-11-19T00:00:00Z', ends_at: '2026-12-19T00:00:00Z',
    });
    admin.plans.mockResolvedValue([]); // the subscription carries its plan name
    admin.rental.mockResolvedValue({
      id: 'rental-1', order_number: 'CX3-12', status: 'shipped', start_date: '2026-11-20', end_date: '2026-11-22',
      total_amount: '600', security_deposit: '250', items: [{ quantity: 1 }],
    });
    const first = openAdminRoute('/admin/notifications');
    const center = await screen.findByRole('region', { name: 'Notification Center' });
    const filter = within(center).getByLabelText('Notification type');
    const paymentFilter = within(center).getByLabelText('Payment status');
    await within(center).findByRole('link', { name: 'View rental order' });
    fireEvent.change(paymentFilter, { target: { value: 'failed' } });
    // "No matches" appears only once the server has answered with an empty page.
    expect(await within(center).findByText('No notifications match your filters.')).toBeInTheDocument();
    fireEvent.change(paymentFilter, { target: { value: 'paid' } });
    expect(await within(center).findByText(subscription.title)).toBeInTheDocument();
    expect(within(center).queryByText('No notifications match your filters.')).not.toBeInTheDocument();
    expect(within(center).queryByText(rental.title)).not.toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'payment' } });
    await waitFor(() => expect(access.notifications).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'payment', payment_status: 'paid' })));
    expect(await within(center).findByText(subscription.title)).toBeInTheDocument();
    expect(within(center).queryByText(rental.title)).not.toBeInTheDocument();
    const subscriptionLink = within(center).getByRole('link', { name: 'View subscription' });
    expect(subscriptionLink).toHaveAttribute('href', '/admin/subscriptions/subscription-1');
    fireEvent.click(within(center).getByText('View details'));
    expect(await within(center).findByText('₹1,500')).toBeVisible();
    expect(within(center).getAllByText('Payment successful')).toHaveLength(2);
    fireEvent.click(subscriptionLink);
    const subscriptionRecord = await screen.findByRole('region', { name: 'Subscription' });
    expect(await within(subscriptionRecord).findByText('Premium')).toBeVisible();
    expect(admin.subscription).toHaveBeenCalledWith('subscription-1'); // one record, no list scan
    expect(admin.subscriptions).not.toHaveBeenCalled();
    first.unmount();

    openAdminRoute('/admin/notifications');
    const rentalLink = await screen.findByRole('link', { name: 'View rental order' });
    const rentalItem = rentalLink.closest('li')!;
    fireEvent.click(within(rentalItem).getByText('View details'));
    expect(await within(rentalItem).findByText('3 days')).toBeVisible();
    expect(within(rentalItem).getByText('Request submitted')).toBeInTheDocument();
    expect(rentalLink).toHaveAttribute('href', '/admin/rentals/rental-1');
    fireEvent.click(rentalLink);
    const rentalRecord = await screen.findByRole('region', { name: 'Rental order' });
    expect(await within(rentalRecord).findByText('Dispatched')).toBeVisible();
    expect(admin.rental).toHaveBeenCalledWith('rental-1');
  });
});
