import type { Metadata } from "next";
import { FlyStablePage } from "@/components/fly/FlyStablePage";
export const metadata: Metadata = { title: "News", description: "DGCA exam announcements, syllabus notices and platform updates." };

export default function NewsPage() {
  return <FlyStablePage sections={["news", "enroll"]} />;
}
