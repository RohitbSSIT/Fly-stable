"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import { MobileMenu } from "./sections/MobileMenu";
import { SiteHeader } from "./sections/SiteHeader";
import type { V } from "./types";

/** The mobile menu's links, as the public pages list them (design hrefs, resolved by <A>). */
const MENU_LINKS = [
  ["Home", "#home"],
  ["Features", "#features"],
  ["Mentors/Tutors", "#mentors"],
  ["Rental", "#rental"],
  ["News", "#news"],
  ["About us", "#about"],
  ["Login", "login.html"],
  ["Sign up", "login.html?tab=signup"],
].map(([label, href]) => ({ label, href }));

/**
 * The public site's header and mobile menu for pages that are not section pages (login, sign-up,
 * admin access, 404). Supplies the same values FlyStableController gives SiteHeader: breakpoint,
 * menu state, the hover underline and the hide-on-scroll behaviour.
 */
export function SiteChrome({ children }: { children: ReactNode }) {
  const [wide, setWide] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const hovered = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const onResize = () => setWide(innerWidth > 1080);
    onResize();
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  // Hide the header while scrolling down, show it again when scrolling up (as on the public pages).
  useEffect(() => {
    let last: number | null = null;
    let acc = 0;
    let hidden = false;
    const onScroll = () => {
      const header = document.querySelector<HTMLElement>("[data-nav]");
      if (!header) return;
      const y = scrollY;
      const d = y - (last ?? y);
      last = y;
      if (d && Math.sign(d) !== Math.sign(acc)) acc = 0;
      acc += d;
      let hide = hidden;
      if (y < 90 || menuOpen || header.contains(document.activeElement)) hide = false;
      else if (acc > 12) hide = true;
      else if (acc < -8) hide = false;
      if (hide === hidden) return;
      hidden = hide;
      header.style.clipPath = hide ? `inset(0px -60px ${header.offsetHeight}px -60px)` : "inset(-60px -60px -80px -60px)";
      header.style.transform = hide ? "translate(-50%,-6px)" : "translateX(-50%)";
      header.style.opacity = hide ? "0" : "";
      header.style.pointerEvents = hide ? "none" : "";
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [menuOpen]);

  const underline = useCallback(() => {
    const nav = document.querySelector("[data-navlinks]");
    if (!nav) return;
    const bar = nav.querySelector<HTMLElement>("[data-nav-ul]");
    const target = hovered.current && nav.contains(hovered.current) ? hovered.current : null;
    nav.querySelectorAll("a").forEach((a) => {
      a.style.color = a === target ? "#F59E0B" : "var(--fs-ink)";
    });
    if (!bar) return;
    if (!target) {
      bar.style.opacity = "0";
      return;
    }
    bar.style.opacity = "1";
    bar.style.width = `${Math.max(0, target.offsetWidth - 30)}px`;
    bar.style.transform = `translateX(${target.offsetLeft + 15}px)`;
  }, []);

  const v: V = useMemo(
    () => ({
      wide,
      narrow: !wide,
      menuOpen,
      menuLinks: MENU_LINKS,
      toggleMenu: () => setMenuOpen((open) => !open),
      closeMenu: () => setMenuOpen(false),
      navHover: (e: MouseEvent | FocusEvent) => {
        const a = (e.target as HTMLElement).closest?.("a");
        if (a) {
          hovered.current = a;
          underline();
        }
      },
      navLeave: (e: MouseEvent | FocusEvent) => {
        if (e.type === "blur" && e.currentTarget.contains((e as FocusEvent).relatedTarget as Node | null)) return;
        hovered.current = null;
        underline();
      },
    }),
    [wide, menuOpen, underline],
  );

  return (
    <>
      <SiteHeader v={v} />
      <MobileMenu v={v} />
      {children}
    </>
  );
}
