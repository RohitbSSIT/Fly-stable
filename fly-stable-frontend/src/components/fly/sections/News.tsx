/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import { A } from "@/components/fly/A";
import type { V } from "@/components/fly/types";

export function News({ v }: { v: V }) {
  return (
    <>
<section id="news" data-screen-label="News" style={{ padding: "clamp(90px,11vw,160px) clamp(20px,4vw,64px)", backgroundColor: "#FFFFFF" }}>
<div style={{ maxWidth: "1280px", margin: "0 auto" }}>
<div data-rv="0" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "24px", marginBottom: "clamp(36px,4vw,60px)" }}>
<div style={{ maxWidth: "760px", display: "flex", flexDirection: "column", gap: "20px" }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "500 12px/1.2 'Manrope',sans-serif", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-slate)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>Official news</span>
<h2 style={{ fontWeight: "700", fontSize: "clamp(40px,5.2vw,82px)", lineHeight: ".98", letterSpacing: "-.04em", color: "var(--fs-navy)", textWrap: "balance" }}>Stay ahead of <span style={{ display: "block", fontWeight: "300", letterSpacing: "-.035em", color: "var(--fs-slate)" }}>exam <span style={{ fontWeight: "700", color: "var(--fs-navy)", boxShadow: "inset 0 -.12em 0 rgba(245,158,11,.45)" }}>announcements</span></span></h2>
<p style={{ fontSize: "17px", lineHeight: "1.55", color: "var(--fs-muted)", maxWidth: "560px" }}>Government portal updates, application windows and operational notices—summarised, dated and linked to source.</p>
</div>
</div>
<div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "stretch" }}>
<A className="se564890" href="#news" data-nlead="" onPointerEnter={v.nEnter} onPointerMove={v.nMove} onPointerLeave={v.nLeave} style={{ position: "relative", flex: "1.6 1 460px", minWidth: "0", minHeight: "clamp(420px,42vw,560px)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "32px", padding: "clamp(26px,3.4vw,48px)", borderRadius: "36px", background: "linear-gradient(160deg,rgba(255,255,255,.92) 0%,rgba(241,245,248,.9) 55%,rgba(230,237,243,.92) 100%)", backdropFilter: "blur(14px) saturate(140%)", WebkitBackdropFilter: "blur(14px) saturate(140%)", border: "1px solid rgba(20,43,59,.1)", boxShadow: "inset 0 1px 0 #fff,0 40px 80px -60px rgba(20,43,59,.45)", color: "var(--fs-ink)", overflow: "hidden", opacity: v.nOp, transform: v.nTf, transition: "opacity .8s,transform .9s cubic-bezier(.2,.9,.25,1.05),box-shadow .45s" }}>
<span data-n-glow="" aria-hidden="true" style={{ position: "absolute", inset: "0", borderRadius: "inherit", pointerEvents: "none", background: "radial-gradient(360px circle at var(--mx,50%) var(--my,0%),rgba(245,158,11,.18),transparent 60%)", opacity: "0", transition: "opacity .4s" }}></span>
<span data-n-tp="" aria-hidden="true" style={{ position: "absolute", left: "0", top: "0", height: "3px", width: "100%", background: "#F59E0B", transform: "scaleX(0)", transformOrigin: "left", transition: "transform .6s cubic-bezier(.7,0,.2,1)", pointerEvents: "none" }}></span>
<span aria-hidden="true" data-anim="" style={{ position: "absolute", left: "0", right: "0", top: "50%", height: "2px", background: "repeating-linear-gradient(90deg,rgba(20,43,59,.1) 0 22px,transparent 22px 44px)", animation: "fsRwy 2.4s linear infinite", pointerEvents: "none" }}></span>
<svg data-n-pln="" aria-hidden="true" viewBox="0 0 24 24" style={{ position: "absolute", right: "28px", top: "26px", width: "30px", fill: "#F59E0B", transition: "transform .7s cubic-bezier(.3,1.2,.5,1)", pointerEvents: "none" }}><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"></path></svg>
<div aria-hidden="true" style={{ position: "absolute", right: "-8%", top: "-20%", width: "70%", height: "140%", background: "radial-gradient(closest-side,rgba(141,175,196,.28),rgba(141,175,196,0))", pointerEvents: "none" }}></div>
<div style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".14em", textTransform: "uppercase" }}><span style={{ display: "inline-flex", alignItems: "center", gap: "10px", color: "var(--fs-gold-ink)" }}><span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "var(--fs-gold)" }}></span>{v.newsLead.tag}</span><span style={{ color: "var(--fs-muted)", marginRight: "44px" }}>{v.newsLead.src} · Latest</span></div>
<div style={{ position: "relative", display: "flex", alignItems: "center", gap: "18px" }}><time data-nflap="" aria-label={`${v.newsLead.d} ${v.newsLead.m}`} style={{ display: "flex", gap: "6px", alignItems: "flex-end", perspective: "400px" }}>{v.nfD.map((ch: any, chI: number) => (<Fragment key={chI}><span data-fl={ch} aria-hidden="true" style={{ transformStyle: "preserve-3d", display: "inline-grid", placeItems: "center", position: "relative", width: "clamp(38px,4.6vw,54px)", height: "clamp(52px,6.2vw,72px)", borderRadius: "8px", background: "linear-gradient(180deg,#FFFFFF 0%,#EEF3F7 100%)", border: "1px solid rgba(20,43,59,.12)", boxShadow: "0 6px 14px -8px rgba(20,43,59,.3)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", font: "500 clamp(28px,3.4vw,40px) 'JetBrains Mono',monospace", color: "#B45309", boxSizing: "border-box" }}><b data-ch="" style={{ font: "inherit", color: "inherit" }}>{ch}</b><i aria-hidden="true" style={{ position: "absolute", left: "0", right: "0", top: "50%", height: "1px", background: "rgba(20,43,59,.14)" }}></i></span></Fragment>))}<span style={{ width: "10px" }}></span>{v.nfM.map((ch: any, chI: number) => (<Fragment key={chI}><span data-fl={ch} aria-hidden="true" style={{ transformStyle: "preserve-3d", display: "inline-grid", placeItems: "center", position: "relative", width: "clamp(38px,4.6vw,54px)", height: "clamp(52px,6.2vw,72px)", borderRadius: "8px", background: "linear-gradient(180deg,#FFFFFF 0%,#EEF3F7 100%)", border: "1px solid rgba(20,43,59,.12)", boxShadow: "0 6px 14px -8px rgba(20,43,59,.3)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", font: "500 clamp(28px,3.4vw,40px) 'JetBrains Mono',monospace", color: "#B45309", boxSizing: "border-box" }}><b data-ch="" style={{ font: "inherit", color: "inherit" }}>{ch}</b><i aria-hidden="true" style={{ position: "absolute", left: "0", right: "0", top: "50%", height: "1px", background: "rgba(20,43,59,.14)" }}></i></span></Fragment>))}</time></div>
<div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "24px", flexWrap: "wrap" }}>
<div style={{ flex: "1 1 320px", display: "flex", flexDirection: "column", gap: "12px" }}><h3 style={{ fontWeight: "500", fontSize: "clamp(28px,3vw,46px)", letterSpacing: "-.03em", lineHeight: "1.06", color: "var(--fs-navy)", textWrap: "balance" }}>{v.newsLead.title}</h3><span style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", font: "500 12px 'JetBrains Mono',monospace", letterSpacing: ".04em", color: "var(--fs-muted)" }}><span>{v.newsLead.d} {v.newsLead.mt} 2026</span><em style={{ width: "4px", height: "4px", borderRadius: "50%", background: "#F59E0B" }}></em><span>{v.newsLead.st}</span></span></div>
<span data-n-arr="" style={{ width: "58px", height: "58px", borderRadius: "50%", background: "var(--fs-gold)", color: "var(--fs-navy)", display: "grid", placeItems: "center", flex: "none", transition: "transform .4s cubic-bezier(.3,1.2,.5,1)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9"></path></svg></span>
</div>
</A>
<div style={{ flex: "1 1 340px", minWidth: "0", display: "flex", flexDirection: "column", gap: "16px" }}>
{v.newsRest.map((n: any, nI: number) => (<Fragment key={nI}>
<A className="fs-card-ivory sbf30ad5" href="#news" data-rv={n.dl} style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "28px", padding: "clamp(24px,2.6vw,34px)", borderRadius: "32px", background: "#F8FAFC", border: "1px solid #E2E8F0", color: "var(--fs-ink)", transition: "background .4s,border-color .4s,box-shadow .5s,transform .6s cubic-bezier(.16,1,.3,1)" }}>
<div style={{ display: "flex", justifyContent: "space-between", gap: "12px", font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".14em", textTransform: "uppercase" }}><span style={{ display: "inline-flex", alignItems: "center", gap: "10px", color: "var(--fs-navy)" }}><span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "var(--fs-gold)" }}></span>{n.tag}</span><span style={{ color: "var(--fs-muted)" }}>{n.src}</span></div>
<div style={{ display: "flex", gap: "20px", alignItems: "center" }}>
<div style={{ flex: "1", display: "flex", flexDirection: "column", gap: "10px" }}><h3 style={{ fontWeight: "600", fontSize: "clamp(19px,1.7vw,24px)", letterSpacing: "-.02em", lineHeight: "1.2", color: "var(--fs-navy)", textWrap: "pretty" }}>{n.title}</h3><span style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", font: "500 12px 'JetBrains Mono',monospace", letterSpacing: ".04em", color: "var(--fs-muted)" }}><span>{n.d} {n.mt} 2026</span><em style={{ width: "4px", height: "4px", borderRadius: "50%", background: "#F59E0B" }}></em><span>{n.st}</span></span></div>
</div>
</A>
</Fragment>))}
</div>
</div>
</div>
</section>

    </>
  );
}
