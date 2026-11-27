import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

/**
 * FastAPI backend that `/api/*` is proxied to, so the browser talks to one origin and the backend's
 * httpOnly refresh cookie stays first-party. Server-only (never NEXT_PUBLIC_): rewrites are compiled
 * into the build, so set BACKEND_URL when running `next build`, not only at runtime.
 * Development falls back to the backend's default local address.
 */
const backendUrl = (process.env.BACKEND_URL ?? (process.env.NODE_ENV === "production" ? "" : "http://127.0.0.1:8000"))
  .trim()
  .replace(/\/+$/, "");

// Same security headers the portal was served with (its vercel.json). COOP keeps Google/Apple sign-in popups working.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

// Cache Components is intentionally off: every page here is static marketing
// content, and its Activity-based navigation keeps previous routes mounted
// (hidden) in the DOM. The scroll-driven sections and the WebGL hero query and
// animate the live DOM, so routes must unmount normally on navigation.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Some backend routes end in "/" (e.g. /api/student/exam-attempts/). Next's built-in redirect would
  // strip the slash and FastAPI would redirect back to its own host, so the built-in redirect is off
  // and the redirect below applies to every path except /api.
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [{ source: "/:path((?!api/)(?:[^/]+/)*[^/]+)/", destination: "/:path", permanent: true }];
  },
  async rewrites() {
    if (!backendUrl) return [];
    return [
      // `:path*` does not capture a trailing slash, so paths ending in "/" get their own rule.
      { source: "/api/:path*/", destination: `${backendUrl}/api/:path*/` },
      { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default function config(phase: string): NextConfig {
  // `next typegen` (npm run typecheck) loads the config in the build phase too, but proxies nothing.
  const building = phase === PHASE_PRODUCTION_BUILD && !process.argv.includes("typegen");
  if (building && !backendUrl && !process.env.NEXT_PUBLIC_API_URL) {
    console.warn(
      "\nâš  Neither BACKEND_URL nor NEXT_PUBLIC_API_URL is set: /api requests will not reach the backend.\n",
    );
  }
  return nextConfig;
}

