import type { Metadata } from "next";
import { FlyStablePage } from "@/components/fly/FlyStablePage";
export const metadata: Metadata = { title: "About us", description: "Why FlyStable exists, and the student roadmap from first medical to the first-officer seat." };

export default function AboutPage() {
  return <FlyStablePage sections={["about", "roadmap", "enroll"]} />;
}
