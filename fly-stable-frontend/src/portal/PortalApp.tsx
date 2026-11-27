'use client';

import dynamic from 'next/dynamic';

/** Shown until the portal bundle has loaded (it renders in the browser only). */
function PortalLoading() {
  return (
    <div
      className="min-h-screen bg-[#FDFCFB] flex items-center justify-center"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <p className="font-display font-black text-xs uppercase tracking-[0.25em] text-slate-500">Stabilizing Systems...</p>
    </div>
  );
}

// The portal reads the session from the browser (token in memory, refresh cookie), so it is not
// rendered on the server. React Router then owns navigation between the portal pages.
const PortalRoot = dynamic(() => import('./PortalRoot'), { ssr: false, loading: PortalLoading });

export function PortalApp() {
  return <PortalRoot />;
}
