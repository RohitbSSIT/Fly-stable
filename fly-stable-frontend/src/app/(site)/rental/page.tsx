import type { Metadata } from "next";
import { FlyStablePage } from "@/components/fly/FlyStablePage";
export const metadata: Metadata = { title: "Rental", description: "Rent the CX-3 flight computer you sit the DGCA exam with." };

export default function RentalPage() {
  return <FlyStablePage sections={["rental", "enroll"]} />;
}
