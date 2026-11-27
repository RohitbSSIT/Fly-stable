import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return <PortalApp />;
}
