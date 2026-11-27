"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, type ComponentType } from "react";
import { SECTION_PAGE } from "@/lib/site";
import { PageSections } from "./A";
import { FlyStableController, carryState } from "./FlyStableController";
import { Faq } from "./sections/Faq";
import { Features } from "./sections/Features";
import { FinalCall } from "./sections/FinalCall";
import { Hero } from "./sections/Hero";
import { Mentors } from "./sections/Mentors";
import { MobileMenu } from "./sections/MobileMenu";
import { News } from "./sections/News";
import { Plan } from "./sections/Plan";
import { Rental } from "./sections/Rental";
import { Roadmap } from "./sections/Roadmap";
import { SiteFooter } from "./sections/SiteFooter";
import { SiteHeader } from "./sections/SiteHeader";
import { Subjects } from "./sections/Subjects";
import { Tutors } from "./sections/Tutors";
import { Welcome } from "./sections/Welcome";
import type { V } from "./types";

export type SectionKey =
  | "home" | "about" | "subjects" | "features" | "roadmap" | "rental"
  | "mentors" | "tutors" | "news" | "plan" | "faq" | "enroll";

const VIEWS: Record<SectionKey, ComponentType<{ v: V }>> = {
  home: Hero,
  about: Welcome,
  subjects: Subjects,
  features: Features,
  roadmap: Roadmap,
  rental: Rental,
  mentors: Mentors,
  tutors: Tutors,
  news: News,
  plan: Plan,
  faq: Faq,
  enroll: FinalCall,
};

/** Element ids each section renders (used to decide whether a #link scrolls or navigates). */
const IDS: Partial<Record<SectionKey, string[]>> = { plan: ["plan", "consult"] };

/** Renders the design's header, the chosen sections (in design order) and the footer. */
export function FlyStablePage({ sections }: { sections: SectionKey[] }) {
  const router = useRouter();
  const onPage = useMemo(() => new Set(sections.flatMap((s) => IDS[s] ?? [s])), [sections]);
  const navigate = useCallback(
    (id: string, carry?: Record<string, unknown>) => {
      carryState(carry);
      const page = SECTION_PAGE[id] ?? "/";
      router.push(id === "home" ? page : `${page}#${id}`);
    },
    [router],
  );

  return (
    <PageSections.Provider value={onPage}>
      <FlyStableController navigate={navigate}>
        {(v) => (
          <>
            <SiteHeader v={v} />
            <MobileMenu v={v} />
            <main>
              {sections.map((key) => {
                const View = VIEWS[key];
                return <View key={key} v={v} />;
              })}
            </main>
            <SiteFooter v={v} />
          </>
        )}
      </FlyStableController>
    </PageSections.Provider>
  );
}
