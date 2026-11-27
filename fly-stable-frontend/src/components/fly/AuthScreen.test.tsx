import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ApiError, type AuthUser } from '@/lib/api';
import { AuthProvider } from '@/lib/auth/AuthContext';
import { AuthScreen } from './AuthScreen';

// The auth API is replaced: these tests cover the screen's logic and the requests it makes,
// not the backend itself.
const api = vi.hoisted(() => ({
  authApi: {
    login: vi.fn(),
    me: vi.fn(),
    signup: vi.fn(),
    requestOtp: vi.fn(),
    verifyOtp: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
    requestAdminSetup: vi.fn(),
    verifyAdminSetup: vi.fn(),
    logout: vi.fn(),
    oauthSignIn: vi.fn(),
    oauthComplete: vi.fn(),
  },
  session: { store: vi.fn(), clear: vi.fn(), hasStoredSession: vi.fn(() => false) },
  refreshSession: vi.fn(),
  adminAccessApi: { request: vi.fn(), resendVerification: vi.fn(), verifyEmail: vi.fn() },
}));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), ...api }));

// The provider SDKs are replaced: each test decides which client IDs exist and what the popup returns.
const social = vi.hoisted(() => ({
  configured: [] as string[],
  googleCallback: null as null | ((value: { idToken: string; nonce: string }) => void),
  renderGoogleButton: vi.fn(),
  signInWithApple: vi.fn(),
}));
vi.mock('@/lib/socialSignIn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/socialSignIn')>()),
  configuredProviders: () => social.configured,
  renderGoogleButton: social.renderGoogleButton,
  signInWithApple: social.signInWithApple,
}));

const redirect = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock('@/lib/auth/redirect', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/redirect')>()),
  goTo: redirect.goTo,
}));

const nav = vi.hoisted(() => ({ pathname: '/login', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/design/sky-v2', () => ({ startSky: () => () => {} }));

const user = (role: AuthUser['role']): AuthUser => ({
  id: 'u1',
  name: role === 'admin' ? 'Ada Admin' : 'Sam Student',
  email: `${role}@example.com`,
  phone: '9876543210',
  role,
  status: 'active',
  email_verified: true,
  phone_verified: true,
});

const show = (pathname: string, search = '') => {
  nav.pathname = pathname;
  window.history.replaceState(null, '', `${pathname}${search}`);
  return render(
    <AuthProvider>
      <AuthScreen />
    </AuthProvider>
  );
};

const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  api.session.hasStoredSession.mockReturnValue(false);
  api.authApi.login.mockResolvedValue({ access_token: 'access', expires_in: 1800 });
  api.authApi.logout.mockResolvedValue(undefined);
  api.adminAccessApi.request.mockResolvedValue({
    id: 'request-1', name: 'Asha Admin', email: 'asha@example.com', submitted_at: '2026-11-19T10:00:00+05:30',
    phone: '9876543210', status: 'pending', reviewer_name: null, reviewed_at: null, email_verification_required: true,
  });
  api.adminAccessApi.resendVerification.mockResolvedValue({ message: 'Sent' });
  api.adminAccessApi.verifyEmail.mockResolvedValue({ message: 'Verified' });
});

describe('login', () => {
  it('links students to the shared admin sign-in page', () => {
    show('/login');
    expect(screen.getByRole('link', { name: 'Admin sign in' })).toHaveAttribute('href', '/admin/login');
  });

  it('signs a student in and sends them to the dashboard', async () => {
    api.authApi.me.mockResolvedValue(user('student'));
    show('/login');
    type('Email', 'Sam@Example.com');
    type('Password', 'FlyStudent@123');
    submit(/^Login$/);
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(api.authApi.login).toHaveBeenCalledWith('sam@example.com', 'FlyStudent@123', 'student');
    expect(api.session.store).toHaveBeenCalledWith({ access_token: 'access', expires_in: 1800 }, 'student');
  });

  it('keeps the student route after admin credentials are rejected', async () => {
    api.authApi.login.mockRejectedValueOnce(new ApiError(401, 'Incorrect username or password.'));
    show('/login');
    type('Email', 'admin@example.com');
    type('Password', 'FlyAdmin@123');
    submit(/^Login$/);
    await screen.findByRole('alert');
    expect(api.authApi.login).toHaveBeenCalledWith('admin@example.com', 'FlyAdmin@123', 'student');
    expect(api.session.store).not.toHaveBeenCalled();
    expect(redirect.goTo).not.toHaveBeenCalled();
  });

  it('returns to a safe next page, and ignores an unsafe one', async () => {
    api.authApi.me.mockResolvedValue(user('student'));
    const first = show('/login', '?next=%2Fexams');
    type('Email', 'sam@example.com');
    type('Password', 'FlyStudent@123');
    submit(/^Login$/);
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/exams', { replace: true }));
    first.unmount();

    redirect.goTo.mockClear();
    show('/login', '?next=%2F%2Fevil.example');
    type('Email', 'sam@example.com');
    type('Password', 'FlyStudent@123');
    submit(/^Login$/);
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/dashboard', { replace: true }));
  });

  it('shows the backend error and stays on the page', async () => {
    api.authApi.login.mockRejectedValue(new ApiError(401, 'Incorrect username or password.'));
    show('/login');
    type('Email', 'sam@example.com');
    type('Password', 'wrong-password');
    submit(/^Login$/);
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t sign you in with those details.');
    expect(redirect.goTo).not.toHaveBeenCalled();
  });

  it('checks the fields before calling the backend', () => {
    show('/login');
    type('Email', 'not-an-email');
    submit(/^Login$/);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(api.authApi.login).not.toHaveBeenCalled();
  });

  it('signs in with a phone code', async () => {
    api.authApi.requestOtp.mockResolvedValue({ message: 'sent' });
    api.authApi.verifyOtp.mockResolvedValue({ verified: true, access_token: 'phone-access', expires_in: 1800 });
    api.authApi.me.mockResolvedValue(user('student'));
    show('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Phone OTP' }));
    type('Mobile number', '+91 98765 43210');
    submit('Send OTP');
    await waitFor(() => expect(api.authApi.requestOtp).toHaveBeenCalledWith('phone', '9876543210', 'login'));
    fireEvent.paste(await screen.findByLabelText('Digit 1 of 6'), { clipboardData: { getData: () => '123456' } });
    submit('Verify and continue');
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(api.authApi.verifyOtp).toHaveBeenCalledWith('phone', '9876543210', 'login', '123456');
    expect(api.session.store).toHaveBeenCalledWith({ access_token: 'phone-access', expires_in: 1800 });
  });

});

