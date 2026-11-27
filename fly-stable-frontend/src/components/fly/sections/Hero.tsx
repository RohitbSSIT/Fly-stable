/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import { A } from "@/components/fly/A";
import Image from "next/image";
import type { V } from "@/components/fly/types";

export function Hero({ v }: { v: V }) {
  return (
    <>
<section id="home" data-hero="" data-screen-label="Hero" style={{ position: "relative", height: "640vh", background: "var(--fs-champagne)" }}>
<div style={{ position: "sticky", top: "0", height: "100svh", overflow: "hidden" }}>
<div style={{ position: "absolute", inset: "0", background: "linear-gradient(180deg,#9EC2DD 0%,#D6E0E6 38%,#E4E4DF 70%,#CFD2D0 100%)" }}><Image src="/assets/hero-poster-v4.jpg" alt="" fill priority sizes="100vw" style={{ objectFit: "cover", objectPosition: "center" }} /></div>
<div data-fs-loader="" style={{ position: "absolute", right: "clamp(20px,4vw,64px)", top: "96px", display: "flex", alignItems: "center", gap: "10px", font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".14em", textTransform: "uppercase", color: "var(--fs-ink)", transition: "opacity .8s", zIndex: "4", whiteSpace: "nowrap" }}>
<span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--fs-gold)" }}></span>Preparing Bay 04
    </div>
<fs-build style={{ position: "absolute", inset: "0" }}></fs-build>
<div style={{ position: "absolute", inset: "0", pointerEvents: "none", background: "radial-gradient(140% 100% at 50% 45%,rgba(29,41,53,0) 55%,rgba(29,41,53,.3) 100%)" }}></div>
<div data-fs-lb="" style={{ position: "absolute", left: "0", right: "0", top: "0", height: "7vh", background: "var(--fs-navy)", transformOrigin: "top", transform: "scaleY(0)", pointerEvents: "none" }}></div>
<div data-fs-lb="" style={{ position: "absolute", left: "0", right: "0", bottom: "0", height: "7vh", background: "var(--fs-navy)", transformOrigin: "bottom", transform: "scaleY(0)", pointerEvents: "none" }}></div>
<div data-fs-show="-1,.05;.93,2" style={{ position: "absolute", inset: "0", pointerEvents: "none", background: "linear-gradient(90deg,rgba(248,250,252,.95) 0%,rgba(248,250,252,.9) max(30%,min(48vw,560px)),rgba(226,232,240,.55) max(48%,min(70vw,820px)),rgba(226,232,240,0) max(68%,min(92vw,1040px)))" }}></div>
<div data-fs-show="-1,.05;.93,2" style={{ position: "absolute", left: "clamp(20px,4vw,64px)", right: "clamp(20px,4vw,64px)", bottom: "clamp(40px,9vh,112px)", maxWidth: "min(800px,62vw)", display: "flex", flexDirection: "column", gap: "clamp(18px,2.6vh,28px)" }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "500 12px/1.2 'Manrope',sans-serif", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-ink)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>Flight Intelligence / Fly Stable</span>
<h1 style={{ fontWeight: "500", fontSize: "clamp(44px,6.4vw,104px)", lineHeight: ".96", letterSpacing: "-.04em", color: "var(--fs-ink)", textWrap: "balance" }}>Clear Your DGCA Papers With <span style={{ fontWeight: "400", color: "var(--fs-slate)", letterSpacing: "-.02em" }}>Cockpit Precision.</span></h1>
<p style={{ fontSize: "clamp(16px,1.3vw,19px)", lineHeight: "1.55", color: "#3A424A", maxWidth: "560px", textWrap: "pretty" }}>Prepare for your DGCA examinations with structured learning, expert mentorship, extensive question banks, and realistic mock tests designed for aspiring pilots.</p>
<div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
<A className="s6fc4ae5" href="login.html?tab=signup" style={{ display: "inline-flex", alignItems: "center", gap: "12px", height: "58px", padding: "0 30px", flexShrink: "0", whiteSpace: "nowrap", borderRadius: "999px", background: "var(--fs-gold)", color: "var(--fs-ink)", fontWeight: "700", fontSize: "16px", boxShadow: "0 16px 36px -16px rgba(245,158,11,.85)", transition: "box-shadow .4s,transform .4s" }}>Start Your Journey<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></A>
<A className="s8e5e489" href="#subjects" style={{ display: "inline-flex", alignItems: "center", height: "58px", padding: "0 28px", flexShrink: "0", whiteSpace: "nowrap", borderRadius: "999px", background: "rgba(255,255,255,.5)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", border: "1px solid rgba(29,41,53,.2)", color: "var(--fs-ink)", fontWeight: "600", fontSize: "16px", transition: "border-color .3s,background .3s" }}>Explore Our Courses</A>
</div>
</div>
<div data-fs-show="-1,.04" style={{ position: "absolute", right: "clamp(20px,4vw,64px)", bottom: "calc(7vh + 84px)", whiteSpace: "nowrap", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", font: "500 10.5px/1 'Manrope',sans-serif", letterSpacing: ".2em", textTransform: "uppercase", color: "var(--fs-ink)", pointerEvents: "none" }}>
<span>Scroll to build</span>
<span style={{ width: "1px", height: "34px", background: "linear-gradient(var(--fs-ink),rgba(29,41,53,0))" }}></span>
</div>
<div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: "calc(7vh + 26px)", width: "min(560px,calc(100% - 40px))", pointerEvents: "none" }}>
{v.scenes.map((c: any, cI: number) => (<Fragment key={cI}>
<div data-fs-show={c.r} style={{ position: "absolute", left: "0", right: "0", bottom: "0", opacity: "0", visibility: "hidden", display: "flex", justifyContent: "center" }}>
<div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: "8px", padding: "16px 26px 18px", borderRadius: "26px", background: "rgba(248,250,252,.8)", backdropFilter: "blur(18px) saturate(1.2)", WebkitBackdropFilter: "blur(18px) saturate(1.2)", border: "1px solid rgba(255,255,255,.9)", boxShadow: "0 24px 50px -30px rgba(20,43,59,.55)" }}>
<span style={{ display: "inline-flex", gap: "14px", font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-slate)" }}><b style={{ color: "var(--fs-gold-ink)", fontWeight: "600" }}>{c.n} / 07</b>{c.k}</span>
<h3 style={{ fontWeight: "400", fontSize: "clamp(26px,2.8vw,40px)", lineHeight: "1", letterSpacing: "-.01em", color: "var(--fs-navy)" }}>{c.t}</h3>
<p style={{ fontSize: "14px", color: "var(--fs-ink)" }}>{c.s}</p>
</div>
</div>
</Fragment>))}
</div>
<div data-fs-show=".08,.93" style={{ position: "absolute", right: "clamp(20px,4vw,64px)", top: "calc(7vh + 72px)", opacity: "0", visibility: "hidden", display: "flex", gap: "4px", padding: "6px", borderRadius: "999px", background: "rgba(248,250,252,.6)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", border: "1px solid rgba(255,255,255,.8)", font: "500 11.5px/1 'Manrope',sans-serif", letterSpacing: ".08em", color: "var(--fs-ink)" }}>
<span style={{ padding: "8px 12px", borderRadius: "999px", background: "rgba(255,255,255,.6)" }}>GS <b data-fs-gs="" style={{ fontWeight: "600" }}>000</b> KT</span>
<span style={{ padding: "8px 12px", borderRadius: "999px", background: "rgba(255,255,255,.6)" }}>ALT <b data-fs-alt="" style={{ fontWeight: "600" }}>00000</b> FT</span>
<span style={{ padding: "8px 12px", borderRadius: "999px", background: "rgba(255,255,255,.6)" }}>HDG <b data-fs-hdg="" style={{ fontWeight: "600" }}>180</b>°</span>
</div>
{v.wide ? (<>
<div style={{ position: "absolute", right: "clamp(20px,4vw,64px)", top: "50%", transform: "translateY(-50%)", display: "flex", gap: "16px", alignItems: "stretch", padding: "16px 18px", borderRadius: "22px", background: "rgba(248,250,252,.48)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,.7)" }}>
<div style={{ position: "relative", width: "2px", borderRadius: "2px", background: "rgba(29,41,53,.14)", overflow: "hidden" }}><div data-fs-fill="" style={{ position: "absolute", inset: "0", background: "var(--fs-gold)", transformOrigin: "top", transform: "scaleY(0)" }}></div></div>
<div style={{ display: "flex", flexDirection: "column", gap: "11px", font: "500 10.5px/1 'Manrope',sans-serif", letterSpacing: ".12em", textTransform: "uppercase", color: "var(--fs-ink)" }}>
{v.ticks.map((t: any, tI: number) => (<Fragment key={tI}>
<div data-fs-tick={t.r} style={{ display: "flex", alignItems: "center", gap: "10px", opacity: ".5", transition: "opacity .4s" }}><span data-dot="" style={{ width: "7px", height: "7px", borderRadius: "50%", border: "1.5px solid rgba(29,41,53,.45)", transition: "all .4s" }}></span>{t.l}</div>
</Fragment>))}
</div>
</div>
</>) : null}
<A className="se0671cf" href="#about" data-fs-show="-1,.93" style={{ position: "absolute", right: "clamp(20px,4vw,64px)", bottom: "calc(7vh + 24px)", display: "inline-flex", alignItems: "center", gap: "10px", height: "44px", padding: "0 18px", borderRadius: "999px", background: "rgba(248,250,252,.6)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,.8)", font: "500 11.5px/1 'Manrope',sans-serif", letterSpacing: ".12em", textTransform: "uppercase", color: "var(--fs-ink)", whiteSpace: "nowrap" }}>Skip intro<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6"></path></svg></A>
</div>
</section>

    </>
  );
}
