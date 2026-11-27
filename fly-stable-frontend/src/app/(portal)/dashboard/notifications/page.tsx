import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Student Notifications" };

export default function StudentNotificationsPage() {
  return <PortalApp />;
}
