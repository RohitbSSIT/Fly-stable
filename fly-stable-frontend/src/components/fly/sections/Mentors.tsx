/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import { A } from "@/components/fly/A";
import type { V } from "@/components/fly/types";

export function Mentors({ v }: { v: V }) {
  return (
    <>
<section id="mentors" data-screen-label="Mentors" style={{ background: "radial-gradient(60% 55% at 12% 28%,rgba(141,175,196,.16),rgba(141,175,196,0) 70%),radial-gradient(50% 45% at 90% 72%,rgba(245,158,11,.07),rgba(245,158,11,0) 70%),var(--fs-white)", padding: "clamp(100px,12vw,180px) clamp(20px,4vw,64px) clamp(60px,7vw,100px)" }}>
<div style={{ maxWidth: "1280px", margin: "0 auto" }}>
<div data-rv="0" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "24px", marginBottom: "clamp(40px,5vw,64px)" }}>
<div style={{ maxWidth: "760px", display: "flex", flexDirection: "column", gap: "20px" }}>
<span style={{ display: "inline-flex", alignItems: "center", gap: "12px", font: "500 12px/1.2 'Manrope',sans-serif", letterSpacing: ".18em", textTransform: "uppercase", color: "var(--fs-muted)" }}><span style={{ width: "22px", height: "2px", background: "var(--fs-gold)" }}></span>Mentors</span>
<h2 style={{ fontWeight: "700", fontSize: "clamp(40px,5.2vw,82px)", lineHeight: ".98", letterSpacing: "-.04em", textWrap: "balance" }}>Guidance from the people <span style={{ fontWeight: "400", color: "var(--fs-slate)" }}>already in the seat</span></h2>
<p style={{ fontSize: "17px", lineHeight: "1.55", color: "var(--fs-muted)", maxWidth: "560px" }}>Airline pilots, instructors and controllers who help DGCA aspirants plan the route, choose the right school and prepare for what comes after the exams.</p>
</div>
<A className="sa8eed21" href="login.html?tab=signup" style={{ display: "inline-flex", alignItems: "center", gap: "10px", height: "54px", padding: "0 26px", borderRadius: "999px", background: "var(--fs-ink)", color: "var(--fs-ivory)", fontWeight: "600" }}>Book a mentor session →</A>
</div>
<div style={{ display: "flex", flexDirection: v.crewDir, gap: "14px", height: v.crewH }}>
{v.crew.map((m: any, mI: number) => (<Fragment key={mI}>
<article className="fs-mc" data-rv={m.dl} tabIndex={0} data-expanded={m.exp} onClick={m.open} onMouseEnter={m.open} onFocus={m.open} onMouseMove={v.crewMove} onMouseLeave={v.crewLeave} style={{ position: "relative", flex: m.flex, minWidth: "0", minHeight: m.minH, borderRadius: "30px", cursor: "pointer", transition: "flex .8s cubic-bezier(.16,1,.3,1)" }}>
<div className="fs-mc-in" style={{ position: m.ctPos }}>
<span aria-hidden="true" style={{ position: "absolute", left: "30px", right: "30px", top: "0", height: "2px", borderRadius: "0 0 2px 2px", zIndex: "3", background: "linear-gradient(90deg,rgba(245,158,11,0),#F59E0B 30%,#F59E0B 70%,rgba(245,158,11,0))", transformOrigin: "center", transform: `scaleX(${m.bar})`, transition: "transform .9s cubic-bezier(.16,1,.3,1)" }}></span>
<div data-crew-ph="" style={{ position: m.phPos, left: "0", right: "0", top: "0", height: m.phH, overflow: "hidden", borderRadius: m.phR, transition: "height .8s cubic-bezier(.16,1,.3,1),border-radius .6s" }}>
<div aria-hidden="true" style={{ position: "absolute", inset: "0", display: "grid", placeItems: "center", background: "radial-gradient(110% 85% at 50% 30%,#F7FAFC 0%,#E6EEF4 60%,#D9E4ED 100%)" }}>
<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: "0", width: "100%", height: "100%" }}><g fill="none" strokeLinecap="round"><path d="M-20 300 C 100 250, 170 290, 250 215 S 370 100, 430 80" stroke="rgba(20,43,59,.12)" strokeWidth="1.2" strokeDasharray="2 8"></path><path d="M-20 340 C 120 300, 200 330, 290 260 S 390 160, 430 150" stroke="rgba(245,158,11,.3)" strokeWidth="1.2" strokeDasharray="2 10"></path></g></svg>
<div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", transform: "scale(var(--ps,1))", transition: "transform .7s cubic-bezier(.16,1,.3,1)" }}>
<div style={{ position: "relative", width: "clamp(108px,9.5vw,140px)", aspectRatio: "1" }}>
<svg viewBox="0 0 160 160" style={{ position: "absolute", inset: "0", width: "100%", height: "100%", overflow: "visible" }}>
<circle cx="80" cy="80" r="78" fill="rgba(255,255,255,.55)" stroke="rgba(20,43,59,.14)"></circle>
<g style={{ transformOrigin: "80px 80px", transform: "rotate(calc(var(--hv,0) * 30deg))", transition: "transform 1.1s cubic-bezier(.16,1,.3,1)" }}><path d="M154.0 80.0L145.0 80.0M153.7 86.4L149.7 86.1M152.9 92.8L148.9 92.2M151.5 99.2L147.6 98.1M149.5 105.3L145.8 103.9M147.1 111.3L143.4 109.6M144.1 117.0L136.3 112.5M140.6 122.4L137.3 120.2M136.7 127.6L133.6 125.0M132.3 132.3L129.5 129.5M127.6 136.7L125.0 133.6M122.4 140.6L120.2 137.3M117.0 144.1L112.5 136.3M111.3 147.1L109.6 143.4M105.3 149.5L103.9 145.8M99.2 151.5L98.1 147.6M92.8 152.9L92.2 148.9M86.4 153.7L86.1 149.7M80.0 154.0L80.0 145.0M73.6 153.7L73.9 149.7M67.2 152.9L67.8 148.9M60.8 151.5L61.9 147.6M54.7 149.5L56.1 145.8M48.7 147.1L50.4 143.4M43.0 144.1L47.5 136.3M37.6 140.6L39.8 137.3M32.4 136.7L35.0 133.6M27.7 132.3L30.5 129.5M23.3 127.6L26.4 125.0M19.4 122.4L22.7 120.2M15.9 117.0L23.7 112.5M12.9 111.3L16.6 109.6M10.5 105.3L14.2 103.9M8.5 99.2L12.4 98.1M7.1 92.8L11.1 92.2M6.3 86.4L10.3 86.1M6.0 80.0L15.0 80.0M6.3 73.6L10.3 73.9M7.1 67.2L11.1 67.8M8.5 60.8L12.4 61.9M10.5 54.7L14.2 56.1M12.9 48.7L16.6 50.4M15.9 43.0L23.7 47.5M19.4 37.6L22.7 39.8M23.3 32.4L26.4 35.0M27.7 27.7L30.5 30.5M32.4 23.3L35.0 26.4M37.6 19.4L39.8 22.7M43.0 15.9L47.5 23.7M48.7 12.9L50.4 16.6M54.7 10.5L56.1 14.2M60.8 8.5L61.9 12.4M67.2 7.1L67.8 11.1M73.6 6.3L73.9 10.3M80.0 6.0L80.0 15.0M86.4 6.3L86.1 10.3M92.8 7.1L92.2 11.1M99.2 8.5L98.1 12.4M105.3 10.5L103.9 14.2M111.3 12.9L109.6 16.6M117.0 15.9L112.5 23.7M122.4 19.4L120.2 22.7M127.6 23.3L125.0 26.4M132.3 27.7L129.5 30.5M136.7 32.4L133.6 35.0M140.6 37.6L137.3 39.8M144.1 43.0L136.3 47.5M147.1 48.7L143.4 50.4M149.5 54.7L145.8 56.1M151.5 60.8L147.6 61.9M152.9 67.2L148.9 67.8M153.7 73.6L149.7 73.9" stroke="rgba(20,43,59,.32)" strokeWidth="1.2" strokeLinecap="round"></path><path d="M80 6 L84 13 L76 13Z" fill="#F59E0B"></path></g>
<circle cx="80" cy="80" r="56" fill="#142B3B"></circle>
<circle cx="80" cy="80" r="56" fill="none" stroke="#F59E0B" strokeWidth="1.5" strokeOpacity=".85"></circle>
<circle cx="80" cy="80" r="48" fill="none" stroke="rgba(169,201,225,.22)"></circle>
<path d="M76 66 C66 63 52 59 34 60 C47 64 61 67 76 69Z M76 71 C65 70 54 68 41 69 C53 73 65 74 76 74Z" fill="#F59E0B"></path><path d="M76 66 C66 63 52 59 34 60 C47 64 61 67 76 69Z M76 71 C65 70 54 68 41 69 C53 73 65 74 76 74Z" fill="#F59E0B" transform="translate(160 0) scale(-1 1)"></path>
<circle cx="80" cy="69" r="6" fill="#142B3B" stroke="#F59E0B" strokeWidth="1.6"></circle>
</svg>
{m.hasBars ? (<><div style={{ position: "absolute", left: "50%", top: "60%", transform: "translateX(-50%)", display: "flex", flexDirection: "column", gap: "3px", width: "30%" }}>{m.bars.map((b: any, bI: number) => (<Fragment key={bI}><i style={{ display: "block", height: "3px", borderRadius: "2px", background: "#F59E0B" }}></i></Fragment>))}</div></>) : null}
{m.noBars ? (<><svg viewBox="0 0 40 24" style={{ position: "absolute", left: "50%", top: "58%", width: "30%", transform: "translateX(-50%)" }}><g fill="none" stroke="#A9C9E1" strokeWidth="1.6" strokeLinecap="round"><path d="M12 18 A10 10 0 0 1 28 18"></path><path d="M6 20 A16 16 0 0 1 34 20" strokeOpacity=".6"></path></g><circle cx="20" cy="20" r="2.4" fill="#F59E0B"></circle></svg></>) : null}
</div>
<span style={{ display: "inline-flex", alignItems: "center", padding: "6px 12px", borderRadius: "999px", background: "rgba(255,255,255,.85)", border: "1px solid rgba(20,43,59,.12)", font: "700 10.5px/1 'JetBrains Mono',monospace", letterSpacing: ".14em", color: "var(--fs-navy)" }}>{m.mono}</span>
</div>
</div>
<div aria-hidden="true" style={{ position: "absolute", inset: "0", pointerEvents: "none", background: `linear-gradient(180deg,rgba(20,43,59,0) 45%,rgba(20,43,59,${m.shade}) 100%)`, transition: "background .6s" }}></div>
</div>
<span className="fs-mc-no" style={{ position: "absolute", left: "20px", top: "20px", zIndex: "2", display: "inline-flex", alignItems: "center", gap: "8px", padding: "7px 12px", borderRadius: "999px", background: "rgba(255,255,255,.7)", border: "1px solid rgba(20,43,59,.09)", font: "600 11.5px/1 'Manrope',sans-serif", color: "var(--fs-navy)", pointerEvents: "none" }}><i style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--fs-gold)" }}></i>{m.n}</span>
{m.closed ? (<>
<span className="fs-mc-v" style={{ position: "absolute", left: "22px", bottom: "24px", zIndex: "2", writingMode: "vertical-rl", transform: "rotate(180deg)", color: "#F8FAFC", fontWeight: "700", fontSize: "18px", letterSpacing: "-.01em", whiteSpace: "nowrap", pointerEvents: "none", textShadow: "0 1px 12px rgba(13,32,48,.45)" }}>{m.name} <small style={{ font: "600 10.5px/1 'Manrope',sans-serif", letterSpacing: ".14em", color: "#E2E8F0", marginTop: "10px" }}>{m.role}</small></span>
</>) : null}
{m.on ? (<>
<div className="fs-mc-body" style={{ position: m.ctPos, left: "0", right: "0", bottom: "0", zIndex: "2", padding: "clamp(22px,2.4vw,32px)", display: "flex", flexDirection: "column", gap: "11px", color: "var(--fs-ink)", pointerEvents: "none", boxSizing: "border-box" }}>
<span style={{ font: "700 11px/1.3 'Manrope',sans-serif", letterSpacing: ".16em", color: "var(--fs-gold-ink)" }}>{m.k}</span>
<h3 style={{ fontWeight: "700", fontSize: "clamp(26px,2.4vw,36px)", letterSpacing: "-.03em", lineHeight: "1.02", color: "var(--fs-navy)" }}>{m.name}</h3>
<i aria-hidden="true" style={{ display: "block", width: "40px", height: "2px", borderRadius: "2px", background: "linear-gradient(90deg,#F59E0B,rgba(245,158,11,.15))" }}></i>
<p style={{ fontSize: "15px", lineHeight: "1.55", color: "var(--fs-muted)", maxWidth: "480px" }}>{m.bg}</p>
<div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{m.ex.map((x: any, xI: number) => (<Fragment key={xI}><span className="fs-mc-chip" style={{ padding: "6px 12px", borderRadius: "999px", background: "rgba(255,255,255,.72)", border: "1px solid rgba(20,43,59,.1)", fontSize: "12.5px", fontWeight: "600", color: "var(--fs-navy)" }}>{x}</span></Fragment>))}</div>
<p style={{ fontSize: "clamp(16px,1.35vw,19px)", lineHeight: "1.4", color: "var(--fs-navy)", maxWidth: "480px", paddingLeft: "14px", borderLeft: "2px solid var(--fs-gold)" }}>“{m.q}”</p>
<div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", pointerEvents: "auto" }}><A className="s9673791" href="login.html?tab=signup" style={{ display: "inline-flex", alignItems: "center", height: "46px", padding: "0 22px", borderRadius: "999px", background: "var(--fs-navy)", color: "#F8FAFC", fontWeight: "700", fontSize: "14.5px", transition: "background .3s,color .3s" }}>Book a session →</A><span style={{ font: "600 11.5px/1 'Manrope',sans-serif", color: "var(--fs-muted)" }}>1:1 · video call</span></div>
</div>
</>) : null}
</div>
</article>
</Fragment>))}
</div>
</div>
</section>

    </>
  );
}
