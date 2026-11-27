import type { Metadata, Viewport } from "next";
// Fonts the portal was designed with (Inter, Space Grotesk; Oswald for the CX-3 computer), self-hosted.
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource-variable/oswald/wght.css";
import "@/portal/portal.css";

export const metadata: Metadata = {
  title: { default: "Fly Stable", template: "%s · Fly Stable" },
  description:
    "Premium aviation platform for aspirant pilots, featuring the DGCA library, Air Navigation MCQ practice with a native CX-3 flight computer, mock exams, ASA CX-3 equipment rental and expert mentorship.",
  icons: { icon: "/logo.png", apple: "/logo.png" },
  appleWebApp: { capable: true, title: "Fly Stable", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false, date: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FDFCFB",
  colorScheme: "light",
};

// Signed-out visitors to the Command Center go straight to the admin login before the portal loads
// (the login page uses the other root layout, so the portal would otherwise load only to redirect).
// "fs_admin_session" is the admin session hint kept by src/lib/api.ts; a stale hint falls back to the
// portal's own check. The page is carried as ?next=; the login page only honours known portal paths
// (safeNextPath in src/lib/auth/redirect.ts), so deep links such as /admin/notifications come back.
const ADMIN_GATE = `(function(){try{var p=location.pathname;if(p!=="/admin"&&p.indexOf("/admin/")!==0)return;if(localStorage.getItem("fs_admin_session")==="1")return;location.replace("/admin/login?next="+encodeURIComponent(p+location.search+location.hash));}catch(e){}})();`;

/** Root layout of the student and admin portal (separate from the public website's styles). */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <head>
        <script dangerouslySetInnerHTML={{ __html: ADMIN_GATE }} />
      </head>
      <body>
        <noscript>
          <div style={{ padding: "2rem", fontFamily: "system-ui, sans-serif", textAlign: "center", color: "#0f172a", background: "#FDFCFB", minHeight: "100vh" }}>
            <h1 style={{ fontWeight: 900, letterSpacing: "-0.02em" }}>JavaScript Required</h1>
            <p style={{ color: "#64748b" }}>Please enable JavaScript to access the Fly Stable Flight Intelligence platform.</p>
          </div>
        </noscript>
        {children}
      </body>
    </html>
  );
}
