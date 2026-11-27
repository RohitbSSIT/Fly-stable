import type { Metadata } from "next";
import { FlyStablePage } from "@/components/fly/FlyStablePage";
export const metadata: Metadata = { title: "Features", description: "Subjects, MCQ practice, timed mock exams, analytics and cockpit utilities for every DGCA paper." };

export default function FeaturesPage() {
  return <FlyStablePage sections={["subjects", "features", "enroll"]} />;
}
