import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import ProtectedRoute from './ProtectedRoute';
import type { User } from '@/lib/auth/AuthContext';

const authState: { user: User | null; loading: boolean } = { user: null, loading: false };

vi.mock('@/lib/auth/AuthContext', () => ({
  useAuth: () => authState
}));

const redirect = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock('@/lib/auth/redirect', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/redirect')>()),
  goTo: redirect.goTo
}));

const makeUser = (role: User['role']): User => ({
  id: 'u1',
  name: 'Test User',
  email: 'test@example.com',
  phone: '9876543210',
  role,
  status: 'active',
  email_verified: true,
  phone_verified: true
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/study" element={<p>Study content</p>} />
        </Route>
        <Route element={<ProtectedRoute requireRole="admin" />}>
          <Route path="/admin" element={<p>Admin content</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

describe('ProtectedRoute', () => {
  beforeEach(() => {
    authState.user = null;
    authState.loading = false;
    redirect.goTo.mockReset();
  });

  it('sends signed-out visitors to the login page and back', async () => {
    renderAt('/study?module=m1');
    expect(screen.queryByText('Study content')).not.toBeInTheDocument();
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/login?next=%2Fstudy%3Fmodule%3Dm1', { replace: true }));
  });

  it('sends signed-out visitors of the admin panel to the admin login page', async () => {
    renderAt('/admin');
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument();
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/admin/login?next=%2Fadmin', { replace: true }));
  });

  it('waits while the session is being restored', () => {
    authState.loading = true;
    renderAt('/admin');
    expect(screen.getByRole('status')).toHaveTextContent(/Verifying Security Clearance/i);
    expect(redirect.goTo).not.toHaveBeenCalled();
  });

  it('lets signed-in students into student pages', () => {
    authState.user = makeUser('student');
    renderAt('/study');
    expect(screen.getByText('Study content')).toBeInTheDocument();
  });

  it('blocks students from the admin panel', () => {
    authState.user = makeUser('student');
    renderAt('/admin');
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/Restricted Area/i);
  });

  it('lets admins into the admin panel', () => {
    authState.user = makeUser('admin');
    renderAt('/admin');
    expect(screen.getByText('Admin content')).toBeInTheDocument();
  });
});
