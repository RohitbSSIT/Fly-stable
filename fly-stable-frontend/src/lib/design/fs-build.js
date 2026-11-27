/* eslint-disable */
// Ported as-is from the design handoff (aircraft-build-v4.js). Only change: three.js is loaded from the npm package instead of a CDN URL.
/* Fly Stable — "The Build": scroll-driven aircraft assembly → roll-out → take-off. <fs-build> web component. */
(function () {
if (customElements.get('fs-build')) return;
// three.js comes from the bundled npm package (pinned to 0.160.0, the version the design targets).
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, seg = (x, a, b) => cl((x - a) / (b - a));
const ss = (a, b, x) => { const t = seg(x, a, b); return t * t * (3 - 2 * t); };
const eio = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const crm = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
const spline = (K, p) => { const n = K.length; if (p <= K[0][0]) return K[0][1]; if (p >= K[n - 1][0]) return K[n - 1][1]; let i = 1; while (p > K[i][0]) i++; const a = K[i - 1], b = K[i], t = (p - a[0]) / (b[0] - a[0]), A = K[Math.max(0, i - 2)][1], D = K[Math.min(n - 1, i + 1)][1]; return a[1].map((v, j) => crm(A[j], v, b[1][j], D[j], t)); };
const curve = (K, p) => spline(K.map(([q, v]) => [q, [v]]), p)[0];

class FSBuild extends HTMLElement {
  connectedCallback() {
    if (this._on) return; this._on = true;
    Object.assign(this.style, { display: 'block', position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'hidden' });
    this.hero = this.closest('[data-hero]') || document.body;
    this.RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.boot().catch(e => { console.warn('[fs-build] static fallback:', e); this.toStatic(); });
  }
  disconnectedCallback() { this._dead = true; cancelAnimationFrame(this._raf); try { this._ro && this._ro.disconnect(); this.R && this.R.dispose(); } catch (e) {} }
  toStatic() { this.hero.setAttribute('data-fs-static', ''); this.hero.style.height = '100vh'; this.overlay(1); this.loaded(); }
  loaded() { const l = this.hero.querySelector('[data-fs-loader]'); if (l) { l.style.opacity = '0'; setTimeout(() => l.style.display = 'none', 900); } }
  progress() { const r = this.hero.getBoundingClientRect(), h = r.height - innerHeight; return h > 0 ? cl(-r.top / h) : 0; }
  overlay(p, hud) {
    const H = this.hero;
    if (!this._ov) {
      this._ov = [...H.querySelectorAll('[data-fs-show]')].map(el => ({ el, r: el.dataset.fsShow.split(';').map(s => s.split(',').map(Number)) }));
      this._ticks = [...H.querySelectorAll('[data-fs-tick]')].map(el => ({ el, r: el.dataset.fsTick.split(',').map(Number) }));
      this._lb = [...H.querySelectorAll('[data-fs-lb]')]; this._pf = H.querySelector('[data-fs-fill]');
      this._hud = { gs: H.querySelector('[data-fs-gs]'), alt: H.querySelector('[data-fs-alt]'), hdg: H.querySelector('[data-fs-hdg]') };
    }
    const f = .015;
    for (const o of this._ov) {
      let a = 0; for (const [s, e] of o.r) a = Math.max(a, ss(s - f, s + f, p) * (1 - ss(e - f, e + f, p)));
      if (o.a !== undefined && Math.abs(o.a - a) < .002) continue; o.a = a;
      const s = o.el.style; s.opacity = a.toFixed(3); s.transform = `translate3d(0,${((1 - a) * 18).toFixed(1)}px,0)`;
      s.filter = a > .985 || a < .01 ? 'none' : `blur(${((1 - a) * 5).toFixed(1)}px)`; s.visibility = a < .01 ? 'hidden' : 'visible'; s.pointerEvents = a > .6 ? 'auto' : 'none';
    }
    for (const t of this._ticks) { const on = p >= t.r[0] && p < t.r[1]; if (t.on === on) continue; t.on = on; t.el.style.opacity = on ? '1' : '.5'; const d = t.el.querySelector('[data-dot]'); if (d) { d.style.background = on ? '#F59E0B' : 'transparent'; d.style.borderColor = on ? '#F59E0B' : 'rgba(20,43,59,.45)'; d.style.transform = on ? 'scale(1.3)' : 'scale(1)'; } }
    const lb = ss(.06, .1, p) * (1 - ss(.89, .93, p)); this._lb.forEach(e => e.style.transform = `scaleY(${lb.toFixed(3)})`);
    if (this._pf) this._pf.style.transform = `scaleY(${p.toFixed(4)})`;
    if (hud && this._hud.gs) { this._hud.gs.textContent = String(Math.round(hud.kt)).padStart(3, '0'); this._hud.alt.textContent = String(Math.round(hud.ft)).padStart(5, '0'); this._hud.hdg.textContent = String(Math.round(hud.hdg)).padStart(3, '0'); }
  }

  async boot() {
    const T = await import('three'); if (this._dead) return;
    const mob = Math.min(innerWidth, innerHeight) < 700 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    const low = mob || (navigator.hardwareConcurrency || 8) <= 4;
    const cv = document.createElement('canvas'); Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', opacity: '0', transition: 'opacity 1.4s cubic-bezier(.16,1,.3,1)' });
    this.appendChild(cv);
    const R = new T.WebGLRenderer({ canvas: cv, antialias: !low, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); this.R = R;
    let pr = Math.min(devicePixelRatio || 1, low ? 1.25 : 1.6); R.setPixelRatio(pr);
    R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1;
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.localClippingEnabled = true;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(46, 1, .1, 16000);
    const C = c => new T.Color(c), V = (x, y, z) => new T.Vector3(x, y, z);
    const tex = (w, h, draw, rep, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
    const noise = (g, w, h, n, a, col) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${col},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };

    /* environment */
    { const pm = new T.PMREMGenerator(R), es = new T.Scene();
      es.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({ side: T.BackSide, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 v;void main(){float h=v.y;vec3 c=mix(vec3(.42,.4,.37),vec3(.92,.9,.85),smoothstep(-.25,.25,h));c=mix(c,vec3(.62,.74,.86),smoothstep(.3,1.,h));gl_FragColor=vec4(c,1.);}' })));
      const lb = (x, y, z, w, h, d, i) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(i, i * .97, i * .9) })); m.position.set(x, y, z); es.add(m); };
      lb(0, 40, 0, 50, 1, 14, 1.3); lb(0, 12, -46, 50, 16, 1, 1.1); lb(42, 18, 0, 1, 6, 40, 1.1); lb(-42, 18, 0, 1, 6, 40, 1.1);
      scene.environment = pm.fromScene(es, .03).texture; pm.dispose(); }

    /* sky */
    const sunDir = V(-.62, .38, -.69).normalize();
    const skyM = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { sd: { value: sunDir } },
      vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 sd;varying vec3 v;void main(){vec3 d=normalize(v);float h=d.y;vec3 c=mix(vec3(.95,.91,.84),vec3(.553,.686,.769),smoothstep(0.,.2,h));c=mix(c,vec3(.27,.43,.57),smoothstep(.2,.95,h));c=mix(c,vec3(.83,.81,.77),smoothstep(0.,-.2,h));float s=max(dot(d,sd),0.);c+=vec3(1.,.84,.6)*(pow(s,6.)*.42+pow(s,300.)*1.8);gl_FragColor=vec4(c,1.);}' });
    const sky = new T.Mesh(new T.SphereGeometry(12000, 40, 20), skyM); sky.renderOrder = -1; scene.add(sky);
    scene.fog = new T.FogExp2(0xE9E1D2, .006);

    /* lights */
    const hemi = new T.HemisphereLight(0xF3EEE4, 0x7A6E5C, .55); scene.add(hemi);
    const key = new T.DirectionalLight(0xFFF6E8, 2.2); key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 260 });
    key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .03;
    scene.add(key, key.target);

    /* ---------- HANGAR ---------- */
    const HG = new T.Group(); scene.add(HG);
    const HW = 48, HD = 42, HH = 26;
    const floorT = tex(low ? 1024 : 2048, low ? 896 : 1792, (g, w, h) => {
      g.fillStyle = '#A99F8D'; g.fillRect(0, 0, w, h); noise(g, w, h, w * 30, .05, '60,55,48'); noise(g, w, h, w * 8, .08, '255,255,255');
      const sx = w / 96, sz = h / 84; g.strokeStyle = 'rgba(96,125,145,.18)'; g.lineWidth = 1;
      for (let x = 0; x <= 96; x += 4) { g.beginPath(); g.moveTo(x * sx, 0); g.lineTo(x * sx, h); g.stroke(); }
      for (let z = 0; z <= 84; z += 4) { g.beginPath(); g.moveTo(0, z * sz); g.lineTo(w, z * sz); g.stroke(); }
      g.strokeStyle = 'rgba(245,158,11,.55)'; g.lineWidth = 3 * sx / 10 + 2; g.setLineDash([22, 14]); g.strokeRect(20 * sx, 14 * sz, 56 * sx, 56 * sz); g.setLineDash([]);
      g.strokeStyle = 'rgba(29,41,53,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(48 * sx, 0); g.lineTo(48 * sx, h); g.stroke();
      g.fillStyle = 'rgba(29,41,53,.55)'; g.font = `600 ${Math.round(2.2 * sx)}px "Hanken Grotesk", Arial, sans-serif`; g.textAlign = 'center';
      g.save(); g.translate(24 * sx, 72 * sz); g.fillText('BAY 04', 0, 0); g.font = `500 ${Math.round(1 * sx)}px "JetBrains Mono", monospace`; g.fillText('FLY STABLE  ·  FINAL ASSEMBLY', 0, 1.8 * sx); g.restore();
      g.strokeStyle = 'rgba(20,43,59,.06)'; g.lineWidth = 6; for (let i = 0; i < 14; i++) { g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * .3, y + 40, w * .6, y - 30, w, y + 10); g.stroke(); }
    });
    const floor = new T.Mesh(new T.PlaneGeometry(96, 84), new T.MeshStandardMaterial({ map: floorT, roughness: .13, metalness: .06, envMapIntensity: .85 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; HG.add(floor);
    const corr = (horiz) => tex(512, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); for (let i = 0; i <= 16; i++) { gr.addColorStop(i / 16, i % 2 ? '#9FA6AB' : '#D5D9DB'); } g.fillStyle = gr; g.fillRect(0, 0, w, h); }, horiz ? [1, 30] : [30, 1]);
    const wallT = corr(false), wallM = new T.MeshStandardMaterial({ map: wallT, color: 0x8FA4B3, roughness: .48, metalness: .32, side: T.DoubleSide });
    const plane = (w, h, m, x, y, z, ry = 0, rx = 0) => { const o = new T.Mesh(new T.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); HG.add(o); return o; };
    plane(96, HH, wallM, 0, HH / 2, HD, Math.PI); plane(84, HH, wallM, -HW, HH / 2, 0, Math.PI / 2); plane(84, HH, wallM, HW, HH / 2, 0, -Math.PI / 2);
    plane(96, 6, wallM, 0, 23, -HD); plane(6, 20, wallM, -45, 10, -HD); plane(6, 20, wallM, 45, 10, -HD);
    const glow = new T.MeshBasicMaterial({ color: 0xDCE7EE });
    plane(80, 2.2, glow, 0, 20, HD - .05, Math.PI); plane(76, 2.2, glow, -HW + .05, 20, 0, Math.PI / 2); plane(76, 2.2, glow, HW - .05, 20, 0, -Math.PI / 2);
    plane(96, 84, new T.MeshStandardMaterial({ color: 0xE6E0D4, roughness: .85, metalness: .05 }), 0, HH, 0, 0, Math.PI / 2);
    for (let z = -36; z <= 36; z += 8) { const s = plane(12, 5, glow, 0, HH - .05, z + 4, 0, Math.PI / 2); s.scale.set(1, 1, 1); }
    // trusses (instanced)
    const box = new T.BoxGeometry(1, 1, 1), steel = new T.MeshStandardMaterial({ color: 0x2B4659, roughness: .4, metalness: .6 });
    const bars = []; const bar = (a, b, t) => bars.push([a, b, t]);
    for (let z = -40; z <= 40; z += 8) { bar(V(-HW, 25.4, z), V(HW, 25.4, z), .45); bar(V(-HW, 21.6, z), V(HW, 21.6, z), .45);
      for (let x = -HW; x < HW; x += 4) { bar(V(x, 21.6, z), V(x, 25.4, z), .18); bar(V(x, 21.6, z), V(x + 4, 25.4, z), .14); } }
    for (let x = -40; x <= 40; x += 10) bar(V(x, 25.4, -HD), V(x, 25.4, HD), .3);
    bar(V(-HW + .8, 18.6, -HD), V(-HW + .8, 18.6, HD), .7); bar(V(HW - .8, 18.6, -HD), V(HW - .8, 18.6, HD), .7);
    const BI = new T.InstancedMesh(box, steel, bars.length), m4 = new T.Matrix4(), q4 = new T.Quaternion(), up = V(0, 1, 0);
    bars.forEach(([a, b, t], i) => { const d = b.clone().sub(a), L = d.length(); q4.setFromUnitVectors(V(0, 0, 1), d.normalize()); m4.compose(a.clone().add(b).multiplyScalar(.5), q4, V(t, t, L)); BI.setMatrixAt(i, m4); });
    HG.add(BI);
    { const colM = new T.MeshStandardMaterial({ color: 0x142B3B, roughness: .45, metalness: .5 }), CI = new T.InstancedMesh(box, colM, 22); let ci = 0; for (let z = -40; z <= 40; z += 8) for (const x of [-46.6, 46.6]) { m4.compose(V(x, 11, z), q4.identity(), V(1.4, 22, 1.4)); CI.setMatrixAt(ci++, m4); } CI.castShadow = true; HG.add(CI);
      const railM = new T.MeshStandardMaterial({ color: 0xF59E0B, roughness: .5, metalness: .3 }); for (const x of [-45.6, 45.6]) { const r = new T.Mesh(new T.BoxGeometry(.12, .12, 82), railM); r.position.set(x, 1.1, 0); HG.add(r); } }
    const lampG = new T.CylinderGeometry(.55, .75, .5, 16), lampM = new T.MeshBasicMaterial({ color: 0xFFF4DE });
    const lamps = new T.InstancedMesh(lampG, lampM, 33); let li = 0; for (let z = -40; z <= 40; z += 8) for (const x of [-22, 0, 22]) { m4.makeTranslation(x, 21.2, z); lamps.setMatrixAt(li++, m4); } lamps.count = li; HG.add(lamps);
    // light shafts
    const shaftT = tex(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,228,176,.95)'); gr.addColorStop(1, 'rgba(255,228,176,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, w, h); });
    const shaftM = new T.MeshBasicMaterial({ map: shaftT, transparent: true, opacity: .26, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
    const shafts = []; for (let z = -28; z <= 36; z += 16) { const s = new T.Mesh(new T.PlaneGeometry(10, 30), shaftM); s.position.set(3, 12, z + 4); s.rotation.set(0, .5, -.18); HG.add(s); shafts.push(s); }
    // doors
    const doorT = corr(true), doorM = new T.MeshStandardMaterial({ map: doorT, color: 0xC2C8CC, roughness: .45, metalness: .5 });
    const bandM = new T.MeshStandardMaterial({ color: 0x142B3B, roughness: .5, metalness: .3 });
    const doors = []; for (let i = 0; i < 6; i++) { const g = new T.Group(), side = i < 3 ? -1 : 1, k = i < 3 ? 2 - i : i - 3;
      const pnl = new T.Mesh(new T.BoxGeometry(14, 20, .5), doorM); pnl.position.y = 10; pnl.castShadow = true; g.add(pnl);
      const bd = new T.Mesh(new T.BoxGeometry(14, 1.2, .55), bandM); bd.position.y = 4; g.add(bd);
      const x0 = -35 + i * 14; g.position.set(x0, 0, -HD - .4 - k * .6); g.userData = { x0, x1: side * (50 + 7 + k * 1.2) }; HG.add(g); doors.push(g); }
    // crane
    const crane = new T.Group(); HG.add(crane);
    const navyM = new T.MeshStandardMaterial({ color: 0x142B3B, roughness: .45, metalness: .5 }), goldM = new T.MeshStandardMaterial({ color: 0xF59E0B, roughness: .4, metalness: .3 });
    const bridge = new T.Mesh(new T.BoxGeometry(94, 1.3, 1.5), navyM); bridge.position.y = 19.4; crane.add(bridge);
    for (const sx of [-1, 1]) { const e = new T.Mesh(new T.BoxGeometry(1.6, 1.4, 2.6), goldM); e.position.set(sx * 46.4, 19.4, 0); crane.add(e); }
    const trolley = new T.Mesh(new T.BoxGeometry(2.6, 1.2, 2.4), navyM); trolley.position.y = 18.4; crane.add(trolley);
    const cable = new T.Mesh(new T.CylinderGeometry(.04, .04, 1, 6), steel); crane.add(cable);
    const hook = new T.Mesh(new T.BoxGeometry(.7, .8, .7), goldM); crane.add(hook);
    // scaffolds
    const scaff = [-1, 1].map(sx => { const g = new T.Group(); HG.add(g); const b2 = [];
      for (const z of [-8, 5]) { for (const dx of [0, 1.8]) for (const dz of [0, 2.4]) b2.push([V(sx * (4.6 + dx), 0, z + dz), V(sx * (4.6 + dx), 7.4, z + dz), .1]);
        for (const y of [2.5, 5, 7.4]) { b2.push([V(sx * 4.6, y, z), V(sx * 4.6, y, z + 2.4), .08]); b2.push([V(sx * 6.4, y, z), V(sx * 6.4, y, z + 2.4), .08]); b2.push([V(sx * 4.6, y, z), V(sx * 6.4, y, z), .08]); } }
      const I = new T.InstancedMesh(box, steel, b2.length); b2.forEach(([a, b, t], i) => { const d = b.clone().sub(a), L = d.length(); q4.setFromUnitVectors(V(0, 0, 1), d.normalize()); m4.compose(a.clone().add(b).multiplyScalar(.5), q4, V(t, t, L)); I.setMatrixAt(i, m4); }); g.add(I);
      for (const z of [-8, 5]) for (const y of [5, 7.4]) { const pl = new T.Mesh(new T.BoxGeometry(1.9, .12, 2.5), new T.MeshStandardMaterial({ color: 0xE9E1D2, roughness: .7 })); pl.position.set(sx * 5.5, y, z + 1.2); pl.castShadow = true; g.add(pl); }
      return g; });
    // crew
    const crew = []; { const suit = new T.MeshStandardMaterial({ color: 0x23394A, roughness: .8 }), skin = new T.MeshStandardMaterial({ color: 0xC4A184, roughness: .7 }), helm = new T.MeshStandardMaterial({ color: 0xF8F7F2, roughness: .4 });
      const P = [[-9, -6, -9, 6], [9, -14, 9, -2], [-6, 12, -12, 12], [7, 8, 14, 14], [-14, -2, -14, -16], [12, -16, 4, -22], [-3, -24, 4, -24], [16, 2, 16, 12], [-17, 10, -10, 18], [2, 17, -4, 22]];
      const vestM = new T.MeshStandardMaterial({ color: 0xF59E0B, roughness: .6, emissive: 0x3A2400 });
      for (const [ax, az, bx, bz] of (low ? P.slice(0, 6) : P)) { const g = new T.Group();
        const body = new T.Mesh(new T.CapsuleGeometry(.24, 1.0, 4, 8), suit); body.position.y = .85; g.add(body);
        const vest = new T.Mesh(new T.CylinderGeometry(.27, .27, .42, 10), vestM); vest.position.y = 1.15; g.add(vest);
        const head = new T.Mesh(new T.SphereGeometry(.15, 10, 8), skin); head.position.y = 1.72; g.add(head);
        const h2 = new T.Mesh(new T.SphereGeometry(.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), helm); h2.position.y = 1.76; g.add(h2);
        g.traverse(o => o.castShadow = true); HG.add(g); crew.push({ g, a: V(ax, 0, az), b: V(bx, 0, bz), ph: Math.random() * 6, sp: .12 + Math.random() * .1 }); } }
    // dust
    const DN = low ? 260 : 700, dg = new T.BufferGeometry(), dp = new Float32Array(DN * 3); for (let i = 0; i < DN; i++) { dp[i * 3] = (Math.random() - .5) * 80; dp[i * 3 + 1] = Math.random() * 20; dp[i * 3 + 2] = (Math.random() - .5) * 76; }
    dg.setAttribute('position', new T.BufferAttribute(dp, 3));
    const dotT = tex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
    const dust = new T.Points(dg, new T.PointsMaterial({ map: dotT, size: .12, transparent: true, opacity: .55, depthWrite: false, blending: T.AdditiveBlending, color: 0xFFF6E2 })); HG.add(dust);

    /* ---------- OUTSIDE ---------- */
    const ground = new T.Mesh(new T.PlaneGeometry(30000, 30000), new T.MeshStandardMaterial({ color: 0x7F876C, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.05; ground.receiveShadow = true; scene.add(ground);
    const apron = new T.Mesh(new T.PlaneGeometry(200, 120), new T.MeshStandardMaterial({ color: 0xCBC7BE, roughness: .85, map: tex(512, 512, (g, w, h) => { g.fillStyle = '#CBC7BE'; g.fillRect(0, 0, w, h); noise(g, w, h, 60000, .07, '40,40,40'); g.strokeStyle = 'rgba(80,80,80,.25)'; for (let i = 0; i < w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }, [4, 2.4]) }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(0, -.01, -HD - 60); apron.receiveShadow = true; scene.add(apron);
    const RL = 4400, rwyT = tex(256, 512, (g, w, h) => { g.fillStyle = '#6B6E71'; g.fillRect(0, 0, w, h); noise(g, w, h, 30000, .12, '20,20,20'); noise(g, w, h, 8000, .1, '200,200,200'); g.fillStyle = '#EDEDE8'; g.fillRect(8, 0, 6, h); g.fillRect(w - 14, 0, 6, h); g.fillRect(w / 2 - 3, 40, 6, 200); }, [1, RL / 60]);
    const rwy = new T.Mesh(new T.PlaneGeometry(46, RL), new T.MeshStandardMaterial({ map: rwyT, roughness: .9 })); rwy.rotation.x = -Math.PI / 2; rwy.position.set(0, .01, -120 - RL / 2); rwy.receiveShadow = true; scene.add(rwy);
    const thrT = tex(512, 340, (g, w, h) => { g.fillStyle = '#6B6E71'; g.fillRect(0, 0, w, h); noise(g, w, h, 20000, .12, '20,20,20'); g.fillStyle = '#EDEDE8'; for (let i = 0; i < 12; i++) g.fillRect(40 + i * 36, 10, 20, 150); g.font = '700 120px Arial, sans-serif'; g.textAlign = 'center'; g.save(); g.translate(w / 2, 300); g.scale(1, -1); g.rotate(Math.PI); g.restore(); g.save(); g.translate(w / 2, 200); g.rotate(Math.PI); g.fillText('09', 0, -40); g.restore(); });
    const thr = new T.Mesh(new T.PlaneGeometry(46, 30), new T.MeshStandardMaterial({ map: thrT, roughness: .9 })); thr.rotation.x = -Math.PI / 2; thr.position.set(0, .02, -136); scene.add(thr);
    const taxi = new T.Mesh(new T.PlaneGeometry(.35, 80), new T.MeshBasicMaterial({ color: 0xE2B24A })); taxi.rotation.x = -Math.PI / 2; taxi.position.set(0, .03, -HD - 40); scene.add(taxi);
    const edgeM = new T.MeshBasicMaterial({ color: 0xFFF1CF }), edges = new T.InstancedMesh(new T.SphereGeometry(.22, 8, 6), edgeM, 180); for (let i = 0; i < 90; i++) for (const sx of [-1, 1]) { m4.makeTranslation(sx * 24, .25, -125 - i * 48); edges.setMatrixAt(i * 2 + (sx > 0), m4); } scene.add(edges);
    // distant hills
    { const hg = new T.BufferGeometry(), N = 120, pos = []; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, r = 9000, h = 180 + 160 * Math.sin(a * 5) * Math.sin(a * 3.3) + 90 * Math.sin(a * 11); pos.push(Math.cos(a) * r, -10, Math.sin(a) * r, Math.cos(a) * r, Math.max(40, h), Math.sin(a) * r); }
      const idx = []; for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } hg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); hg.setIndex(idx); hg.computeVertexNormals();
      scene.add(new T.Mesh(hg, new T.MeshBasicMaterial({ color: 0xB9BFB8, side: T.DoubleSide }))); }
    // clouds
    const puffT = tex(256, 256, (g, w) => { for (let i = 0; i < 22; i++) { const x = w * (.22 + Math.random() * .56), y = w * (.4 + Math.random() * .3), r = w * (.1 + Math.random() * .18), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); } });
    const clouds = new T.Group(); scene.add(clouds);
    for (let i = 0, n = low ? 80 : 170; i < n; i++) { const m = new T.SpriteMaterial({ map: puffT, color: new T.Color().setHSL(.1, .25, .92 + Math.random() * .08), transparent: true, opacity: .95, depthWrite: false }), s = new T.Sprite(m);
      const deck = i < n * .78; s.position.set((Math.random() - .5) * 5000, deck ? 470 + Math.random() * 70 : 1100 + Math.random() * 400, -1600 - Math.random() * 8200); const k = deck ? 420 + Math.random() * 520 : 600 + Math.random() * 600; s.scale.set(k * 1.8, k * (deck ? .7 : .35), 1); clouds.add(s); }

    /* ---------- AIRCRAFT ---------- */
    const AC = new T.Group(), BODY = new T.Group(); AC.add(BODY); scene.add(AC);
    const Y0 = 3.9, ZN = -19, ZB0 = -14, ZB1 = 11, ZT = 19.2, RF = 2;
    const rF = z => { if (z < ZB0) { const u = (ZB0 - z) / (ZB0 - ZN); return RF * Math.pow(Math.max(0, 1 - Math.pow(u, 2.3)), .5); } if (z > ZB1) { const u = (z - ZB1) / (ZT - ZB1); return lerp(RF, .26, Math.pow(u, 1.1)); } return RF; };
    const cF = z => { if (z < ZB0) { const u = (ZB0 - z) / (ZB0 - ZN); return -.42 * u * u; } if (z > ZB1) { const u = (z - ZB1) / (ZT - ZB1); return 1.5 * Math.pow(u, 1.7); } return 0; };
    const tube = (rf, cf, z0, z1, nz, ns, p0 = 0, pl = Math.PI * 2, dr = 0) => { const pos = [], uv = [], idx = [];
      for (let i = 0; i <= nz; i++) { const z = lerp(z0, z1, i / nz), r = rf(z) + dr, c = cf(z); for (let j = 0; j <= ns; j++) { const a = p0 + pl * j / ns; pos.push(r * Math.cos(a), c + r * Math.sin(a), z); uv.push(j / ns, i / nz); } }
      for (let i = 0; i < nz; i++) for (let j = 0; j < ns; j++) { const a = i * (ns + 1) + j, b = a + ns + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
    const naca = (x, t) => 5 * t * (.2969 * Math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x * x * x - .1036 * x * x * x * x);
    const loft = o => { const pos = [], idx = [], H = 14, M = 2 * H, n = o.n || 10;
      for (let k = 0; k <= n; k++) { const s = k / n, c = lerp(o.cr, o.ct, s), t = lerp(o.tr, o.tt, s), zl = o.z0 + o.sw * s;
        for (let i = 0; i <= M; i++) { const up = i <= H, q = up ? 1 - i / H : (i - H) / H, x = .5 * (1 - Math.cos(Math.PI * q)), th = (up ? 1 : -1) * naca(Math.max(x, 1e-4), t) * c, z = zl + x * c;
          if (o.v) pos.push(th, o.y0 + s * o.span, z); else pos.push(o.sg * (o.x0 + s * o.span), o.y0 + s * o.span * o.dh + th, z); } }
      for (let k = 0; k < n; k++) for (let i = 0; i < M; i++) { const a = k * (M + 1) + i, b = a + M + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const base = n * (M + 1); for (let i = 1; i < H; i++) idx.push(base + i, base + M - i, base + i + 1);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };

    const primer = C(0xC8CBA9), white = C(0xF3F4F2);
    const skinPlane = new T.Plane(V(0, 0, -1), -30), wingPL = new T.Plane(V(1, 0, 0), 0), wingPR = new T.Plane(V(-1, 0, 0), 0), tailP = new T.Plane(V(0, -1, 0), 0), paintP = new T.Plane(V(0, 0, -1), -30);
    const mkSkin = planes => new T.MeshPhysicalMaterial({ color: primer.clone(), metalness: .55, roughness: .42, clearcoat: 0, clearcoatRoughness: .2, clippingPlanes: planes, side: T.DoubleSide, envMapIntensity: 1.1 });
    const skinM = mkSkin([skinPlane]), wingLM = mkSkin([wingPL]), wingRM = mkSkin([wingPR]), tailM = mkSkin([tailP]), finM = mkSkin([tailP]);
    const skins = [skinM, wingLM, wingRM, tailM];
    const fus = new T.Mesh(tube(rF, cF, ZN, ZT, 170, 64), skinM); fus.castShadow = true; BODY.add(fus);
    const WING = { x0: 1.5, span: 15.7, cr: 6.6, ct: 1.6, z0: -2.8, sw: 7.3, y0: Y0 - 1.3, dh: .09, tr: .15, tt: .11 };
    const wingAt = (s, u) => [WING.x0 + s * WING.span, WING.y0 + s * WING.span * WING.dh, WING.z0 + WING.sw * s + u * lerp(WING.cr, WING.ct, s)];
    const wL = new T.Mesh(loft({ ...WING, sg: -1 }), wingLM), wR = new T.Mesh(loft({ ...WING, sg: 1 }), wingRM); wL.castShadow = wR.castShadow = true; BODY.add(wL, wR);
    for (const sg of [-1, 1]) { const tip = wingAt(1, 0); const wl = new T.Mesh(loft({ v: 1, y0: 0, span: 2.3, cr: 1.5, ct: .5, z0: 0, sw: 1.3, tr: .1, tt: .08, n: 4 }), sg < 0 ? wingLM : wingRM); wl.position.set(sg * tip[0], tip[1], tip[2] + .1); wl.rotation.z = -sg * .18; BODY.add(wl); }
    const STAB = { x0: .3, span: 6.2, cr: 3.7, ct: 1.4, z0: 14.4, sw: 3.6, y0: Y0 + .75, dh: .1, tr: .11, tt: .1, n: 6 };
    BODY.add(new T.Mesh(loft({ ...STAB, sg: -1 }), tailM), new T.Mesh(loft({ ...STAB, sg: 1 }), tailM));
    const fin = new T.Mesh(loft({ v: 1, y0: Y0 + 1.65, span: 6.3, cr: 5.8, ct: 2.1, z0: 12.3, sw: 4.4, tr: .12, tt: .1, n: 6 }), finM); fin.castShadow = true; BODY.add(fin);
    const logoT = tex(256, 256, (g, w) => { g.fillStyle = '#F59E0B'; g.font = '700 120px "Hanken Grotesk", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FS', w / 2, w / 2 + 6); g.strokeStyle = '#F59E0B'; g.lineWidth = 8; g.beginPath(); g.arc(w / 2, w / 2, 112, 0, Math.PI * 2); g.stroke(); });
    const logoM = new T.MeshBasicMaterial({ map: logoT, transparent: true, opacity: 0, depthWrite: false });
    
    // livery
    const navyLiv = new T.MeshPhysicalMaterial({ color: 0x142B3B, roughness: .3, metalness: .2, clearcoat: .8, clippingPlanes: [paintP], side: T.DoubleSide });
    const goldLiv = new T.MeshPhysicalMaterial({ color: 0xF59E0B, roughness: .3, metalness: .4, clearcoat: .8, clippingPlanes: [paintP], side: T.DoubleSide });
    BODY.add(new T.Mesh(tube(rF, cF, ZB0 - 3.2, ZB1 + 4.5, 90, 28, -Math.PI / 2 - 1.18, 2.36, .012), navyLiv));
    for (const p0 of [-.16, Math.PI + .1]) BODY.add(new T.Mesh(tube(rF, cF, ZB0 - 2.4, ZB1 + 4, 90, 2, p0, .06, .014), goldLiv));
    const glassM = new T.MeshPhysicalMaterial({ color: 0x1A2A37, roughness: .05, metalness: .6, clearcoat: 1, clippingPlanes: [paintP], side: T.DoubleSide });
    BODY.add(new T.Mesh(tube(rF, cF, -17.75, -16.85, 8, 24, .42, Math.PI - .84, .016), glassM));
    const pw = new T.InstancedMesh(new T.BoxGeometry(.06, .36, .25), glassM, 64); { let k = 0; for (let z = -12.6; z < 10.4 && k < 62; z += .76) for (const sg of [1, -1]) { const e = .26; m4.compose(V(sg * Math.cos(e) * 2.006, Math.sin(e) * 2.006, z), new T.Quaternion().setFromEuler(new T.Euler(0, 0, sg * e)), V(1, 1, 1)); pw.setMatrixAt(k++, m4); } pw.count = k; } BODY.add(pw);
    // engines
    const engines = [];
    const nacR = z => { const u = z / 4.4; return u < .2 ? lerp(.8, .97, Math.sin(u / .2 * Math.PI / 2)) : lerp(.97, .5, Math.pow((u - .2) / .8, 1.6)); };
    const nacM = new T.MeshPhysicalMaterial({ color: 0xE9EAE8, metalness: .55, roughness: .3, clearcoat: .6, side: T.DoubleSide });
    const darkM = new T.MeshStandardMaterial({ color: 0x232A30, roughness: .5, metalness: .6, side: T.DoubleSide });
    const lipM = new T.MeshStandardMaterial({ color: 0xD3D8DC, metalness: 1, roughness: .18 });
    for (const sg of [-1, 1]) { const s = (5.8 - WING.x0) / WING.span, w = wingAt(s, 0), g = new T.Group(); g.position.set(sg * w[0], w[1] - 1.4, w[2] - 2.6);
      const n = new T.Mesh(tube(nacR, () => 0, 0, 4.4, 30, 40), nacM); n.castShadow = true; g.add(n);
      g.add(new T.Mesh(tube(() => .76, () => 0, .02, .7, 2, 32), darkM));
      const lip = new T.Mesh(new T.TorusGeometry(.79, .05, 8, 40), lipM); g.add(lip);
      const fan = new T.Group(); fan.position.z = .62; g.add(fan);
      const sp = new T.Mesh(new T.ConeGeometry(.24, .5, 20), new T.MeshStandardMaterial({ color: 0x2A3136, metalness: .8, roughness: .3 })); sp.rotation.x = -Math.PI / 2; sp.position.z = -.12; fan.add(sp);
      const bl = new T.InstancedMesh(new T.BoxGeometry(.05, .56, .2), new T.MeshStandardMaterial({ color: 0x8C949A, metalness: .9, roughness: .25 }), 22); for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; m4.compose(V(Math.cos(a) * .44, Math.sin(a) * .44, 0), new T.Quaternion().setFromEuler(new T.Euler(0, .5, a - Math.PI / 2)), V(1, 1, 1)); bl.setMatrixAt(i, m4); } fan.add(bl);
      const ex = new T.Mesh(new T.ConeGeometry(.34, 1, 20), darkM); ex.rotation.x = Math.PI / 2; ex.position.z = 4.75; g.add(ex);
      const py = new T.Mesh(new T.BoxGeometry(.32, 1.0, 3.4), nacM); py.position.set(0, 1.05, 2.0); g.add(py);
      BODY.add(g); engines.push({ g, fan, sg, home: g.position.clone() }); }
    // gear
    const tyreM = new T.MeshStandardMaterial({ color: 0x1C1F22, roughness: .85 }), hubM = new T.MeshStandardMaterial({ color: 0xC9CED2, metalness: .9, roughness: .3 }), strutM = new T.MeshStandardMaterial({ color: 0xD9DCDD, metalness: .8, roughness: .3 });
    const wheels = [], gears = [];
    const mkWheel = (r, w) => { const g = new T.Group(); const t = new T.Mesh(new T.CylinderGeometry(r, r, w, 24), tyreM); t.rotation.z = Math.PI / 2; t.castShadow = true; g.add(t); const h = new T.Mesh(new T.CylinderGeometry(r * .55, r * .55, w + .02, 16), hubM); h.rotation.z = Math.PI / 2; g.add(h); return g; };
    for (const sg of [-1, 1]) { const piv = new T.Group(); piv.position.set(sg * 3.8, 2.7, 1.3); BODY.add(piv);
      const st = new T.Mesh(new T.CylinderGeometry(.13, .13, 2.15, 10), strutM); st.position.y = -1.05; piv.add(st);
      for (const dx of [-.33, .33]) { const w = mkWheel(.62, .36); w.position.set(dx, -2.1, 0); piv.add(w); wheels.push({ w, r: .62 }); }
      gears.push({ piv, ax: 'z', sg }); }
    { const piv = new T.Group(); piv.position.set(0, 1.85, -14.4); BODY.add(piv); const st = new T.Mesh(new T.CylinderGeometry(.1, .1, 1.5, 10), strutM); st.position.y = -.72; piv.add(st);
      for (const dx of [-.22, .22]) { const w = mkWheel(.4, .24); w.position.set(dx, -1.45, 0); piv.add(w); wheels.push({ w, r: .4 }); } gears.push({ piv, ax: 'x', sg: 1 }); }
    // lights
    const glowSprite = (col, s) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: dotT, color: col, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })); sp.scale.set(s, s, 1); return sp; };
    const tipL = wingAt(1, .1), navL = [];
    for (const [pos, col, s] of [[[-tipL[0] - .1, tipL[1], tipL[2]], 0xFF3B30, 1.1], [[tipL[0] + .1, tipL[1], tipL[2]], 0x34C759, 1.1], [[0, Y0 + 1.9, ZT + .1], 0xFFFFFF, .9]]) { const sp = glowSprite(col, s); sp.position.set(...pos); BODY.add(sp); navL.push(sp); }
    const beacons = [[0, Y0 + 2.08, 1], [0, Y0 - 2.08, 3]].map(p => { const sp = glowSprite(0xFF4530, 1.6); sp.position.set(...p); BODY.add(sp); return sp; });
    const strobes = [-1, 1].map(sg => { const sp = glowSprite(0xFFFFFF, 3.2); sp.position.set(sg * (tipL[0] + .2), tipL[1], tipL[2] + .4); BODY.add(sp); return sp; });

    /* ---------- SKELETON + BLUEPRINT ---------- */
    const frameM = new T.MeshStandardMaterial({ color: 0xC8CBA9, metalness: .55, roughness: .45 });
    const rings = []; for (let z = -17.6; z <= 18.4; z += .82) rings.push(z);
    const RI = new T.InstancedMesh(new T.TorusGeometry(1, .03, 5, 44), frameM, rings.length); RI.castShadow = true; BODY.add(RI);
    const NSTR = 18, STI = new T.InstancedMesh(box, frameM, NSTR); BODY.add(STI);
    const keel = new T.Mesh(new T.BoxGeometry(.4, .18, 1), frameM); BODY.add(keel);
    const ribs = []; for (let k = 0; k <= 10; k++) ribs.push(k / 10);
    const RBI = new T.InstancedMesh(box, frameM, ribs.length * 2); BODY.add(RBI);
    const spars = []; for (const sg of [-1, 1]) for (const u of [.15, .66]) { const m = new T.Mesh(box, frameM); m.castShadow = true; BODY.add(m); spars.push({ m, sg, u }); }
    const jigs = new T.Group(); BODY.add(jigs);
    for (const z of [-9, -1, 7]) { const p = new T.Mesh(new T.BoxGeometry(1.8, 1.6, 1.4), navyM); p.position.set(0, .8, z); jigs.add(p); const sad = new T.Mesh(new T.TorusGeometry(2.1, .14, 6, 24, Math.PI * .6), navyM); sad.rotation.z = -Math.PI * .8; sad.position.set(0, Y0, z); jigs.add(sad); }
    // blueprint lines on floor
    const bpPts = []; const pushLoop = arr => { for (let i = 0; i < arr.length - 1; i++) bpPts.push(arr[i], arr[i + 1]); };
    { const L = [], Rr = []; for (let z = ZN; z <= ZT; z += .4) { L.push(V(-rF(z), .03, z)); Rr.push(V(rF(z), .03, z)); } pushLoop(L); pushLoop(Rr);
      for (const sg of [-1, 1]) { const a = wingAt(0, 0), b = wingAt(1, 0), c = wingAt(1, 1), d = wingAt(0, 1); pushLoop([V(sg * a[0], .03, a[2]), V(sg * b[0], .03, b[2]), V(sg * c[0], .03, c[2]), V(sg * d[0], .03, d[2])]);
        const s0 = [STAB.x0, STAB.z0], s1 = [STAB.x0 + STAB.span, STAB.z0 + STAB.sw]; pushLoop([V(sg * s0[0], .03, s0[1]), V(sg * s1[0], .03, s1[1]), V(sg * s1[0], .03, s1[1] + STAB.ct), V(sg * s0[0], .03, s0[1] + STAB.cr)]);
        const e = (5.8 - WING.x0) / WING.span, ew = wingAt(e, 0); pushLoop([V(sg * (ew[0] - .97), .03, ew[2] - 2.6), V(sg * (ew[0] - .97), .03, ew[2] + 1.8), V(sg * (ew[0] + .97), .03, ew[2] + 1.8), V(sg * (ew[0] + .97), .03, ew[2] - 2.6), V(sg * (ew[0] - .97), .03, ew[2] - 2.6)]); }
      for (const z of rings) if (Math.round(z * 10) % 33 < 9) bpPts.push(V(-rF(z) - .5, .03, z), V(-rF(z) - 1.1, .03, z));
      bpPts.push(V(-20, .03, -21), V(20, .03, -21), V(-20, .03, 21.5), V(20, .03, 21.5)); }
    const bpG = new T.BufferGeometry().setFromPoints(bpPts), bpM = new T.LineBasicMaterial({ color: 0x1F3E54, transparent: true, opacity: .9 });
    const bp = new T.LineSegments(bpG, bpM); scene.add(bp);
    const clG = new T.BufferGeometry().setFromPoints([V(0, .035, -26), V(0, .035, 26)]), clM = new T.LineDashedMaterial({ color: 0xF59E0B, dashSize: 1.2, gapSize: .7, transparent: true }); const clL = new T.Line(clG, clM); clL.computeLineDistances(); scene.add(clL);

    /* ---------- TIMELINE ---------- */
    const camK = [
      [0, [-27, 1.5, 34, -4, 6, -4, 50]], [.045, [-8, 9, 33, -10, 1, 0, 54]], [.1, [25, 20.2, 17, -4, 1.4, 0, 50]], [.2, [31, 14, 4, 0, 3, 0, 46]], [.3, [18, 9.5, -26, 0, 4, -2, 44]],
      [.4, [-21, 7, -21, 0, 4, 0, 42]], [.5, [-31, 4.4, 5, 0, 4, 2, 40]], [.57, [-12.5, 2.4, -24, 0, 4.2, -6, 38]], [.635, [-4.4, 5.6, -23.2, 0, 4.5, -16.6, 34]],
      [.69, [6, 7.5, 31, 0, 5, -30, 46]], [.75, [-15, 4.6, 8, 0, 4, -22, 44]], [.81, [-32, 6.5, -4, 0, 4, -10, 40]], [.86, [-33, 3, 6, 0, 5.5, -8, 40]],
      [.9, [-30, 12, 40, 0, 7, -4, 42]], [.95, [62, 4, 22, 0, 3, 5, 34]], [1, [63, 2.2, 17, 0, 3.4, 10, 32]]];
    const acK = [[0, [0, 0]], [.72, [0, 0]], [.8, [-320, 0]], [.855, [-1350, 0]], [.875, [-1900, 9]], [.9, [-2700, 80]], [.95, [-4300, 430]], [1, [-6100, 770]]];
    const ktK = [[.72, 0], [.8, 22], [.855, 142], [.9, 175], [1, 250]];
    const ptr = { x: 0, y: 0, tx: 0, ty: 0 }; addEventListener('pointermove', e => { ptr.tx = e.clientX / innerWidth - .5; ptr.ty = e.clientY / innerHeight - .5; }, { passive: true });
    const hud = { kt: 0, ft: 0, hdg: 90 };
    const tmpQ = new T.Quaternion(), tmpE = new T.Euler(), off = V(0, 0, 0), tg = V(0, 0, 0), keyIn = V(.55, .72, .32).normalize(), kd = V(0, 0, 0);
    let lastZ = 0, roll = 0;
    const update = (p, dt, t) => {
      // aircraft path
      const [az, ay] = p <= .72 ? [0, 0] : spline(acK, p); AC.position.set(0, Math.max(0, ay), Math.min(0, az));
      const e2 = .004, [bz, by] = spline(acK, Math.min(1, p + e2)); let pitch = p > .85 ? cl(Math.atan2(by - ay, Math.max(1, az - bz)) * 1.1, 0, .2) : 0; pitch = Math.max(pitch, .13 * ss(.858, .872, p) * (1 - ss(.9, .95, p)));
      BODY.rotation.x = pitch; BODY.position.y = 0; roll = Math.sin(t * .4) * .02 * ss(.9, .95, p); BODY.rotation.z = roll;
      const dz = AC.position.z - lastZ; lastZ = AC.position.z; for (const w of wheels) w.w.rotation.x += dz / w.r;
      // build stages
      const bpD = Math.max(ss(0, .07, p), Math.min(1, t / 3.2)); bpG.setDrawRange(0, Math.floor(bpPts.length * bpD / 2) * 2); bpM.opacity = .9 * (1 - ss(.36, .5, p)); clM.opacity = .9 * (1 - ss(.36, .5, p)); bp.visible = clL.visible = p < .52;
      const fr = seg(p, .06, .24); rings.forEach((z, i) => { const k = ss(i / rings.length * .8, i / rings.length * .8 + .2, fr), r = rF(z) - .02; m4.compose(V(0, Y0 + cF(z) + (1 - k) * 7, z), tmpQ.identity(), V(r * Math.max(k, .001), r * Math.max(k, .001), 1)); RI.setMatrixAt(i, m4); }); RI.instanceMatrix.needsUpdate = true;
      const sl = ss(.14, .3, p); for (let i = 0; i < NSTR; i++) { const a = i / NSTR * Math.PI * 2, L = 25 * sl + .001; m4.compose(V(Math.cos(a) * 1.98, Y0 + Math.sin(a) * 1.98, ZB0 + L / 2), tmpQ.identity(), V(.07, .07, L)); STI.setMatrixAt(i, m4); } STI.instanceMatrix.needsUpdate = true;
      keel.scale.z = 33 * sl + .001; keel.position.set(0, Y0 - 1.7, ZN + 2 + keel.scale.z / 2);
      const sp = ss(.16, .27, p); for (const s of spars) { const a = wingAt(0, s.u), b = wingAt(Math.max(.001, sp), s.u), A = V(s.sg * a[0], a[1], a[2]), B = V(s.sg * b[0], b[1], b[2]), d = B.clone().sub(A), L = d.length(); s.m.position.copy(A).add(B).multiplyScalar(.5); s.m.quaternion.setFromUnitVectors(V(0, 0, 1), d.normalize()); s.m.scale.set(.12, .5, Math.max(.001, L)); s.m.visible = sp > .01; }
      ribs.forEach((s, i) => { const k = ss(.18 + s * .1, .2 + s * .1, p); for (const [j, sg] of [[0, -1], [1, 1]]) { const a = wingAt(s, .08), b = wingAt(s, .92), c = lerp(WING.cr, WING.ct, s); m4.compose(V(sg * a[0], a[1], (a[2] + b[2]) / 2), tmpQ.identity(), V(.05, .5 * c * .14 * 5 * Math.max(k, .001), (b[2] - a[2]) * Math.max(k, .001))); RBI.setMatrixAt(i * 2 + j, m4); } }); RBI.instanceMatrix.needsUpdate = true;
      const skel = 1 - ss(.5, .56, p); RI.visible = STI.visible = RBI.visible = keel.visible = skel > .01;
      // skin sweep nose→tail, wings root→tip, tail rising
      const sk = ss(.3, .46, p); skinPlane.constant = lerp(ZN - .1, ZT + .2, sk); fus.visible = sk > .001;
      const wk = ss(.34, .47, p), wx = lerp(WING.x0 - .2, WING.x0 + WING.span + 1, wk); wingPL.constant = wx; wingPR.constant = wx;
      const tk = ss(.4, .5, p); tailP.constant = lerp(Y0 - .5, Y0 + 9, tk);
      for (const en of engines) { const k = eio(ss(.42, .5, p)); en.g.position.set(en.home.x + en.sg * 5 * (1 - k), en.home.y - 1.6 * (1 - k), en.home.z); en.g.visible = k > .001 || p > .42; en.fan.rotation.z += dt * (lerp(.3, 30, ss(.68, .78, p)) + 60 * ss(.8, .86, p)); }
      // paint + finish
      const pk = ss(.5, .58, p); for (const m of skins) { m.color.copy(primer).lerp(white, pk); m.metalness = lerp(.55, .14, pk); m.roughness = lerp(.42, .26, pk); m.clearcoat = pk * .9; }
      finM.color.copy(primer).lerp(C(0x142B3B), pk); finM.metalness = lerp(.55, .2, pk); finM.roughness = lerp(.42, .3, pk); finM.clearcoat = pk;
      paintP.constant = lerp(ZN - .5, ZT + 1, pk); logoM.opacity = ss(.56, .6, p);
      const lightsOn = ss(.55, .58, p), bl = (Math.sin(t * 6.3) > .85 ? 1 : 0) * lightsOn, sb = ((t * 1.2) % 1 < .06 ? 1 : 0) * ss(.7, .74, p);
      navL.forEach(s => s.material.opacity = lightsOn); beacons.forEach(s => s.material.opacity = bl); strobes.forEach(s => s.material.opacity = sb);
      // gear retract
      const gr = ss(.88, .91, p); for (const g of gears) { if (g.ax === 'z') g.piv.rotation.z = g.sg * gr * 1.55; else g.piv.rotation.x = -gr * 1.6; g.piv.visible = gr < .995; }
      // hangar elements
      const cz = p < .06 ? lerp(36, -18, ss(0, .06, p)) : p < .3 ? lerp(-18, 18, seg(p, .06, .26)) : lerp(18, 36, ss(.3, .5, p)); crane.position.z = cz; trolley.position.x = 0;
      const hy = p < .3 ? lerp(16, Y0 + 3.5, Math.abs(Math.sin(fr * Math.PI * 8)) * .7 + .3) : lerp(Y0 + 6, 17, ss(.3, .4, p)); hook.position.set(0, hy, 0); cable.position.set(0, (18 + hy) / 2, 0); cable.scale.y = Math.max(.1, 18 - hy);
      const sc = eio(ss(.56, .66, p)); scaff.forEach((g, i) => { g.position.x = (i ? 1 : -1) * sc * 9; g.visible = sc < .99; });
      jigs.position.y = -1.7 * ss(.62, .68, p); jigs.visible = p < .7;
      const dk = eio(ss(.64, .72, p)); doors.forEach(d => d.position.x = lerp(d.userData.x0, d.userData.x1, dk));
      crew.forEach((c, i) => { const k = .5 + .5 * Math.sin(t * c.sp + c.ph), x = lerp(c.a.x, c.b.x, k), z = lerp(c.a.z, c.b.z, k), out = ss(.6, .7, p); c.g.position.set(x + Math.sign(x || 1) * out * 10, Math.abs(Math.sin(t * 5 + i)) * .03, z); c.g.rotation.y = Math.atan2(c.b.x - c.a.x, c.b.z - c.a.z) + (Math.cos(t * c.sp + c.ph) < 0 ? Math.PI : 0); c.g.visible = p < .76; });
      const pos = dust.geometry.attributes.position; for (let i = 0; i < DN; i++) { let y = pos.array[i * 3 + 1] + dt * .12; if (y > 20) y = 0; pos.array[i * 3 + 1] = y; pos.array[i * 3] += Math.sin(t * .3 + i) * dt * .05; } pos.needsUpdate = true;
      dust.material.opacity = .5 * (1 - ss(.74, .8, p)) * (.6 + .6 * dk); HG.visible = p < .93; shaftM.opacity = .26 * (1 - dk * .55);
      // lighting + atmosphere
      const out = ss(.66, .76, p); kd.copy(keyIn).lerp(sunDir, out).normalize();
      key.target.position.copy(AC.position); key.position.copy(AC.position).addScaledVector(kd, 90); key.intensity = lerp(2.6, 3.2, out); key.color.copy(C(0xFFE1B0)).lerp(C(0xFFF0D8), out);
      hemi.intensity = lerp(.32, .7, out); hemi.color.set(out > .5 ? 0xEAF0F5 : 0xF6F1E7);
      scene.fog.density = lerp(.0016, .00006, ss(.7, .84, p)); scene.fog.color.copy(C(0xE9E1D2)).lerp(C(0xCFDCE4), out).lerp(C(0xA9C3D3), ss(.9, 1, p));
      R.toneMappingExposure = curve([[0, .7], [.5, .7], [.66, .68], [.76, .66], [1, .7]], p);
      // camera
      const c = spline(camK, p), asp = cam.aspect, port = asp < 1 ? (1 / asp - 1) : 0, k = 1 + port * .45;
      off.set(c[0] * k + ptr.x * 1.6, c[1] * (1 + port * .25) - ptr.y * .9, c[2] * k); tg.set(c[3], c[4], c[5]);
      if (asp < 1) { off.y = Math.min(off.y, p < .3 ? 24.5 : off.y); }
      cam.position.copy(AC.position).add(off); cam.lookAt(tg.add(AC.position)); cam.fov = c[6] + port * 10; cam.updateProjectionMatrix();
      if (p < .7) { cam.position.x = cl(cam.position.x, -HW + 1, HW - 1); cam.position.y = Math.min(cam.position.y, HH - 1); cam.position.z = cl(cam.position.z, -HD + 1, HD - 1); }
      sky.position.copy(cam.position); clouds.visible = p > .82;
      hud.kt = p > .72 ? curve(ktK, p) : 0; hud.ft = Math.max(0, AC.position.y * 3.28); hud.hdg = 90;
    };

    /* ---------- LOOP ---------- */
    const size = () => { const w = this.clientWidth || innerWidth, h = this.clientHeight || innerHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    this._ro = new ResizeObserver(() => { size(); if (this._static) { update(.97, 0, 4); R.render(scene, cam); } }); this._ro.observe(this); size();
    this._vis = true; new IntersectionObserver(es => { this._vis = es[0].isIntersecting; }).observe(this);
    let t = 0, last = performance.now(), ps = this.progress(), acc = 0, fr = 0, shown = false;
    window.__fsRender = (p, tt = 4) => { lastZ = AC.position.z; update(p, .016, tt); R.render(scene, cam); this.overlay(p, hud); return cv.toDataURL('image/jpeg', .85); };
    const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); };
    window.__fsPoster = (p = .975, name = 'fly-stable-hero-poster.jpg') => { update(p, .016, t || 4); R.render(scene, cam); cv.toBlob(b => save(b, name), 'image/jpeg', .9); };
    window.__fsRecord = (o = {}) => new Promise((res, rej) => {
      const from = o.from ?? 0, to = o.to ?? 1, sec = o.seconds ?? 48, fps = o.fps ?? 30;
      if (!cv.captureStream || !window.MediaRecorder) return rej(new Error('Recording not supported in this browser'));
      const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'], type = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
      const rec = new MediaRecorder(cv.captureStream(fps), { mimeType: type, videoBitsPerSecond: o.bitrate ?? 12e6 }), chunks = [];
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.onstop = () => { delete window.__fsP; const ext = type.includes('mp4') ? 'mp4' : 'webm', b = new Blob(chunks, { type: type || 'video/webm' }); save(b, (o.name || 'fly-stable-hero') + '.' + ext); res(b); };
      window.__fsP = from; ps = from; const t0 = performance.now(); rec.start(500);
      const step = () => { const k = Math.min(1, (performance.now() - t0) / (sec * 1000)); window.__fsP = from + (to - from) * (o.loop ? k : eio(k)); if (k < 1) requestAnimationFrame(step); else setTimeout(() => rec.stop(), 400); };
      requestAnimationFrame(step);
    });
    const q = new URLSearchParams(location.search).get('export');
    if (q) setTimeout(() => { if (q === 'poster') window.__fsPoster(); else if (q === 'loop') window.__fsRecord({ from: .97, to: 1, seconds: 10, loop: true, name: 'fly-stable-hero-loop', bitrate: 5e6 }); else if (q === 'web') window.__fsRecord({ seconds: 40, bitrate: 4e6, name: 'fly-stable-hero-web' }); else window.__fsRecord({ seconds: 48, bitrate: 14e6, name: 'fly-stable-hero-hq' }); }, 2500);
    if (this.RM) { this._static = true; this.hero.style.height = '100vh'; this.hero.setAttribute('data-fs-static', ''); update(.97, 0, 4); R.render(scene, cam); cv.style.opacity = '1'; this.overlay(1, hud); this.loaded(); return; }
    const tick = now => {
      if (this._dead) return; this._raf = requestAnimationFrame(tick);
      if (!this._vis || document.hidden) { last = now; return; }
      const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
      const pt = typeof window.__fsP === 'number' ? window.__fsP : this.progress(); ps += (pt - ps) * Math.min(1, dt * 3.4); if (Math.abs(pt - ps) < 1e-5) ps = pt;
      ptr.x = lerp(ptr.x, ptr.tx, Math.min(1, dt * 1.5)); ptr.y = lerp(ptr.y, ptr.ty, Math.min(1, dt * 1.5));
      update(ps, dt, t); R.render(scene, cam); this.overlay(ps, hud);
      if (!shown) { shown = true; cv.style.opacity = '1'; this.loaded(); }
      acc += dt; fr++; if (acc > 2) { const avg = acc / fr; if (avg > .03 && pr > .8) { pr = Math.max(.8, pr - .2); R.setPixelRatio(pr); size(); } acc = 0; fr = 0; }
    };
    this._raf = requestAnimationFrame(tick);
  }
}
customElements.define('fs-build', FSBuild);
})();

export {};
