import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Psychometric Assessments" };

export default function PsychometricRoutePage() {
  return <PortalApp />;
}
