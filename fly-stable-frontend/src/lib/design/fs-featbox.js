/* eslint-disable */
// Ported as-is from the Claude Design handoff (Fly Stable Final).
/* Fly Stable — Features: <fs-featbox kind="0..5">. One translucent demo box per feature, scroll-triggered (scrubs on scroll up and down).
   0 Library shelf · 1 Subject→Books→Audiobook · 2 MCQ practice · 3 DGCA mock exam · 4 Analytics · 5 Cockpit utilities (E6B wind triangle + CX-3 readout).
   No continuous rotation, no particles; draws only when on screen and progress changes. */
(function () {
if (customElements.get('fs-featbox')) return;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, eo = t => 1 - Math.pow(1 - cl(t), 3), lerp = (a, b, t) => a + (b - a) * t;
const ph = (u, a, b) => eo((u - a) / (b - a));
const NAVY = '20,43,59', SLATE = '96,125,145', GOLD = '245,158,11', GINK = '180,83,9', SKY = '169,201,225', GRN = '21,128,61', RED = '185,28,28', INK = '29,41,53';
const C = (rgb, a = 1) => `rgba(${rgb},${a})`;
const all = new Set(); let raf = 0;
function tick() { raf = 0; all.forEach(b => b.frame()); }
function req() { if (!raf) raf = requestAnimationFrame(tick); }
addEventListener('scroll', req, { passive: true }); addEventListener('resize', req);

class FSFeatBox extends HTMLElement {
  static get observedAttributes() { return ['kind']; }
  attributeChangedCallback() { this.u = -1; this.t0 = performance.now(); req(); }
  connectedCallback() {
    if (this._init) return; this._init = true;
    this.style.display = 'block'; this.style.position = 'relative';
    this.cv = document.createElement('canvas'); this.cv.setAttribute('aria-hidden', 'true');
    this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    this.appendChild(this.cv); this.g = this.cv.getContext('2d'); this.u = -1; this.vis = false;
    this._ro = new ResizeObserver(() => this.size()); this._ro.observe(this);
    this._io = new IntersectionObserver(e => { this.vis = e[0].isIntersecting; if (this.vis) req(); }, { rootMargin: '15% 0px' }); this._io.observe(this);
    all.add(this); this.size();
  }
  disconnectedCallback() { all.delete(this); this._ro && this._ro.disconnect(); this._io && this._io.disconnect(); }
  size() { const r = this.getBoundingClientRect(), D = Math.min(devicePixelRatio || 1, 2); this.W = r.width; this.H = r.height; this.cv.width = Math.max(1, Math.round(r.width * D)); this.cv.height = Math.max(1, Math.round(r.height * D)); this.g.setTransform(D, 0, 0, D, 0, 0); this.u = -1; req(); }
  frame() {
    if (!this.vis || !this.W) return;
    const r = this.getBoundingClientRect(), vh = innerHeight, kind = +this.getAttribute('kind') || 0, fs = this.closest('[data-feat-sec]'), pn = fs && fs.querySelector('[data-feat-pin]'), pinned = !!pn && getComputedStyle(pn).position === 'sticky';
    let u; if (RM) u = 1; else if (pinned) { const fr = fs.getBoundingClientRect(); u = cl((cl(-fr.top / (fr.height - vh)) * 6 - kind) * 1.2); } else if (fs) { u = eo((performance.now() - (this.t0 || 0)) / 2200); if (u < 1) req(); } else u = cl((vh * .95 - r.top) / (vh * .55 + r.height * .35));
    const host = fs ? null : this.parentElement; if (host && !RM) host.style.transform = `perspective(1400px) rotateX(${lerp(6, 0, eo(u * 1.4)).toFixed(2)}deg) translateY(${lerp(14, 0, eo(u * 1.4)).toFixed(1)}px)`;
    if (Math.abs(u - this.u) < .002) return; this.u = u;
    const g = this.g; g.clearRect(0, 0, this.W, this.H); g.save(); this['s' + (+this.getAttribute('kind') || 0)](g, u, this.W, this.H); g.restore();
  }
  /* helpers */
  rr(x, y, w, h, r) { const g = this.g; r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  t(s, x, y, rgb, a, sz = 11, al = 'left', w = 600, f = "'Manrope',sans-serif") { const g = this.g; g.font = `${w} ${sz}px ${f}`; g.textAlign = al; g.textBaseline = 'alphabetic'; g.fillStyle = C(rgb, a); g.fillText(s, x, y); }
  m(s, x, y, rgb, a, sz = 10, al = 'left', w = 600) { this.t(s, x, y, rgb, a, sz, al, w, "'JetBrains Mono',monospace"); }
  card(x, y, w, h, r = 14, a = 1) { const g = this.g; g.save(); g.shadowColor = 'rgba(20,43,59,.16)'; g.shadowBlur = 18; g.shadowOffsetY = 8; this.rr(x, y, w, h, r); g.fillStyle = `rgba(255,255,255,${.92 * a})`; g.fill(); g.restore(); this.rr(x, y, w, h, r); g.strokeStyle = C(NAVY, .1 * a); g.lineWidth = 1; g.stroke(); }

  /* 0 — Structured study → Library */
  s0(g, u, W, H) {
    const P = 22, cap = ph(u, .05, .3), swap = ph(u, .55, .75);
    this.m('STRUCTURED STUDY', P, P + 12 - swap * 8, SLATE, cap * (1 - swap), 10.5);
    this.m('LIBRARY · STANDARD BOOKS', P, P + 20 - swap * 8, GINK, swap, 10.5);
    this.t('Subject → Chapter → Lesson', P, P + 34, NAVY, .75 * swap, 12.5, 'left', 700);
    const sh = [H * .5, H * .78, H - 18].filter((y, i, a) => y > P + 60 && (i === 0 || y - a[i - 1] >= 44)), cols = ['#142B3B', '#F59E0B', '#607D91', '#A9C9E1', '#2F5D7C', '#D9870A', '#8DAFC4', '#B8C2CA', '#1D2935'];
    let n = 0;
    sh.forEach((sy, si) => {
      g.fillStyle = C(NAVY, .14); this.rr(P - 4, sy, W - P * 2 + 8, 6, 3); g.fill();
      g.fillStyle = C(NAVY, .06); g.fillRect(P, sy + 6, W - P * 2, 6);
      const avail = sy - (si ? sh[si - 1] + 14 : P + 46); let x = P + 6;
      while (x < W - P - 16) {
        const k = n * 7 + si * 3, bw = 12 + (k * 37 % 9), bh = Math.min(avail - 4, 40 + (k * 53 % 22)), f = cl(u * 1.25 * 22 - n * .62);
        if (bh < 18) break;
        const e = eo(f), y = sy - bh - (1 - e) * 46, x2 = x + (1 - e) * 18, tilt = n % 9 === 4 ? .12 * e : 0;
        g.save(); g.globalAlpha = cl(f * 1.4); g.translate(x2 + bw / 2, y + bh); g.rotate(tilt); g.translate(-bw / 2, -bh);
        const col = cols[k % cols.length]; const gr = g.createLinearGradient(0, 0, bw, 0); gr.addColorStop(0, col); gr.addColorStop(.75, col); gr.addColorStop(1, 'rgba(0,0,0,.35)');
        g.fillStyle = gr; this.rr(0, 0, bw, bh, 2.5); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(2, 7, bw - 4, 1.5); g.fillRect(2, bh - 9, bw - 4, 1.5); g.restore();
        x += bw + 3 + (n % 6 === 5 ? 12 : 0); n++;
      }
    });
  }
  /* 1 — Subject → books → audiobook */
  s1(g, u, W, H) {
    const P = 22, sx = P, stack = W < 520, sy = stack ? P + 4 + 46 : H * .5, a0 = ph(u, 0, .2), SW = Math.min(150, W * (stack ? .38 : .28));
    this.card(sx, sy - 34, SW, 68, 16, a0);
    this.m('SUBJECT', sx + 14, sy - 12, SLATE, a0, 9.5); this.t('Air Navigation', sx + 14, sy + 8, NAVY, a0, 14, 'left', 700); this.m('43 CHAPTERS', sx + 14, sy + 24, GINK, a0, 9);
    const bx = sx + SW + 26, bw = 22, books = ['#142B3B', '#2F5D7C', '#F59E0B'];
    books.forEach((c, i) => {
      const f = ph(u, .15 + i * .1, .4 + i * .1), y = stack ? P + 4 + i * 28 : H * .26 + i * (H * .17), x = bx + i * 8, bhh = stack ? 32 : 44;
      g.strokeStyle = C(SLATE, .35 * f); g.lineWidth = 1.2; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(sx + SW, sy); g.bezierCurveTo(bx - 10, sy, bx - 14, y + 22, x, y + 22); g.stroke(); g.setLineDash([]);
      g.globalAlpha = f; g.fillStyle = c; this.rr(x + (1 - f) * -20, y, bw + 34, bhh, 4); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + (1 - f) * -20 + 6, y + 6, 3, bhh - 12);
      this.m(['BOOK I', 'BOOK II', 'NOTES'][i], x + (1 - f) * -20 + 14, y + bhh / 2 + 4, i === 2 ? NAVY : '248,250,252', f, 9); g.globalAlpha = 1;
    });
    const booksR = bx + 2 * 8 + bw + 34 + 18, pa = ph(u, .5, .75), px = stack ? P : booksR, pw = W - P - px, py = stack ? Math.max(P + 4 + 2 * 28 + 32 + 10, H - P - 80) : H * .5 - 40;
    if (pw > 120) {
      this.card(px, py, pw, 80, 18, pa); g.globalAlpha = pa;
      /* headphones */
      g.strokeStyle = C(NAVY, .9); g.lineWidth = 3; g.beginPath(); g.arc(px + 30, py + 38, 13, Math.PI, 0); g.stroke(); g.fillStyle = C(GOLD); this.rr(px + 14, py + 36, 7, 13, 3); g.fill(); this.rr(px + 39, py + 36, 7, 13, 3); g.fill();
      this.m('AUDIOBOOK · CH 4', px + 58, py + 26, SLATE, 1, 9); this.t('Radio navigation', px + 58, py + 42, NAVY, 1, 12.5, 'left', 700);
      const wx = px + 58, ww = pw - 74, nB = Math.max(10, Math.floor(ww / 5)), head = ph(u, .62, 1);
      for (let i = 0; i < nB; i++) { const t = i / nB, h = 3 + Math.abs(Math.sin(i * 1.3) * Math.cos(i * .41)) * 12; g.fillStyle = C(t < head ? GOLD : SKY, t < head ? .95 : .6); this.rr(wx + i * 5, py + 60 - h / 2, 3, h, 1.5); g.fill(); }
      g.globalAlpha = 1;
    }
  }
  /* 2 — MCQ practice */
  s2(g, u, W, H) {
    const P = 22, cw = W - P * 2, a = ph(u, 0, .2);
    this.card(P, P, cw, H - P * 2, 18, a); g.globalAlpha = a;
    const N = 12, cur = Math.max(1, Math.round(ph(u, .2, 1) * 6) + 3);
    for (let i = 0; i < N; i++) { g.fillStyle = i < cur - 1 ? C(i === 2 ? RED : GRN, .75) : i === cur - 1 ? C(GOLD) : C(NAVY, .12); g.beginPath(); g.arc(P + 18 + i * 12, P + 20, 3.2, 0, 7); g.fill(); }
    this.m(`Q ${String(cur).padStart(2, '0')} / 40 · AIR NAVIGATION`, P + cw - 16, P + 24, SLATE, 1, 9.5, 'right');
    this.t('Distance covered at 120 kt GS in 18 min?', P + 18, P + 54, NAVY, ph(u, .1, .3), Math.min(15, cw / 26), 'left', 700);
    const opts = ['28 NM', '32 NM', '36 NM', '40 NM'], ow = (cw - 36 - 10) / 2, oh = Math.min(40, (H - P * 2 - 100) / 2 - 6), oy = P + 72;
    const sel = ph(u, .45, .75), pick = sel < .33 ? 0 : sel < .66 ? 1 : 2, ok = u > .82;
    opts.forEach((o, i) => { const x = P + 18 + (i % 2) * (ow + 10), y = oy + Math.floor(i / 2) * (oh + 10), f = ph(u, .15 + i * .06, .35 + i * .06), on = sel > 0 && i === pick;
      g.globalAlpha = a * f; this.rr(x, y + (1 - f) * 10, ow, oh, 12); g.fillStyle = on ? (ok ? 'rgba(21,128,61,.1)' : 'rgba(245,158,11,.12)') : 'rgba(248,250,252,1)'; g.fill(); g.strokeStyle = on ? C(ok ? GRN : GOLD) : C(NAVY, .12); g.lineWidth = on ? 1.8 : 1; g.stroke();
      this.m('ABCD'[i], x + 14, y + (1 - f) * 10 + oh / 2 + 4, on ? (ok ? GRN : GINK) : SLATE, 1, 11); this.t(o, x + 34, y + (1 - f) * 10 + oh / 2 + 5, NAVY, 1, 13, 'left', 700);
      if (on && ok) { g.strokeStyle = C(GRN); g.lineWidth = 2.2; g.beginPath(); g.moveTo(x + ow - 28, y + oh / 2); g.lineTo(x + ow - 22, y + oh / 2 + 6); g.lineTo(x + ow - 12, y + oh / 2 - 6); g.stroke(); } });
    g.globalAlpha = a * ph(u, .82, .95); this.t(cw > 330 ? 'Correct — distance = GS × time = 120 × 18/60 = 36 NM' : 'Correct — 120 × 18/60 = 36 NM', P + 18, H - P - 14, GRN, 1, cw > 330 ? 11.5 : 11, 'left', 600); g.globalAlpha = 1;
  }
  /* 3 — DGCA mock exam */
  s3(g, u, W, H) {
    const P = 22, cw = W - P * 2, a = ph(u, 0, .2); this.card(P, P, cw, H - P * 2, 18, a); g.globalAlpha = a;
    g.fillStyle = C(NAVY); this.rr(P, P, cw, 38, 18); g.fill(); g.fillRect(P, P + 20, cw, 18);
    this.m('DGCA MOCK · PAPER 03 · AIR NAVIGATION', P + 16, P + 24, '248,250,252', .9, 9.5);
    const secs = Math.round(lerp(1800, 1214, ph(u, .2, 1))), mm = Math.floor(secs / 60), ss = secs % 60;
    this.m(`⏱ ${mm}:${String(ss).padStart(2, '0')}`, P + cw - 16, P + 24, GOLD, 1, 11, 'right', 700);
    const pr = ph(u, .2, 1); g.fillStyle = C(NAVY, .08); g.fillRect(P, P + 38, cw, 4); g.fillStyle = C(GOLD); g.fillRect(P, P + 38, cw * (.08 + .5 * pr), 4);
    const gw = Math.min(cw * (W < 380 ? .34 : .42), 200), qx = P + 18, qw = cw - gw - 44;
    if (qw > 96) { const qn = Math.round(4 + pr * 14); this.m(`QUESTION ${qn} OF 30`, qx, P + 66, SLATE, 1, 9.5); this.t('Magnetic variation is…', qx, P + 86, NAVY, 1, qw < 130 ? 12 : 13.5, 'left', 700);
      ['True vs magnetic north', 'Compass deviation', 'Grid convergence'].forEach((o, i) => { const y = P + 100 + i * 32; if (y + 26 > H - P - 6) return; const _ = 0, on = i === 0 && u > .55; this.rr(qx, y, qw, 26, 9); g.fillStyle = on ? 'rgba(245,158,11,.12)' : 'rgba(248,250,252,1)'; g.fill(); g.strokeStyle = on ? C(GOLD) : C(NAVY, .1); g.stroke(); g.font = "600 11px 'Manrope',sans-serif"; let tx = o; const mw = qw - 24; if (g.measureText(tx).width > mw) { while (tx.length > 3 && g.measureText(tx + '…').width > mw) tx = tx.slice(0, -1); tx += '…'; } this.t(tx, qx + 12, y + 17, INK, .9, 11, 'left', 600); }); }
    const gx = P + cw - gw - 16, cols = 6, sz = Math.min(24, (gw - (cols - 1) * 6) / cols), done = Math.round(4 + pr * 14);
    this.m('NAVIGATOR', gx, P + 66, SLATE, 1, 9.5);
    for (let i = 0; i < 30; i++) { const x = gx + (i % cols) * (sz + 6), y = P + 76 + Math.floor(i / cols) * (sz + 6); if (y + sz > H - P - 10) break; this.rr(x, y, sz, sz, 6);
      if (i < done - 1) { g.fillStyle = i % 7 === 5 ? C(SKY, .9) : C(NAVY, .85); g.fill(); } else { g.fillStyle = '#fff'; g.fill(); g.strokeStyle = i === done - 1 ? C(GOLD) : C(NAVY, .14); g.lineWidth = i === done - 1 ? 2 : 1; g.stroke(); }
      this.m(String(i + 1), x + sz / 2, y + sz / 2 + 3.5, i < done - 1 ? '248,250,252' : SLATE, .9, 8.5, 'center'); }
    g.globalAlpha = 1;
  }
  /* 4 — Analytics */
  s4(g, u, W, H) {
    const P = 22, cw = W - P * 2, a = ph(u, 0, .2); this.card(P, P, cw, H - P * 2, 18, a); g.globalAlpha = a;
    this.m('ACCURACY · LAST 8 MOCKS', P + 16, P + 24, SLATE, 1, 9.5);
    const acc = Math.round(lerp(54, 82, ph(u, .2, .9))); this.t(acc + '%', P + cw - 16, P + 30, NAVY, 1, 22, 'right', 800);
    const data = [.54, .58, .55, .63, .67, .7, .76, .82], cx0 = P + 18, cx1 = P + cw * .62, cy0 = P + 46, cy1 = H - P - 28, n = Math.max(1, ph(u, .15, .8) * (data.length - 1));
    g.strokeStyle = C(NAVY, .08); g.lineWidth = 1; for (let i = 0; i < 4; i++) { const y = lerp(cy0, cy1, i / 3); g.beginPath(); g.moveTo(cx0, y); g.lineTo(cx1, y); g.stroke(); }
    const X = i => lerp(cx0, cx1, i / (data.length - 1)), Y = v => lerp(cy1, cy0, (v - .45) / .45);
    g.beginPath(); for (let i = 0; i <= Math.floor(n); i++) (i ? g.lineTo : g.moveTo).call(g, X(i), Y(data[i])); const fi = Math.floor(n), fr = n - fi; if (fi < data.length - 1) g.lineTo(lerp(X(fi), X(fi + 1), fr), lerp(Y(data[fi]), Y(data[fi + 1]), fr));
    g.strokeStyle = C(GOLD); g.lineWidth = 2.4; g.stroke();
    for (let i = 0; i <= fi; i++) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X(i), Y(data[i]), 3.4, 0, 7); g.fill(); g.strokeStyle = C(GOLD); g.lineWidth = 1.6; g.stroke(); }
    const bx = P + cw * .68, bw = cw * .32 - 18, ch = [['NAV', .82], ['MET', .64], ['REG', .9], ['TECH', .58]], bh = Math.min(16, (cy1 - cy0) / 4 - 10);
    ch.forEach(([l, v], i) => { const y = cy0 + 6 + i * (bh + 14), f = ph(u, .3 + i * .08, .7 + i * .06); this.m(l, bx, y - 3, SLATE, 1, 8.5); g.fillStyle = C(NAVY, .07); this.rr(bx, y, bw, bh, bh / 2); g.fill(); g.fillStyle = v < .65 ? C(GOLD) : C(NAVY, .85); this.rr(bx, y, Math.max(bh, bw * v * f), bh, bh / 2); g.fill(); });
    g.globalAlpha = a * ph(u, .8, .95); this.t('Next: practise Technical General · ch 3', P + 18, H - P - 10, GINK, 1, 11.5, 'left', 700); g.globalAlpha = 1;
  }
  /* 5 — Cockpit utilities: E6B wind triangle + CX-3 readout */
  s5(g, u, W, H) {
    const P = 22, cw = W - P * 2, a = ph(u, 0, .2); this.card(P, P, cw, H - P * 2, 18, a); g.globalAlpha = a;
    const small = W < 380, devW = cw * (small ? .4 : .36) - 18, hasDev = devW > 70, ox = P + 24, oy = H - P - 34, dxL = hasDev ? P + cw * (small ? .6 : .64) : P + cw - 10, D = dxL - ox, LW = 66;
    const tas = [140, -60], wind = [-22, -38], gs = [tas[0] + wind[0], tas[1] + wind[1]];
    const sc = Math.max(.3, Math.min((D - 24) / (tas[0] + 4), (D - 22 - LW) / (tas[0] + wind[0] / 2), (H - P * 2 - 80) / 110));
    /* side: +1 = along canvas normal (-dy,dx), -1 = opposite; labels sit on the triangle's outer side */
    const arrow = (x0, y0, dx, dy, rgb, f, lab, side) => { if (f <= 0) return; const x1 = x0 + dx * sc * f, y1 = y0 + dy * sc * f; g.strokeStyle = C(rgb); g.lineWidth = 2.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      const an = Math.atan2(y1 - y0, x1 - x0); g.fillStyle = C(rgb); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - 9 * Math.cos(an - .4), y1 - 9 * Math.sin(an - .4)); g.lineTo(x1 - 9 * Math.cos(an + .4), y1 - 9 * Math.sin(an + .4)); g.fill();
      if (f > .9) { const L = Math.hypot(dx, dy), nx = -dy / L * side, ny = dx / L * side, mx = (x0 + x1) / 2 + nx * 14, my = (y0 + y1) / 2 + ny * 14 + 3.5; this.m(lab, mx, my, rgb, 1, 9.5, nx >= 0 ? 'left' : 'right'); } };
    g.strokeStyle = C(NAVY, .07); for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(ox + i * 24, P + 30); g.lineTo(ox + i * 24, oy + 10); g.stroke(); }
    arrow(ox, oy, tas[0], tas[1], NAVY, ph(u, .1, .4), 'TAS 142', 1); arrow(ox + tas[0] * sc, oy + tas[1] * sc, wind[0], wind[1], SLATE, ph(u, .35, .6), 'W/V 050/18', 1); arrow(ox, oy, gs[0], gs[1], GOLD, ph(u, .55, .8), 'GS 129', -1);
    const dx = dxL, dw = devW, dh = H - P * 2 - 40, dy = P + 20, f = ph(u, .3, .6);
    if (hasDev) { g.save(); g.globalAlpha = a * f; g.translate(0, (1 - f) * 20); g.fillStyle = C(NAVY); this.rr(dx, dy, dw, dh, 16); g.fill();
      g.fillStyle = '#D5E1E7'; this.rr(dx + 10, dy + 12, dw - 20, 52, 8); g.fill();
      const vals = [['WCA', '−5°'], ['HDG', '090°'], ['GS', '129 KT']], vi = Math.min(2, Math.floor(ph(u, .55, 1) * 3)); this.m(vals[vi][0], dx + 18, dy + 30, NAVY, .7, 9); this.m(vals[vi][1], dx + dw - 18, dy + 54, NAVY, 1, 17, 'right', 700);
      for (let i = 0; i < 12; i++) { const kx = dx + 12 + (i % 3) * ((dw - 24) / 3), ky = dy + 76 + Math.floor(i / 3) * 24; if (ky + 18 > dy + dh - 8) break; this.rr(kx + 2, ky, (dw - 24) / 3 - 4, 18, 6); g.fillStyle = i === 11 ? C(GOLD) : 'rgba(255,255,255,.14)'; g.fill(); }
      g.restore(); }
    g.globalAlpha = 1;
  }
}
customElements.define('fs-featbox', FSFeatBox);
})();

export {};
