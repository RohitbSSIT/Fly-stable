import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "My Profile" };

export default function ProfilePage() {
  return <PortalApp />;
}
