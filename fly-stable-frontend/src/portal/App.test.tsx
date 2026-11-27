import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { AuthProvider } from '@/lib/auth/AuthContext';

const redirect = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock('@/lib/auth/redirect', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/redirect')>()),
  goTo: redirect.goTo,
}));

// The first lazy route import is transformed on demand, which can be slow on a cold run.
const RENDER_TIMEOUT_MS = 20_000;

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );

describe('Portal for a signed-out visitor', () => {
  beforeEach(() => {
    localStorage.clear();
    redirect.goTo.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it('renders a public portal page without calling the backend', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderAt('/privacy');
    expect(await screen.findByRole('heading', { level: 1 }, { timeout: RENDER_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  }, RENDER_TIMEOUT_MS);

  it('keeps admin-only and signed-in destinations out of the public navigation', async () => {
    renderAt('/privacy');
    const publicNav = (await screen.findAllByRole('navigation'))[0];
    for (const label of ['Library', 'Mentorship', 'Plans', 'Command Center']) {
      expect(within(publicNav).queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
  }, RENDER_TIMEOUT_MS);

  it('sends protected pages to the login page, with the page to come back to', async () => {
    renderAt('/study');
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/login?next=%2Fstudy', { replace: true }));
  }, RENDER_TIMEOUT_MS);

  it('protects psychometric assessments and preserves the return path', async () => {
    renderAt('/dashboard/psychometric');
    await waitFor(() =>
      expect(redirect.goTo).toHaveBeenCalledWith('/login?next=%2Fdashboard%2Fpsychometric', { replace: true })
    );
  }, RENDER_TIMEOUT_MS);

  it('sends the admin panel to the admin login page', async () => {
    renderAt('/admin');
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/admin/login?next=%2Fadmin', { replace: true }));
  }, RENDER_TIMEOUT_MS);
});
