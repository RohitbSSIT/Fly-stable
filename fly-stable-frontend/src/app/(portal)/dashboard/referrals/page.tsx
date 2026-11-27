import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Refer & Earn" };

export default function ReferralsPage() {
  return <PortalApp />;
}
