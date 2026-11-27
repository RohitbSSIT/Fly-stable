import type { ReactNode } from "react";
import { AuthScreen } from "@/components/fly/AuthScreen";
import { AuthProvider } from "@/lib/auth/AuthContext";

/**
 * Login, sign-up and admin access pages share one screen, so switching between them keeps what was
 * typed and the animated sky. The screen picks its variant from the URL; the pages set the titles.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AuthScreen />
      {children}
    </AuthProvider>
  );
}
