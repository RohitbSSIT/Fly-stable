// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { A } from "@/components/fly/A";
import { FlyStableLogo } from "@/components/FlyStableLogo";
import type { V } from "@/components/fly/types";

export function SiteHeader({ v }: { v: V }) {
  return (
    <>
<header data-nav="" style={{ position: "fixed", top: "14px", left: "50%", transform: "translateX(-50%)", width: "min(1360px,calc(100% - 28px))", zIndex: "60", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "8px 8px 8px 16px", borderRadius: "999px", background: "var(--fs-white)", border: "1px solid #E2E8F0", boxShadow: "0 14px 40px -24px rgba(20,43,59,.35)", boxSizing: "border-box", clipPath: "inset(-60px -60px -80px -60px)", transition: "clip-path .7s cubic-bezier(.65,0,.25,1),transform .7s cubic-bezier(.22,.8,.3,1),opacity .7s ease-in-out", willChange: "clip-path,transform,opacity" }}>
<A href="#home" style={{ display: "flex", alignItems: "center", gap: "10px", fontWeight: "700", fontSize: "19px", letterSpacing: "-.02em", color: "var(--fs-ink)", whiteSpace: "nowrap" }}>
<FlyStableLogo size={38} style={{ display: "block", flexShrink: 0, objectFit: "contain" }} />
    Fly Stable
  </A>
{v.wide ? (<>
<nav aria-label="Main" data-navlinks="" onMouseOver={v.navHover} onFocus={v.navHover} onMouseLeave={v.navLeave} onBlur={v.navLeave} style={{ position: "relative", display: "flex", gap: "2px" }}>
<A className="s5e143de" href="#home" style={{ padding: "10px 15px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "background .3s,color .3s" }}>Home</A>
<A className="s5e143de" href="#features" style={{ padding: "10px 15px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "background .3s,color .3s" }}>Features</A>
<A className="s5e143de" href="#rental" style={{ padding: "10px 15px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "background .3s,color .3s" }}>Rental</A><A className="s5e143de" href="#mentors" style={{ padding: "10px 15px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "background .3s,color .3s" }}>Mentors/Tutors</A>
<A className="s5e143de" href="#news" style={{ padding: "10px 15px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "background .3s,color .3s" }}>News</A>
<A className="s5e143de" href="#about" style={{ padding: "10px 15px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "background .3s,color .3s" }}>About us</A>
<span data-nav-ul="" aria-hidden="true" style={{ position: "absolute", left: "0", bottom: "3px", height: "2px", width: "0", borderRadius: "2px", background: "#F59E0B", opacity: "0", pointerEvents: "none", transition: "transform .55s cubic-bezier(.16,1,.3,1),width .55s cubic-bezier(.16,1,.3,1),opacity .3s ease" }}></span>
</nav>
</>) : null}
<div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
{v.wide ? (<><A className="s5e143de" href="login.html" style={{ padding: "10px 16px", borderRadius: "999px", fontWeight: "600", fontSize: "14.5px", color: "var(--fs-ink)", transition: "color .3s" }}>Login</A></>) : null}
<A className="sa8eed21" href="login.html?tab=signup" style={{ display: "inline-flex", alignItems: "center", height: "44px", padding: "0 22px", whiteSpace: "nowrap", borderRadius: "999px", background: "var(--fs-ink)", color: "var(--fs-ivory)", fontWeight: "600", fontSize: "14.5px", transition: "background .3s" }}>Sign up</A>
{v.narrow ? (<>
<button type="button" aria-label="Menu" onClick={v.toggleMenu} style={{ width: "44px", height: "44px", borderRadius: "50%", border: "0", background: "#E3E6E8", color: "var(--fs-ink)", display: "grid", placeItems: "center", cursor: "pointer" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button>
</>) : null}
</div>
</header>
    </>
  );
}
