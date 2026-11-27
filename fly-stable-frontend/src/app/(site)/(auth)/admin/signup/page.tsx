import type { Metadata } from "next";

export const metadata: Metadata = { title: "Request admin access", robots: { index: false, follow: false } };

// Rendered by the (auth) layout's AuthScreen. Applicants choose their credentials and
// verify their email; role assignment and activation remain server-controlled.
export default function AdminSignupPage() {
  return null;
}
