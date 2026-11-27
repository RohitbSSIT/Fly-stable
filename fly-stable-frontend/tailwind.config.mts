import type { Config } from "tailwindcss";

/**
 * Fly Stable design system — extracted from "Fly Stable Cinematic v7".
 * Loaded into Tailwind v4 through `@config` in src/app/globals.css.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        fs: {
          white: "#FFFFFF",
          ivory: "#F8FAFC", // "milky white" — the only other page background
          champagne: "#E2E8F0", // also the hairline border colour
          line: "#E2E8F0",
          navy: "#142B3B",
          "navy-deep": "#0D2030",
          slate: "#607D91",
          sky: "#8DAFC4",
          silver: "#B8C2CA",
          gold: "#F59E0B",
          "gold-ink": "#B45309",
          "gold-soft": "#FCD34D",
          ink: "#1D2935",
          muted: "#64717D",
          body: "#3A424A",
          mfd: "#A9C9E1", // cockpit MFD readout blue
          "mfd-green": "#4BE08A",
          error: "#B91C1C",
        },
        auth: {
          ink: "#0A0A0A",
          bg: "#FDFCFB",
          gold: "#f59e0b",
        },
      },
      fontFamily: {
        sans: ["var(--font-manrope)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        "auth-body": ["var(--font-dm-sans)", "system-ui", "sans-serif"],
        "auth-display": ["var(--font-space-grotesk)", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      spacing: {
        // Horizontal page gutter used by every section
        gutter: "clamp(20px,4vw,64px)",
      },
      maxWidth: {
        page: "1280px",
      },
      transitionTimingFunction: {
        fs: "cubic-bezier(.16,1,.3,1)",
      },
      boxShadow: {
        nav: "0 14px 40px -24px rgba(20,43,59,.35)",
        "gold-cta": "0 16px 36px -16px rgba(245,158,11,.85)",
        "gold-cta-hover": "0 0 0 6px rgba(245,158,11,.22),0 18px 40px -14px rgba(245,158,11,.9)",
        "gold-ring": "0 0 0 6px rgba(245,158,11,.22)",
        panel: "0 50px 90px -70px rgba(20,43,59,.45)",
      },
    },
  },
};

export default config;
