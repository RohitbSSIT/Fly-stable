/* eslint-disable */
// Ported as-is from the Claude Design handoff (v15 "dusk take-off"). Only change: three.js from the npm package.
/* Fly Stable — Final Call: dusk take-off. Shader sky with drifting volumetric-style clouds + 3D airliner rolling across the
   lower band of the section, rotating and climbing out to the right. <fs-departure> web component (three.js r160). */
(function () {
if (customElements.get('fs-departure')) return;
// three.js comes from the bundled npm package (0.160.0, the version the design targets).
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const RA = 40 * Math.PI / 180, V0 = 3, VL = 9, T_AIR = 5.6, H0 = .66, CAMY = 4; let DZ = 40, S0 = -24, SL = -6, ACC = (VL * VL - V0 * V0) / (2 * (SL - S0)), TR = (VL - V0) / ACC, PERIOD = TR + T_AIR + 1.5;
const setPath = (dz, s0, sl) => { DZ = dz; S0 = s0; SL = sl; ACC = (VL * VL - V0 * V0) / (2 * (SL - S0)); TR = (VL - V0) / ACC; PERIOD = TR + T_AIR + 1.5; };

function tex(THREE, w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function radial(THREE, stops, s = 128) { return tex(THREE, s, s, (g) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, s, s); }); }

const SKY_V = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const SKY_F = `precision highp float;uniform float uT;uniform vec2 uR;uniform float uH;uniform float uO;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){if(i>=int(uO))break;v+=a*n(p);p=p*2.02+vec2(1.7,9.2);a*=.5;}return v;}
void main(){vec2 uv=vUv;float asp=uR.x/uR.y;float y=uv.y-uH;
 vec3 top=vec3(.03,.075,.12),mid=vec3(.10,.19,.27),hor=vec3(.93,.60,.27);
 vec3 col=mix(mid,top,smoothstep(.04,.68,y));col=mix(hor,col,smoothstep(-.005,.2,y));
 vec2 sp=vec2(.2,uH+.012);float sd=length((uv-sp)*vec2(asp,1.));
 col+=vec3(1.,.64,.28)*(.5*exp(-sd*9.)+.22*exp(-sd*2.4));
 if(y>0.){float d=1./(y*2.6+.1);vec2 cp=vec2((uv.x-.5)*asp*d,d*1.3);
  vec2 q=cp*.85+vec2(uT*.018,0.);float w=fbm(q*.55+vec2(0.,uT*.006));
  float c=smoothstep(.43,.78,fbm(q+w*.9));float c2=smoothstep(.45,.8,fbm(cp*.38+vec2(uT*.009,4.)));
  float cov=max(c,c2*.85)*smoothstep(0.,.07,y);
  float sh=fbm(q+w*.9+vec2(.06,-.08));float lit=clamp(1.-sh*1.15+.35,0.,1.);
  vec3 base=mix(vec3(.12,.19,.26),vec3(.46,.52,.58),lit);
  vec3 warm=vec3(1.,.62,.3)*(.75*exp(-sd*2.2)+.35*(1.-smoothstep(0.,.22,y)))*lit;
  col=mix(col,base+warm,cov*.95);}
 else{col=mix(vec3(.16,.20,.25),vec3(.035,.06,.085),smoothstep(0.,-.35,y));}
 float tx=1.-smoothstep(0.,.42,abs(uv.x-.5));col*=1.-.3*tx*smoothstep(uH+.06,uH+.42,uv.y);
 col*=1.-.22*pow(length((uv-vec2(.5,.55))*vec2(1.,1.2)),2.);
 gl_FragColor=vec4(col,1.);}`;

class FSDeparture extends HTMLElement {
  connectedCallback() {
    if (this._init) return; this._init = true;
    let ok = false; try { const c = document.createElement('canvas'); ok = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) {}
    if (ok) import('three').then(T => this.build(T)).catch(() => {});
  }
  disconnectedCallback() { this._dead = true; cancelAnimationFrame(this._raf); this._io && this._io.disconnect(); this._ro && this._ro.disconnect(); this.r && this.r.dispose(); }

  build(THREE) {
    if (this._dead) return; this.T = THREE;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.autoClear = false; r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    const cv = r.domElement; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 1.6s ease'; this.appendChild(cv);
    /* sky pass */
    this.skyS = new THREE.Scene(); this.skyC = new THREE.Camera();
    this.skyU = { uT: { value: 0 }, uR: { value: new THREE.Vector2(1, 1) }, uH: { value: .32 }, uO: { value: 6 } };
    this.skyS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_V, fragmentShader: SKY_F, depthWrite: false, depthTest: false, toneMapped: false })));
    /* world */
    const S = this.S = new THREE.Scene(); S.fog = new THREE.Fog('#29333F', 40, 420);
    this.cam = new THREE.PerspectiveCamera(30, 2, .1, 3000);
    { const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec3 p;void main(){float y=p.y;vec3 c=y>0.?mix(mix(vec3(.95,.6,.26),vec3(.18,.3,.4),smoothstep(0.,.2,y)),vec3(.03,.08,.13),smoothstep(.2,.9,y)):mix(vec3(.3,.22,.15),vec3(.04,.07,.1),smoothstep(0.,-.25,y));float s=pow(max(dot(p,normalize(vec3(-.6,.05,-.8))),0.),48.);gl_FragColor=vec4(c+vec3(1.,.7,.35)*s*2.5,1.);}' })));
      const pm = new THREE.PMREMGenerator(r); S.environment = pm.fromScene(es, .02).texture; pm.dispose(); }
    S.add(new THREE.HemisphereLight('#8FA9BD', '#0B1924', .7));
    const sun = new THREE.DirectionalLight('#FFC27A', 2.2); sun.position.set(-160, 18, -220); S.add(sun);
    const fillL = new THREE.DirectionalLight('#A9C3D6', .55); fillL.position.set(30, 25, 60); S.add(fillL);
    const glow = radial(THREE, [[0, 'rgba(255,255,255,1)'], [.16, 'rgba(255,236,200,.9)'], [.45, 'rgba(255,190,110,.2)'], [1, 'rgba(255,170,60,0)']]), add = THREE.AdditiveBlending;
    /* ground */
    const gT = tex(THREE, 256, 256, (g, w, hh) => { g.fillStyle = '#56636c'; g.fillRect(0, 0, w, hh); for (let i = 0; i < 3000; i++) { const v = 64 + Math.random() * 64 | 0; g.fillStyle = `rgba(${v},${v + 8},${v + 14},.35)`; g.fillRect(Math.random() * w, Math.random() * hh, 1 + Math.random() * 3, 1 + Math.random() * 2); } });
    gT.wrapS = gT.wrapT = THREE.RepeatWrapping; gT.repeat.set(300, 300);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: '#8FA3B3', map: gT, emissive: '#16232D' })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.02; S.add(ground);
    /* runway group: local +x = runway direction */
    const RG = this.RG = new THREE.Group(); RG.position.set(0, 0, -DZ); RG.rotation.y = RA; S.add(RG);
    const RW = 4.8, RS0 = -170, RS1 = 360, RLen = RS1 - RS0;
    const aT = tex(THREE, 512, 128, (g, w, hh) => { g.fillStyle = '#3d4b56'; g.fillRect(0, 0, w, hh); for (let i = 0; i < 6000; i++) { const v = 38 + Math.random() * 54 | 0; g.fillStyle = `rgba(${v},${v + 8},${v + 14},.5)`; g.fillRect(Math.random() * w, Math.random() * hh, 1, 1); } g.fillStyle = 'rgba(14,20,26,.32)'; g.fillRect(0, hh * .4, w, hh * .2); });
    aT.wrapS = aT.wrapT = THREE.RepeatWrapping; aT.repeat.set(RLen / 20, 1);
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(RLen, RW), new THREE.MeshStandardMaterial({ color: '#B4C2CD', map: aT, roughness: .78 })); rw.rotation.x = -Math.PI / 2; rw.position.x = (RS0 + RS1) / 2; RG.add(rw);
    const mk = new THREE.MeshStandardMaterial({ color: '#C9D3DA', roughness: .7 }), M4 = new THREE.Matrix4();
    const inst = (w, l, list) => { const g = new THREE.PlaneGeometry(l, w); g.rotateX(-Math.PI / 2); const m = new THREE.InstancedMesh(g, mk, list.length); list.forEach(([x, z], i) => { M4.makeTranslation(x, .006, z); m.setMatrixAt(i, M4); }); RG.add(m); };
    const cz = []; for (let x = RS0 + 16; x < RS1 - 16; x += 7.5) cz.push([x, 0]); inst(.1, 3.4, cz);
    inst(.07, RLen, [[(RS0 + RS1) / 2, RW / 2 - .16], [(RS0 + RS1) / 2, -RW / 2 + .16]]);
    const pk = []; for (let i = 0; i < 6; i++) pk.push([-110, .5 + i * .32], [-110, -.5 - i * .32]); inst(.18, 4.6, pk);
    const tz = []; [-84, -70, -56].forEach(x => [-1, 1].forEach(s => tz.push([x, s * .95], [x, s * 1.3]))); inst(.15, 2.4, tz);
    inst(.6, 6.5, [[-92, -1.1], [-92, 1.1]]);
    const pts = (arr, size, color, op = 1, fog = true, par = RG) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glow, color, transparent: true, opacity: op, depthWrite: false, blending: add, fog })); par.add(p); return p; };
    const edge = []; for (let x = RS0; x <= RS1; x += 6) edge.push(x, .08, -RW / 2 - .3, x, .08, RW / 2 + .3); pts(edge, .55, '#FFE6BD');
    const cen = []; for (let x = RS0 + 2; x < RS1; x += 3) cen.push(x, .02, .14); pts(cen, .22, '#FFFFFF', .6);
    const thr = []; for (let z = -RW / 2 - .2; z <= RW / 2 + .2; z += .45) thr.push(-116, .08, z); pts(thr, .65, '#4BE08A');
    const app = []; this.rabbitX = []; for (let i = 1; i <= 12; i++) { const x = -116 - i * 8; this.rabbitX.push(x); for (let z = -1.6; z <= 1.6; z += .8) app.push(x, .3, z); } pts(app, .6, '#FFE6BD', .8);
    this.rabbit = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#FFFFFF', transparent: true, depthWrite: false, blending: add })); this.rabbit.scale.setScalar(3.5); RG.add(this.rabbit);
    const tw = []; for (let x = RS0; x < RS1; x += 7) tw.push(x, .08, -22); pts(tw, .5, '#4E7BFF', .9);
    const city = []; for (let i = 0; i < 1100; i++) { const x = (Math.random() - .5) * 2400; city.push(x, .3 + Math.random() * 2, -360 - Math.random() * 900); } pts(city, 2.4, '#FFC978', .3, false, S);
    this.tower = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#FF5A3C', transparent: true, depthWrite: false, blending: add, fog: false })); this.tower.position.set(-90, 10, -260); this.tower.scale.setScalar(4); S.add(this.tower);
    /* low ground haze band to blend the horizon */
    const hz = new THREE.Mesh(new THREE.PlaneGeometry(6000, 40), new THREE.MeshBasicMaterial({ map: tex(THREE, 4, 128, (g, w, hh) => { const lg = g.createLinearGradient(0, 0, 0, hh); lg.addColorStop(0, 'rgba(60,72,84,0)'); lg.addColorStop(.7, 'rgba(120,98,76,.35)'); lg.addColorStop(1, 'rgba(41,51,63,0)'); g.fillStyle = lg; g.fillRect(0, 0, w, hh); }), transparent: true, depthWrite: false, fog: false }));
    hz.position.set(0, 6, -700); S.add(hz);
    this.buildPlane();
    this._dir = new THREE.Vector3(Math.cos(RA), 0, -Math.sin(RA));
    this.tab = []; { let s = 0, y = 0, ld = 0; for (let i = 0; i <= (T_AIR + 3) * 60; i++) { const d = i / 60, v = VL + .5 * d, g = .2 * ss(0, 3, d), ps = 0; this.tab.push([s, y, ld, g, ps]); const k = 1 / 60; s += v * Math.cos(g) * Math.cos(ps) * k; ld += v * Math.cos(g) * Math.sin(ps) * k; y += v * Math.sin(g) * k; } }
    this.clock = 0; this.t = .2;
    this.resize(); this._ro = new ResizeObserver(() => { this.resize(); if (RM || !this.run) this.frame(0); }); this._ro.observe(this);
    this._loop = now => { this._raf = requestAnimationFrame(this._loop); const dt = Math.min(.05, (now - (this._last || now)) / 1000); this._last = now; this.clock += dt; this.t = (this.t + dt) % PERIOD; this.frame(dt); };
    if (RM) { this.t = TR + 1.4; this.frame(0); this.reveal(); return; }
    if (RM) this.t = TR + 1.4;
    this._io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !this.run) { this.run = true; this._last = 0; this._raf = requestAnimationFrame(this._loop); } else if (!e.isIntersecting && this.run) { this.run = false; cancelAnimationFrame(this._raf); } }), { threshold: 0 });
    this._io.observe(this); this.frame(0); this.reveal();
  }

  buildPlane() {
    const THREE = this.T, P = this.P = new THREE.Group(); this.S.add(P);
    const white = new THREE.MeshStandardMaterial({ color: '#EEF2F6', roughness: .25, metalness: .35, envMapIntensity: 1.3 });
    const navy = new THREE.MeshStandardMaterial({ color: '#142B3B', roughness: .32, metalness: .35 });
    const gold = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: .3, metalness: .45 });
    const metal = new THREE.MeshStandardMaterial({ color: '#B8C2CA', roughness: .22, metalness: .9 });
    const dark = new THREE.MeshStandardMaterial({ color: '#0A141B', roughness: .15, metalness: .4 });
    const grey = new THREE.MeshStandardMaterial({ color: '#C3CBD2', roughness: .4, metalness: .3 });
    const prof = [[0, -2.12], [.05, -2.08], [.12, -1.9], [.2, -1.5], [.27, -.95], [.3, -.4], [.3, 1.2], [.29, 1.5], [.26, 1.75], [.2, 1.93], [.12, 2.05], [.04, 2.11], [0, 2.12]].map(([x, y]) => new THREE.Vector2(x, y));
    const fg = new THREE.LatheGeometry(prof, 48); fg.rotateX(Math.PI / 2);
    const pa = fg.attributes.position; for (let i = 0; i < pa.count; i++) { const z = pa.getZ(i); if (z < -.95) pa.setY(i, pa.getY(i) + (-.95 - z) * .16); if (z > 1.6) pa.setY(i, pa.getY(i) - (z - 1.6) * .08); } fg.computeVertexNormals();
    P.add(new THREE.Mesh(fg, white));
    const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), grey); belly.scale.set(.32, .14, .9); belly.position.set(0, -.22, .05); P.add(belly);
    const flat = (p, d, m) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, z))), { depth: d, bevelEnabled: true, bevelThickness: d * .45, bevelSize: d * .5, bevelSegments: 2 }); g.rotateX(Math.PI / 2); g.translate(0, d / 2, 0); return new THREE.Mesh(g, m); };
    const vflat = (p, d, m) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([z, y]) => new THREE.Vector2(-z, y))), { depth: d, bevelEnabled: true, bevelThickness: d * .4, bevelSize: d * .35, bevelSegments: 2 }); g.rotateY(Math.PI / 2); g.translate(-d / 2, 0, 0); return new THREE.Mesh(g, m); };
    [-1, 1].forEach(sd => {
      const w = flat([[.22, .62], [2.32, -.58], [2.32, -.86], [1.1, -.7], [.22, -.72]].map(([x, z]) => [x * sd, z]), .07, white); w.position.y = -.16; w.rotation.z = -.075 * sd; P.add(w);
      const wl = vflat([[-.58, 0], [-.78, .36], [-.9, .36], [-.86, 0]], .03, navy); wl.position.set(2.31 * sd, 0, 0); wl.rotation.z = -.12 * sd; P.add(wl);
      const hs = flat([[.1, -1.5], [.98, -2.02], [.98, -2.2], [.1, -2.12]].map(([x, z]) => [x * sd, z]), .045, white); hs.position.y = .22; hs.rotation.z = -.07 * sd; P.add(hs);
      const e = new THREE.Group(); e.position.set(.86 * sd, -.4, .4); P.add(e);
      const nac = new THREE.CylinderGeometry(.17, .13, .86, 32, 1, true); nac.rotateX(Math.PI / 2); e.add(new THREE.Mesh(nac, white));
      const lip = new THREE.Mesh(new THREE.TorusGeometry(.162, .02, 10, 32), metal); lip.position.z = .43; e.add(lip);
      const fan = new THREE.Mesh(new THREE.CircleGeometry(.155, 32), dark); fan.position.z = .38; e.add(fan);
      const ex = new THREE.ConeGeometry(.08, .22, 20); ex.rotateX(-Math.PI / 2); const exm = new THREE.Mesh(ex, metal); exm.position.z = -.52; e.add(exm);
      const py = new THREE.Mesh(new THREE.BoxGeometry(.035, .16, .62), white); py.position.set(0, .16, -.08); e.add(py);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(.006, .022, 2.7), gold); ch.position.set(.302 * sd, -.05, .1); P.add(ch);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(.06, .055, .1), dark); ws.position.set(.12 * sd, .135, 1.84); ws.rotation.set(-.55, .45 * sd, 0); P.add(ws);
    });
    const winM = new THREE.MeshStandardMaterial({ color: '#2A2016', emissive: '#FFC98A', emissiveIntensity: .9, roughness: .2 });
    const win = new THREE.InstancedMesh(new THREE.BoxGeometry(.012, .034, .045), winM, 64), mm = new THREE.Matrix4(); let k = 0;
    [-1, 1].forEach(sd => { for (let i = 0; i < 32; i++) { const z = -1.15 + i * .082; if (Math.abs(z - .55) < .05) continue; mm.makeTranslation(.298 * sd, .07, z); win.setMatrixAt(k++, mm); } }); win.count = k; P.add(win);
    P.add(vflat([[-1.1, .22], [-1.98, 1.38], [-2.28, 1.38], [-2.14, .22]], .05, navy));
    P.add(vflat([[-1.62, .78], [-1.88, 1.12], [-2.02, 1.12], [-1.76, .78]], .06, gold));
    const G = this.gear = new THREE.Group(); P.add(G);
    const leg = new THREE.CylinderGeometry(.022, .022, .36, 8), wheel = new THREE.CylinderGeometry(.075, .075, .07, 18); wheel.rotateZ(Math.PI / 2);
    [[.46, -.08], [-.46, -.08], [0, 1.5]].forEach(([x, z]) => { const l = new THREE.Mesh(leg, metal); l.position.set(x, -.4, z); G.add(l); [-.05, .05].forEach(o => { const wm = new THREE.Mesh(wheel, dark); wm.position.set(x + o, -.58, z); G.add(wm); if (z < 0) { const w2 = wm.clone(); w2.position.z -= .17; G.add(w2); } }); });
    const st = radial(THREE, [[0, 'rgba(255,255,255,1)'], [.2, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]);
    const spr = (col, s, pos) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.scale.setScalar(s); m.position.set(...pos); P.add(m); return m; };
    this.land = [spr('#FFF4DC', 1.6, [.4, -.2, .62]), spr('#FFF4DC', 1.6, [-.4, -.2, .62]), spr('#FFF4DC', .9, [0, -.46, 1.58])];
    this.navL = [spr('#FF4D4D', .45, [-2.33, -.02, -.62]), spr('#4BE08A', .45, [2.33, -.02, -.62]), spr('#FFFFFF', .3, [0, .05, -2.14])];
    this.strobe = [spr('#FFFFFF', 1, [2.35, 0, -.7]), spr('#FFFFFF', 1, [-2.35, 0, -.7])];
    this.beacon = [spr('#FF5A3C', .55, [0, .34, .2]), spr('#FF5A3C', .55, [0, -.36, .2])];
    const sh = new THREE.PlaneGeometry(5.4, 5); sh.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(sh, new THREE.MeshBasicMaterial({ map: radial(THREE, [[0, 'rgba(4,10,16,.8)'], [.55, 'rgba(4,10,16,.35)'], [1, 'rgba(4,10,16,0)']]), transparent: true, depthWrite: false })); this.S.add(this.shadow);
    const pg = new THREE.PlaneGeometry(16, 4); pg.rotateX(-Math.PI / 2);
    this.pool = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: radial(THREE, [[0, 'rgba(255,230,180,.65)'], [1, 'rgba(255,230,180,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.S.add(this.pool);
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._f = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }

  reveal() { requestAnimationFrame(() => { this.r.domElement.style.opacity = '1'; const host = this.closest('[data-fc]'), rw = host && host.querySelector('[data-fc-runway]'); if (rw) { rw.style.transition = 'opacity 1.4s ease'; rw.style.opacity = '0'; } }); }
  resize() {
    const w = this.clientWidth || 1, h = this.clientHeight || 1, a = w / h, c = this.cam, mob = w < 760;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, mob ? 1.25 : 1.6)); this.r.setSize(w, h, false);
    this.hor = a < .8 ? .3 : .34; if (a < .8) setPath(62, -30, -12); else setPath(40, -24, -6); if (this.RG) this.RG.position.z = -DZ; if (this.t > PERIOD) this.t = 0; this.skyU.uH.value = this.hor; this.skyU.uR.value.set(w, h); this.skyU.uO.value = mob ? 5 : 6;
    c.aspect = a; c.fov = a < .8 ? 44 : a < 1.3 ? 36 : 30; c.setViewOffset(w, h, 0, -(.5 - this.hor) * h, w, h); c.updateProjectionMatrix();
  }
  state(t) {
    let s, y = H0, lat = 0, pitch = 0, bank = 0, ps = 0, gear = 1, air = 0;
    if (t <= TR) { s = S0 + V0 * t + .5 * ACC * t * t; pitch = .16 * ss(TR - 1.4, TR, t); y += Math.sin(this.clock * 31) * .004 * (t / TR); }
    else { const d = t - TR, q = this.tab[Math.min(this.tab.length - 1, Math.floor(d * 60))]; s = SL + q[0]; y = H0 + q[1]; lat = q[2]; ps = q[4];
      pitch = .16 + (q[3] + .05 - .16) * ss(0, 3, d); bank = 0; gear = 1 - ss(1.2, 2.6, d); air = ss(0, 1.4, d); }
    return { s, y, lat, pitch, bank, ps, gear, air };
  }
  frame(dt) {
    const THREE = this.T, c = this.cam, k = this.clock, t = this.t, P = this.P, st = this.state(t), r = this.r;
    const hd = RA + st.ps, f = this._f.set(Math.cos(hd) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.sin(hd) * Math.cos(st.pitch)).normalize();
    const base = new THREE.Vector3(0, 0, -DZ).addScaledVector(this._dir, st.s).addScaledVector(new THREE.Vector3(-Math.sin(RA), 0, -Math.cos(RA)), st.lat);
    P.position.set(base.x, st.y, base.z);
    const xr = this._x.set(0, 1, 0).cross(f).normalize(), y0 = this._y.copy(f).cross(xr);
    const up = y0.multiplyScalar(Math.cos(st.bank)).addScaledVector(xr, Math.sin(st.bank)).normalize(), xa = new THREE.Vector3().copy(up).cross(f);
    this._m.makeBasis(xa, up, f); P.quaternion.setFromRotationMatrix(this._m);
    this.gear.visible = st.gear > .02; this.gear.scale.set(1, Math.max(.02, st.gear), 1); this.gear.position.y = (1 - st.gear) * .3;
    const fade = ss(0, .6, t) * (1 - ss(PERIOD - 1.4, PERIOD - .2, t)), alt = st.y - H0;
    this.land.forEach((m, i) => m.material.opacity = fade * (i === 2 ? 1 - st.air : 1 - ss(2.5, 5, t - TR) * .7));
    this.navL.forEach(m => m.material.opacity = fade);
    const sOn = (k % 1.25) < .06 || ((k + .12) % 1.25) < .05 ? 1 : 0, bOn = (k % 1.1) < .16 ? 1 : 0;
    this.strobe.forEach(m => m.material.opacity = fade * sOn); this.beacon.forEach(m => m.material.opacity = fade * bOn);
    this.shadow.position.set(base.x - alt * .2, .015, base.z - alt * .35); this.shadow.material.opacity = fade * .7 * (1 - ss(0, 8, alt)); this.shadow.scale.setScalar(1 + alt * .1); this.shadow.rotation.y = hd - Math.PI / 2;
    const ahead = new THREE.Vector3(base.x, .02, base.z).addScaledVector(this._dir, 9); this.pool.position.copy(ahead); this.pool.rotation.y = RA; this.pool.material.opacity = fade * .5 * (1 - st.air);
    const ri = Math.floor(k * 26) % 18; if (ri < 12) { this.rabbit.visible = true; this.rabbit.position.set(this.rabbitX[11 - ri], .35, 0); } else this.rabbit.visible = false;
    this.tower.material.opacity = (k % 1.6) < .5 ? 1 : .15;
    this.skyU.uT.value = k + 40;
    c.position.set(Math.sin(k * .21) * .12, CAMY + Math.sin(k * .33) * .05, 0); c.rotation.set(0, 0, 0);
    r.clear(); r.render(this.skyS, this.skyC); r.render(this.S, c);
  }
}
customElements.define('fs-departure', FSDeparture);
})();

export {};
