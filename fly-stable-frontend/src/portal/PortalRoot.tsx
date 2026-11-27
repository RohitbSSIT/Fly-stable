/**
 * The student and admin portal: a React Router app mounted inside the Next.js (portal) layout.
 * Loaded in the browser only (see PortalApp), like the single-page app it was built as.
 */
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { LazyMotion } from 'motion/react';
import App from './App';
import { AuthProvider } from '@/lib/auth/AuthContext';
import { reloadWhenRestoredFromCache } from '@/lib/auth/redirect';
import { ErrorBoundary } from './components/ErrorBoundary';

const loadMotionFeatures = () => import('./lib/motionFeatures').then((module) => module.default);

export default function PortalRoot() {
  useEffect(reloadWhenRestoredFromCache, []);
  return (
    // Last-resort boundary: errors outside the per-route boundary (navbar, footer, providers).
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          {/* strict: a full `motion.*` component would pull the whole engine back into the main bundle */}
          <LazyMotion features={loadMotionFeatures} strict>
            <App />
          </LazyMotion>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
