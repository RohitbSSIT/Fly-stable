/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import { A } from "@/components/fly/A";
import type { V } from "@/components/fly/types";

export function Subjects({ v }: { v: V }) {
  return (
    <>
<section id="subjects" data-subj="" data-screen-label="Subjects" style={{ position: "relative", background: "linear-gradient(180deg,var(--fs-ivory) 0%,#E7E9EA 100%)" }}>
<div data-subj-pin="" style={{ position: "sticky", top: "0", minHeight: "100vh", display: "flex", flexDirection: "column", justifyContent: "center", gap: "clamp(28px,4vh,48px)", padding: "clamp(96px,12vh,130px) 0 clamp(40px,6vh,64px)", overflow: "hidden", boxSizing: "border-box" }}>
<div style={{ maxWidth: "1280px", width: "100%", margin: "0 auto", padding: "0 clamp(20px,4vw,64px)", boxSizing: "border-box", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "24px" }}>
<div data-rv="0" style={{ maxWidth: "720px", display: "flex", flexDirection: "column", gap: "18px" }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "500 12px/1.2 'JetBrains Mono',monospace", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-muted)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>Subjects</span>
<h2 style={{ fontWeight: "500", fontSize: "clamp(40px,5.2vw,82px)", lineHeight: ".98", letterSpacing: "-.04em", textWrap: "balance" }}>Everything on your <span style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontWeight: "400" }}>DGCA route</span></h2>
<p style={{ fontSize: "17px", lineHeight: "1.55", color: "var(--fs-muted)", maxWidth: "520px" }}>Move from syllabus to book to chapter without losing context. Start with a free chapter in every core subject.</p>
</div>
<div data-rv=".1" style={{ display: "flex", flexDirection: "column", gap: "14px", alignItems: "flex-end", minWidth: "220px" }}>
<div style={{ display: "flex", alignItems: "center", gap: "14px", font: "500 12px/1 'JetBrains Mono',monospace", letterSpacing: ".1em", color: "var(--fs-ink)" }}><span data-subj-num="" style={{ whiteSpace: "nowrap" }}>01 / 07</span><span style={{ position: "relative", width: "140px", height: "2px", background: "rgba(29,41,53,.14)", overflow: "hidden" }}><span data-subj-bar="" style={{ position: "absolute", inset: "0", background: "var(--fs-gold)", transformOrigin: "left", transform: "scaleX(.08)" }}></span></span></div>
<div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end", font: "500 11px/1 'JetBrains Mono',monospace", letterSpacing: ".08em", textTransform: "uppercase", color: "var(--fs-muted)" }}>
<span style={{ padding: "8px 12px", borderRadius: "999px", border: "1px solid rgba(29,41,53,.14)", whiteSpace: "nowrap" }}>01 Syllabus</span><span style={{ padding: "8px 12px", borderRadius: "999px", border: "1px solid rgba(29,41,53,.14)", whiteSpace: "nowrap" }}>02 Books</span><span style={{ padding: "8px 12px", borderRadius: "999px", border: "1px solid rgba(29,41,53,.14)", whiteSpace: "nowrap" }}>03 Chapters</span><span style={{ padding: "8px 12px", borderRadius: "999px", border: "1px solid rgba(29,41,53,.14)", whiteSpace: "nowrap" }}>04 Exam formats</span>
</div>
</div>
</div>
<div data-subj-track="" style={{ display: "flex", gap: "18px", padding: "8px clamp(20px,4vw,64px) 20px", willChange: "transform", overflowX: "auto", scrollbarWidth: "none", boxSizing: "border-box" }}>
{v.subjects.map((s: any, sI: number) => (<Fragment key={sI}>
<A className="sff0d3ab" href="login.html?tab=signup" style={{ position: "relative", flex: "none", width: "clamp(270px,26vw,360px)", height: "clamp(380px,52vh,480px)", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "26px", borderRadius: "30px", background: "linear-gradient(160deg,var(--fs-white) 0%,#F1F2F2 45%,#DADEE1 100%)", border: "1px solid rgba(255,255,255,.9)", boxShadow: "inset 0 1px 0 #fff,0 30px 60px -40px rgba(29,41,53,.55)", color: "var(--fs-ink)", overflow: "hidden", boxSizing: "border-box", transition: "transform .7s cubic-bezier(.16,1,.3,1),box-shadow .7s" }}>
<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", font: "500 12px/1 'JetBrains Mono',monospace", color: "var(--fs-muted)" }}><span>{s.no}</span><span style={{ padding: "7px 11px", borderRadius: "999px", background: s.chipBg, color: "var(--fs-ink)", letterSpacing: ".06em", textTransform: "uppercase", fontSize: "10.5px", whiteSpace: "nowrap" }}>{s.chip}</span></div>
<div style={{ position: "relative", display: "flex", flexDirection: "column", gap: "12px" }}>
<h3 style={{ fontWeight: "600", fontSize: "clamp(26px,2.2vw,32px)", lineHeight: "1.04", letterSpacing: "-.03em" }}>{s.name}</h3>
<p style={{ fontSize: "14.5px", lineHeight: "1.5", color: "var(--fs-muted)" }}>{s.d}</p>
<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "16px", marginTop: "6px", borderTop: "1px solid rgba(29,41,53,.1)", fontSize: "14px", fontWeight: "600" }}><span style={{ fontFamily: "'JetBrains Mono',monospace", fontWeight: "500", fontSize: "12px", letterSpacing: ".06em", textTransform: "uppercase", color: "var(--fs-muted)" }}>{s.ch}</span><span>Explore syllabus →</span></div>
</div>
</A>
</Fragment>))}
<A className="s8372e88" href="login.html?tab=signup" style={{ position: "relative", flex: "none", width: "clamp(290px,30vw,420px)", height: "clamp(380px,52vh,480px)", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "28px", borderRadius: "30px", background: "linear-gradient(170deg,#7FAED3 0%,#A9C9E1 55%,#DCE8F0 100%)", color: "var(--fs-ink)", overflow: "hidden", boxSizing: "border-box", transition: "transform .7s cubic-bezier(.16,1,.3,1)" }}>
<div style={{ display: "flex", justifyContent: "space-between", font: "500 12px/1 'JetBrains Mono',monospace", color: "var(--fs-ink)" }}><span>07</span><span style={{ padding: "7px 11px", borderRadius: "999px", background: "var(--fs-gold)", fontSize: "10.5px", letterSpacing: ".06em" }}>FREE</span></div>
<div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
<span style={{ fontSize: "clamp(28px,2.6vw,38px)", lineHeight: "1.05", letterSpacing: "-.03em", fontWeight: "500" }}>Read <span style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic" }}>“The atmosphere &amp; ISA”</span> before you create an account</span>
<p style={{ fontSize: "14px", color: "var(--fs-ink)" }}>Aviation Meteorology · 4 lessons · browser TTS enabled · 12-minute read</p>
<span style={{ display: "inline-flex", alignSelf: "flex-start", alignItems: "center", gap: "10px", height: "46px", padding: "0 20px", borderRadius: "999px", background: "var(--fs-ink)", color: "var(--fs-ivory)", fontWeight: "600", fontSize: "14.5px" }}>Open free chapter →</span>
</div>
</A>
</div>
</div>
</section>

    </>
  );
}
