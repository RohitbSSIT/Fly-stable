import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Plans" };

export default function PlansPage() {
  return <PortalApp />;
}
