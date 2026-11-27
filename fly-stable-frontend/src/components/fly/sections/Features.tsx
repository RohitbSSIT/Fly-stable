/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import type { V } from "@/components/fly/types";

export function Features({ v }: { v: V }) {
  return (
    <>
<section id="features" data-feat-sec="" data-screen-label="Features" style={{ position: "relative", background: "linear-gradient(180deg,rgba(248,250,252,.42) 0%,rgba(238,243,247,.5) 55%,rgba(230,237,243,.58) 100%)", color: "var(--fs-ink)" }}>
<div data-feat-pin="" style={{ position: "sticky", top: "0", minHeight: "100vh", display: "flex", flexDirection: "column", justifyContent: "center", padding: "clamp(90px,12vh,120px) clamp(20px,4vw,64px) clamp(28px,5vh,52px)", boxSizing: "border-box", overflow: "hidden" }}>
<div aria-hidden="true" style={{ position: "absolute", left: "-8%", top: "8%", width: "44%", height: "36%", borderRadius: "60px", pointerEvents: "none", background: "linear-gradient(150deg,rgba(255,255,255,.5),rgba(226,234,241,.14))", border: "1px solid rgba(255,255,255,.6)" }}></div>
<div aria-hidden="true" style={{ position: "absolute", right: "-10%", bottom: "6%", width: "42%", height: "34%", borderRadius: "60px", pointerEvents: "none", background: "linear-gradient(150deg,rgba(255,255,255,.45),rgba(226,234,241,.12))", border: "1px solid rgba(255,255,255,.55)" }}></div>
<div data-feat-body="" style={{ position: "relative", maxWidth: "1180px", width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "clamp(22px,3.6vh,40px)" }}>
<div data-rv="0" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "20px" }}>
<div style={{ display: "flex", flexDirection: "column", gap: "16px", maxWidth: "760px" }}><span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "500 12px/1.2 'JetBrains Mono',monospace", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-muted)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>Features</span>
<h2 style={{ fontWeight: "500", fontSize: "clamp(36px,4.4vw,70px)", lineHeight: ".98", letterSpacing: "-.04em", color: "var(--fs-navy)", textWrap: "balance" }}>A study loop that <span style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontWeight: "400", color: "var(--fs-slate)" }}>closes the gaps</span></h2>
</div>
<span style={{ font: "500 12px/1 'JetBrains Mono',monospace", letterSpacing: ".14em", textTransform: "uppercase", color: "var(--fs-muted)" }}><b style={{ color: "var(--fs-gold-ink)", fontWeight: "600" }}>{v.featNo}</b> · {v.featTitle}</span>
</div>
<div style={{ display: "flex", flexDirection: v.featDir, flexWrap: "wrap", alignItems: "center", gap: "clamp(22px,4vw,56px)", padding: "clamp(14px,1.6vw,20px)", borderRadius: "32px", background: "linear-gradient(160deg,rgba(255,255,255,.55),rgba(226,234,241,.28))", border: "1px solid rgba(255,255,255,.75)", boxShadow: "inset 0 1px 0 #fff,0 40px 80px -60px rgba(20,43,59,.45)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}>
<div style={{ flex: "1 1 300px", minWidth: "0", display: "flex", flexDirection: "column", gap: "14px", padding: "4px 8px", opacity: v.fOp, transform: v.fTf, transition: v.fTr }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "10px", font: "600 12px/1 'JetBrains Mono',monospace", letterSpacing: ".14em", color: "var(--fs-gold-ink)" }}><span style={{ width: "26px", height: "1.5px", background: "var(--fs-gold)" }}></span>{v.featNo}</span>
<h3 style={{ fontWeight: "700", fontSize: "clamp(28px,3vw,44px)", letterSpacing: "-.04em", lineHeight: "1.04", color: "var(--fs-navy)", textWrap: "balance" }}>{v.featTitle}</h3>
<p style={{ fontSize: "clamp(15px,1.25vw,17px)", lineHeight: "1.6", color: "var(--fs-muted)", maxWidth: "440px", textWrap: "pretty" }}>{v.featDesc}</p>
<div role="tablist" aria-label="Features" style={{ display: "flex", gap: "6px", marginTop: "6px", maxWidth: "440px" }}>
{v.featRail.map((r: any, rI: number) => (<Fragment key={rI}><button type="button" role="tab" aria-selected={r.sel} aria-label={r.t} onClick={r.go} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "7px", padding: "8px 0 4px", border: "0", background: "none", cursor: "pointer", textAlign: "left", font: "600 10.5px/1 'JetBrains Mono',monospace", letterSpacing: ".06em", color: r.fg }}><i style={{ display: "block", width: "100%", height: "3px", borderRadius: "3px", background: r.c, transition: "background .5s" }}></i>{r.n}</button></Fragment>))}
</div>
</div>
<div style={{ flex: "0 1 clamp(300px,50%,520px)", minWidth: "0" }}>
<div style={{ position: "relative", borderRadius: "26px", padding: "8px", background: "linear-gradient(160deg,rgba(255,255,255,.75),rgba(226,234,241,.45))", border: "1px solid rgba(255,255,255,.9)", boxShadow: "inset 0 1px 0 #fff,0 30px 60px -40px rgba(20,43,59,.5)" }}>
<fs-featbox kind={v.featIdx} aria-label={`${v.featTitle} demonstration`} style={{ display: "block", width: "100%", aspectRatio: "16/11", maxHeight: "min(46vh,380px)", borderRadius: "20px", overflow: "hidden", background: "radial-gradient(120% 90% at 20% 0%,rgba(255,255,255,.9),rgba(238,243,247,.7) 60%,rgba(226,234,241,.75))" }}></fs-featbox>
</div>
</div>
</div>
<div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
<div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
<b style={{ font: "500 11px/1 'JetBrains Mono',monospace", letterSpacing: ".14em", textTransform: "uppercase", color: "var(--fs-gold-ink)", marginRight: "6px" }}>Future scope</b>
{v.fsc.map((o: any, oI: number) => (<Fragment key={oI}><button className="sae69e0e se02660d" type="button" aria-expanded={o.exp} aria-controls="fs-panel" onClick={o.tog} style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "40px", padding: "0 16px", borderRadius: "999px", whiteSpace: "nowrap", border: `1px solid ${o.bd}`, background: o.bg, color: o.fg, font: "600 13.5px 'Manrope',sans-serif", cursor: "pointer", transition: "background .3s,border-color .3s,color .3s,transform .25s" }}><i style={{ width: "6px", height: "6px", borderRadius: "50%", background: o.dot }}></i>{o.l}</button></Fragment>))}
</div>
{v.fsHas ? (<>
<div id="fs-panel" role="region" aria-label={v.fsCur.l} style={{ display: "flex", flexWrap: "wrap", gap: "16px 28px", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderRadius: "22px", background: "#FFFFFF", border: "1px solid rgba(20,43,59,.12)", boxShadow: "0 20px 40px -30px rgba(20,43,59,.35)", animation: "fsIn .5s cubic-bezier(.16,1,.3,1)" }}>
<div style={{ flex: "1 1 380px", minWidth: "0", display: "flex", flexDirection: "column", gap: "8px" }}>
<span style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: "8px", padding: "6px 11px", borderRadius: "999px", background: v.fsCur.sb, color: v.fsCur.sf, fontSize: "11px", fontWeight: "700", letterSpacing: ".12em", textTransform: "uppercase" }}><i style={{ width: "6px", height: "6px", borderRadius: "50%", background: "currentColor" }}></i>{v.fsCur.st}</span>
<b style={{ fontSize: "19px", fontWeight: "700", letterSpacing: "-.015em", color: "var(--fs-navy)" }}>{v.fsCur.l}</b>
<p style={{ fontSize: "15px", lineHeight: "1.6", color: "var(--fs-muted)", maxWidth: "640px" }}>{v.fsCur.d}</p>
</div>
<div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
{v.fsCur.hasAct ? (<><button className="s7eb0571" type="button" onClick={v.fsCur.act} style={{ minHeight: "44px", padding: "0 20px", borderRadius: "999px", border: "0", background: "#F59E0B", color: "#142B3B", font: "700 14px 'Manrope',sans-serif", cursor: "pointer" }}>{v.fsCur.al}</button></>) : null}
<button className="s8cae696" type="button" onClick={v.fsClose} aria-label="Close preview" style={{ minHeight: "44px", padding: "0 18px", borderRadius: "999px", border: "1px solid rgba(20,43,59,.2)", background: "transparent", color: "var(--fs-ink)", font: "600 14px 'Manrope',sans-serif", cursor: "pointer" }}>Close</button>
</div>
</div>
</>) : null}
</div>
</div>
</div>
</section>

    </>
  );
}
