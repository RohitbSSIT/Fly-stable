/**
 * Fly Stable — scroll-driven ambient backgrounds (port of fs-ambient-v6.js).
 * Injects one decorative layer per section; items carry
 * data-fx="y:px;x:px;r:a,b;s:a,b;o:a,b;oo:a,b;d:a,b;m:max", evaluated on the
 * section's progress p (0 = entering the viewport → 1 = leaving it).
 * One rAF loop; only visible sections update. Returns a cleanup function.
 */

type Fx = Partial<Record<"x" | "y" | "m", number>> & Partial<Record<"r" | "s" | "o" | "oo" | "d", number[]>>;
type Item = { el: HTMLElement | SVGElement; f: Fx };
type Host = { sec: Element; items: Item[]; vis: boolean; p?: number; layer: Element };

const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const ss = (a: number, b: number, x: number) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function buildLayers(MOB: boolean) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (inner: string, st = "") =>
    `<div data-amb="" aria-hidden="true" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:-1;${st}">${inner}</div>`;
  // The final design turns the soft blob layers off.
  const blob = (...args: unknown[]) => (void args, "");
  const dust = (n: number, cols: string[], top = 0, h = 100, sz = [2, 5], sp = [60, 260]) => {
    let s = "";
    n = MOB ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const d = sz[0] + rnd() * (sz[1] - sz[0]),
        c = cols[i % cols.length];
      s += `<i data-fx="y:${-(sp[0] + rnd() * (sp[1] - sp[0])).toFixed(0)};x:${((rnd() - 0.5) * 40).toFixed(0)};o:.05,.25;oo:.85,1;m:${(0.45 + rnd() * 0.5).toFixed(2)}" style="position:absolute;left:${(rnd() * 100).toFixed(1)}%;top:${(top + rnd() * h).toFixed(1)}%;width:${d.toFixed(1)}px;height:${d.toFixed(1)}px;border-radius:50%;background:${c};box-shadow:0 0 ${(d * 3).toFixed(0)}px ${c};will-change:transform,opacity"></i>`;
    }
    return s;
  };
  const svg = (vb: string, inner: string, st = "", par = "xMidYMid slice") =>
    `<svg viewBox="${vb}" preserveAspectRatio="${par}" style="position:absolute;inset:0;width:100%;height:100%;${st}">${inner}</svg>`;

  const B: Record<string, () => string> = {
    about: () =>
      layer(
        blob("-10%", "-22%", "60%", "46%", "rgba(141,175,196,.42)", 30, "y:-260;x:-60;oo:.45,.8") +
          blob("35%", "-26%", "70%", "50%", "rgba(255,255,255,.95)", 24, "y:-200;x:80;oo:.5,.85") +
          blob("70%", "-14%", "45%", "36%", "rgba(184,194,202,.4)", 26, "y:-320;oo:.45,.8") +
          [0, 1, 2]
            .map(
              (i) =>
                `<div data-fx="r:${-6 + i},${4 + i};o:.1,.4;oo:.8,1;m:${[0.55, 0.4, 0.3][i]}" style="position:absolute;right:${8 + i * 9}%;top:-30%;width:${90 - i * 20}px;height:170%;transform-origin:50% 0;background:linear-gradient(180deg,rgba(255,236,200,.9),rgba(255,236,200,0) 75%);filter:blur(14px);will-change:transform,opacity"></div>`,
            )
            .join("") +
          dust(14, ["#F59E0B", "#E9C98A", "#FFFFFF"], 20, 75),
      ),
    subjects: () =>
      layer(
        svg(
          "0 0 1600 900",
          [180, 360, 540, 720].map((y) => `<path d="M0 ${y} H1600" stroke="#607D91" stroke-opacity=".08" stroke-width="1"></path>`).join("") +
            `<path d="M-40 760 C 300 700, 520 380, 820 420 S 1300 160, 1660 120" fill="none" stroke="#B8C2CA" stroke-width="1.5" stroke-dasharray="6 10"></path>
     <path data-fx="d:.12,.9" pathLength="1" stroke-dasharray="1" d="M-40 760 C 300 700, 520 380, 820 420 S 1300 160, 1660 120" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"></path>` +
            [
              [300, 690, 0.2],
              [820, 420, 0.45],
              [1300, 190, 0.7],
            ]
              .map(
                ([x, y, a]) =>
                  `<g data-fx="o:${a},${a + 0.06}"><circle cx="${x}" cy="${y}" r="16" fill="none" stroke="#F59E0B" stroke-opacity=".5"></circle><path d="M${x} ${y - 7} L${x + 7} ${y} L${x} ${y + 7} L${x - 7} ${y} Z" fill="#F59E0B"></path></g>`,
              )
              .join(""),
        ),
      ),
    features: () => {
      const rings = [140, 260, 380, 520, 680]
        .map((r, i) => `<circle cx="0" cy="0" r="${r}" fill="none" stroke="#8DAFC4" stroke-opacity="${(0.22 - i * 0.03).toFixed(2)}" stroke-width="1"></circle>`)
        .join("");
      let ticks = "";
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2,
          r = 520,
          l = i % 6 ? 6 : 14;
        ticks += `<path d="M${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)} L${(Math.cos(a) * (r - l)).toFixed(1)} ${(Math.sin(a) * (r - l)).toFixed(1)}" stroke="#8DAFC4" stroke-opacity=".25"></path>`;
      }
      const cx = MOB ? "50%" : "28%";
      return layer(
        `<div data-fx="o:.02,.18;s:.94,1.04" style="position:absolute;left:${cx};top:56%;width:0;height:0;will-change:transform,opacity"><svg viewBox="-700 -700 1400 1400" style="position:absolute;left:-700px;top:-700px;width:1400px;height:1400px;overflow:visible">${rings}${ticks}<path d="M-700 0 H700 M0 -700 V700" stroke="#8DAFC4" stroke-opacity=".1"></path></svg>
      <div data-fx="r:-120,240" style="position:absolute;left:-680px;top:-680px;width:1360px;height:1360px;border-radius:50%;background:conic-gradient(from 0deg,rgba(141,175,196,0) 0deg,rgba(141,175,196,0) 300deg,rgba(141,175,196,.16) 356deg,rgba(245,158,11,.35) 359.4deg,rgba(141,175,196,0) 360deg);-webkit-mask:radial-gradient(closest-side,#000 0,#000 99%,transparent 100%);mask:radial-gradient(closest-side,#000 0,#000 99%,transparent 100%);will-change:transform"></div></div>` +
          dust(16, ["#8DAFC4", "#F8F7F2", "#B8C2CA"], 5, 90, [1.5, 3.2], [40, 180]),
      );
    },
    roadmap: () =>
      layer(
        blob("62%", "-12%", "50%", "46%", "rgba(255,236,196,.85)", 20, "y:-140;s:.9,1.1") +
          (
            [
              [-12, 8, 46, 20, 0.9, "x:260;y:-80"],
              [48, 20, 52, 18, 0.75, "x:-320;y:-140"],
              [10, 44, 40, 14, 0.55, "x:200;y:-200"],
              [64, 56, 46, 16, 0.5, "x:-180;y:-60"],
              [-6, 70, 50, 18, 0.45, "x:140;y:-120"],
            ] as [number, number, number, number, number, string][]
          )
            .map(([l, t, w, h, a, fx]) => blob(l + "%", t + "%", w + "%", h + "%", `rgba(255,255,255,${a})`, 18, fx + ";o:0,.15"))
            .join(""),
      ),
    rental: () =>
      layer(
        `<div data-fx="o:.04,.3;y:-60" style="position:absolute;inset:-10% 0;background-image:linear-gradient(rgba(20,43,59,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(20,43,59,.055) 1px,transparent 1px),linear-gradient(rgba(20,43,59,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(20,43,59,.07) 1px,transparent 1px);background-size:32px 32px,32px 32px,160px 160px,160px 160px;-webkit-mask:radial-gradient(70% 60% at 50% 45%,#000 30%,transparent 100%);mask:radial-gradient(70% 60% at 50% 45%,#000 30%,transparent 100%);will-change:transform,opacity"></div>` +
          svg(
            "0 0 1600 900",
            `<g stroke="#607D91" stroke-opacity=".45" fill="none"><path data-fx="d:.08,.4" pathLength="1" stroke-dasharray="1" d="M120 70 H1480"></path><path d="M120 60 V80 M1480 60 V80"></path><path data-fx="d:.12,.45" pathLength="1" stroke-dasharray="1" d="M60 140 V820"></path><path d="M50 140 H70 M50 820 H70"></path></g><text x="800" y="58" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" letter-spacing="3" fill="#607D91" fill-opacity=".7">BENCH 01 · SCALE 1:1</text>`,
            "",
            "xMidYMin slice",
          ) +
          `<div data-fx="x:1600;o:.15,.3;oo:.75,.95;m:.7" style="position:absolute;left:10%;top:-20%;width:180px;height:140%;transform:rotate(18deg);background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.75),rgba(255,255,255,0));filter:blur(18px);will-change:transform,opacity"></div>`,
      ),
    mentors: () => {
      let c = "";
      for (let i = 0; i < 7; i++) {
        const r = 120 + i * 70;
        c += `<path d="M${900 - r} 380 C ${900 - r} ${380 - r * 0.9}, ${900 + r * 1.2} ${380 - r * 0.8}, ${900 + r * 1.1} 380 S ${900 - r * 0.2} ${380 + r * 0.95}, ${900 - r} 380 Z" fill="none" stroke="${i === 3 ? "#F59E0B" : "#B8C2CA"}" stroke-opacity="${i === 3 ? 0.35 : 0.45}" stroke-width="1"></path>`;
      }
      return layer(
        `<div data-fx="y:-160;r:-4,6;o:.05,.3;m:.9" style="position:absolute;right:-18%;top:-8%;width:80%;height:110%;will-change:transform,opacity">${svg("0 0 1400 800", c, "", "xMidYMid meet")}</div>` +
          blob("-14%", "50%", "50%", "60%", "rgba(141,175,196,.22)", 30, "y:-220"),
      );
    },
    tutors: () => {
      let t = "";
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2,
          r = 380,
          l = i % 10 ? (i % 5 ? 6 : 11) : 20;
        t += `<path d="M${(400 + Math.cos(a) * r).toFixed(1)} ${(400 + Math.sin(a) * r).toFixed(1)} L${(400 + Math.cos(a) * (r - l)).toFixed(1)} ${(400 + Math.sin(a) * (r - l)).toFixed(1)}" stroke="#142B3B" stroke-opacity="${i % 10 ? 0.14 : 0.28}"></path>`;
      }
      const lab = ["N", "E", "S", "W"]
        .map((s, i) => {
          const a = (i * Math.PI) / 2 - Math.PI / 2;
          return `<text x="${(400 + Math.cos(a) * 330).toFixed(0)}" y="${(406 + Math.sin(a) * 330).toFixed(0)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="16" fill="${i ? "#607D91" : "#B45309"}" fill-opacity="${i ? 0.5 : 0.8}">${s}</text>`;
        })
        .join("");
      return layer(
        `<div data-fx="r:-30,30;y:-120;o:.05,.3" style="position:absolute;right:-24%;top:22%;width:min(820px,90vw);aspect-ratio:1;will-change:transform,opacity"><svg viewBox="0 0 800 800" style="width:100%;height:100%"><circle cx="400" cy="400" r="384" fill="none" stroke="#142B3B" stroke-opacity=".12"></circle><circle cx="400" cy="400" r="290" fill="none" stroke="#142B3B" stroke-opacity=".08" stroke-dasharray="2 8"></circle>${t}${lab}<path d="M400 40 l-8 16 h16 z" fill="#F59E0B"></path></svg></div>`,
      );
    },
    news: () =>
      layer(
        svg(
          "0 0 1600 900",
          [0, 1, 2, 3, 4, 5].map((i) => `<ellipse cx="800" cy="1500" rx="${1300 - i * 90}" ry="${880 - i * 120}" fill="none" stroke="#607D91" stroke-opacity=".12"></ellipse>`).join("") +
            [-600, -300, 0, 300, 600].map((dx) => `<path d="M800 ${1500 - 880} Q ${800 + dx * 1.6} 1100 ${800 + dx * 2.2} 1600" fill="none" stroke="#607D91" stroke-opacity=".1"></path>`).join("") +
            `<path d="M180 640 Q 800 120 1420 520" fill="none" stroke="#B8C2CA" stroke-width="1.5" stroke-dasharray="4 9"></path><path data-fx="d:.15,.7" pathLength="1" stroke-dasharray="1" d="M180 640 Q 800 120 1420 520" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"></path><circle cx="180" cy="640" r="6" fill="#142B3B"></circle><circle data-fx="o:.62,.72" cx="1420" cy="520" r="6" fill="#F59E0B"></circle><circle data-fx="o:.62,.72;s:.6,1.4" cx="1420" cy="520" r="16" fill="none" stroke="#F59E0B" stroke-opacity=".5"></circle>`,
          "opacity:.9",
        ),
      ),
    faq: () =>
      layer(
        `<div data-fx="y:-90;o:.05,.3" style="position:absolute;inset:-10% 0;background-image:radial-gradient(rgba(20,43,59,.11) 1.2px,transparent 1.4px);background-size:26px 26px;-webkit-mask:radial-gradient(45% 55% at 18% 45%,#000,transparent 100%);mask:radial-gradient(45% 55% at 18% 45%,#000,transparent 100%);will-change:transform,opacity"></div>` +
          blob("62%", "30%", "46%", "60%", "rgba(233,225,210,.75)", 30, "y:-200;x:-80"),
      ),
    enroll: () =>
      layer(
        blob("-10%", "4%", "50%", "22%", "rgba(255,255,255,.75)", 16, "x:220;y:-60") +
          blob("55%", "14%", "55%", "18%", "rgba(255,255,255,.6)", 16, "x:-260;y:-90") +
          blob("20%", "30%", "40%", "12%", "rgba(255,255,255,.45)", 14, "x:160;y:-40") +
          blob("25%", "46%", "50%", "40%", "rgba(255,224,170,.65)", 30, "s:.85,1.1;o:.1,.45"),
      ),
    footer: () =>
      layer(
        blob("-10%", "-30%", "70%", "80%", "rgba(233,225,210,.55)", 30, "y:-120;o:0,.3") +
          blob("60%", "20%", "50%", "70%", "rgba(141,175,196,.16)", 30, "y:-80;o:0,.3") +
          `<div data-fx="o:.1,.4" style="position:absolute;left:0;right:0;top:0;height:60%;background-image:radial-gradient(rgba(20,43,59,.08) 1px,transparent 1.2px);background-size:22px 22px;-webkit-mask:linear-gradient(180deg,#000,transparent);mask:linear-gradient(180deg,#000,transparent)"></div>`,
      ),
  };
  return B;
}

