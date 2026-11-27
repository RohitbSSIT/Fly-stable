import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import Profile from './Profile';
import Referrals from './Referrals';

vi.mock('@/lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'student-1', name: 'Sam Student', role: 'student' } }),
}));

const invitation = { referral_code: 'FLY123', referral_link: 'https://fly.example/signup?ref=FLY123' };

it('loads the student invitation, referral activity, and rewards from the API', async () => {
  const responses: Record<string, unknown> = {
    '/api/referrals/code': invitation,
    '/api/referrals/overview': { total_referrals: 1, pending_referrals: 0, successful_referrals: 1, total_rewards_earned: {} },
    '/api/referrals/history': [{ id: 'ref-1', referral_status: 'approved', registered_at: '2026-11-24T10:00:00Z' }],
    '/api/referrals/rewards': [{ id: 'reward-1', amount: '500.00', currency: 'INR', reward_status: 'pending_credit', created_at: '2026-11-25T10:00:00Z', credited_at: null }],
  };
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = new URL(String(url), 'https://fly.example').pathname;
    return path in responses ? Response.json(responses[path]) : new Response(null, { status: 404 });
  });
  const clipboard = navigator.clipboard;
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

  try {
    render(<MemoryRouter><Referrals /></MemoryRouter>);
    expect(await screen.findByDisplayValue('FLY123')).toBeInTheDocument();
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(await screen.findByText('Pending credit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy invitation link' }));
    expect(await screen.findByText('Invitation link copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('https://fly.example/signup?ref=FLY123');
  } finally {
    fetchMock.mockRestore();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  }
});

it('shows the invitation and links to referral activity on Student Profile', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = new URL(String(url), 'https://fly.example').pathname;
    if (path === '/api/students/student-1/profile') return Response.json({});
    if (path === '/api/referrals/code') return Response.json(invitation);
    return new Response(null, { status: 404 });
  });
  try {
    render(<MemoryRouter><Profile /></MemoryRouter>);
    expect(await screen.findByDisplayValue(invitation.referral_link)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Refer & Earn' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View referral activity and rewards' })).toHaveAttribute('href', '/dashboard/referrals');
  } finally {
    fetchMock.mockRestore();
  }
});

it('keeps navigation and offers a retry when referral records cannot be loaded', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 503 }));
  try {
    render(<MemoryRouter><Referrals /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Refer & Earn' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(await screen.findAllByRole('button', { name: 'Try again' })).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Copy referral code' })).not.toBeInTheDocument();
  } finally {
    fetchMock.mockRestore();
  }
});
