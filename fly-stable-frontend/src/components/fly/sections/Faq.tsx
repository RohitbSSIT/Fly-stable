/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import type { V } from "@/components/fly/types";

export function Faq({ v }: { v: V }) {
  return (
    <>
<section id="faq" data-screen-label="FAQ" style={{ position: "relative", background: "#FFFFFF", padding: "clamp(100px,12vw,180px) clamp(20px,4vw,64px)" }}>
<div style={{ position: "relative", maxWidth: "1280px", margin: "0 auto", display: "flex", flexWrap: "wrap", gap: "clamp(32px,6vw,100px)", alignItems: "flex-start" }}>
<div data-rv="0" style={{ flex: "1 1 300px", position: "sticky", top: "120px", display: "flex", flexDirection: "column", gap: "20px" }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "600 11px/1 'Manrope',sans-serif", letterSpacing: ".16em", textTransform: "uppercase", color: "var(--fs-muted)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>FAQ</span>
<h2 style={{ fontWeight: "700", fontSize: "clamp(40px,4.8vw,72px)", lineHeight: "1", letterSpacing: "-.04em", color: "var(--fs-navy)", textWrap: "balance" }}>Questions before <span style={{ display: "block", fontWeight: "300", letterSpacing: "-.035em", color: "var(--fs-slate)" }}>take<span style={{ color: "#F59E0B", fontWeight: "700" }}>-</span>off</span></h2>
<p style={{ fontSize: "17px", lineHeight: "1.6", color: "var(--fs-muted)" }}>Clear answers about access, payments, exams and rentals.</p>
</div>
<div style={{ flex: "2 1 520px", minWidth: "0", display: "flex", flexDirection: "column", gap: "10px" }}>
{v.faqs.map((f: any, fI: number) => (<Fragment key={fI}>
<div className={`sd03596e fs-faq-item ${f.cbg === "#F8FAFC" ? "is-closed" : ""}`} data-rv="0" style={{ position: "relative", overflow: "hidden", borderRadius: "22px", border: `1px solid ${f.cbd}`, background: f.cbg, boxShadow: f.csh, transition: "background .4s,border-color .4s,box-shadow .5s,transform .45s cubic-bezier(.16,1,.3,1)" }}><span aria-hidden="true" style={{ position: "absolute", left: "0", top: "18px", bottom: "18px", width: "3px", borderRadius: "3px", background: "linear-gradient(180deg,#F59E0B,#FCD34D)", transform: `scaleY(${f.acc})`, transition: "transform .5s cubic-bezier(.16,1,.3,1)" }}></span>
<h3 style={{ margin: "0", font: "inherit" }}><button className="sacfd3a0" type="button" id={f.qid} aria-expanded={f.exp} aria-controls={f.aid} onClick={f.toggle} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "24px", padding: "15px 20px 15px 22px", border: "0", borderRadius: "20px", background: "none", textAlign: "left", cursor: "pointer", color: "var(--fs-navy)", font: "700 clamp(16px,1.35vw,19px)/1.35 'Manrope',sans-serif", letterSpacing: "-.015em", transition: "color .3s" }}><span style={{ display: "flex", alignItems: "baseline", gap: "18px", minWidth: "0" }}><span style={{ flex: "none", fontSize: "12px", fontWeight: "800", letterSpacing: ".12em", color: f.nc, transition: "color .4s" }}>{f.n}</span><span>{f.q}</span></span><span aria-hidden="true" style={{ position: "relative", flex: "none", width: "34px", height: "34px", borderRadius: "50%", border: `1.5px solid ${f.bd}`, background: f.bg, transition: "background .35s,border-color .35s" }}><i style={{ position: "absolute", left: "50%", top: "50%", width: "14px", height: "2px", margin: "-1px 0 0 -7px", borderRadius: "2px", background: "var(--fs-navy)" }}></i><i style={{ position: "absolute", left: "50%", top: "50%", width: "14px", height: "2px", margin: "-1px 0 0 -7px", borderRadius: "2px", background: "var(--fs-navy)", transform: `rotate(${f.rot})`, transition: "transform .45s cubic-bezier(.16,1,.3,1)" }}></i></span>
</button></h3>
<div id={f.aid} role="region" aria-labelledby={f.qid} style={{ display: "grid", gridTemplateRows: f.rows, transition: "grid-template-rows .5s cubic-bezier(.16,1,.3,1)" }}>
<div style={{ overflow: "hidden", minHeight: "0" }}><p style={{ padding: "0 64px 18px 60px", fontSize: "15.5px", lineHeight: "1.65", color: "var(--fs-muted)", maxWidth: "720px", opacity: f.aop, transition: "opacity .4s ease" }}>{f.a}</p></div>
</div>
</div>
</Fragment>))}
</div>
</div>
</section>

    </>
  );
}
