/* eslint-disable @typescript-eslint/no-explicit-any */
// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import { Fragment } from "react";
import { A } from "@/components/fly/A";
import type { V } from "@/components/fly/types";

export function MobileMenu({ v }: { v: V }) {
  return (
    <>
{v.menuOpen ? (<>
<div style={{ position: "fixed", inset: "0", zIndex: "55", background: "var(--fs-white)", display: "flex", flexDirection: "column", justifyContent: "center", gap: "4px", padding: "100px 28px 40px" }}>
{v.menuLinks.map((m: any, mI: number) => (<Fragment key={mI}>
<A href={m.href} onClick={v.closeMenu} style={{ fontSize: "clamp(34px,9vw,56px)", fontWeight: "600", letterSpacing: "-.03em", lineHeight: "1.15", color: "var(--fs-ink)" }}>{m.label}</A>
</Fragment>))}
</div>
</>) : null}

    </>
  );
}
