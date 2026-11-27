import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Mentorship" };

export default function ExpertsPage() {
  return <PortalApp />;
}
