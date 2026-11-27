import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return <PortalApp />;
}
