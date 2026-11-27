/**
 * Google and Apple sign-in in the browser. Each returns an OpenID Connect ID token that the backend
 * verifies (POST /api/auth/oauth/{provider}). The provider scripts load only when a button is shown,
 * and a provider is offered only when its client ID is configured at build time.
 */

export type SocialProvider = 'google' | 'apple';

export interface ProviderCredential {
  idToken: string;
  nonce: string;
  /** Apple gives the user's name to the page on the first sign-in only. */
  name?: string;
}

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce: string;
    ux_mode: 'popup';
    use_fedcm_for_prompt?: boolean;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: { theme: 'outline'; size: 'large'; text: 'continue_with'; shape: 'rectangular'; width: number; logo_alignment: 'center' }
  ): void;
}

interface AppleSignInResponse {
  authorization: { id_token: string };
  user?: { name?: { firstName?: string; lastName?: string } };
}

interface AppleIdAuth {
  init(config: { clientId: string; scope: string; redirectURI: string; usePopup: boolean; nonce: string; state: string }): void;
  signIn(): Promise<AppleSignInResponse>;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
    AppleID?: { auth: AppleIdAuth };
  }
}

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
const APPLE_SCRIPT = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

const clientIds = (): Record<SocialProvider, string> => ({
  google: (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim(),
  apple: (process.env.NEXT_PUBLIC_APPLE_CLIENT_ID || '').trim(),
});

export const configuredProviders = (): SocialProvider[] =>
  (['google', 'apple'] as SocialProvider[]).filter((provider) => clientIds()[provider] !== '');

export const randomNonce = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  let loading = scripts.get(src);
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scripts.delete(src);
        reject(new Error('The sign-in service could not be loaded. Check your connection and try again.'));
      };
      document.head.appendChild(script);
    });
    scripts.set(src, loading);
  }
  return loading;
}

/** Renders Google's own button into `container`; `onCredential` runs after the user picks an account. */
export async function renderGoogleButton(
  container: HTMLElement,
  onCredential: (credential: ProviderCredential) => void
): Promise<void> {
  await loadScript(GOOGLE_SCRIPT);
  const google = window.google;
  if (!google) throw new Error('Google sign-in is unavailable right now.');
  const nonce = randomNonce();
  google.accounts.id.initialize({
    client_id: clientIds().google,
    nonce,
    ux_mode: 'popup',
    callback: (response) => onCredential({ idToken: response.credential, nonce }),
  });
  // The effect that renders the button can run twice (React Strict Mode, a remount): keep one button.
  container.replaceChildren();
  google.accounts.id.renderButton(container, {
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    width: Math.min(Math.max(container.clientWidth, 200), 400),
    logo_alignment: 'center',
  });
}

/** Opens Apple's sign-in popup. */
export async function signInWithApple(): Promise<ProviderCredential> {
  await loadScript(APPLE_SCRIPT);
  const appleId = window.AppleID;
  if (!appleId) throw new Error('Apple sign-in is unavailable right now.');
  const nonce = randomNonce();
  appleId.auth.init({
    clientId: clientIds().apple,
    scope: 'name email',
    redirectURI: `${window.location.origin}/login`,
    usePopup: true,
    nonce,
    state: randomNonce(),
  });
  const response = await appleId.auth.signIn();
  const name = [response.user?.name?.firstName, response.user?.name?.lastName].filter(Boolean).join(' ').trim();
  return { idToken: response.authorization.id_token, nonce, name: name || undefined };
}
