import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage() {
  return <PortalApp />;
}
