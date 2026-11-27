import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Rentals" };

export default function RentalsPage() {
  return <PortalApp />;
}
