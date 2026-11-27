import type { Metadata, Viewport } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: {
    default: "Fly Stable — Clear Your DGCA Papers with Cockpit Precision",
    template: "%s · Fly Stable",
  },
  description:
    "Prepare for your DGCA examinations with structured learning, expert mentorship, extensive question banks, and realistic mock tests designed for aspiring pilots.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#142B3B",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
