import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "MCQ Practice" };

export default function PracticePage() {
  return <PortalApp />;
}
