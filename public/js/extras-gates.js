// Bramki: stalowa rama z kratownicy, pasy LED i tablica z numerem.
// Prześwit odpowiada zaliczaniu przelotu w main.js: |u - g.u| < g.half + 2 oraz y < g.top.
import * as THREE from 'three';
import { bar, merge, tint, fogUniforms } from './extras-kit.js';

const SLOTS = 6, IDLE = 0, NEXT = 1, OK = 2, MISS = 3, V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Gates {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); this.gates = ctx.course.gates; if (ctx.course.pylons) ctx.course.pylons.visible = false;
    this.state = this.gates.map(() => ({ mode: IDLE, at: -99, col: V(1, 1, 1) })); this.flash = -99; this.flashCol = V(1, 1, 1);
    const g0 = this.gates[0], X = this.X = g0.half + 2, Y = this.Y = g0.top;
    this.frame = new THREE.InstancedMesh(this.truss(X, Y), ctx.world.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .46, metalness: .5 })), SLOTS);
    this.pads = new THREE.InstancedMesh(new THREE.BoxGeometry(5.4, 3, 5.4), ctx.course.mat.concrete, SLOTS * 2);
    const lg = this.leds(X, Y); this.iS = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4); this.iN = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 2), 2); lg.setAttribute('iS', this.iS); lg.setAttribute('iN', this.iN);
    this.led = new THREE.InstancedMesh(lg, this.ledMaterial(), SLOTS);
    for (const m of [this.frame, this.pads, this.led]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
    this.frame.castShadow = this.frame.receiveShadow = this.pads.receiveShadow = true;
    this.mats = this.gates.map(g => { const o = ctx.T.at(g.s, {}), c = ctx.place(g.s, g.u, 0); return new THREE.Matrix4().makeBasis(V(o.rx, 0, o.rz), V(0, 1, 0), V(-o.tx, 0, -o.tz)).setPosition(c.x, 0, c.z); }); // +Z patrzy na nadlatujących
    this.dist = this.gates.map((g, i) => ({ i, d: 0 })); this.shown = '';
  }

  /** Kratownica w układzie bramki: x w poprzek, y nad poziomem wody, stopy sięgają pod teren. */
  truss(X, Y) {
    const steel = [], dark = [], k = 1.25, off = k + .35, step = 3.1, lo = -9, hi = Y + off + k;
    const lattice = (P, a, b, n) => { // P(t, i) = róg i (0..3) na długości t
      for (let i = 0; i < 4; i++) steel.push(bar(P(a, i), P(b, i), .34));
      for (let q = 0; q < n; q++) { const t = a + (b - a) * q / n, e = a + (b - a) * (q + 1) / n; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; steel.push(bar(P(t, i), P(t, j), .17), (q + i) % 2 ? bar(P(t, i), P(e, j), .17) : bar(P(t, j), P(e, i), .17)); } }
    }, C = [[-k, -k], [k, -k], [k, k], [-k, k]];
    for (const e of [-1, 1]) lattice((t, i) => V(e * (X + off) + C[i][0], t, C[i][1]), lo, hi, Math.round((hi - lo) / step));
    lattice((t, i) => V(t, Y + off + C[i][0], C[i][1]), -X - off + k, X + off - k, Math.round(2 * X / step));
    for (const e of [-1, 1]) { // zastrzały w narożnikach i dwa odciągi na każdą stopę
      for (const z of [-k, k]) steel.push(bar(V(e * (X + .3), Y - 0.1, z), V(e * (X + off - k), Y - 5.5, z), .2));
      for (const z of [-1, 1]) steel.push(bar(V(e * (X + off), Y * .55, z * k), V(e * (X + off + 5), lo, z * 9), .2));
    }
    const box = (w, h, d, x, y, z) => dark.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z)); // obudowy pasów LED i tablica
    for (const z of [-1, 1]) { for (const e of [-1, 1]) box(1.3, Y + 1.6, .26, e * (X + .75), Y / 2 + .8, z * (k + .25)); box(2 * X + 2.8, 1.3, .26, 0, Y + .75, z * (k + .25)); box(12.4, 5.6, .5, 0, Y + 4.6, z * (k + .3)); }
    return merge([...steel.map(g => tint(g, 0xb4bac0)), ...dark.map(g => tint(g, 0x16181b))]);
  }

  /** Świecące powierzchnie. aP = droga od stopy do środka belki [m], w poprzek pasa 0..1, rodzaj (0 pas, 1 numer). */
  leds(X, Y) {
    const P = [], A = [], I = [], z0 = 1.25 + .4, quad = (c, a, kind) => { const b = P.length / 3; c.forEach((v, i) => { P.push(v.x, v.y, v.z); A.push(a[i][0], a[i][1], kind); }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const x0 = X + .25, x1 = X + 1.25, y0 = Y + .25, y1 = Y + 1.25;
    for (const z of [1, -1]) {
      for (const e of [-1, 1]) {
        const L = [V(e * x0, 1, z * z0), V(e * x1, 1, z * z0), V(e * x1, y1, z * z0), V(e * x0, y0, z * z0)], la = [[1, 0], [1, 1], [y1, 1], [y0, 0]], B = [V(e * x0, y0, z * z0), V(e * x1, y1, z * z0), V(0, y1, z * z0), V(0, y0, z * z0)], ba = [[y0, 0], [y1, 1], [y1 + x1, 1], [y0 + x0, 0]];
        quad(L, la, 0); quad(B, ba, 0);
        if (z > 0) { quad([V(e * (X + .02), 1, .45), V(e * (X + .02), 1, -.45), V(e * (X + .02), Y, -.45), V(e * (X + .02), Y, .45)], [[1, 0], [1, 1], [Y, 1], [Y, 0]], 0); } // wewnętrzny bok słupa
      }
      const w = 5.9, h = 2.55, y = Y + 4.6, zz = z * (1.25 + .57), q = z > 0 ? [[-w, -h], [w, -h], [w, h], [-w, h]] : [[w, -h], [-w, -h], [-w, h], [w, h]]; quad(q.map(p => V(p[0], y + p[1], zz)), [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); return g;
  }

  /** Numery w siatce 8 × 8. */
  numbers() {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 1024); x.fillStyle = '#fff'; x.font = '900 124px "Saira Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    this.gates.forEach((g, i) => x.fillText(String(i + 1).padStart(2, '0'), (i % 8 + .5) * 256, ((i >> 3) + .5) * 128 + 8));
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
  }

  ledMaterial() {
    return new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: { ...fogUniforms(), tNum: { value: this.numbers() }, now: { value: 0 }, len: { value: this.Y + this.X + 1 } },
      vertexShader: `attribute vec3 aP; attribute vec4 iS; attribute vec2 iN; varying vec3 vP; varying vec4 vS; varying vec2 vN;\n#include <fog_pars_vertex>\nvoid main(){ vP = aP; vS = iS; vN = iN; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `uniform sampler2D tNum; uniform float now, len; varying vec3 vP; varying vec4 vS; varying vec2 vN;\n#include <fog_pars_fragment>
      void main(){ vec3 col; float md = vS.w, age = vN.y;
        if (vP.z > .5) { // tablica z matrycy diod
          vec2 cell = vec2(mod(vN.x, 8.), 7. - floor(vN.x / 8.)), uv = (cell + vec2(.14 + vP.x * .72, .02 + vP.y * .96)) / 8.; float n = texture2D(tNum, uv).r; vec2 px = vP.xy * vec2(92., 40.), fw = fwidth(px); vec2 q = abs(fract(px) - .5); float dot_ = mix(smoothstep(.5, .3, max(q.x, q.y)), .62, clamp(max(fw.x, fw.y) * 1.6, 0., 1.));
          float on = md > 2.5 ? step(.35, fract(age * 2.2)) : 1.; col = vec3(.012) + vS.rgb * n * dot_ * on * (md > .5 ? 2.6 : 1.7) * mix(.8, 1.7, smoothstep(60., 500., length(vRel)));
        } else { // pas: segmenty 1,25 m z przerwami, z daleka zlewają się w ciągłą linię
          float c = vP.x / 1.25, fw = fwidth(c), id = floor(c), seg = mix(smoothstep(.5, .42, abs(fract(c) - .5)), .86, clamp(fw * 1.8, 0., 1.)), rim = .72 + .28 * smoothstep(.5, .1, abs(vP.y - .5)), k = .55;
          if (md > 2.5) k = (mod(id, 2.) < .5 ? 3.4 : .15) * (age < 1.6 ? step(.4, fract(age * 3.4)) : .6);                    // ominięta: przerywana, miga
          else if (md > 1.5) k = 2.0 + 7. * exp(-age * 2.2);                                                                   // zaliczona: rozbłysk i ciągłe światło
          else if (md > .5) { float w = fract((vP.x / len) * 1.5 - now * .85); k = 2.0 + 4.6 * pow(w, 5.); }                    // następna: fala biegnie od stóp do środka belki
          col = vS.rgb * k * seg * rim * mix(.62, 3., smoothstep(40., 700., length(vRel))); // z daleka jaśniej, z bliska widać diody
        }
        gl_FragColor = vec4(col, 1.);\n#include <fog_fragment>\n}` });
  }

  event(n, d) {
    if (n === 'gate' && this.state[d.i]) { const s = this.state[d.i]; s.mode = d.ok ? OK : MISS; s.at = this.t; if (d.ok) { s.col.copy(this.player()); this.flash = this.t; this.flashCol.copy(s.col); } else s.col.set(1, .035, .02); this.shown = ''; }
    if (n === 'go') for (const s of this.state) s.mode = IDLE;
  }
  /** Kolor gracza jako światło: pełna jasność, więc nawet Grafit widać. */
  player() { const c = new THREE.Color(this.ctx.me.color), m = Math.max(c.r, c.g, c.b, .001), g = Math.min(c.r, c.g, c.b) / m; return V(c.r / m, c.g / m, c.b / m).addScalar(g > .6 ? 0 : .02); }

  update(dt, t) {
    this.t = t; const { me, camera: cam } = this.ctx, fly = this.ctx.flying(), next = me.gate; this.led.material.uniforms.now.value = t % 1000;
    for (const e of this.dist) { const g = this.gates[e.i]; e.d = Math.hypot(g.c.x - cam.position.x, g.c.z - cam.position.z); } this.dist.sort((a, b) => a.d - b.d);
    const near = this.dist.slice(0, SLOTS).filter(e => e.d < 2800).map(e => e.i).sort((a, b) => a - b), key = near.join(); 
    if (key !== this.shown) { this.shown = key; const m = new THREE.Matrix4(); near.forEach((i, k) => { const g = this.gates[i]; this.frame.setMatrixAt(k, this.mats[i]); this.led.setMatrixAt(k, this.mats[i]); [g.L, g.R].forEach((p, e) => { m.copy(this.mats[i]); const r = V(0, 0, 0).setFromMatrixColumn(m, 0), o = (e ? 1 : -1) * (this.X + 1.6 - g.half); m.setPosition(p.x + r.x * o, Math.max(.2, p.y + .2), p.z + r.z * o); this.pads.setMatrixAt(k * 2 + e, m); }); }); this.frame.count = this.led.count = near.length; this.pads.count = near.length * 2; for (const q of [this.frame, this.led, this.pads]) q.instanceMatrix.needsUpdate = true; }
    near.forEach((i, k) => {
      const s = this.state[i], S = this.iS.array, isNext = fly && i === next && t - s.at > .6; if (isNext && s.mode !== NEXT) s.mode = NEXT; else if (!isNext && s.mode === NEXT) s.mode = IDLE; if (s.mode > NEXT && t - s.at > 14) s.mode = IDLE;
      let r = 1, g = .86, b = .62; if (s.mode === NEXT) { const f = Math.exp(-Math.max(0, t - this.flash) * 3.2), c = this.flashCol; r = .66 + (c.x - .66) * f; g = 1 + (c.y - 1) * f; b = .06 + (c.z - .06) * f; } else if (s.mode > NEXT) { r = s.col.x; g = s.col.y; b = s.col.z; }
      S[k * 4] = r; S[k * 4 + 1] = g; S[k * 4 + 2] = b; S[k * 4 + 3] = s.mode; this.iN.array[k * 2] = i; this.iN.array[k * 2 + 1] = t - s.at;
    }); this.iS.needsUpdate = this.iN.needsUpdate = true;
  }
}
