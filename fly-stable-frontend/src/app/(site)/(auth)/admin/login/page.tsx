import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin login", robots: { index: false, follow: false } };

// Rendered by the (auth) layout's AuthScreen. Only accounts with the admin role get past it; the
// backend enforces the role on every admin API call.
export default function AdminLoginPage() {
  return null;
}
