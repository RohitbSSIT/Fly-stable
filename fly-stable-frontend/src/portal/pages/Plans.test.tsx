import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import Plans from './Plans';
import { ApiError, type Plan, type Subscription } from '@/lib/api';

const subscription = vi.hoisted(() => ({ plans: vi.fn(), mine: vi.fn(), checkout: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), subscriptionApi: subscription }));
const razorpay = vi.hoisted(() => ({ payOrder: vi.fn() }));
vi.mock('../lib/razorpay', () => razorpay);
vi.mock('@/lib/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'student', name: 'Demo', email: 'd@example.com', phone: '9' } }) }));

const pro = { id: 'pro', code: 'pro', name: 'Pro', description: null, price: '499.00', duration_days: 30, trial_days: 7, is_active: true } as unknown as Plan;

describe('Plans', () => {
  beforeEach(() => {
    subscription.plans.mockReset().mockResolvedValue([pro]);
    subscription.mine.mockReset();
  });

  it('offers the free trial only once the student’s subscriptions are known', async () => {
    let finish: (value: Subscription[]) => void = () => undefined;
    subscription.mine.mockReturnValue(new Promise<Subscription[]>((resolve) => (finish = resolve)));
    render(<MemoryRouter><Plans /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Subscribe' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /free trial/ })).not.toBeInTheDocument();
    finish([]);
    expect(await screen.findByRole('button', { name: /Start 7-day free trial/ })).toBeInTheDocument();
  });

  it('never offers the trial to a student who already used it', async () => {
    subscription.mine.mockResolvedValue([{ id: 's1', plan_id: 'pro', plan_name: 'Pro', is_trial: true, status: 'expired', starts_at: '2026-01-01T00:00:00Z', ends_at: '2026-01-08T00:00:00Z' }]);
    render(<MemoryRouter><Plans /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Subscribe' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /free trial/ })).not.toBeInTheDocument();
  });

  it('shows the plan of a subscription even after the plan is retired', async () => {
    subscription.mine.mockResolvedValue([{ id: 's2', plan_id: 'legacy', plan_name: 'Legacy Pro', is_trial: false, status: 'active', starts_at: '2026-01-01T00:00:00Z', ends_at: '2026-02-01T00:00:00Z' }]);
    render(<MemoryRouter initialEntries={['/plans?subscription=s2']}><Plans /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Your subscription' })).toBeInTheDocument();
    expect(screen.getByText('Legacy Pro')).toBeInTheDocument();
  });

  it('retries a checkout with the same ticket (same pending order) and starts fresh after a payment', async () => {
    subscription.mine.mockResolvedValue([]);
    subscription.checkout.mockResolvedValue({ id: 'order-1', order_number: 'SUB-1', total_amount: '499.00', status: 'pending' });
    razorpay.payOrder.mockRejectedValueOnce(new ApiError(0, 'Payment window closed.')).mockResolvedValue(undefined);
    render(<MemoryRouter><Plans /></MemoryRouter>);
    const subscribe = await screen.findByRole('button', { name: 'Subscribe' });
    fireEvent.click(subscribe);
    expect(await screen.findByText('Payment window closed.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(await screen.findByText('Payment received. Pro is active.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await waitFor(() => expect(subscription.checkout).toHaveBeenCalledTimes(3));
    const [first, retry, next] = subscription.checkout.mock.calls.map((call) => call[1]);
    expect(subscription.checkout.mock.calls.every((call) => call[0] === 'pro')).toBe(true);
    expect(retry).toBe(first); // the backend returns the same pending order for it
    expect(next).not.toBe(first);
  });
});
