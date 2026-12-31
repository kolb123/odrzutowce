// Wygląd odrzutowca: materiały, malowanie, dopalacz, smugi, wybuchy.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rng, asset } from './world.js';

export const COLORS = [['Szkarłat', '#d3201f'], ['Kobalt', '#1450d2'], ['Limonka', '#a6d11a'], ['Pomarańcz', '#f26a12'], ['Turkus', '#0fb0a8'], ['Fiolet', '#6b2fc4'], ['Biel', '#f1f0ea'], ['Grafit', '#1d2126']];

/** Wspólna tekstura: RGB = poszycie, A = 1 - maska koloru gracza. UV jak w make_jet.py. */
function skinTexture() {
  const S = 2048, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const base = mk(), mask = mk(), rough = mk(), a = base.getContext('2d'), m = mask.getContext('2d'), h = rough.getContext('2d'), r = rng(3);
  const X = y => (y + 10) / 20 * S, Yt = x => S - (.32 + .68 * (x + 7) / 14) * S, Ys = z => S - .32 * (z + 1.6) / 6 * S; // metry -> piksele
  a.fillStyle = '#7b8389'; a.fillRect(0, 0, S, S); h.fillStyle = '#8c8c8c'; h.fillRect(0, 0, S, S); m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  const poly = (c, f, col, pts) => { c.fillStyle = col; c.beginPath(); pts.forEach(([y, x], i) => c[i ? 'lineTo' : 'moveTo'](X(y), f(x))); c.closePath(); c.fill(); };
  // ciemniejsze pola kamuflażu i jasny spód boków
  for (const e of [-1, 1]) {
    poly(a, Yt, '#6d767e', [[2.4, e * 1.1], [-.6, e * 3.6], [-2.6, e * 3.2], [-4.6, e * 1.3], [-3, e * .3], [1, e * .4]]);
    poly(a, Yt, '#6d767e', [[-2.4, e * 5], [-2.9, e * 6.8], [-4.6, e * 6.8], [-4.5, e * 4.7]]);
    poly(a, Yt, '#6d767e', [[-6.6, e * 2.2], [-7.6, e * 4.6], [-9.2, e * 4.6], [-8.4, e * 2]]);
  }
  poly(a, Ys, '#8f969b', [[10, -1.6], [10, -.35], [-9, -.3], [-9, -1.6]]); poly(a, Ys, '#3d4349', [[8.9, -.6], [10.8, -.6], [10.8, .4], [9.1, .4]]); poly(a, Yt, '#3d4349', [[8.9, -.6], [10, -.6], [10, .6], [9.1, .6]]);
  poly(a, Yt, '#2b2f34', [[9.0, -.32], [7.2, -.42], [7.2, .42], [9.0, .32]]); // matowy pas przed kabiną
  // kolor gracza: grzbiet, pasy na skrzydłach, stateczniki, nos
  const W = '#fff'; poly(m, Yt, W, [[2.6, -.30], [-8.6, -.62], [-8.6, .62], [2.6, .30]]); poly(m, Yt, W, [[7.0, -.7], [6.5, -.8], [6.5, .8], [7.0, .7]]);
  for (const e of [-1, 1]) { poly(m, Yt, W, [[1.2, e * 2.5], [-1.05, e * 4.85], [-4.6, e * 4.85], [-4.6, e * 4.0], [-1.4, e * 2.5]]); poly(m, Yt, W, [[-1.5, e * 5.25], [-2.2, e * 7], [-5, e * 7], [-4.6, e * 5.25]]); poly(m, Yt, W, [[-6.2, e * 2.9], [-7.6, e * 4.4], [-9.3, e * 4.4], [-8.9, e * 2.9]]); }
  poly(m, Ys, W, [[-3, 1.0], [-8, 1.0], [-8, 4], [-4, 4]]); poly(m, Ys, W, [[8.5, -.16], [3.4, .16], [3.4, -.24], [8.5, -.36]]);
  // linie podziału blach, nity
  const grooves = [], line = (f, p, w = 1.4, al = .5) => { grooves.push([p.map(([y, x]) => [X(y), f(x)]), w + .8, Math.min(1, al * 1.6)]); for (const [c, col] of [[a, `rgba(28,32,36,${al})`], [h, `rgba(210,210,210,${al})`]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); p.forEach(([y, x], i) => c[i ? 'lineTo' : 'moveTo'](X(y), f(x))); c.stroke(); } };
  for (let y = -8.4; y < 9.5; y += .62 + r() * .5) { line(Yt, [[y, -1.1], [y, 1.1]], 1.3, .42); line(Ys, [[y, -1.2], [y, 1.1]], 1.3, .42); }
  for (const e of [-1, 1]) {
    for (const x of [.55, 1.05, 1.36, 2.1]) line(Yt, [[3.2, e * x], [-7, e * x]], 1.4, .45);
    line(Yt, [[-3.55, e * 2.1], [-3.6, e * 6.2]], 3, .8); line(Yt, [[-3.55, e * 4.2], [-4.5, e * 4.2]], 3, .8); line(Yt, [[.95, e * 2.4], [-2.55, e * 6.1]], 2.4, .7);
    for (const x of [2.8, 3.5, 4.9, 5.7]) line(Yt, [[1.5 - (x - 2) * .95, e * x], [-3.55, e * x]], 1.2, .38); for (const y of [-.6, -1.6, -2.6]) line(Yt, [[y, e * 2.1], [y - .35, e * (2.6 + (-y) * 1.15 + .9)]], 1.2, .38);
    for (let k = 0; k < 9; k++) { const y = 1 - r() * 6, x = e * (1.2 + r() * 2.6), q = .16 + r() * .22; line(Yt, [[y, x], [y - q, x], [y - q, x + q * .8], [y, x + q * .8], [y, x]], 1.2, .5); }
  }
  line(Ys, [[-6.2, .5], [-7.15, 3.2]], 2.6, .75); line(Ys, [[-4.4, 1.35], [-7.6, 1.35]], 1.2, .4); line(Ys, [[-5.3, 2.3], [-7.6, 2.3]], 1.2, .4); for (const z of [-.75, -.2, .32]) line(Ys, [[7, z], [-7, z]], 1.1, .36);
  a.fillStyle = 'rgba(25,28,32,.35)'; for (let i = 0; i < 5200; i++) { const t = r() < .65; a.fillRect(X(Math.round(r() * 60 - 30) * .3), t ? Yt(r() * 13 - 6.5) : Ys(r() * 4 - 1), 1.6, 1.6); }
  // zacieki, okopcenie przy dyszach, wytarta farba
  for (let i = 0; i < 520; i++) { const x = X(r() * 18 - 9), y = r() * S, l = 30 + r() * 170, g = a.createLinearGradient(x, 0, x - l, 0), d = r() < .6; g.addColorStop(0, d ? 'rgba(35,30,26,.17)' : 'rgba(215,222,228,.15)'); g.addColorStop(1, 'rgba(0,0,0,0)'); a.fillStyle = g; a.fillRect(x - l, y, l, 2 + r() * 7); }
  for (const f of [Yt, Ys]) { const g = a.createLinearGradient(X(-7.2), 0, X(-4.6), 0); g.addColorStop(0, 'rgba(26,22,20,.62)'); g.addColorStop(1, 'rgba(26,22,20,0)'); a.fillStyle = g; if (f === Yt) for (const e of [-1, 1]) a.fillRect(X(-9), Yt(e * 1.36 + .62), X(-4.6) - X(-9), Yt(0) - Yt(1.24)); else a.fillRect(X(-9), Ys(.75), X(-4.6) - X(-9), Ys(-.75) - Ys(.75)); }
  for (let i = 0; i < 900; i++) { const g = 120 + r() * 60 | 0; h.fillStyle = `rgba(${g},${g},${g},.12)`; h.beginPath(); h.arc(r() * S, r() * S, 6 + r() * 60, 0, 7); h.fill(); }
  // napisy eksploatacyjne
  a.fillStyle = 'rgba(30,33,37,.85)'; a.font = '700 15px Arial'; for (const [t, y, x] of [['UWAGA WLOT', 2.9, .15], ['RATUNEK', 5.6, .32], ['NIE STAWAĆ', -1.2, .1]]) a.fillText(t, X(y), Ys(x)); for (const e of [-1, 1]) a.fillText('NIE STAWAĆ', X(-3.3), Yt(e * 3.2));
  const id = a.getImageData(0, 0, S, S), md = m.getImageData(0, 0, S, S).data, D = id.data; const px = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4; px[o] = D[i]; px[o + 1] = D[i + 1]; px[o + 2] = D[i + 2]; px[o + 3] = 255 - md[i]; }
  // wytłoczenia: linie blach i nity jako mapa nierówności
  const bump = mk(), bc = bump.getContext('2d'); bc.fillStyle = '#fff'; bc.fillRect(0, 0, S, S); for (const [pts, w, al] of grooves) { bc.strokeStyle = `rgba(0,0,0,${al})`; bc.lineWidth = w; bc.beginPath(); pts.forEach(([x, y], i) => bc[i ? 'lineTo' : 'moveTo'](x, y)); bc.stroke(); }
  bc.fillStyle = 'rgba(0,0,0,.35)'; for (const [pts] of grooves) for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], L = Math.hypot(x1 - x0, y1 - y0); for (let q = 6; q < L; q += 13) bc.fillRect(x0 + (x1 - x0) * q / L + 4, y0 + (y1 - y0) * q / L + 4, 2, 2); }
  const t = new THREE.DataTexture(px, S, S); t.colorSpace = THREE.SRGBColorSpace; const q = new THREE.CanvasTexture(rough), bt = new THREE.CanvasTexture(bump);
  for (const k of [t, q, bt]) { k.wrapS = k.wrapT = THREE.RepeatWrapping; k.minFilter = THREE.LinearMipmapLinearFilter; k.magFilter = THREE.LinearFilter; k.generateMipmaps = true; k.anisotropy = 8; k.needsUpdate = true; }
  return { map: t, rough: q, bump: bt };
}

