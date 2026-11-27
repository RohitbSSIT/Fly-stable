import type { Metadata } from "next";
import { FlyStablePage } from "@/components/fly/FlyStablePage";
export const metadata: Metadata = { title: "Mentors & Tutors", description: "Guidance from pilots, instructors and controllers, plus a subject specialist for every DGCA paper." };

export default function MentorsPage() {
  return <FlyStablePage sections={["mentors", "tutors", "enroll"]} />;
}
