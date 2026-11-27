/* eslint-disable */
// Ported as-is from the Claude Design handoff (Fly Stable Final).
/* Fly Stable — Rental & Equipment: CX-3-style electronic flight computer.
   <fs-keypad> web component. Scroll-scrubbed sequence:
   1) reveal — the unit rises and turns into view
   2) close-up — the view moves in on the keypad while a pilot works a real flight plan
      (Wind correction → Trip time → Fuel burn), keys pressing and releasing, the dot-matrix LCD updating
   3) pull-back — full unit, facing the viewer, final result on screen
   Keys are clickable (they drive the same menu logic). No glow or particles: depth comes from bevels, key travel, shadow and a moving sheen. */
(function () {
if (customElements.get('fs-keypad')) return;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sm = t => t * t * (3 - 2 * t), seg = (p, a, b) => sm(cl((p - a) / (b - a)));
const W0 = 340, H0 = 620;

/* ---------- calculator logic (menu → form → result) ---------- */
const MENU = ['WIND CORR', 'HDG / GS', 'TRIP TIME', 'FUEL BURN'];
const FORMS = {
  0: { t: 'WIND CORR', f: [['TAS', 'KT'], ['CRS', '°'], ['W/V', '°/KT']], r: [['HDG', '090°'], ['GS', '129 KT'], ['WCA', '−5°']] },
  2: { t: 'TRIP TIME', f: [['GS', 'KT', '129'], ['DIST', 'NM']], r: [['GS', '129 KT'], ['DIST', '96 NM'], ['ETE', '0:45']] },
  3: { t: 'FUEL BURN', f: [['TIME', 'H:M', '0:45'], ['RATE', 'GPH']], r: [['TIME', '0:45'], ['RATE', '9.2 GPH'], ['FUEL', '6.9 GAL']] }
};
const SCRIPT = ['FLT', 'ENTER', '1', '4', '2', 'ENTER', '0', '9', '5', 'ENTER', '0', '5', '0', 'ENTER', '1', '8', 'ENTER',
  'FLT', '▼', '▼', 'ENTER', '9', '6', 'ENTER', 'FLT', '▼', 'ENTER', '9', '.', '2', 'ENTER'];
const S0 = { scr: 'home', mi: 0, fm: null, vals: [], ai: 0 };
function step(s, k) {
  s = { ...s, vals: s.vals.slice() };
  if (k === 'FLT') return { ...s, scr: 'menu' };
  if (k === 'CLR') { if (s.scr === 'form') { s.vals[s.ai] = ''; return s; } return { ...s, scr: 'menu' }; }
  if (s.scr === 'menu') {
    if (k === '▼') return { ...s, mi: (s.mi + 1) % MENU.length }; if (k === '▲') return { ...s, mi: (s.mi + MENU.length - 1) % MENU.length };
    if (k === 'ENTER') { const fm = FORMS[s.mi] ? s.mi : 0, F = FORMS[fm]; const vals = F.f.map(x => x[2] || ''); let ai = 0; while (F.f[ai] && F.f[ai][2]) ai++; return { ...s, scr: 'form', fm, vals, ai }; }
    return s;
  }
  if (s.scr === 'form') {
    const F = FORMS[s.fm];
    if (/^[0-9.]$/.test(k)) { if ((s.vals[s.ai] || '').length < 7) s.vals[s.ai] = (s.vals[s.ai] || '') + k; return s; }
    if (k === 'ENTER') { const lab = F.f[s.ai][0]; if (lab === 'W/V' && !s.vals[s.ai].includes('/')) { s.vals[s.ai] += '/'; return s; } if (s.ai < F.f.length - 1) return { ...s, ai: s.ai + 1 }; return { ...s, scr: 'result' }; }
    if (k === '▼') return { ...s, ai: Math.min(F.f.length - 1, s.ai + 1) }; if (k === '▲') return { ...s, ai: Math.max(0, s.ai - 1) };
    return s;
  }
  if (s.scr === 'result' && k === 'ENTER') return { ...s, scr: 'menu' };
  if (s.scr === 'home' && k === 'ENTER') return { ...s, scr: 'menu' };
  return s;
}
const STATES = [S0]; SCRIPT.forEach(k => STATES.push(step(STATES[STATES.length - 1], k)));
const PHASE = i => { const s = STATES[i]; return s.fm === 3 ? 2 : s.fm === 2 ? 1 : 0; };

/* ---------- markup ---------- */
const key = (l, c = '', t) => `<button type="button" class="k ${c}" data-k="${l}" aria-label="${t || (l === '▼' ? 'Down' : l === '▲' ? 'Up' : l === '◀' ? 'Left' : l === '▶' ? 'Right' : l)}"><span>${t || l}</span></button>`;
const CSS = `
:host{position:relative;display:block;overflow:hidden;contain:layout paint}
.stage{position:absolute;left:0;right:0;top:0;bottom:48px;perspective:1600px;overflow:hidden}
.rig{position:absolute;left:50%;top:50%;width:${W0}px;height:${H0}px;margin:${-H0 / 2}px 0 0 ${-W0 / 2}px;transform-style:preserve-3d;will-change:transform,opacity}
.drop{position:absolute;left:4%;right:4%;bottom:-40px;height:54px;border-radius:50%;background:radial-gradient(closest-side,rgba(13,32,48,.46),rgba(13,32,48,.16) 60%,rgba(13,32,48,0));transform:translateZ(-44px)}
.side{position:absolute;inset:4px -6px -11px -6px;border-radius:46px 46px 54px 54px;background:linear-gradient(90deg,#0C1217 0%,#2A343D 8%,#1A232A 50%,#2A343D 92%,#0C1217 100%);box-shadow:inset 0 -3px 5px rgba(0,0,0,.6);transform:translateZ(-18px)}
.dev{position:absolute;inset:0;border-radius:42px 42px 50px 50px;box-sizing:border-box;padding:20px 20px 22px;display:flex;flex-direction:column;gap:11px;
 background:linear-gradient(172deg,#36424C 0%,#242F38 20%,#1B242B 62%,#151C22 100%);
 box-shadow:inset 0 0 0 1px rgba(196,206,214,.30),inset 0 0 0 3px rgba(8,12,15,.55),inset 0 2px 0 3px rgba(255,255,255,.07),inset 0 -5px 8px rgba(0,0,0,.5),0 70px 90px -40px rgba(13,32,48,.7),0 26px 36px -24px rgba(13,32,48,.6)}
.tex{position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:.07;mix-blend-mode:screen;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}
.sheen{position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(112deg,rgba(255,255,255,0) 30%,rgba(255,255,255,.075) 42%,rgba(255,255,255,.16) 47%,rgba(255,255,255,.04) 53%,rgba(255,255,255,0) 62%);background-size:260% 100%}
.brand{display:flex;justify-content:space-between;align-items:baseline;padding:0 6px;font:700 9.5px/1 'Manrope',sans-serif;letter-spacing:.24em;color:#B9C3CB}
.brand b{font:800 15px/1 'Manrope',sans-serif;letter-spacing:.02em;color:#F8FAFC}.brand b i{font-style:normal;color:#F59E0B}
.bezel{border-radius:16px;padding:9px;background:linear-gradient(180deg,#05080B,#0E151A);box-shadow:inset 0 2px 7px rgba(0,0,0,.85),0 1px 0 rgba(255,255,255,.09),0 0 0 1px rgba(0,0,0,.6)}
.lcd{position:relative;height:150px;border-radius:5px;overflow:hidden;box-sizing:border-box;padding:0 0 0;color:#E6EEF2;font:600 12px/1 'JetBrains Mono',monospace;letter-spacing:.03em;
 background:linear-gradient(180deg,#071015 0%,#040A0D 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),inset 0 10px 18px rgba(0,0,0,.5)}
.lcd::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;background:linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px);background-size:3px 3px}
.lcd::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;background:linear-gradient(158deg,rgba(255,255,255,.17),rgba(255,255,255,.03) 34%,rgba(255,255,255,0) 52%)}
.st{display:flex;align-items:center;justify-content:space-between;height:17px;padding:0 9px;font-size:8.5px;letter-spacing:.14em;color:#9FB1BC;background:rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.08)}
.bat{display:inline-flex;align-items:flex-end;gap:1.5px}.bat i{display:block;width:3px;height:7px;border-radius:1px;background:#E6EEF2}
.tt{margin:7px 9px 4px;font-size:10px;letter-spacing:.16em;padding-bottom:4px;border-bottom:1px solid rgba(110,231,160,.45);color:#7EE0AA;display:flex;justify-content:space-between}
.row{display:flex;justify-content:space-between;align-items:center;height:19px;padding:0 9px;white-space:nowrap;color:#DCE6EC}
.row.on{background:rgba(74,222,128,.15);box-shadow:inset 2px 0 0 #4ADE80;color:#fff}
.row .v{font-weight:700;color:#fff}
.row .eq{font-weight:800;color:#4ADE80;margin-right:3px}
.cur{display:inline-block;width:6px;height:11px;margin-left:2px;background:#4ADE80;vertical-align:-1px;animation:bl 1s steps(1) infinite}
@keyframes bl{50%{opacity:0}}
.hint{position:absolute;left:9px;right:9px;bottom:6px;display:flex;justify-content:space-between;font-size:8px;letter-spacing:.12em;color:#7A8C97}
.menu{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
.nav{display:grid;grid-template-columns:1fr 88px 1fr;align-items:center;gap:9px}
.nav .col{display:flex;flex-direction:column;gap:8px}
.pad{position:relative;width:88px;height:88px;border-radius:50%;background:radial-gradient(circle at 50% 30%,#2F3B45,#161E25 75%);box-shadow:0 5px 0 #05090C,0 10px 14px -4px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.16),inset 0 0 0 1px rgba(0,0,0,.5)}
.pad .k{position:absolute;width:32px;height:26px;background:transparent;box-shadow:none;color:#C9D1D8;font-size:10px}
.pad .k::before{display:none}
.pad [data-k="▲"]{left:28px;top:3px}.pad [data-k="▼"]{left:28px;bottom:3px}.pad [data-k="◀"]{left:2px;top:31px}.pad [data-k="▶"]{right:2px;top:31px}
.pad .k.dn{transform:none;color:#F59E0B}
.pad .ok{position:absolute;left:24px;top:24px;width:40px;height:40px;border-radius:50%;font:800 8.5px/1 'Manrope',sans-serif;letter-spacing:.05em;background:radial-gradient(circle at 50% 28%,#FBC25A,#F59E0B 58%,#CF7F08);color:#2A1A04;box-shadow:0 3px 0 #7A4A07,0 6px 8px -2px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.5)}
.pad .ok::before{display:none}.pad .ok.dn{transform:translateY(2px);box-shadow:0 1px 0 #7A4A07,inset 0 2px 4px rgba(0,0,0,.28)}
.fn{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.num{flex:1;display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:1fr;gap:8px;min-height:0}
.k{position:relative;height:30px;border:0;padding:0;cursor:pointer;border-radius:9px 9px 12px 12px;font:700 13.5px/1 'Manrope',sans-serif;color:#EEF3F6;text-shadow:0 1px 0 rgba(0,0,0,.55);
 background:linear-gradient(180deg,#56626D 0%,#3E4A54 52%,#313C45 100%);
 box-shadow:0 4px 0 #090E12,0 8px 10px -4px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.22),inset 0 -2px 3px rgba(0,0,0,.3);
 transition:transform .08s ease-out,box-shadow .08s ease-out,filter .2s}
.num .k{height:100%}
.k::before{content:"";position:absolute;left:14%;right:14%;top:3px;height:30%;border-radius:8px;background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0));pointer-events:none}
.k span{position:relative}
.k.d{color:#E3E8EC;background:linear-gradient(180deg,#34404A 0%,#232D35 58%,#1B242B 100%);box-shadow:0 4px 0 #05090C,0 8px 10px -4px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.14),inset 0 -2px 3px rgba(0,0,0,.4)}
.k.d::before{background:linear-gradient(180deg,rgba(255,255,255,.12),rgba(255,255,255,0))}
.k.f{height:25px;font:800 8.5px/1 'Manrope',sans-serif;letter-spacing:.06em;color:#F5A524}
.menu .k{height:25px;font:800 8.5px/1 'Manrope',sans-serif;letter-spacing:.05em;color:#F5A524}
.k.op{color:#A9CBE6}
.k:hover{filter:brightness(1.1)}
.k:focus-visible{outline:2px solid #F59E0B;outline-offset:2px}
.k.dn{transform:translateY(3px);box-shadow:0 1px 0 #090E12,0 2px 4px rgba(0,0,0,.4),inset 0 2px 5px rgba(0,0,0,.35)}
.k.d.dn{box-shadow:0 1px 0 #05090C,0 2px 4px rgba(0,0,0,.4),inset 0 2px 5px rgba(0,0,0,.55)}
.foot{display:flex;justify-content:space-between;padding:0 6px;font:600 8px/1 'JetBrains Mono',monospace;letter-spacing:.2em;color:rgba(201,209,216,.5)}
.cap{position:absolute;left:18px;right:18px;bottom:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;font:600 10.5px/1.2 'Manrope',sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#607D91}
.cap span{display:flex;flex-direction:column;gap:7px;transition:color .4s}.cap span::before{content:"";height:3px;border-radius:3px;background:rgba(20,43,59,.14);transition:background .4s}
.cap span.on{color:#142B3B}.cap span.on::before{background:#F59E0B}
`;

class FSKeypad extends HTMLElement {
  connectedCallback() {
    if (this._init) return; this._init = true;
    const sh = this.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style><div class="stage"><div class="rig"><div class="drop"></div><div class="side"></div><div class="dev"><div class="tex"></div>
      <div class="brand"><b>CX<i>-</i>3</b><span>FLIGHT COMPUTER</span></div>
      <div class="bezel"><div class="lcd" aria-live="off"></div></div>
      <div class="menu">${['FLT', 'PLAN', 'TIMER', 'CALC', 'W/B'].map(l => key(l, 'd f')).join('')}</div>
      <div class="nav"><div class="col">${key('CLR', 'd f', 'BACK')}${key('CONV', 'd f', 'CONV UNIT')}</div>
        <div class="pad">${key('▲')}${key('◀')}${key('▶')}${key('▼')}<button type="button" class="k ok" data-k="ENTER" aria-label="Enter"><span>ENTER</span></button></div>
        <div class="col">${key('SET', 'd f')}${key('UNITS', 'd f', 'SET UNIT')}</div></div>
      <div class="fn">${['M', 'C', 'BKSP', '='].map(l => key(l, 'd f')).join('')}</div>
      <div class="num">${['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '±', '+'].map(l => key(l, '÷×−+±'.includes(l) ? 'op' : '')).join('')}</div>
      <div class="foot"><span>FLY STABLE · RENTAL</span><span>E6B · DGCA</span></div>
      <div class="sheen"></div></div></div></div>
      <div class="cap"><span>01 Wind correction</span><span>02 Trip time</span><span>03 Fuel burn</span></div>`;
    this.$ = s => sh.querySelector(s); this.rig = this.$('.rig'); this.sheen = this.$('.sheen'); this.lcd = this.$('.lcd'); this.caps = [...sh.querySelectorAll('.cap span')];
    this.keys = {}; sh.querySelectorAll('[data-k]').forEach(b => { (this.keys[b.dataset.k] = this.keys[b.dataset.k] || []).push(b); b.addEventListener('click', () => this.user(b.dataset.k)); });
    this.idx = -1; this.cur = { s: 1, x: 0, y: 0, rx: 30, ry: -26, o: 0 }; this.mx = this.my = 0; this.st = S0;
    this.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = this.getBoundingClientRect(); this.mx = (e.clientX - r.left) / r.width - .5; this.my = (e.clientY - r.top) / r.height - .5; this.req(); });
    this.addEventListener('pointerleave', () => { this.mx = this.my = 0; this.req(); });
    this._ro = new ResizeObserver(() => this.fit()); this._ro.observe(this);
    this._sc = () => this.req(); addEventListener('scroll', this._sc, { passive: true });
    this.fit(); this.render(S0); this.req();
  }
  disconnectedCallback() { removeEventListener('scroll', this._sc); this._ro && this._ro.disconnect(); cancelAnimationFrame(this._raf); }
  fit() { const w = this.clientWidth || 1, h = (this.clientHeight || 1) - 48; this.k = Math.max(.36, Math.min(w * .7 / W0, h * .86 / H0, 1.05)); this.hh = h; this.req(); }
  req() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.frame(); }); }
  press(k) { (this.keys[k] || []).forEach(b => { b.classList.add('dn'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('dn'), 130); }); }
  user(k) { this.press(k); this._manual = true; clearTimeout(this._mt); this._mt = setTimeout(() => { this._manual = false; }, 4000); this.st = step(this.st, k); this.render(this.st); }
  render(s) {
    let h = `<div class="st"><span>FLT</span><span>12:00</span><span class="bat"><i></i><i></i><i></i><i></i></span></div>`;
    if (s.scr === 'home') h += `<div class="tt"><span>CX-3</span><span>READY</span></div><div class="row"><span>PRESS FLT</span><span></span></div><div class="row"><span>TO START</span><span></span></div>`;
    else if (s.scr === 'menu') h += `<div class="tt"><span>FLIGHT</span><span>${s.mi + 1}/${MENU.length}</span></div>` + MENU.map((m, i) => `<div class="row${i === s.mi ? ' on' : ''}"><span>${i === s.mi ? '▸ ' : '\u00a0\u00a0'}${m}</span><span></span></div>`).join('');
    else { const F = FORMS[s.fm];
      if (s.scr === 'form') h += `<div class="tt"><span>${F.t}</span><span>INPUT</span></div>` + F.f.map(([l, u], i) => { const v = s.vals[i] || '', on = i === s.ai; return `<div class="row${on ? ' on' : ''}"><span>${l}</span><span class="v">${v}${on ? '<i class="cur"></i>' : ''} <small style="font-size:9px;opacity:.75">${u}</small></span></div>`; }).join('');
      else h += `<div class="tt"><span>${F.t}</span><span>RESULT</span></div>` + F.r.map(([l, v], i) => `<div class="row${i === F.r.length - 1 ? ' on' : ''}"><span>${l}</span><span class="v"><b class="eq">=</b>${v}</span></div>`).join(''); }
    h += `<div class="hint"><span>▲▼ SELECT</span><span>ENTER ▸</span></div>`;
    if (h !== this._last) { this.lcd.innerHTML = h; this._last = h; }
  }
  frame() {
    const r = this.getBoundingClientRect(), vh = innerHeight;
    const p = RM ? 1 : cl((vh * .95 - r.top) / (r.height + vh * .6));
    const N = SCRIPT.length, i = RM ? N : Math.round(cl((p - .2) / .58) * N);
    if (i !== this.idx && !this._manual) { if (this.idx >= 0 && i > 0 && !RM) this.press(SCRIPT[Math.max(0, i - 1)]); this.idx = i; this.st = STATES[i]; this.render(this.st); const ph = i ? PHASE(i) : -1; this.caps.forEach((c, j) => c.classList.toggle('on', j <= ph && i > 0)); }
    /* camera: reveal → close-up on keypad → pull back */
    const rev = seg(p, .02, .2), near = seg(p, .2, .32) * (1 - seg(p, .8, .92)), k = this.k;
    const sH = this.hh || 372, zFar = k * lerp(.86, 1, rev), zNear = Math.max(zFar, Math.min(k * 1.4, (sH - 14) / 430)), zoom = lerp(zFar, zNear, near);
    /* close-up frames the LCD + nav pad + upper keys (device y 40..470); LCD top pinned ~8px below the stage top */
    const yNear = 8 - sH / 2 + (H0 / 2 - 40) * zoom, yFar = lerp(70, 0, rev);
    const t = { s: zoom, y: lerp(yFar, yNear, near), rx: lerp(34, 10, rev) - 6 * near - 4 * seg(p, .82, 1) - this.my * 6, ry: lerp(-30, -8, rev) + 6 * near + 10 * seg(p, .82, 1) + this.mx * 9, o: rev };
    const c = this.cur, e = RM ? 1 : .12; for (const q in t) c[q] += (t[q] - c[q]) * e;
    this.rig.style.opacity = Math.min(1, .15 + c.o * 1.1).toFixed(3);
    this.rig.style.transform = `translateY(${c.y.toFixed(1)}px) scale(${c.s.toFixed(4)}) rotateX(${c.rx.toFixed(2)}deg) rotateY(${c.ry.toFixed(2)}deg)`;
    this.sheen.style.backgroundPosition = lerp(115, -15, cl((c.ry + 30) / 42)).toFixed(1) + '% 0';
    if (Object.keys(t).some(q => Math.abs(t[q] - c[q]) > .005)) this.req();
  }
}
customElements.define('fs-keypad', FSKeypad);
})();

export {};