function numberTexture(n) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.font = '900 118px "Saira Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(String(n).padStart(2, '0'), 128, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const FLAME_V = 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }';
const FLAME_F = `varying vec2 vUv; varying vec3 vN, vV; uniform float power, time; 
void main(){ float x = clamp(1. - vUv.y, 0., .999); float edge = pow(abs(dot(normalize(vN + 1e-5), normalize(vV))) + 1e-4, 1.5);
  float dia = pow(.5 + .5 * cos(x * 6.2831 * 6.5 - .6), 5.) * exp(-x * 4.2) * smoothstep(.02, .1, x);
  float fl = .88 + .12 * sin(time * 91. + x * 23.) * sin(time * 57.);
  float body = pow(1. - x, 1.9) * edge; vec3 c = mix(vec3(1., .36, .10), vec3(.42, .50, 1.), smoothstep(.0, .5, x) * .75) * body * .42;
  c += vec3(1., .72, .42) * dia * edge * 2.2; c += vec3(1., .80, .6) * exp(-x * 15.) * 5. * edge; gl_FragColor = vec4(c * power * fl, 1.); }`;

export class JetFactory {
  async load(world) {
    const g = await new GLTFLoader().loadAsync(asset('jet.glb')); this.src = g.scene; this.world = world; Object.assign(this, skinTexture());
    this.std = o => world.patch(new THREE.MeshStandardMaterial(o), o.transparent ? undefined : function jetpart(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.;'); });
    this.mats = { glass: this.std({ color: 0x1a130a, metalness: .85, roughness: .05, transparent: true, opacity: .62, envMapIntensity: 1.6 }), metal: this.std({ color: 0x4a443e, metalness: .92, roughness: .42 }), dark: this.std({ color: 0x07080a, roughness: .9 }), pilot: this.std({ color: 0xd8d8d2, roughness: .3 }), navR: new THREE.MeshBasicMaterial({ color: new THREE.Color(7, .15, .1) }), navG: new THREE.MeshBasicMaterial({ color: new THREE.Color(.1, 6, 1) }) };
    this.flameGeo = new THREE.CylinderGeometry(.44, .06, 1, 28, 24, true).rotateX(-Math.PI / 2).translate(0, 0, .5); // baza przy z=0, płomień do +z
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); this.dot = new THREE.CanvasTexture(c);
    this.puff = puffTexture();
  }
  make(color, num) { return new Jet(this, color, num); }
}

class Jet {
  constructor(F, color, num) {
    this.group = new THREE.Group(); const accent = this.accent = { value: new THREE.Color(COLORS[color][1]) };
    const hull = this.hull = new THREE.MeshStandardMaterial({ map: F.map, roughnessMap: F.rough, bumpMap: F.bump, bumpScale: .4, roughness: .82, metalness: .18, envMapIntensity: .8, vertexColors: true });
    F.world.patch(hull, function hullx(sh) { sh.uniforms.accent = hull.userData.accent; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 accent;').replace('#include <map_fragment>', 'vec4 tx = texture2D(map, vMapUv); float lum = dot(tx.rgb, vec3(.33)); vec3 paint = mix(accent, vec3(dot(accent, vec3(.3, .6, .1))), .16) * .82; diffuseColor.rgb = mix(paint * clamp(lum * 4.2, .35, 1.1), tx.rgb, tx.a);').replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(.30, 1., vColor.r);').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.;'); }); hull.userData.accent = accent;
    this.burn = new THREE.MeshBasicMaterial({ color: 0x000000 }); this.stabs = [];
    const root = F.src.clone(); root.traverse(o => { if (!o.isMesh) return; const n = o.material.name; o.material = n === 'hull' ? hull : n === 'glow' ? this.burn : F.mats[n] ?? F.mats.dark; o.castShadow = n !== 'glass'; o.receiveShadow = false; if (n === 'glass') o.renderOrder = 3; });
    root.traverse(o => { if (/^stab/.test(o.name)) this.stabs.push(o); }); this.group.add(root);
    this.fl = { power: { value: 0 }, time: { value: 0 } }; const fm = this.flameMat = new THREE.ShaderMaterial({ uniforms: this.fl, vertexShader: FLAME_V, fragmentShader: FLAME_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.flames = [-1.36, 1.36].map(x => { const m = new THREE.Mesh(F.flameGeo, fm); m.position.set(x, 0, 8.1); m.renderOrder = 4; this.group.add(m); return m; });
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: F.dot, color: 0xff7a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.halo.position.set(0, 0, 8.9); this.group.add(this.halo);
    // numer na statecznikach
    const nm = this.numMat = new THREE.MeshStandardMaterial({ map: numberTexture(num), transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }); const ng = new THREE.PlaneGeometry(1.5, .75);
    for (const sx of [-1, 1]) for (const f of [-1, 1]) { const m = new THREE.Mesh(ng, nm), c = Math.cos(22 * Math.PI / 180), s = Math.sin(22 * Math.PI / 180), nx = sx * c * f, ny = -s * f; m.position.set(sx * 2.17 + nx * .085, 1.85 + ny * .085, 6.05); m.up.set(sx * s, c, 0); m.lookAt(m.position.x + nx, m.position.y + ny, m.position.z); m.renderOrder = 2; this.group.add(m); }
    this.ab = 0; this.vapor = [];
    for (const sx of [-1, 1]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: F.puff, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); s.position.set(sx * 2.6, .75, 1.8); s.scale.set(6.5, 1.7, 1); s.renderOrder = 5; this.group.add(s); this.vapor.push(s); }
  }
  setLook(color, num) { this.accent.value.set(COLORS[color][1]); if (num !== undefined) { this.numMat.map.dispose(); this.numMat.map = numberTexture(num); } }
  update(dt, t, st) { // st: ab 0..1, n (przeciążenie), roll, pitch
    this.ab += (st.ab - this.ab) * Math.min(1, dt * 7); const p = this.ab; this.fl.power.value = .10 + p * 1.0; this.fl.time.value = t;
    const L = 1.2 + p * 7 + Math.sin(t * 73) * .16 * p; for (const f of this.flames) f.scale.set(1 + p * .1, 1 + p * .1, L); this.burn.color.setRGB(1.6 + p * 9, .45 + p * 4.6, .12 + p * 2);
    this.halo.scale.setScalar(2 + p * 2.6); this.halo.material.opacity = .10 + p * .2;
    for (const s of this.stabs) { const e = /L/.test(s.name) ? -1 : 1; s.rotation.x = (st.pitch ?? 0) * -.22 + (st.roll ?? 0) * .14 * e; }
    const v = Math.max(0, Math.min(1, (Math.abs(st.n) - 8.5) / 5)); for (const s of this.vapor) { s.material.opacity += ((v * (.30 + .22 * Math.random())) - s.material.opacity) * Math.min(1, dt * 9); s.visible = s.material.opacity > .01; }
  }
  dispose() { this.hull.dispose(); this.flameMat.dispose(); this.numMat.map.dispose(); this.numMat.dispose(); this.group.removeFromParent(); }
}

function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = rng(8);
  for (let i = 0; i < 90; i++) { const a = r() * 6.3, d = Math.pow(r(), .7) * 40, X = 64 + Math.cos(a) * d, Y = 64 + Math.sin(a) * d, R = 8 + r() * 16, g = x.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  return new THREE.CanvasTexture(c);
}

/** Wstęga za końcówką skrzydła, zwrócona do kamery. */
export class Trail {
  constructor(scene, color, width = .32, n = 70, step = .022) {
    this.n = n; this.step = step; this.w = width; this.acc = 0; this.p = []; const g = this.g = new THREE.BufferGeometry(); this.P = new Float32Array(n * 6); this.C = new Float32Array(n * 8); const I = []; for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.C, 4)); const uv = new Float32Array(n * 4); for (let i = 0; i < n; i++) uv.set([.5, 0, .5, 1], i * 4); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(I); this.m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: Trail.soft(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m); this.c = new THREE.Color(color);
  }
  clear() { this.p.length = 0; }
  update(dt, pos, str, cam) {
    this.acc += dt; const last = this.p[0]; if (last && last.v.distanceToSquared(pos) > 90000) this.clear();
    if (!this.p.length || this.acc > this.step) { this.acc = 0; this.p.unshift({ v: pos.clone(), a: str }); if (this.p.length > this.n) this.p.pop(); } else { this.p[0].v.copy(pos); this.p[0].a = str; }
    const T = Trail, k = this.p.length; let max = 0;
    for (let i = 0; i < this.n; i++) { const q = this.p[Math.min(i, k - 1)], a = this.p[Math.max(0, Math.min(i, k - 1) - 1)].v, b = this.p[Math.min(k - 1, i + 1)].v; T.d.subVectors(b, a); T.e.subVectors(cam, q.v); T.d.cross(T.e).normalize(); const w = this.w * (1 + i / this.n * 3.6), f = i < k ? q.a * Math.min(1, i / 3) * (1 - i / (this.n - 1)) ** 1.4 * Math.min(1, Math.max(0, (T.e.length() - 9) / 16)) : 0; if (f > max) max = f;
      const o = i * 6, c = i * 8; this.P[o] = q.v.x + T.d.x * w; this.P[o + 1] = q.v.y + T.d.y * w; this.P[o + 2] = q.v.z + T.d.z * w; this.P[o + 3] = q.v.x - T.d.x * w; this.P[o + 4] = q.v.y - T.d.y * w; this.P[o + 5] = q.v.z - T.d.z * w; for (const j of [0, 4]) { this.C[c + j] = this.c.r; this.C[c + j + 1] = this.c.g; this.C[c + j + 2] = this.c.b; this.C[c + j + 3] = f; } }
    this.m.visible = max > .01; if (this.m.visible) { this.g.attributes.position.needsUpdate = true; this.g.attributes.color.needsUpdate = true; }
  }
  dispose() { this.m.removeFromParent(); this.g.dispose(); this.m.material.dispose(); }
}
Trail.soft = () => Trail.tx ??= (() => { const d = new Uint8Array(32 * 4).fill(255); for (let i = 0; i < 32; i++) d[i * 4 + 3] = 255 * Math.sin((i + .5) / 32 * Math.PI) ** 2; const t = new THREE.DataTexture(d, 1, 32); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
Trail.d = new THREE.Vector3(); Trail.e = new THREE.Vector3();

/** Pula cząstek: ogień, dym, iskry, rozbryzgi wody. */
export class Particles {
  constructor(scene, tex, n = 900) {
    this.n = n; this.i = 0; const g = this.g = new THREE.BufferGeometry(); this.d = Array.from({ length: n }, () => ({ l: 0, m: 1, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.P = new Float32Array(n * 3).fill(-9999); this.C = new Float32Array(n * 4); this.S = new Float32Array(n); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.C, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.S, 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tx: { value: tex }, h: { value: 800 } },
      vertexShader: 'attribute vec4 col; attribute float size; varying vec4 c; uniform float h; void main(){ c = col; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(900., size * h * projectionMatrix[1][1] * .5 / max(-p.z, .1)); }',
      fragmentShader: 'varying vec4 c; uniform sampler2D tx; void main(){ float a = texture2D(tx, gl_PointCoord).a; gl_FragColor = vec4(c.rgb * a * min(abs(c.a), 1.), c.a < 0. ? 0. : a * c.a); }' });
    this.m = new THREE.Points(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 7; scene.add(this.m);
  }
  emit(p, v, o) { const d = this.d[this.i = (this.i + 1) % this.n]; d.p.copy(p); d.v.copy(v); d.l = d.m = o.life; Object.assign(d, { s0: o.s0, s1: o.s1, c0: o.c0, c1: o.c1 ?? o.c0, a: o.a ?? 1, g: o.g ?? 0, k: o.drag ?? 0, add: o.add }); }
  boom(p, v) {
    const R = () => Math.random() * 2 - 1, q = new THREE.Vector3(), w = new THREE.Vector3();
    const ball = (n, sp, o) => { for (let i = 0; i < n; i++) { q.set(R(), R(), R()).normalize().multiplyScalar(sp * (.3 + Math.random() * .7)).addScaledVector(v, .16); w.copy(p).add(new THREE.Vector3(R() * 3, R() * 3, R() * 3)); this.emit(w, q, { ...o, life: o.life * (.6 + Math.random() * .7) }); } };
    ball(34, 34, { life: 2.6, s0: 6, s1: 26, c0: [.10, .08, .07], c1: [.17, .15, .14], a: .75, drag: 1.4, g: -3 }); ball(24, 34, { life: .9, s0: 6, s1: 21, c0: [1.5, .62, .16], c1: [.42, .07, .01], add: true, drag: 2 }); ball(60, 95, { life: 1.3, s0: .7, s1: .3, c0: [12, 7, 2.4], c1: [5, 1.4, .2], add: true, drag: .8, g: 22 });
  }
  sparks(p, v) { const q = new THREE.Vector3(); for (let i = 0; i < 9; i++) { q.set(Math.random() - .5, Math.random() - .3, Math.random() - .5).multiplyScalar(46).addScaledVector(v, .55); this.emit(p, q, { life: .3 + Math.random() * .4, s0: .55, s1: .2, c0: [12, 7.5, 3], c1: [5, 1.5, .2], add: true, g: 25, drag: 1 }); } }
  spray(p, v) { const q = new THREE.Vector3(); for (let i = 0; i < 3; i++) { q.set((Math.random() - .5) * 15, 6 + Math.random() * 13, (Math.random() - .5) * 15).addScaledVector(v, .13); this.emit(p, q, { life: .7 + Math.random() * .5, s0: 1.5, s1: 7, c0: [.86, .84, .80], a: .32, g: 17, drag: 1 }); } }
  dust(p, v, k) { const q = new THREE.Vector3(); for (let i = 0; i < 2; i++) { q.set((Math.random() - .5) * 17, 3 + Math.random() * 8, (Math.random() - .5) * 17).addScaledVector(v, .09); this.emit(p, q, { life: 1 + Math.random() * .8, s0: 2, s1: 13, c0: [.50, .36, .25], a: .30 * k, g: 3, drag: 1.3 }); } }
  update(dt, height) {
    this.mat.uniforms.h.value = height; for (let i = 0; i < this.n; i++) { const d = this.d[i]; if (d.l <= 0) { if (this.S[i]) { this.S[i] = 0; this.C[i * 4 + 3] = 0; } continue; } d.l -= dt; const t = 1 - Math.max(0, d.l) / d.m; d.v.multiplyScalar(Math.max(0, 1 - d.k * dt)); d.v.y -= d.g * dt; d.p.addScaledVector(d.v, dt); this.P[i * 3] = d.p.x; this.P[i * 3 + 1] = d.p.y; this.P[i * 3 + 2] = d.p.z; for (let c = 0; c < 3; c++) this.C[i * 4 + c] = d.c0[c] + (d.c1[c] - d.c0[c]) * t; const a = d.a * Math.min(1, (1 - t) * 1.6); this.C[i * 4 + 3] = d.add ? -a : a; this.S[i] = d.s0 + (d.s1 - d.s0) * Math.sqrt(t); }
    for (const k of ['position', 'col', 'size']) this.g.attributes[k].needsUpdate = true;
  }
}
