import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Library" };

export default function StudyPage() {
  return <PortalApp />;
}
