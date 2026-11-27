import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

export default function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  useLayoutEffect(() => {
    // 1. Guard for SSR / non-browser environments
    if (typeof window === 'undefined') return;

    // 2. Handle hash anchors on the new page.
    //    If an element exists, scroll to it instantly.
    if (hash) {
      const id = hash.replace('#', '');
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
    }

    // 3. Explicit behavior: 'auto' bypasses CSS scroll-behavior: smooth
    //    and resets window/body scroll positions instantly.
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    if (document.body) {
      document.body.scrollTop = 0;
    }
  }, [pathname, hash, navigationType]);

  return null;
}