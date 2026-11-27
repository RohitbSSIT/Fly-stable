import type { Metadata } from "next";
import { PortalApp } from "@/portal/PortalApp";

export const metadata: Metadata = { title: "Rental Order" };

export default function AdminRentalPage() {
  return <PortalApp />;
}
