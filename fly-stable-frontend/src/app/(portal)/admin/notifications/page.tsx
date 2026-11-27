import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Notifications" };

export default function AdminNotificationsPage() {
  return <PortalApp />;
}
