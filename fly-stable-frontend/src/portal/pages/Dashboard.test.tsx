import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import Dashboard from './Dashboard';
import Navbar from '../components/layout/Navbar';

const api = vi.hoisted(() => ({
  curriculum: vi.fn(),
  progress: vi.fn(),
  performance: vi.fn(),
  subscriptions: vi.fn(),
  psychometricHistory: vi.fn(),
  assessments: vi.fn(),
  assessmentTypes: vi.fn(),
  rentals: vi.fn(),
  rentalProduct: vi.fn(),
  studentId: vi.fn(),
  bookings: vi.fn(),
  profile: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  studyApi: { curriculum: api.curriculum, progress: api.progress },
  practiceApi: { performance: api.performance },
  subscriptionApi: { mine: api.subscriptions },
  psychometricApi: { history: api.psychometricHistory, assessments: api.assessments, assessmentTypes: api.assessmentTypes },
  rentalApi: { myOrders: api.rentals, product: api.rentalProduct },
  mentorshipApi: { myBookings: api.bookings },
  profileApi: { get: api.profile },
}));

vi.mock('@/lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: api.studentId(), name: 'Test Student', role: 'student' } }),
}));

describe('Dashboard psychometric results', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.curriculum.mockResolvedValue([]);
    api.progress.mockResolvedValue([]);
    api.performance.mockResolvedValue({ subjects: [], exams: [] });
    api.subscriptions.mockResolvedValue([]);
    api.rentals.mockResolvedValue([]);
    api.profile.mockResolvedValue(null);
    api.assessments.mockResolvedValue([]);
    api.assessmentTypes.mockResolvedValue(['physics', 'mathematics', 'personality']);
    api.psychometricHistory.mockResolvedValue([
      {
        attempt_id: 'attempt-1',
        assessment_title: 'Flight Aptitude',
        assessment_type: 'physics',
        status: 'submitted',
        started_at: '2026-01-01T10:00:00Z',
        submitted_at: '2026-01-01T10:30:00Z',
        result_id: 'result-1',
        percentage: 75,
      },
      { attempt_id: 'combined', assessment_title: 'Legacy combined test', assessment_type: 'physics_math' },
    ]);
  });

  it('shows the latest assessment score and links to the student result', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Navbar />
        <Dashboard />
      </MemoryRouter>
    );

    const brand = within(screen.getByRole('link', { name: 'Fly Stable — home' }));
    expect(brand.getByText('Fly Stable Student')).toBeInTheDocument();
    expect(brand.getByText('Student Dashboard')).toBeInTheDocument();
    const navigation = within(screen.getByRole('navigation', { name: 'Portal navigation' }));
    expect(navigation.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(navigation.getByRole('link', { name: 'Psychometric Test' })).toHaveAttribute('href', '/dashboard/psychometric');
    expect(await screen.findByRole('heading', { name: 'Assessment Results' })).toBeInTheDocument();
    expect(screen.getByText('Flight Aptitude')).toBeInTheDocument();
    expect(screen.getByText(/75% overall/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View Result' })).toHaveAttribute(
      'href',
      '/dashboard/psychometric/result/result-1'
    );
    expect(screen.queryByText('Legacy combined test')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View All Results' })).not.toBeInTheDocument();
    expect(api.psychometricHistory).toHaveBeenCalledWith(20);
  });

  it('shows actual student rentals including pending orders and opens the rental record', async () => {
    const rental = {
      id: 'r1', order_number: 'REN-101', status: 'approved', start_date: '2026-11-20', end_date: '2026-11-22',
      created_at: '2026-11-18T10:00:00Z', duration_days: 3, items: [{ product_id: 'cx3', quantity: 1 }],
    };
    api.rentals.mockResolvedValue([rental, { ...rental, id: 'r2', order_number: 'REN-102', status: 'pending' }]);
    api.rentalProduct.mockResolvedValue({ name: 'CX-3 Flight Computer', image_url: '/cx3/calculator-background.png' });
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/rentals" element={<p>Rental history page</p>} />
        </Routes>
      </MemoryRouter>
    );
    const section = await screen.findByRole('region', { name: 'Rental Orders' });
    expect(await within(section).findByRole('button', { name: 'View CX-3 Flight Computer order REN-101' })).toBeInTheDocument();
    expect(within(section).getAllByText(/CX-3 Flight Computer/)).not.toHaveLength(0);
    expect(within(section).getByText('Confirmed')).toBeInTheDocument();
    expect(within(section).getByText('Pending')).toBeInTheDocument();
    fireEvent.click(within(section).getAllByRole('button', { name: 'View Details' })[0]);
    expect(await screen.findByText('Rental history page')).toBeInTheDocument();
    expect(api.rentals).toHaveBeenCalled();
  });

  it('loads assessment types into a dropdown and opens the selected existing assessment flow', async () => {
    api.assessments.mockImplementation(async (type: string) => [{
      id: `${type}-assessment`,
      title: `${type} test`,
      assessment_type: type,
      is_available: true,
    }]);
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/dashboard/psychometric/instructions/mathematics-assessment" element={<p>Mathematics instructions</p>} />
        </Routes>
      </MemoryRouter>
    );

    const select = await screen.findByRole('combobox', { name: 'Select Assessment Type' });
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Physics Assessment', 'Mathematics Assessment', 'Personality Assessment',
    ]);
    fireEvent.change(select, { target: { value: 'mathematics' } });
    expect(select).toHaveValue('mathematics');
    fireEvent.click(screen.getByRole('link', { name: 'Start Assessment' }));
    expect(await screen.findByText('Mathematics instructions')).toBeInTheDocument();
    expect(api.assessments).toHaveBeenCalledWith('mathematics');
  });

  it('shows the empty result and rental states without inventing result data', async () => {
    api.psychometricHistory.mockResolvedValue([]);
    api.rentals.mockResolvedValue([]);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(await screen.findByText('No assessment results available yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start Assessment' })).toHaveAttribute('href', '/dashboard/psychometric');
    const rentals = await screen.findByRole('region', { name: 'Rental Orders' });
    expect(within(rentals).getByText('No rental orders yet.')).toBeInTheDocument();
    expect(within(rentals).getByRole('button', { name: 'Browse Rentals' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /CX-3 Flight Computer/ })).not.toBeInTheDocument();
  });

  it('offers assessment history when multiple completed results are present', async () => {
    api.psychometricHistory.mockResolvedValue([
      {
        attempt_id: 'attempt-new', assessment_title: 'Latest Assessment', assessment_type: 'physics', status: 'submitted',
        started_at: '2026-01-02T10:00:00Z', submitted_at: '2026-01-02T10:30:00Z', result_id: 'result-new', percentage: null,
      },
      {
        attempt_id: 'attempt-old', assessment_title: 'Older Assessment', assessment_type: 'mathematics', status: 'submitted',
        started_at: '2026-01-01T10:00:00Z', submitted_at: '2026-01-01T10:30:00Z', result_id: 'result-old', percentage: 80,
      },
    ]);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(await screen.findByText('Latest Assessment')).toBeInTheDocument();
    expect(screen.queryByText('Older Assessment')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View All Results' })).toHaveAttribute('href', '/dashboard/psychometric/history');
  });

  it('replaces the mentorship join link when a refreshed server record is completed', async () => {
    api.studentId.mockReturnValue('student-1');
    const booking = {
      id: 'booking-1', purpose_name: 'Career guidance', session_date: '2099-11-25',
      start_time: '18:00:00', end_time: '19:00:00', duration_minutes: 60, meeting_link: 'https://example.test/session',
    };
    const expired = { ...booking, id: 'expired', session_date: '2000-01-01', meeting_link: 'https://example.test/expired', booking_status: 'confirmed' };
    api.bookings.mockResolvedValueOnce([expired, { ...booking, booking_status: 'confirmed' }]);
    api.bookings.mockResolvedValue([expired, { ...booking, booking_status: 'completed', completed_at: '2099-11-25T13:30:00Z' }]);

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(await screen.findByRole('link', { name: 'Join Session' })).toHaveAttribute('href', booking.meeting_link);
    fireEvent.focus(window);

    const section = screen.getByRole('region', { name: 'Upcoming Mentorship Sessions' });
    expect(await within(section).findByText('Completed')).toBeInTheDocument();
    expect(within(section).getByText(/Completed on/)).toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: 'Join Session' })).not.toBeInTheDocument();
  });
});
