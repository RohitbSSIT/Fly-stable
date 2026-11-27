// Ported from the design handoff (auth sky v2). Changes: exported as a module; returns stop() for teardown.
/* Fly Stable — auth page background v2: cinematic morning sky. Soft light rays, parallax cloud banks,
   a distant airliner crossing with a diffusing contrail, and drifting light motes. API: window.FlySky(canvas, hero). */
export function startSky(cv, hero) {
  const RM = matchMedia('(prefers-reduced-motion:reduce)').matches, ctx = cv.getContext('2d'), R = Math.random, TAU = 6.2832;
  let W = 0, H = 0, dpr = 1, run = true, last = performance.now(), T = 0, mx = .5, my = .5, tx = .5, ty = .5, mob = false;

  const puff = (w, h, seed, tint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 46; i++) { const x = w * (.1 + r() * .8), y = h * (.5 + (r() - .5) * .42 * (1 - Math.abs(x / w - .5) * 1.5)), rr = h * (.16 + r() * .26);
      const q = g.createRadialGradient(x, y - rr * .25, rr * .05, x, y, rr); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(.6, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); }
    g.globalCompositeOperation = 'source-atop'; const sh = g.createLinearGradient(0, h * .35, 0, h); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(1, tint); g.fillStyle = sh; g.fillRect(0, 0, w, h); return c; };
  const tex = [puff(520, 200, 11, 'rgba(176,190,204,.45)'), puff(520, 200, 97, 'rgba(176,190,204,.4)'), puff(520, 200, 389, 'rgba(214,180,130,.35)')];
  const layers = [{ n: 6, s: .7, v: 5, a: .5, y: [.1, .42], p: 8 }, { n: 5, s: 1.05, v: 10, a: .62, y: [.4, .8], p: 18 }, { n: 4, s: 1.5, v: 17, a: .78, y: [.78, 1.08], p: 34 }];
  const cl = []; layers.forEach((L, li) => { for (let i = 0; i < L.n; i++) cl.push({ li, x: R() * 1.5 - .25, y: L.y[0] + R() * (L.y[1] - L.y[0]), w: (300 + R() * 260) * L.s, t: tex[(i + li) % 3], ph: R() * TAU }); });
  const motes = Array.from({ length: 42 }, () => ({ x: R(), y: R(), r: .6 + R() * 1.6, v: .004 + R() * .01, ph: R() * TAU }));
  const planes = [{ dur: 34, off: 0, y0: .26, y1: .16, s: 1, dir: 1 }, { dur: 46, off: .55, y0: .5, y1: .44, s: .62, dir: -1 }];

  function size() { dpr = Math.min(devicePixelRatio || 1, 2); const r = cv.getBoundingClientRect(); W = r.width; H = r.height; mob = W < 700; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }

  function sky() {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#F8FAFC'); g.addColorStop(.45, '#EEF3F7'); g.addColorStop(.82, '#F4EBDD'); g.addColorStop(1, '#FBF4E8'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const sx = W * (.82 + (mx - .5) * .02), sy = H * (.86 + (my - .5) * .02), sr = Math.max(W, H) * .7;
    const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr); sun.addColorStop(0, 'rgba(255,214,150,.55)'); sun.addColorStop(.25, 'rgba(245,158,11,.14)'); sun.addColorStop(1, 'rgba(245,158,11,0)'); ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(sx, sy);
    for (let i = 0; i < 7; i++) { const a = -Math.PI * .5 - .95 + i * .26 + Math.sin(T * .07 + i * 1.7) * .05, len = sr * 1.3, wd = .045 + .02 * Math.sin(T * .11 + i);
      const rg = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len); const al = .05 + .035 * Math.sin(T * .18 + i * 2.1);
      rg.addColorStop(0, `rgba(255,226,180,${al})`); rg.addColorStop(1, 'rgba(255,226,180,0)'); ctx.fillStyle = rg;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - wd) * len, Math.sin(a - wd) * len); ctx.lineTo(Math.cos(a + wd) * len, Math.sin(a + wd) * len); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  function clouds(li, dt) { const L = layers[li];
    cl.forEach(c => { if (c.li !== li) return; c.x += (L.v * dt) / Math.max(W, 1); const span = 1 + c.w / W; if (c.x > span) { c.x = -c.w / W - .05; c.y = L.y[0] + R() * (L.y[1] - L.y[0]); }
      const x = c.x * W + (mx - .5) * -L.p, y = c.y * H + (my - .5) * -L.p * .6 + Math.sin(T * .2 + c.ph) * 3, h = c.w * .38;
      ctx.globalAlpha = L.a * (mob && li === 2 ? .8 : 1); ctx.drawImage(c.t, x, y - h / 2, c.w, h); });
    ctx.globalAlpha = 1; }
  function plane(P) {
    const u = ((T / P.dur) + P.off) % 1, e = u * u * (3 - 2 * u), x0 = P.dir > 0 ? -.12 : 1.12, x1 = P.dir > 0 ? 1.12 : -.12;
    const px = (x0 + (x1 - x0) * u) * W, py = (P.y0 + (P.y1 - P.y0) * e) * H + Math.sin(u * TAU) * 4, s = (mob ? .75 : 1) * P.s, ang = Math.atan2((P.y1 - P.y0) * H, (x1 - x0) * W);
    const fade = Math.min(1, u * 8, (1 - u) * 8);
    const N = 70; ctx.lineCap = 'round';
    for (let k = 0; k < N; k++) { const b = u - k * .0032; if (b < 0) break; const ex = (x0 + (x1 - x0) * b) * W, ey = (P.y0 + (P.y1 - P.y0) * (b * b * (3 - 2 * b))) * H + Math.sin(b * TAU) * 4 + k * .05;
      const q = k / N, wd = (1.4 + q * 9) * s; ctx.strokeStyle = `rgba(255,255,255,${(1 - q) * .55 * fade})`; ctx.lineWidth = wd;
      ctx.beginPath(); ctx.moveTo(ex - 1, ey - 2.2 * s); ctx.lineTo(ex + 1, ey - 2.2 * s); ctx.moveTo(ex - 1, ey + 2.2 * s); ctx.lineTo(ex + 1, ey + 2.2 * s); ctx.stroke(); }
    ctx.save(); ctx.translate(px, py); ctx.rotate(ang + (P.dir < 0 ? Math.PI : 0)); ctx.scale(s * (P.dir < 0 ? 1 : 1), s); ctx.globalAlpha = .85 * fade;
    ctx.fillStyle = '#142B3B'; ctx.beginPath(); ctx.ellipse(0, 0, 15, 2.3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(-4, -11); ctx.lineTo(-7, -11); ctx.lineTo(-3, 0); ctx.lineTo(-7, 11); ctx.lineTo(-4, 11); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(-15, -5); ctx.lineTo(-16.5, -5); ctx.lineTo(-14.5, 0); ctx.lineTo(-16.5, 5); ctx.lineTo(-15, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#F59E0B'; ctx.fillRect(-15.6, -.6, 3, 1.2);
    if ((T * 1.1 + P.off) % 1 < .07) { ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(-5.5, -11, 1.4, 0, TAU); ctx.arc(-5.5, 11, 1.4, 0, TAU); ctx.fill(); }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function frame(n) {
    const dt = RM ? 0 : Math.min(.05, (n - last) / 1000); last = n; T += dt; mx += (tx - mx) * .04; my += (ty - my) * .04;
    ctx.clearRect(0, 0, W, H); sky(); clouds(0, dt); planes.forEach(plane); clouds(1, dt);
    motes.forEach(m => { m.y -= m.v * dt; if (m.y < -.02) { m.y = 1.02; m.x = R(); } const a = .25 + .25 * Math.sin(T * .8 + m.ph); ctx.fillStyle = `rgba(245,158,11,${a * .5})`; ctx.beginPath(); ctx.arc(m.x * W + Math.sin(T * .3 + m.ph) * 8, m.y * H, m.r, 0, TAU); ctx.fill(); });
    clouds(2, dt);
    const v = ctx.createLinearGradient(0, H * .7, 0, H); v.addColorStop(0, 'rgba(253,252,251,0)'); v.addColorStop(1, 'rgba(253,252,251,.55)'); ctx.fillStyle = v; ctx.fillRect(0, H * .7, W, H * .3);
  }
  const onMove = e => { const r = hero.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width; ty = (e.clientY - r.top) / r.height; }; hero.addEventListener('pointermove', onMove);
  let raf = 0, dead = false; function loop(n) { if (dead) return; if (run) frame(n); else last = n; raf = requestAnimationFrame(loop); }
  const io = new IntersectionObserver(e => { run = e[0].isIntersecting; }); io.observe(hero);
  const onResize = () => { size(); if (RM) frame(performance.now()); }; addEventListener('resize', onResize); size();
  if (RM) { T = 9; frame(performance.now()); } else raf = requestAnimationFrame(loop);
  return () => { dead = true; cancelAnimationFrame(raf); io.disconnect(); hero.removeEventListener('pointermove', onMove); removeEventListener('resize', onResize); };
}
