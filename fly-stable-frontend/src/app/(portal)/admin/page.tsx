import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Command Center" };

export default function AdminPage() {
  return <PortalApp />;
}
