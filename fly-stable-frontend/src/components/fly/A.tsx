"use client";

import Link from "next/link";
import { createContext, useContext, type AnchorHTMLAttributes } from "react";
import { ROUTES, SECTION_PAGE } from "@/lib/site";

/** Section ids rendered on the current page (set by the page controller). */
export const PageSections = createContext<ReadonlySet<string>>(new Set());

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href?: string };

/** Maps the design's static-page links (login.html, index.html#x…) to app routes. */
function resolve(href: string, onPage: ReadonlySet<string>): { href: string; inPage: boolean } {
  if (href.startsWith("#")) {
    const id = href.slice(1);
    if (!id || onPage.has(id)) return { href, inPage: true };
    const page = SECTION_PAGE[id] ?? ROUTES.home;
    return { href: id === "home" ? page : `${page}#${id}`, inPage: false };
  }
  if (/^login\.html\?tab=signup/.test(href)) return { href: ROUTES.signup, inPage: false };
  if (/^Fly%20Stable%20Sign%20Up/.test(href)) return { href: ROUTES.signup, inPage: false };
  if (/^(login\.html|Fly%20Stable%20Log)/.test(href)) return { href: ROUTES.login, inPage: false };
  const idx = href.match(/^index\.html(?:#(.+))?$/);
  if (idx) {
    const id = idx[1];
    if (!id) return { href: ROUTES.home, inPage: false };
    const page = SECTION_PAGE[id] ?? ROUTES.home;
    return { href: id === "home" ? page : `${page}#${id}`, inPage: false };
  }
  return { href, inPage: true };
}

/**
 * Anchor used by the generated section views. In-page `#id` links stay plain
 * anchors (the page controller smooth-scrolls them with Lenis); links to
 * sections on other pages and to login/sign-up become client-side routes.
 */
export function A({ href = "", children, ...rest }: Props) {
  const onPage = useContext(PageSections);
  const r = resolve(href, onPage);
  if (r.inPage || /^(mailto:|tel:|https?:)/.test(r.href)) {
    return (
      <a href={r.href} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={r.href} scroll={!r.href.includes("#")} {...rest}>
      {children}
    </Link>
  );
}
