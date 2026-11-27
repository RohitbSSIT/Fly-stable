import { useEffect } from 'react';

const REFRESH_INTERVAL = 30_000;

/** Revalidate open booking views while visible and when a user returns to the tab. */
export function useMentorshipRefresh(reload: () => void, enabled: boolean, loading: boolean) {
  useEffect(() => {
    if (!enabled) return;

    const refresh = () => {
      if (!document.hidden) reload();
    };
    const timer = loading ? undefined : window.setInterval(refresh, REFRESH_INTERVAL);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, loading, reload]);
}
