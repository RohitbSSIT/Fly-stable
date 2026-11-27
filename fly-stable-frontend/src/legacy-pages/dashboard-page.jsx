
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { restoreSession, logout } from "@/lib/legacyAuthApi";

export default function DashboardPage() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let active = true;

    async function checkSession() {
      const currentUser = await restoreSession();

      if (!active) return;

      if (!currentUser) {
        router.replace("/login");
        return;
      }

      setUser(currentUser);
      setReady(true);
    }

    checkSession();

    return () => {
      active = false;
    };
  }, [router]);

  const handleLogout = async () => {
    setBusy(true);

    try {
      await logout();
      router.replace("/login");
    } catch (error) {
      console.error("Logout failed:", error);
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <main className="dashboard-wait">
        Checking your flight credentials...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="dashboard-wait">
        Redirecting to login...
      </main>
    );
  }

  return (
    <main className="dashboard-wait">
      <section className="dashboard-card">
        <div className="brand-mark">✈ FLY STABLE</div>

        <p className="dashboard-kicker">STUDENT FLIGHT DECK</p>

        <h1>
          Welcome aboard{user.name ? `, ${user.name}` : ""}.
        </h1>

        <p>
          You are signed in as {user.email || user.phone || "Fly Stable student"}.
        </p>

        <button
          className="primary-button"
          onClick={handleLogout}
          disabled={busy}
        >
          {busy ? "Signing out..." : "Sign out"}
        </button>

        <p>
          <Link href="/">Back to home</Link>
        </p>
      </section>
    </main>
  );
}
