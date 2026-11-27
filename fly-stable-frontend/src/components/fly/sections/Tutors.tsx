/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import { A } from "@/components/fly/A";
import type { V } from "@/components/fly/types";

export function Tutors({ v }: { v: V }) {
  return (
    <>
<section id="tutors" data-screen-label="Tutors" style={{ background: "var(--fs-ivory)", padding: "clamp(60px,7vw,100px) clamp(20px,4vw,64px) clamp(100px,12vw,180px)" }}>
<div style={{ maxWidth: "1280px", margin: "0 auto" }}>
<div data-rv="0" style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "760px", marginBottom: "clamp(32px,4vw,52px)" }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "500 12px/1.2 'Manrope',sans-serif", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-slate)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>Tutors</span>
<h2 style={{ fontWeight: "700", fontSize: "clamp(36px,4.6vw,72px)", lineHeight: "1", letterSpacing: "-.04em", color: "var(--fs-navy)", textWrap: "balance" }}>A subject specialist <span style={{ fontWeight: "400", color: "var(--fs-slate)" }}>for every paper</span></h2>
<p style={{ fontSize: "17px", lineHeight: "1.55", color: "var(--fs-muted)", maxWidth: "560px" }}>Each DGCA subject has its own tutor who teaches the syllabus chapter by chapter, explains the MCQs and works on the topics where you lose marks.</p>
</div>
<div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "stretch" }}>
<div data-rv="0" style={{ position: "relative", flex: "1.6 1 520px", minWidth: "0", display: "flex", perspective: "1600px", perspectiveOrigin: v.tutPo }}>
<article className="s4deca96" data-swap={v.tSwap} style={{ position: "relative", flex: "1", minWidth: "0", overflow: "hidden", borderRadius: "36px", background: "var(--fs-white)", border: "1px solid #E2E8F0", boxShadow: v.tutSh, padding: "clamp(26px,3.4vw,48px)", display: "flex", flexDirection: "column", gap: "22px", transform: v.tutCardTf, transformOrigin: v.tutOrig, transition: v.tutCardTr, willChange: "transform" }}>
<svg aria-hidden="true" viewBox="0 0 600 300" preserveAspectRatio="none" style={{ position: "absolute", right: "0", top: "0", width: "44%", height: "26%", opacity: ".8", pointerEvents: "none" }}><path d="M20 290 C180 250 300 120 590 20" fill="none" stroke="#B8C2CA" strokeWidth="1.2" strokeDasharray="4 7"></path><path d="M20 290 C180 250 300 120 590 20" fill="none" stroke="#F59E0B" strokeWidth="1.6" pathLength="1" strokeDasharray="1" style={{ strokeDashoffset: v.tDash, transition: v.tDashTr }}></path></svg>
<div style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".14em", textTransform: "uppercase", color: "#3A3A3A" }}><span>Featured tutor · <b style={{ color: "var(--fs-gold-ink)", fontWeight: "600" }}>{v.tutor.no}</b> / 06</span><span style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#111111" }}><i style={{ width: "7px", height: "7px", borderRadius: "50%", background: "var(--fs-gold)" }}></i>{v.tutor.name}</span></div>
<div style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px 28px" }}>
<b aria-hidden="true" style={{ fontWeight: "800", fontSize: "clamp(84px,10vw,156px)", lineHeight: ".86", letterSpacing: "-.06em", padding: "0 .04em 0 0", color: "#111111", opacity: v.tOp, transform: v.tTf, transition: "opacity .7s,transform 1s cubic-bezier(.16,1,.3,1)" }}>{v.tutor.code}</b>
<div style={{ display: "flex", flexDirection: "column", gap: "6px", paddingBottom: "10px", opacity: v.tOp, transform: v.tTf, transition: "opacity .6s .08s,transform .9s cubic-bezier(.16,1,.3,1) .08s" }}><h3 style={{ fontWeight: "600", fontSize: "clamp(26px,2.4vw,36px)", letterSpacing: "-.03em", lineHeight: "1.05", color: "#111111" }}>{v.tutor.tutor}</h3><span style={{ fontSize: "15px", color: "#4A4A4A" }}>{v.tutor.name} tutor</span></div>
</div>
<p style={{ position: "relative", fontWeight: "500", fontSize: "clamp(19px,1.6vw,23px)", lineHeight: "1.45", letterSpacing: "-.01em", paddingLeft: "18px", borderLeft: "3px solid #F59E0B", color: "#111111", maxWidth: "620px", textWrap: "pretty", opacity: v.tOp, transform: v.tTf, transition: "opacity .6s .16s,transform .9s cubic-bezier(.16,1,.3,1) .16s" }}>“{v.tutor.how}”</p>
<div style={{ display: "flex", flexDirection: "column", gap: "10px", opacity: v.tOp, transition: "opacity .6s .26s" }}>
<span style={{ font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".14em", textTransform: "uppercase", color: "#4A4A4A" }}>Syllabus focus</span>
<ul style={{ listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))", columnGap: "28px" }}>
{v.tutor.topics.map((tp: any, tpI: number) => (<Fragment key={tpI}><li style={{ display: "flex", justifyContent: "space-between", gap: "12px", padding: "12px 0", borderTop: "1px solid #E2E8F0", fontSize: "15px", fontWeight: "500", color: "#111111" }}>{tp.t}<span style={{ font: "500 11.5px/1.4 'Manrope',sans-serif", color: "#3A3A3A" }}>{tp.c}</span></li></Fragment>))}
</ul>
</div>
<div style={{ marginTop: "auto", display: "flex", flexWrap: "wrap", gap: "10px 18px", alignItems: "center", opacity: v.tOp, transition: "opacity .6s .36s" }}>
<div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>{v.tutor.tags.map((x: any, xI: number) => (<Fragment key={xI}><span style={{ padding: "8px 14px", borderRadius: "999px", background: "var(--fs-ivory)", border: "1px solid #E2E8F0", fontSize: "13px", fontWeight: "600", color: "#111111" }}>{x}</span></Fragment>))}</div>
<A className="s9673791" href="login.html?tab=signup" style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: "10px", height: "52px", padding: "0 24px", borderRadius: "999px", background: "var(--fs-navy)", color: "var(--fs-ivory)", fontWeight: "600", transition: "background .3s,color .3s" }}>Start {v.tutor.name} →</A>
</div>
</article>
</div>
<div data-rv=".1" style={{ flex: "1 1 320px", minWidth: "0", display: "flex", flexDirection: "column", gap: "8px" }}>
<span style={{ padding: "4px 4px 8px", font: "500 11px/1 'Manrope',sans-serif", letterSpacing: ".14em", textTransform: "uppercase", color: "#4A4A4A" }}>Subject tutors</span>
{v.tutorOthers.map((o: any, oI: number) => (<Fragment key={oI}>
<button className="sa7abb34" type="button" data-rv="0" onClick={o.pick} onPointerEnter={o.hov} onPointerLeave={o.out} onFocus={o.pick} aria-pressed={o.cur} aria-label={`Show the ${o.name} tutor`} style={{ position: "relative", willChange: "transform", flex: "1", display: "grid", gridTemplateColumns: "56px minmax(0,1fr) 40px", alignItems: "center", gap: "14px", minHeight: "64px", padding: "12px 16px 12px 20px", borderRadius: "22px", border: `1px solid ${o.bd}`, background: o.bg, boxShadow: o.sh, color: "#111111", textAlign: "left", cursor: "pointer", fontFamily: "'Manrope',sans-serif", transition: "border-color .35s,transform .65s cubic-bezier(.16,1,.3,1),box-shadow .65s cubic-bezier(.16,1,.3,1),background .5s" }}>
<span style={{ display: "grid", placeItems: "center", height: "42px", borderRadius: "14px", background: "#F1F5F9", fontSize: "12px", fontWeight: "800", letterSpacing: ".06em", color: "#111111" }}>{o.code}</span>
<span style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "0" }}><b style={{ fontWeight: "600", fontSize: "16px", color: "#111111" }}>{o.name}</b><small style={{ fontSize: "13px", color: "#4A4A4A" }}>{o.tutor}</small></span>
<span aria-hidden="true" style={{ width: "40px", height: "40px", borderRadius: "50%", border: `1px solid ${o.ar}`, display: "grid", placeItems: "center", color: "#111111", transition: "border-color .35s" }}>→</span>
</button>
</Fragment>))}
</div>
</div>
</div>
</section>

    </>
  );
}
