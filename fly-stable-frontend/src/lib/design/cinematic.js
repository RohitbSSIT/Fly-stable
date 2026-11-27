/* eslint-disable */
// Ported as-is from the Claude Design handoff (Fly Stable Final).
/* Fly Stable — cinematic scroll layer.
   1) Cloud-deck transitions: soft clouds drift past at every section boundary, layered in depth, as if climbing through a cloud deck.
   2) Heading parallax: section headings drift slightly against the scroll.
   3) 3D lift-in: large cards tilt up from below as they enter the viewport.
   Uses only the CSS individual transform properties (translate / rotate / scale) so existing inline transforms are untouched. */
(function () {
  if (window.__fsCine) return; window.__fsCine = 1;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (RM) return;
  const MOB = matchMedia('(max-width: 760px)').matches || (navigator.hardwareConcurrency || 8) <= 4;
  const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

  /* ---------- cloud sprites ---------- */
  function sprite(seed, w, h, tint) {
    let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x = w * (.12 + rnd() * .76), cy = h * (.5 + (rnd() - .5) * .38 * (1 - Math.abs(x / w - .5) * 1.5)), rr = h * (.12 + rnd() * .22);
      const gr = g.createRadialGradient(x, cy, 0, x, cy, rr); gr.addColorStop(0, `rgba(${tint},.42)`); gr.addColorStop(.6, `rgba(${tint},.16)`); gr.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, cy, rr, 0, 7); g.fill();
    }
    return c;
  }
  const SPR = [sprite(11, 512, 220, '255,255,255'), sprite(97, 512, 220, '248,250,252'), sprite(431, 512, 220, '226,232,240'), sprite(773, 512, 220, '255,246,228')];

  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:60;opacity:1;contain:strict';
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  function size() { DPR = Math.min(devicePixelRatio || 1, MOB ? 1 : 1.25); W = innerWidth; H = innerHeight; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }

  /* puffs: depth 0 = far (slow, small, faint) … 1 = near (fast, large) */
  const N = MOB ? 9 : 16, puffs = [];
  for (let i = 0; i < N; i++) { const d = i / (N - 1); puffs.push({ d, x: Math.random(), y: (Math.random() - .5) * 1.1, s: .55 + d * 1.25 + Math.random() * .3, sp: SPR[i % SPR.length], v: (.006 + d * .02) * (Math.random() < .5 ? 1 : -1) }); }

  let secs = [], heads = [], cards = [], lastY = scrollY, vel = 0, t0 = performance.now(), raf = 0, dirty = true;

  function collect() {
    secs = [...document.querySelectorAll('main > section, section[id], footer')].filter((s, i, a) => a.indexOf(s) === i && s.id !== 'home');
    heads = [...document.querySelectorAll('section h2, footer h2')].filter(h => !h.closest('#home') && !h.closest('[data-subj-pin]') && !h.closest('[data-feat-pin]') && !h.closest('[data-fc]') && !h.closest('dialog,[role="dialog"]'));
    cards = [...document.querySelectorAll('[data-rv]')].filter(el => el.offsetHeight > 140 && el.offsetWidth > 220 && !el.closest('#home') && !el.closest('[data-subj]') && !el.closest('[data-feat-sec]') && !el.closest('[data-fc]') && !el.closest('nav,header,[data-nav]') && !el.closest('[style*="position:sticky"],[style*="position: sticky"]'));
    cards.forEach(el => { const p = el.parentElement; if (p && !p.style.perspective) p.style.perspective = '1400px'; });
    dirty = true;
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, (now - t0) / 1000); t0 = now;
    const y = scrollY, dy = y - lastY; lastY = y; vel += (dy - vel) * .18;

    /* headings: gentle counter-drift */
    for (const h of heads) {
      const r = h.getBoundingClientRect(); if (r.bottom < -200 || r.top > H + 200) continue;
      const off = (r.top + r.height / 2 - H / 2) / H; h.style.translate = '0 ' + (off * -26).toFixed(1) + 'px';
    }
    /* cards: 3D lift-in from below */
    for (const el of cards) {
      const r = el.getBoundingClientRect(); if (r.top > H + 40 || r.bottom < -40) continue;
      const p = cl((H * 1.02 - r.top) / (H * .42)), e = 1 - Math.pow(1 - p, 3);
      el.style.rotate = e >= .999 ? '' : 'x ' + ((1 - e) * 12).toFixed(2) + 'deg';
      el.style.transformOrigin = el.style.transformOrigin || '50% 100%';
    }

    /* cloud deck at section boundaries */
    ctx.clearRect(0, 0, W, H);
    let best = null, bi = 0;
    for (const s of secs) { const top = s.getBoundingClientRect().top; const d = (top - H * .5) / H; const k = Math.exp(-Math.pow(d * 3, 2)); if (k > bi) { bi = k; best = top; } }
    if (false) {
      const dk = cl(Math.abs(vel) / 40, 0, 1) * .35 + .65;
      for (const p of puffs) {
        p.x += (p.v + vel * .00045 * (p.d + .3)) * dt * 6;
        if (p.x > 1.35) p.x -= 1.7; else if (p.x < -.35) p.x += 1.7;
        const par = (best - H * .5) * (.55 + p.d * 1.4);
        const cy = H * .5 + par + p.y * H * .55, sw = Math.min(W, 1400) * .55 * p.s, sh = sw * (220 / 512);
        if (cy + sh < 0 || cy - sh > H) continue;
        ctx.globalAlpha = bi * dk * (.32 + p.d * .5);
        ctx.drawImage(p.sp, p.x * W - sw / 2, cy - sh / 2, sw, sh);
      }
      ctx.globalAlpha = 1;
    }
    if (Math.abs(vel) > .2 || bi > .015) req();
  }
  function req() { if (!raf) raf = requestAnimationFrame(frame); }

  function boot() {
    if (!document.body) return setTimeout(boot, 50);
    size(); collect(); req();
    addEventListener('scroll', req, { passive: true });
    addEventListener('resize', () => { size(); collect(); req(); });
    new MutationObserver(() => { clearTimeout(boot._m); boot._m = setTimeout(collect, 300); }).observe(document.body, { childList: true, subtree: true });
    setTimeout(collect, 1500); setTimeout(collect, 4000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

export {};
