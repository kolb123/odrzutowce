// Widok z pierwszej osoby: wnętrze kabiny rysowane osobną warstwą nad rozmytym światem, więc nie smuży się razem z nim.
// Układ współrzędnych: oko pilota w (0,0,0), przód w -z, metry. Ekrany i symbole rysuje cockpit-displays.js.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, SIZE, SUN, rng } from './world.js';
import { MAP } from './terrain.js';
import { Displays, HUD_K } from './cockpit-displays.js';

const V3 = THREE.Vector3, v3 = (x, y, z) => new V3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E1 = new THREE.Euler(), A = v3(0, 0, 0), B = v3(0, 0, 0);
const RISE = .075, FORE = -.05; // oko wyżej i bliżej niż w modelu: widać kanion, a nie tablicę
const CSS = '#hud.cab #gauge,#hud.cab #map,#hud.cab #gate,#hud.cab #fpm,#hud.cab #tricks,#hud.cab #stotal,#hud.cab #sname{display:none}#hud.cab #turn{top:auto!important;bottom:30%}#hud.cab #sam p{top:12%}#hud.cab #note{top:15%;font-size:26px}#hud.cab #pos,#hud.cab #style,#hud.cab #board{zoom:.72;opacity:.85}#hud.cab #clock{zoom:.8;opacity:.85}#hud.cab #tags span{font-size:12px;background:none;border-bottom-width:2px}';