describe('Google and Apple', () => {
  const signedIn = { status: 'signed_in', access_token: 'social-access', expires_in: 1800, signup_token: null, email: null, name: null, phone: null };

  beforeEach(() => {
    social.configured = ['google', 'apple'];
    social.googleCallback = null;
    social.renderGoogleButton.mockImplementation(async (_container: HTMLElement, onCredential: typeof social.googleCallback) => {
      social.googleCallback = onCredential;
    });
    social.signInWithApple.mockResolvedValue({ idToken: 'apple-id-token', nonce: 'apple-nonce', name: 'Asha Pilot' });
  });

  it('shows both buttons on login and sign-up, but never on the admin pages', () => {
    social.configured = [];
    for (const path of ['/login', '/signup']) {
      const view = show(path);
      expect(screen.getByRole('group', { name: /social account/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Continue with Apple' })).toBeInTheDocument();
      view.unmount();
    }
    show('/admin/login');
    expect(screen.queryByRole('group', { name: /social account/ })).not.toBeInTheDocument();
  });

  it('explains a provider without a client ID instead of calling the backend', async () => {
    social.configured = [];
    show('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Google sign-in is not configured.*NEXT_PUBLIC_GOOGLE_CLIENT_ID/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Apple' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Apple sign-in is not configured/);
    expect(api.authApi.oauthSignIn).not.toHaveBeenCalled();
    expect(social.signInWithApple).not.toHaveBeenCalled();
  });

  it('signs an existing student in with Google and goes to the dashboard', async () => {
    api.authApi.oauthSignIn.mockResolvedValue(signedIn);
    api.authApi.me.mockResolvedValue(user('student'));
    show('/login', '?next=%2Fexams');
    await waitFor(() => expect(social.renderGoogleButton).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument(); // Google draws its own
    social.googleCallback!({ idToken: 'google-id-token', nonce: 'google-nonce' });
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/exams', { replace: true }));
    expect(api.authApi.oauthSignIn).toHaveBeenCalledWith('google', { id_token: 'google-id-token', nonce: 'google-nonce', name: undefined });
    expect(api.session.store).toHaveBeenCalledWith({ access_token: 'social-access', expires_in: 1800 });
  });

  it('creates a new account with Apple after the mobile number is verified', async () => {
    api.authApi.oauthSignIn
      .mockResolvedValueOnce({ ...signedIn, status: 'phone_required', access_token: undefined, expires_in: undefined, signup_token: 'signup-token', email: 'asha@privaterelay.appleid.com', name: 'Asha Pilot' })
      .mockResolvedValueOnce(signedIn);
    api.authApi.oauthComplete.mockResolvedValue({ ...signedIn, status: 'verify_phone', access_token: undefined, expires_in: undefined, phone: '9876543210' });
    api.authApi.verifyOtp.mockResolvedValue({ verified: true });
    api.authApi.me.mockResolvedValue(user('student'));
    show('/signup');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Apple' }));
    await screen.findByRole('button', { name: 'Send code' });
    expect(screen.getByLabelText('Full name')).toHaveValue('Asha Pilot');
    type('Mobile number', '98765 43210');
    submit('Send code');
    await waitFor(() => expect(api.authApi.oauthComplete).toHaveBeenCalledWith({ signup_token: 'signup-token', name: 'Asha Pilot', phone: '9876543210' }));
    type('Mobile code', '123456');
    submit('Verify and continue');
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(api.authApi.verifyOtp).toHaveBeenCalledWith('phone', '9876543210', 'registration', '123456');
    // The same Apple credential signs in once the account exists.
    expect(api.authApi.oauthSignIn).toHaveBeenLastCalledWith('apple', { id_token: 'apple-id-token', nonce: 'apple-nonce', name: 'Asha Pilot' });
  });

  it('stays quiet when the popup is closed and shows backend errors', async () => {
    social.signInWithApple.mockRejectedValueOnce({ error: 'popup_closed_by_user' });
    show('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Apple' }));
    await waitFor(() => expect(social.signInWithApple).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue with Apple' })).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    api.authApi.oauthSignIn.mockRejectedValueOnce(new ApiError(401, 'The Apple sign-in could not be verified. Please try again.'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Apple' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The Apple sign-in could not be verified.');
    expect(redirect.goTo).not.toHaveBeenCalled();
  });
});

describe('admin login', () => {
  it('lets administrators into the admin panel', async () => {
    api.authApi.me.mockResolvedValue(user('admin'));
    show('/admin/login', '?next=%2Fadmin');
    expect(screen.queryByRole('button', { name: 'Phone OTP' })).not.toBeInTheDocument();
    type('Email', 'admin@example.com');
    type('Password', 'FlyAdmin@123');
    submit(/^Login$/);
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/admin', { replace: true }));
  });

  it('signs a student account out again and explains why', async () => {
    api.authApi.me.mockResolvedValue(user('student'));
    show('/admin/login');
    type('Email', 'sam@example.com');
    type('Password', 'FlyStudent@123');
    submit(/^Login$/);
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t sign you in with those details.');
    expect(api.authApi.login).toHaveBeenCalledWith('sam@example.com', 'FlyStudent@123', 'admin');
    expect(api.authApi.logout).toHaveBeenCalledWith('admin');
    expect(api.session.clear).toHaveBeenCalledWith('admin');
    expect(redirect.goTo).not.toHaveBeenCalled();
  });
});

describe('admin password setup', () => {
  it('uses the admin email verification flow', async () => {
    api.authApi.requestAdminSetup.mockResolvedValue({ message: 'Sent' });
    api.authApi.verifyAdminSetup.mockResolvedValue({ message: 'Verified' });
    show('/admin/login');
    type('Email', 'admin@example.com');
    submit('Set up or reset password');
    submit('Send reset code');
    await waitFor(() => expect(api.authApi.requestAdminSetup).toHaveBeenCalledWith('admin@example.com'));
    type('Reset code', '123456');
    type(/^New password$/, 'NewAdminPassword!');
    type('Confirm new password', 'NewAdminPassword!');
    submit('Change password');
    await waitFor(() => expect(api.authApi.verifyAdminSetup).toHaveBeenCalledWith('admin@example.com', '123456', 'NewAdminPassword!'));
    expect(api.authApi.forgotPassword).not.toHaveBeenCalled();
    expect(api.authApi.resetPassword).not.toHaveBeenCalled();
  });
});

describe('admin access request', () => {
  it('sends a signed-in administrator to the Command Center instead of the request form', async () => {
    api.session.hasStoredSession.mockReturnValue(true);
    api.refreshSession.mockResolvedValue(true);
    api.authApi.me.mockResolvedValue(user('super_admin'));
    show('/admin/signup', '?next=%2Fadmin');
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/admin', { replace: true }));
    expect(api.authApi.me).toHaveBeenCalledWith('admin');
  });

  it('submits the new admin details, verifies email and confirms that approval is pending', async () => {
    show('/admin/signup');
    expect(screen.getByRole('heading', { name: 'Request admin access' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    type('Full name', 'Asha Admin');
    type('Email', 'Asha@Example.com');
    type('Mobile number', '98765 43210');
    type(/^Password$/, 'FlyAdmin@123');
    type('Confirm password', 'FlyAdmin@123');
    submit('Request admin access');
    await waitFor(() => expect(api.adminAccessApi.request).toHaveBeenCalledWith({
      name: 'Asha Admin', email: 'asha@example.com', phone: '9876543210',
      password: 'FlyAdmin@123', password_confirmation: 'FlyAdmin@123',
    }));
    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    type('Email code', '123456');
    submit('Verify request');
    await waitFor(() => expect(api.adminAccessApi.verifyEmail).toHaveBeenCalledWith('asha@example.com', 'FlyAdmin@123', '123456'));
    expect(await screen.findByRole('heading', { name: 'Request verified' })).toBeInTheDocument();
    expect(screen.getByText(/pending Super Admin approval/i)).toBeInTheDocument();
  });
});

describe('sign-up', () => {
  it('creates a student account, verifies both codes and signs in', async () => {
    api.authApi.signup.mockResolvedValue(user('student'));
    api.authApi.verifyOtp.mockResolvedValue({ verified: true });
    api.authApi.me.mockResolvedValue(user('student'));
    show('/signup');
    type('Full name', 'Sam Student');
    type('Email', 'Sam@Example.com');
    type('Mobile number', '98765 43210');
    type('Password', 'FlyStudent@123');
    type('Confirm password', 'FlyStudent@123');
    submit('Create free account');

    await waitFor(() =>
      expect(api.authApi.signup).toHaveBeenCalledWith({
        name: 'Sam Student',
        email: 'sam@example.com',
        phone: '9876543210',
        password: 'FlyStudent@123',
        password_confirmation: 'FlyStudent@123',
      })
    );
    type('Email code', '111111');
    type('Mobile code', '222222');
    submit('Verify and continue');
    await waitFor(() => expect(redirect.goTo).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(api.authApi.verifyOtp).toHaveBeenCalledWith('email', 'sam@example.com', 'registration', '111111');
    expect(api.authApi.verifyOtp).toHaveBeenCalledWith('phone', '9876543210', 'registration', '222222');
    expect(api.authApi.login).toHaveBeenCalledWith('sam@example.com', 'FlyStudent@123', 'student');
  });

  it('passes the invitation code from the signup link without sending a role', async () => {
    api.authApi.signup.mockResolvedValue(user('student'));
    show('/signup', '?ref=fly123&role=admin');
    type('Full name', 'Sam Student');
    type('Email', 'sam@example.com');
    type('Mobile number', '9876543210');
    type('Password', 'FlyStudent@123');
    type('Confirm password', 'FlyStudent@123');
    submit('Create free account');
    await waitFor(() => expect(api.authApi.signup).toHaveBeenCalledWith(expect.objectContaining({ referral_code: 'FLY123' })));
    expect(Object.keys(api.authApi.signup.mock.calls[0][0])).not.toContain('role');
  });

  it('lets the student sign up without an invalid referral code from the link (MED-04)', async () => {
    api.authApi.signup
      .mockRejectedValueOnce(new ApiError(404, 'Referral code not found.'))
      .mockResolvedValueOnce(user('student'));
    show('/signup', '?ref=stale1');
    type('Full name', 'Sam Student');
    type('Email', 'sam@example.com');
    type('Mobile number', '9876543210');
    type('Password', 'FlyStudent@123');
    type('Confirm password', 'FlyStudent@123');
    submit('Create free account');
    expect(await screen.findByText(/This referral link is not valid/)).toBeInTheDocument();
    expect(window.location.search).not.toContain('ref=');
    submit('Create free account');
    await waitFor(() => expect(api.authApi.signup).toHaveBeenCalledTimes(2));
    expect(api.authApi.signup.mock.calls[0][0]).toMatchObject({ referral_code: 'STALE1' });
    expect(Object.keys(api.authApi.signup.mock.calls[1][0])).not.toContain('referral_code');
  });

  it('catches mismatched passwords before calling the backend', () => {
    show('/signup');
    type('Full name', 'Sam Student');
    type('Email', 'sam@example.com');
    type('Mobile number', '9876543210');
    type('Password', 'FlyStudent@123');
    type('Confirm password', 'FlyStudent@124');
    submit('Create free account');
    expect(screen.getByRole('alert')).toHaveTextContent('The passwords do not match.');
    expect(api.authApi.signup).not.toHaveBeenCalled();
  });
});

describe('password reset', () => {
  it('requests a code and sets a new password', async () => {
    api.authApi.forgotPassword.mockResolvedValue({ message: 'sent' });
    api.authApi.resetPassword.mockResolvedValue({ message: 'changed' });
    show('/login');
    type('Email', 'sam@example.com');
    submit('Forgot password?');
    submit('Send reset code');
    await waitFor(() => expect(api.authApi.forgotPassword).toHaveBeenCalledWith('sam@example.com'));
    type('Reset code', '654321');
    type('New password', 'NewPassword@1');
    type('Confirm new password', 'NewPassword@1');
    submit('Change password');
    await waitFor(() => expect(api.authApi.resetPassword).toHaveBeenCalledWith('sam@example.com', '654321', 'NewPassword@1'));
    expect(await screen.findByRole('status')).toHaveTextContent('Your password has been changed.');
  });
});
