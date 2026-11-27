/** Routes, navigation and section → page mapping for the public site. */

export const ROUTES = {
  home: "/",
  features: "/features",
  rental: "/rental",
  mentors: "/mentors",
  news: "/news",
  about: "/about",
  login: "/login",
  signup: "/signup",
} as const;

export type NavLink = { label: string; href: string };

/** Header navigation (design order). */
export const MAIN_NAV: NavLink[] = [
  { label: "Home", href: ROUTES.home },
  { label: "Features", href: ROUTES.features },
  { label: "Rental", href: ROUTES.rental },
  { label: "Mentors/Tutors", href: ROUTES.mentors },
  { label: "News", href: ROUTES.news },
  { label: "About us", href: ROUTES.about },
];

/** Full-screen mobile menu (design order differs slightly from the header). */
export const MOBILE_NAV: NavLink[] = [
  { label: "Home", href: ROUTES.home },
  { label: "Features", href: ROUTES.features },
  { label: "Mentors/Tutors", href: ROUTES.mentors },
  { label: "Rental", href: ROUTES.rental },
  { label: "News", href: ROUTES.news },
  { label: "About us", href: ROUTES.about },
  { label: "Login", href: ROUTES.login },
  { label: "Sign up", href: ROUTES.signup },
];

/**
 * Every homepage section id, and the dedicated page that also renders it.
 * In-page links (`#subjects`, `#consult`…) scroll when the section is on the
 * current page, and otherwise navigate to the page listed here.
 */
export const SECTION_PAGE: Record<string, string> = {
  home: ROUTES.home,
  about: ROUTES.about,
  roadmap: ROUTES.about,
  subjects: ROUTES.features,
  features: ROUTES.features,
  rental: ROUTES.rental,
  mentors: ROUTES.mentors,
  tutors: ROUTES.mentors,
  news: ROUTES.news,
  plan: ROUTES.home,
  consult: ROUTES.home,
  faq: ROUTES.home,
  enroll: ROUTES.home,
};

export const CONTACT_EMAIL = "ops@flystable.com";

export const SOCIAL = {
  twitter: "https://twitter.com/flystable",
  instagram: "https://instagram.com/flystable",
  linkedin: "https://linkedin.com/company/flystable",
};