export class Cockpit extends Pass {
  constructor(world, hud) {
    super(); this.needsSwap = false; this.enabled = false; this.world = world; this.dom = hud; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(66, 1.6, .03, 8); this.samples = 4; this.rt = null; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.mix = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: { value: null }, g: { value: 0 }, asp: { value: 1.6 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float g, asp; void main(){ vec4 c = texture2D(t, v); vec2 p = (v - .5) * vec2(asp / 1.6, 1.); float r = length(p), k = smoothstep(.80, 1.02, r) * .40 + g * smoothstep(.62 - g * .36, .95 - g * .40, r); k = clamp(k, 0., .97); gl_FragColor = vec4(c.rgb * (1. - k), 1. - (1. - c.a) * (1. - k)); }' }); this.quad = new FullScreenQuad(this.mix); // brzeg hełmu i widzenie tunelowe przy przeciążeniu
    this.pos = v3(0, RISE, FORE); this.vp = v3(0, 0, 0); this.rot = v3(-.035, 0, 0); this.vr = v3(0, 0, 0); this.lit = 1; this.g = 0; this.breath = 0; this.head = new THREE.Quaternion(); this.mats(); this.build(); this.lights();
  }

  mats() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), im = x.createImageData(S, S), r = rng(9); for (let i = 0; i < S * S; i++) { const v = 118 + r() * 60; im.data.set([v, v, v, 255], i * 4); } x.putImageData(im, 0, 0); const grain = new THREE.CanvasTexture(c); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(3, 3);
    const m = (color, roughness, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, bumpMap: grain, bumpScale: .6, ...o });
    this.M = { black: m(0x0b0c0d, .94), panel: m(0x2b2f33, .66, .12), grey: m(0x4a5056, .58, .2), rubber: m(0x101112, .55), metal: m(0xa7adb3, .30, .92), glove: m(0x3a3f2c, .78), suit: m(0x59634a, .9), seam: m(0x23261b, .9), white: m(0xd9d8d0, .5), red: m(0xb01f16, .5), accent: m(0xd8ff3e, .5) }; this.stat = {};
  }
  /** Nieruchome części trafiają do jednej siatki na materiał. */
  put(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const g = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(g.attributes)) if (!/position|normal|uv$/.test(k)) g.deleteAttribute(k); if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(E1.set(rx, ry, rz))); g.translate(x, y, z); (this.stat[mat] ??= []).push(g); return g; }
  box(w, h, d, r = .006) { return new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)); }
  tube(pts, r, seg = 40, k = 10) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, k); }

  build() {
    const M = this.M, r = rng(41), D = this.disp = new Displays();
    // osłona tablicy i tablica przyrządów
    this.put('black', this.box(.93, .034, .17, .015), 0, -.243, -.685, .10);
    this.put('panel', this.box(.90, .42, .04, .01), 0, -.455, -.690, -.16); this.put('panel', this.box(.21, .30, .16, .012), 0, -.60, -.60, -.30);
    const screw = new THREE.CylinderGeometry(.0042, .0042, .004, 10).rotateX(Math.PI / 2); for (const x of [-.43, -.335, .335, .43]) for (const y of [-.235, -.40, -.52]) this.put('metal', screw.clone(), x, y, -.655 - (y + .4) * .16);
    // trzy ekrany z ramkami i przyciskami
    this.screens = [['map', -.215, -.335, -.640, .166], ['engine', .215, -.335, -.640, .166], ['adi', 0, -.395, -.628, .138]].map(([n, x, y, z, s]) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.x = -.16; this.scene.add(g); const f = new THREE.Mesh(this.box(s + .044, s + .044, .026, .008), M.rubber); g.add(f); const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: D.tex[n], toneMapped: false })); p.position.z = .0142; g.add(p); const gl = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ color: 0, roughness: .16, metalness: 0, transparent: true, opacity: .16, envMapIntensity: 1.1 })); gl.position.z = .0150; g.add(gl);
      const b = new THREE.InstancedMesh(this.box(.013, .009, .008, .002), M.grey, 20), o = new THREE.Object3D(); let k = 0; for (let i = 0; i < 5; i++) for (const [dx, dy, rz] of [[(i - 2) * s * .19, s / 2 + .011, 0], [(i - 2) * s * .19, -s / 2 - .011, 0], [s / 2 + .011, (i - 2) * s * .19, 1.57], [-s / 2 - .011, (i - 2) * s * .19, 1.57]]) { o.position.set(dx, dy, .0145); o.rotation.z = rz; o.updateMatrix(); b.setMatrixAt(k++, o.matrix); } g.add(b); f.castShadow = f.receiveShadow = b.receiveShadow = true; return p; });
    // klawiatura pod HUD-em
    this.put('grey', this.box(.150, .070, .022, .006), 0, -.252, -.618, -.22); const key = this.box(.017, .012, .010, .003); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) this.put(j === 2 && i > 3 ? 'red' : 'rubber', key.clone(), (i - 2.5) * .0215, -.236 - j * .0185, -.606 + j * .004, -.22); this.put('metal', new THREE.CylinderGeometry(.010, .011, .016, 20).rotateX(Math.PI / 2), -.090, -.250, -.606); this.put('metal', new THREE.CylinderGeometry(.010, .011, .016, 20).rotateX(Math.PI / 2), .090, -.250, -.606);
    // zegary ze wskazówkami
    this.gauges = [['speed', -.385, -.300], ['g', .385, -.300]].map(([n, x, y]) => { const g = new THREE.Group(); g.position.set(x, y, -.652); g.rotation.x = -.16; this.scene.add(g); g.add(new THREE.Mesh(new THREE.TorusGeometry(.040, .0045, 10, 40), M.metal), new THREE.Mesh(new THREE.CircleGeometry(.039, 40), new THREE.MeshStandardMaterial({ map: D.dial(n), emissiveMap: D.dial(n), emissive: 0xffffff, emissiveIntensity: .35, roughness: .6 }))); const nd = new THREE.Mesh(new THREE.BoxGeometry(.0022, .034, .0015).translate(0, .012, .004), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, .55, .15) })); g.add(nd); return nd; });
    // lampki ostrzegawcze
    this.lamps = ['FUEL', 'MISSILE', 'ROCKS', 'HIGH G', 'WATER', 'BURNER'].map((n, i) => { const m = new THREE.Mesh(this.box(.050, .019, .010, .003), M.rubber), f = new THREE.Mesh(new THREE.PlaneGeometry(.045, .0145), new THREE.MeshBasicMaterial({ map: D.label(n), color: 0x151515, toneMapped: false })); const x = (i < 3 ? -1 : 1) * (.165 + (i < 3 ? 2 - i : i - 3) * .055); m.position.set(x, -.2420, -.5965); m.rotation.x = -.20; f.position.z = .0056; m.add(f); this.scene.add(m); return f; });
    // boki, progi owiewki, pulpity z gałkami
    for (const e of [-1, 1]) {
      this.put('panel', this.box(.03, .46, 1.7, .01), e * .495, -.42, -.02); this.put('grey', this.box(.085, .050, 1.75, .018), e * .475, -.196, -.03, 0, 0, e * .12); this.put('rubber', this.box(.022, .020, 1.70, .008), e * .447, -.168, -.03); this.put('panel', this.box(.22, .05, 1.1, .01), e * .375, -.505, -.03, 0, 0, e * .10);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(.205, 1.0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: D.console(e), emissiveMap: D.console(e, true), emissive: 0x9fe0c0, emissiveIntensity: .5, roughness: .7 })); top.position.set(e * .372, -.4785, -.04); top.rotation.z = e * .10; top.receiveShadow = true; this.scene.add(top);
      for (let i = 0; i < 16; i++) { const z = -.48 + i * .062 + r() * .01, x = e * (.33 + (i % 3) * .042), y = -.4795 + (Math.abs(x) - .372) * .10; if (e < 0 && z < -.12) continue; if (r() < .55) { this.put('rubber', new THREE.CylinderGeometry(.0085, .0105, .017, 16), x, y + .009, z); this.put('white', new THREE.BoxGeometry(.0015, .002, .008), x, y + .0182, z - .003, 0, r() * 6, 0); } else { this.put('metal', new THREE.CylinderGeometry(.0052, .0060, .004, 12), x, y + .003, z); this.put('metal', new THREE.CylinderGeometry(.0014, .0021, .018, 8), x, y + .011, z, r() < .5 ? .35 : -.35); } }
    }
    // owiewka bez ramy z przodu, jak w F-16: jedyny łuk jest za głową
    const arch = (w, h, z0, dz, rad) => this.tube(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * Math.PI; return v3(Math.cos(a) * w, -.185 + Math.sin(a) ** .92 * h, z0 + Math.sin(a) * dz); }), rad, 60, 12);
    this.put('grey', arch(.475, .66, .30, .06, .034)); this.put('rubber', arch(.452, .632, .27, .06, .014));
    // szyba HUD z symbolami ustawionymi w nieskończoności: patrzysz przez nią, a nie na nią
    const gg = new THREE.PlaneGeometry(.44, .44); this.hudU = { t: { value: D.tex.hud }, power: { value: 1 }, lit: { value: 1 } };
    this.glass = new THREE.Mesh(gg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.hudU, vertexShader: 'varying vec3 w; varying vec2 q; void main(){ q = position.xy; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; varying vec2 q; uniform sampler2D t; uniform float power, lit; void main(){ vec2 u = w.xy / -w.z / ${HUD_K.toFixed(3)} * .5 + .5; vec3 s = vec3(0.); float o = 0.; if (u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1.) { s = texture2D(t, u).rgb; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; o += texture2D(t, u + vec2(cos(a), sin(a)) * .0036).g; } o = clamp(o * .22 + s.g, 0., 1.); } gl_FragColor = vec4(s * power * mix(1.1, 2.3, lit), o * .55 * lit * power); }` })); this.glass.position.set(0, .05, -.535); this.glass.renderOrder = 5; this.scene.add(this.glass);
    // owiewka: refleksy, kurz i drobne rysy, które rozświetla słońce
    this.canU = { sun: { value: v3(0, 1, 0) }, lit: { value: 1 }, tint: { value: v3(.55, .66, .85) } }; const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 30, 0, Math.PI * 2, 0, Math.PI * .56), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.canU, vertexShader: 'varying vec3 w, n; void main(){ n = normalize(normal / vec3(.47, .64, 1.35)); vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w, n; uniform vec3 sun, tint; uniform float lit; float h(float x){ return fract(sin(x * 127.1) * 43758.5453); } float h3(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5453); }
      void main(){ vec3 d = normalize(w), s = normalize(sun); float f = pow(1. - abs(dot(d, normalize(n))), 3.2), c = clamp(dot(d, s), -1., 1.), r = acos(c); vec3 u = normalize(cross(s, vec3(.31, .87, .39))), v = cross(s, u); float ph = atan(dot(d, v), dot(d, u)), a = ph * 57., i = floor(a), k = mix(h(i), h(i + 1.), smoothstep(0., 1., fract(a))), sc = pow(k, 5.) * exp(-r * 3.4) * .9 + exp(-r * 6.5) * .30;
        vec3 g = d * 150., ig = floor(g); float dots = step(.9955, h3(ig)) * smoothstep(.5, .1, length(fract(g) - .5)) * (.05 + exp(-r * 2.2)); vec3 col = tint * f * (.030 + .10 * lit) + vec3(1., .88, .68) * (sc * .30 + dots * .55) * lit; gl_FragColor = vec4(col, f * .10); }` })); dome.scale.set(.475, .64, 1.35); dome.position.set(0, -.185, -.05); dome.renderOrder = 1; this.scene.add(dome);
    // nogi pilota, uchwyt katapulty, tabliczka
    for (const e of [-1, 1]) { this.put('suit', new THREE.CapsuleGeometry(.078, .42, 8, 20).rotateX(Math.PI / 2), e * .150, -.655, -.33, .20, e * -.10, 0); this.put('suit', new THREE.SphereGeometry(.083, 20, 16), e * .172, -.612, -.575); this.put('seam', this.box(.012, .008, .36, .003), e * .150, -.572, -.32, .20, e * -.10, 0); } const kb = new THREE.Mesh(new THREE.PlaneGeometry(.12, .16), new THREE.MeshStandardMaterial({ map: D.note(), roughness: .85 })); kb.position.set(.165, -.555, -.42); kb.rotation.set(-1.25, 0, .10); kb.receiveShadow = true; this.scene.add(kb); this.put('rubber', this.box(.132, .174, .008, .004), .165, -.560, -.422, -1.25, 0, .10);
    const eh = new THREE.Mesh(new THREE.TorusGeometry(.045, .0095, 12, 32), new THREE.MeshStandardMaterial({ map: D.stripes(), roughness: .6 })); eh.position.set(0, -.60, -.235); eh.rotation.x = -.5; this.scene.add(eh); this.put('black', this.box(.25, .20, .07, .03), 0, -.02, .36); this.put('red', this.box(.036, .05, .012, .005), .085, .055, .322); this.put('panel', this.box(.42, .60, .05, .02), 0, -.42, .37); this.put('black', this.box(1.02, .04, 1.9, .01), 0, -.90, -.20); this.put('black', this.box(1.02, .75, .04, .01), 0, -.62, -.98); this.put('rubber', this.box(.44, .07, .44, .03), 0, -.79, .10); for (const e of [-1, 1]) this.put('metal', this.box(.09, .012, .20, .004), e * .15, -.80, -.84, .7);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(.105, .021), new THREE.MeshStandardMaterial({ map: D.plate(), metalness: .5, roughness: .4 })); pl.position.set(.335, -.224, -.651); pl.rotation.x = -.16; this.scene.add(pl);
    for (const k in this.stat) { const m = new THREE.Mesh(mergeGeometries(this.stat[k]), M[k]); m.castShadow = m.receiveShadow = true; this.scene.add(m); } this.controls();
  }

  /** Dłoń w rękawicy zaciśnięta na pionowym uchwycie. s: 1 prawa, -1 lewa. */
  hand(s) {
    const g = [], at = (a, R, y) => v3(Math.cos(a) * R * s, y, -Math.sin(a) * R), P = (q, ...k) => { g.push((q.index ? q.toNonIndexed() : q).translate(...k)); };
    for (let i = 0; i < 4; i++) { const y = .031 - i * .0215, R = .0325 - (i === 3 ? .002 : 0), rad = [.0108, .0112, .0106, .0092][i], end = [2.75, 2.95, 2.95, 2.8][i], pts = Array.from({ length: 9 }, (_, k) => at(-.55 + (end + .55) * k / 8, R + Math.sin(k / 8 * 9.4) * .0016, y - k * .0007)); P(this.tube(pts, rad, 22, 12), 0, 0, 0); P(new THREE.SphereGeometry(rad, 12, 10), pts[8].x, pts[8].y, pts[8].z); for (const k of [2, 5]) P(new THREE.SphereGeometry(rad * 1.14, 12, 10), pts[k].x, pts[k].y, pts[k].z); }
    P(new THREE.SphereGeometry(1, 24, 18).scale(.024, .050, .036), s * .034, -.003, .021); P(new THREE.SphereGeometry(1, 20, 16).scale(.022, .030, .026), s * .020, .018, .035); const th = [v3(s * .024, .022, .038), v3(s * .010, .044, .036), v3(-s * .007, .056, .020), v3(-s * .012, .059, .002)]; P(this.tube(th, .0118, 18, 12), 0, 0, 0); P(new THREE.SphereGeometry(.0118, 12, 10), th[3].x, th[3].y, th[3].z);
    const clean = q => { for (const k of Object.keys(q.attributes)) if (!/position|normal|uv$/.test(k)) q.deleteAttribute(k); return q; }, G = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(g.map(clean)), this.M.glove); m.castShadow = m.receiveShadow = true; G.add(m);
    const arm = (a, b, r0, r1, mat) => { const d = B.subVectors(b, a), l = d.length(), c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, l, 22, 1).translate(0, l / 2, 0), mat); c.position.copy(a); c.quaternion.setFromUnitVectors(A.set(0, 1, 0), d.normalize()); c.castShadow = c.receiveShadow = true; G.add(c); }; const w = v3(s * .036, -.028, .040), e = v3(s * .105, -.155, .330); arm(w, w.clone().lerp(e, .28), .026, .036, this.M.glove); arm(w.clone().lerp(e, .25), e, .041, .056, this.M.suit); arm(w.clone().lerp(e, .23), w.clone().lerp(e, .27), .0415, .0425, this.M.seam); return G;
  }
  controls() {
    const M = this.M, S = this.stick = new THREE.Group(); S.position.set(0, -.80, -.405); this.scene.add(S); const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; S.add(m); return m; };
    add(new THREE.CylinderGeometry(.014, .017, .34, 18), M.metal, 0, .17, 0); add(new THREE.CylinderGeometry(.030, .075, .12, 24), M.rubber, 0, .06, 0); const top = this.grip = new THREE.Group(); top.position.set(0, .405, .004); top.rotation.x = -.12; S.add(top); const q = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; top.add(m); };
    q(new THREE.CapsuleGeometry(.0205, .095, 8, 18), M.rubber, 0, -.012, 0); q(this.box(.052, .040, .046, .014), M.rubber, 0, .060, -.002); q(new THREE.CylinderGeometry(.0065, .0072, .010, 14), M.red, -.011, .084, .004); q(new THREE.SphereGeometry(.0085, 14, 10), M.grey, .012, .083, -.004); q(this.box(.010, .024, .014, .004), M.accent, 0, .040, -.027); const h = this.hand(1); h.position.y = -.004; top.add(h);
    const L = this.throttle = new THREE.Group(); L.position.set(-.352, -.400, -.30); this.scene.add(L); const t = new THREE.Mesh(new THREE.CapsuleGeometry(.021, .075, 8, 18), M.rubber); t.castShadow = true; const lev = new THREE.Mesh(this.box(.018, .10, .030, .005), M.metal); lev.position.set(0, -.062, .004); const hl = this.hand(-1); hl.rotation.z = -.25; t.rotation.z = -.25; L.add(t, lev, hl);
  }
  lights() {
    const s = this.sun = new THREE.DirectionalLight(0xffecd1, 5.6); s.castShadow = true; s.shadow.mapSize.set(1536, 1536); const c = s.shadow.camera; c.left = c.bottom = -1.05; c.right = c.top = 1.05; c.near = .5; c.far = 6; s.shadow.bias = -.0006; s.shadow.normalBias = .006; s.target.position.set(0, -.30, -.35); this.hemi = new THREE.HemisphereLight(0xa9c1e6, 0x9a6242, .9); this.glow = new THREE.PointLight(0x9fffd0, .03, 1.6, 2); this.glow.position.set(0, -.235, -.42); this.scene.add(s, s.target, this.hemi, this.glow);
  }

  /** Czarna bryła w kształcie tablicy, rysowana w świecie jako pierwsza: karta graficzna pomija wszystko, co i tak zasłania kabina. */
  blocker() { const m = this.mask = new THREE.Mesh(new THREE.BoxGeometry(.82, .60, .12).translate(0, -.562, -.675), new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' })); m.renderOrder = -100; m.frustumCulled = false; m.visible = false; return m; }
  setSize(w, h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, samples: this.samples }); this.mix.uniforms.t.value = this.rt.texture; this.mix.uniforms.asp.value = w / h; }
  /** Czy maszyna jest w słońcu, według mapy cieni kanionu. */
  sunlit(p) { const t = this.world.uni.tMap.value, S = MAP, x = clamp((p.x + HALF) / SIZE * S | 0, 0, S - 1), y = clamp((p.z + HALF) / SIZE * S | 0, 0, S - 1), r = THREE.DataUtils.fromHalfFloat(t.image.data[(y * S + x) * 4]); return clamp((p.y - r + 5) / 11, 0, 1); }

  /** Ruch głowy: bezwładność, patrzenie w zakręt, rozglądanie się myszą. Zwraca obrót i przesunięcie dla kamery świata. */
  look(dt, s) {
    const n = clamp(s.n, -4, 16), k = (x, v, to, w) => { const e = Math.exp(-w * dt), d = x - to, c = v + w * d; return [to + (d + c * dt) * e, (v - w * c * dt) * e]; }; const P = this.pos, V = this.vp, R = this.rot, W = this.vr;
    [P.x, V.x] = k(P.x, V.x, clamp(-s.ax * .018 - s.roll * .008, -.03, .03), 5); [P.y, V.y] = k(P.y, V.y, RISE + clamp(-(n - 1) * .0032, -.024, .010), 5); [P.z, V.z] = k(P.z, V.z, FORE + (s.ab ? .020 : s.brake ? -.025 : 0), 4);
    const free = s.look; const yaw = s.back ? 2.42 : free ? -free.x * 2.1 : clamp(-s.ax * .13, -.14, .14), pit = s.back ? -.02 : free ? clamp(-free.y * 1.15 - .05, -1.1, 1.0) : -.035 + s.ay * .035, rol = s.back || free ? 0 : clamp(s.ax * .02, -.03, .03) + s.roll * .19; // pilot odruchowo trzyma głowę bliżej horyzontu
    [R.x, W.x] = k(R.x, W.x, pit, free ? 14 : 7); [R.y, W.y] = k(R.y, W.y, yaw, s.back ? 9 : free ? 14 : 5); [R.z, W.z] = k(R.z, W.z, -rol, 5); this.head.setFromEuler(E1.set(R.x, R.y, R.z, 'YXZ')); return this;
  }

  /** s: stan lotu (patrz main.js). cam: kamera świata po wszystkich wstrząsach. */
  update(dt, s, cam) {
    const q = s.q, inv = Q1.copy(q).invert(); this.cam.fov = cam.fov; this.cam.aspect = cam.aspect; this.cam.updateProjectionMatrix(); this.cam.quaternion.copy(inv).multiply(cam.quaternion); this.cam.position.copy(this.pos); this.cam.updateMatrixWorld();
    const sl = A.copy(SUN).applyQuaternion(inv); this.sun.position.copy(this.sun.target.position).addScaledVector(sl, 3); this.canU.sun.value.copy(sl); const lit = s.cave ? 0 : this.sunlit(s.pos); this.lit += (lit - this.lit) * Math.min(1, dt * 9); const L = this.lit, dark = 1 - L; this.canU.lit.value = this.hudU.lit.value = L; this.sun.intensity = 5.6 * L; this.sun.visible = L > .02;
    const env = s.cave ? .10 : .34 + .30 * L; this.scene.environment = s.env; this.scene.environmentIntensity = env; this.scene.environmentRotation.setFromQuaternion(inv); this.hemi.intensity = s.cave ? .62 : .85 + .4 * L; if (s.cave && s.hue) this.hemi.color.setRGB(.25 + s.hue[0] * .75, .25 + s.hue[1] * .75, .25 + s.hue[2] * .75); else this.hemi.color.setHex(0xa9c1e6); this.glow.intensity = .012 + dark * .05;
    // stery i zegary
    this.stick.rotation.z = -s.ax * .15; this.stick.rotation.x = s.ay * .12; const th = this.throttle.position; th.z += ((s.ab ? -.475 : s.brake ? -.26 : -.395) - th.z) * Math.min(1, dt * 9); th.y = -.400 + (th.z + .30) * -.05; this.gauges[0].rotation.z = 2.35 - clamp(s.speed / 450, 0, 1) * 4.7; this.gauges[1].rotation.z = 2.35 - clamp((s.n + 4) / 20, 0, 1) * 4.7;
    // lampki: migają tylko, gdy naprawdę coś się dzieje
    const blink = Math.floor(s.t * 6) % 2, on = [s.fuel < 15, s.missile > 0, s.near < 9, Math.abs(s.n) > 7.5, s.skim > .1, !!s.ab], col = [[2.4, 1.5, .1], [3.2, .18, .1], [2.6, 1.3, .08], [2.6, 1.3, .08], [.2, 1.4, 2.6], [.2, 2.4, .7]]; this.lamps.forEach((m, i) => { const k = on[i] && (i > 2 || blink || i === 0) ? 1 : 0; m.material.color.setRGB(.05 + col[i][0] * k, .05 + col[i][1] * k, .05 + col[i][2] * k); });
    this.g += (clamp((Math.abs(s.n) - 7.8) / 4, 0, .30) - this.g) * Math.min(1, dt * (Math.abs(s.n) > 7.8 ? 1.2 : 2.6)); this.mix.uniforms.g.value = this.g; this.M.accent.color.set(s.color); this.disp.update(dt, s, inv, sl);
    // oddech w masce tlenowej, szybszy przy przeciążeniu
    if (s.snd?.c && (this.breath -= dt) <= 0) { const hard = clamp((Math.abs(s.n) - 3.5) / 5, 0, 1); this.out = !this.out; this.breath = (this.out ? 1.55 : 1.25) * (1 - .45 * hard); s.snd.burst({ type: 'bandpass', q: 1.6, from: this.out ? 760 : 1050, to: this.out ? 430 : 1650, vol: (this.out ? .060 : .045) * (1 + hard), attack: .28, len: this.breath * .72 }); }
  }
  show(on, p, q, eye) { if (on) { this.mask.position.fromArray(eye).applyQuaternion(q).add(p); this.mask.quaternion.copy(q); } this.mask.visible = on; if (this.enabled === on) return; this.enabled = on; this.dom.classList.toggle('cab', on); }
  render(renderer, write, read) {
    const a = renderer.getClearAlpha(), c = renderer.getClearColor(COL), auto = renderer.autoClear; renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 0); renderer.autoClear = true; renderer.clear(); renderer.render(this.scene, this.cam); renderer.setClearColor(c, a); renderer.autoClear = false; renderer.setRenderTarget(read); this.quad.render(renderer); renderer.autoClear = auto;
  }
}
const COL = new THREE.Color();
