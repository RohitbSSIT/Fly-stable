import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Security Policy" };

export default function SecurityPage() {
  return <PortalApp />;
}