const TARGETS: Record<string, string> = {
  about: "#about",
  subjects: "#subjects [data-subj-pin]",
  features: "#features [data-feat-pin]",
  mentors: "#mentors",
  tutors: "#tutors",
  news: "#news",
  faq: "#faq",
  enroll: "#enroll > div",
  footer: "footer",
};

const parse = (s: string): Fx => {
  const f: Record<string, number | number[]> = {};
  s.split(";").forEach((kv) => {
    const [k, v] = kv.split(":");
    if (!k || v === undefined) return;
    const n = v.split(",").map(Number);
    f[k.trim()] = n.length > 1 ? n : n[0];
  });
  return f as Fx;
};

export function initAmbient(): () => void {
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MOB = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
  const K = MOB ? 0.5 : 1;
  const B = buildLayers(MOB);
  const hosts: Host[] = [];

  const apply = (it: Item, p: number) => {
    const f = it.f,
      st = it.el.style;
    if (f.x !== undefined || f.y !== undefined || f.r || f.s) {
      const x = RM ? 0 : (p - 0.5) * (f.x || 0) * K,
        y = RM ? 0 : (p - 0.5) * (f.y || 0) * K,
        r = f.r ? (RM ? (f.r[0] + f.r[1]) / 2 : f.r[0] + (f.r[1] - f.r[0]) * p) : 0,
        s = f.s ? (RM ? 1 : f.s[0] + (f.s[1] - f.s[0]) * p) : 1;
      st.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)${f.r ? ` rotate(${r.toFixed(2)}deg)` : ""}${f.s ? ` scale(${s.toFixed(3)})` : ""}`;
    }
    if (f.o || f.oo) {
      let o = f.o ? ss(f.o[0], f.o[1], p) : 1;
      if (f.oo && !RM) o *= 1 - ss(f.oo[0], f.oo[1], p);
      st.opacity = (o * (f.m ?? 1)).toFixed(3);
    }
    if (f.d) st.strokeDashoffset = (1 - ss(f.d[0], f.d[1], p)).toFixed(4);
  };
  const progress = (el: Element) => {
    const r = el.getBoundingClientRect(),
      vh = innerHeight;
    return cl((vh - r.top) / (vh + r.height));
  };

  let raf = 0;
  const frame = () => {
    raf = 0;
    for (const h of hosts) {
      if (!h.vis && h.p !== undefined) continue;
      const p = RM ? 0.62 : progress(h.sec);
      if (h.p !== undefined && Math.abs(p - h.p) < 0.0004) continue;
      h.p = p;
      for (const it of h.items) apply(it, p);
    }
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const io = new IntersectionObserver(
    (es) => {
      es.forEach((e) => {
        const h = hosts.find((x) => x.sec === e.target);
        if (h) h.vis = e.isIntersecting;
      });
      kick();
    },
    { rootMargin: "20% 0px" },
  );

  for (const k in TARGETS) {
    const tgt = document.querySelector<HTMLElement>(TARGETS[k]);
    if (!tgt || tgt.querySelector(":scope > [data-amb]")) continue;
    if (getComputedStyle(tgt).position === "static") tgt.style.position = "relative";
    tgt.style.isolation = "isolate";
    tgt.insertAdjacentHTML("beforeend", B[k]());
    const layerEl = tgt.lastElementChild as Element;
    const sec = tgt.closest("section") || tgt;
    const items = [...layerEl.querySelectorAll<HTMLElement | SVGElement>("[data-fx]")].map((el) => {
      const f = parse(el.dataset.fx ?? "");
      if ((f.r || f.s) && el instanceof SVGElement) {
        el.style.transformBox = "fill-box";
        el.style.transformOrigin = "center";
      }
      return { el, f };
    });
    hosts.push({ sec, items, vis: true, layer: layerEl });
    io.observe(sec);
  }

  const onResize = () => {
    hosts.forEach((h) => (h.p = undefined));
    kick();
  };
  addEventListener("scroll", kick, { passive: true });
  addEventListener("resize", onResize);
  frame();

  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    removeEventListener("scroll", kick);
    removeEventListener("resize", onResize);
    hosts.forEach((h) => h.layer.remove());
  };
}
