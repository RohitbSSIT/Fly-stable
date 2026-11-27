import type { Metadata } from "next";
import Link from "next/link";
import { SiteChrome } from "@/components/fly/SiteChrome";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <SiteChrome>
      <main
        style={{
          minHeight: "100svh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "18px",
          padding: "120px 24px 64px",
          textAlign: "center",
          background: "radial-gradient(120% 100% at 50% 46%,#FFFFFF 0%,#F4F4F3 55%,#E6E5E3 100%)",
        }}
      >
        <span style={{ color: "#f59e0b", fontSize: "12px", letterSpacing: ".18em", fontWeight: 700, textTransform: "uppercase" }}>
          Error 404
        </span>
        <h1
          style={{
            fontFamily: "'Space Grotesk',sans-serif",
            fontSize: "clamp(40px,6vw,72px)",
            lineHeight: 1,
            letterSpacing: "-.045em",
            margin: 0,
            color: "var(--fs-ink)",
          }}
        >
          Off the flight plan.
        </h1>
        <p style={{ margin: 0, maxWidth: "440px", color: "rgba(10,10,10,.62)", fontSize: "17px" }}>
          The page you are looking for does not exist or has moved.
        </p>
        <Link
          href="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            height: "48px",
            padding: "0 26px",
            borderRadius: "999px",
            background: "#f59e0b",
            color: "#0A0A0A",
            fontWeight: 700,
            fontSize: "15px",
            textDecoration: "none",
            marginTop: "6px",
          }}
        >
          Back to home
        </Link>
      </main>
    </SiteChrome>
  );
}
