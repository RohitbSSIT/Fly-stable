import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Subscription" };

export default function AdminSubscriptionPage() {
  return <PortalApp />;
}
