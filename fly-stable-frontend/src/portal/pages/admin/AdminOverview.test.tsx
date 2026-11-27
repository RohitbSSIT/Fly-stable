import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, type AdminDiagnostic, type AdminOverview as Overview } from '@/lib/api';
import AdminOverview from './AdminOverview';

const overview = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (original) => ({ ...await original<typeof import('@/lib/api')>(), adminApi: { overview } }));

const diagnostic = (status: AdminDiagnostic['status'], detail: string): AdminDiagnostic => ({ status, detail, response_time_ms: null, last_verified_at: null });
const data: Overview = {
  students: 142, active_subscriptions: 12, published_exams: 3, live_mock_exams: 3, active_questions: 40, pending_rentals: 0,
  pending_bookings: 0, paid_payments: 7, revenue: '1500.00', as_of: '2026-11-23T10:00:00Z',
  revenue_summary: { currency: 'INR', total_collected: '1500', month_to_date_collected: '750', collected_payments: 7, verification_status: 'incomplete', unverified_paid_records: 2, settlement_summary: { status: 'unavailable', refunded_amount: '50', refunded_payments: 1, detail: 'Gateway settlement data is unavailable.' } },
  fleet_readiness: { registered_students: 142, online_now: null, daily_active_users: 5, weekly_active_users: 12, monthly_active_users: 20, dau_mau_percentage: 25 },
  mission_duration: { average_learning_session_seconds: null, average_mock_exam_seconds: 95, average_flight_deck_session_seconds: null, mock_exam_sample_count: 2 },
  growth_telemetry: { start_date: '2026-11-20', end_date: '2026-11-21', granularity: 'day', timezone: 'Asia/Kolkata', activity_sources: ['module_started'], points: [{ date: '2026-11-20', label: '20 Nov', registrations: 142, active_students: 7, activity_events: 0 }, { date: '2026-11-21', label: '21 Nov', registrations: 18, active_students: 6, activity_events: 0 }] },
  system_diagnostics: {
    backend_api: { ...diagnostic('operational', 'Overview responded.'), response_time_ms: 12 },
    postgresql: diagnostic('operational', 'PostgreSQL query succeeded.'), authentication: diagnostic('operational', 'Admin authorization passed.'),
    payment_integration: diagnostic('unavailable', 'No recent verified payment events.'),
    notification_service: diagnostic('degraded', 'One store could not be read.'), rental_service: diagnostic('operational', 'Rental storage is reachable.'),
  },
};

describe('Strategic Command Center', () => {
  beforeEach(() => { overview.mockReset(); overview.mockResolvedValue(data); });

  it('displays verified amounts and telemetry and refreshes the selected cohort and grouping', async () => {
    render(<MemoryRouter><AdminOverview /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Strategic Command Center' })).toBeInTheDocument();
    expect(await screen.findByText('₹1,500')).toBeInTheDocument();
    expect(screen.getByText('₹750')).toBeInTheDocument();
    expect(screen.getByText('1m 35s')).toBeInTheDocument();
    expect(screen.getByText('Pilots Online Now').nextElementSibling).toHaveTextContent('Unavailable');
    expect(screen.getByRole('status', { name: 'Live Telemetry · Operational · 12 ms' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cohort Window', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Active students.*7/ })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'System Diagnostics' })).getByText('Degraded')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trajectory' }));
    expect(screen.getByRole('img', { name: /Registrations.*142/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Chart settings'));
    fireEvent.change(screen.getByLabelText('Trajectory metric'), { target: { value: 'activity_events' } });
    expect(screen.getByText('No activity in this series for the selected window.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Date window'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Group by'), { target: { value: 'week' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled());
    const request = overview.mock.calls.at(-1)?.[0];
    expect(request.granularity).toBe('week');
    expect(Date.parse(request.end_date) - Date.parse(request.start_date)).toBe(6 * 86_400_000);
    const calls = overview.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(calls + 1));
    expect(overview).toHaveBeenLastCalledWith(request);
  });

  it('keeps backend-provided diagnostics visible on overview failure and can retry', async () => {
    overview.mockRejectedValueOnce(new ApiError(503, 'Overview data is unavailable.', { system_diagnostics: { postgresql: diagnostic('unavailable', 'PostgreSQL query failed.') } }));
    render(<MemoryRouter><AdminOverview /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Overview data is unavailable.');
    expect(screen.getByText('PostgreSQL query failed.')).toBeInTheDocument();
    expect(screen.queryByText('₹1,500')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('₹1,500')).toBeInTheDocument();
  });
});
