// Przeszkody na trasie: łuki, tunele, iglice, mosty, wiatraki, kolejka linowa, bramki.
// Każda dodaje siatkę, bryły kolizji (świat) i punkty przelotu (s, u, y) dla botów.
import * as THREE from 'three';
import { track as T, noise, noise3, rng, PLAN, STEP, slot, rockDetail } from './terrain.js';
import { mergeSimple } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
/** Punkt w układzie toru: s wzdłuż, u w prawo, y w górę. */
export const place = (s, u, y, out = V(0, 0, 0)) => { const o = T.at(s, place.o); return out.set(o.x + o.rx * u, y, o.z + o.rz * u); };
place.o = {};

function segDist(p, a, b) { // odległość punktu od odcinka
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = x * x + y * y + z * z;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / l));
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t, p.z - a.z - z * t);
}

export class Course {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.items = []; this.gates = []; this.line = []; this.dyn = []; this.r = rng(42);
    const M = (color, rough, metal = 0, o = {}) => world.patch(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...o }));
    this.mat = { steel: M(0x9c3b24, .55, .35), concrete: M(0xb9b2a4, .9), white: M(0xf1f0ea, .42), dark: M(0x24262a, .6, .4), rope: M(0x2a2a2c, .6, .5), paint: M(0xffffff, .5, 0, { vertexColors: true }) };
    PLAN.forEach((k, i) => { this.kind = k; this.s0 = slot(i); this[k.replace(/2$/, '')]?.(k.endsWith('2')); });
    this.makeLine(); this.makeGates();
  }
  add(geo, mat, cast = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; this.group.add(m); return m; }
  /** Rejestruje bryły w zakresie [a, b] długości toru. */
  solid(a, b, shapes) { this.items.push({ a, b, shapes, kind: this.kind }); }
  pass(s, u, y) { this.line.push([s, u, 15 + (y - 22) * .55]); } // linia tuż nad ziemią

  // --- skały ---
  tube(path, rad, segs, sides, amp = .3, seed = 0) {
    const P = [], I = [], c = [], n = V(0, 0, 0), b = V(0, 0, 0), t = V(0, 0, 0); for (let i = 0; i <= segs; i++) c.push(path(i / segs));
    let ref = V(0, 0, 1);
    for (let i = 0; i <= segs; i++) {
      t.subVectors(c[Math.min(segs, i + 1)], c[Math.max(0, i - 1)]).normalize(); if (i === 0 && Math.abs(t.z) > .8) ref.set(1, 0, 0);
      n.copy(ref).addScaledVector(t, -ref.dot(t)).normalize(); ref.copy(n); b.crossVectors(t, n); const R = rad(i / segs);
      for (let j = 0; j <= sides; j++) {
        const a = (j % sides) / sides * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), d = V(n.x * x + b.x * y, n.y * x + b.y * y, n.z * x + b.z * y), q = c[i];
        const k = noise3((q.x + d.x * R) / 21 + seed, (q.y + d.y * R) / 15, (q.z + d.z * R) / 21) * 1.15 + noise3((q.x + d.x * R) / 7, (q.y + d.y * R) / 4.5 + seed, (q.z + d.z * R) / 7) * .4;
        const r = Math.max(.02, R * (1 + amp * k) + rockDetail(q.x + d.x * R, q.y + d.y * R, q.z + d.z * R, .85) * Math.min(1, R / 9) * .8); P.push(q.x + d.x * r, q.y + d.y * r, q.z + d.z * r);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) { const k = i * (sides + 1) + j; I.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    // zszycie normalnych na szwie
    const N = g.attributes.normal; for (let i = 0; i <= segs; i++) { const a = i * (sides + 1), e = a + sides, x = N.getX(a) + N.getX(e), y = N.getY(a) + N.getY(e), z = N.getZ(a) + N.getZ(e), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(e, x / l, y / l, z / l); }
    return g;
  }
  rockTube(path, rad, o = {}) {
    const { segs = 170, sides = 72, amp = .3, k = .9, seed = this.r() * 50 } = o; this.add(this.tube(path, rad, segs, sides, amp, seed), this.w.rock);
    const n = o.n ?? 14, out = []; for (let i = 0; i < n; i++) out.push({ c: 1, a: path(i / n), b: path((i + 1) / n), r: Math.min(rad(i / n), rad((i + 1) / n)) * k }); return out;
  }
  archAt(s, h, r, lean) {
    const A = T.width(s) + 34, sk = (this.r() - .5) * 60;
    const path = t => { const a = (1 - t) * Math.PI, u = Math.cos(a) * A; return place(s + sk * Math.cos(a) * .6 + lean * Math.sin(a), u, 6 + Math.pow(Math.sin(a), .72) * h); };
    this.solid(s - 90, s + 90, this.rockTube(path, t => r * (1.55 - Math.sin(t * Math.PI) * .75), { segs: 260 }));
  }
  arch(two) {
    const s = this.s0, h = 74 + this.r() * 18; const u = (this.r() - .5) * 44; this.archAt(s, h, 15, 12); this.pass(s, u, 34);
    if (two) { this.archAt(s + 220, h + 26, 13, -14); this.archAt(s + 355, h - 8, 11, 8); this.pass(s + 220, u * .4, 38); this.pass(s + 355, u * .2, 34); }
  }
  pillars() {
    const s = this.s0, side = this.r() < .5 ? 1 : -1, w = T.width(s), list = [[-270, -.46], [-30, .46], [-50, -.66], [325, -.18], [340, .88]];
    for (const [ds, f] of list) {
      const u = f * w * side, h = 92 + this.r() * 60, r = 8.5 + this.r() * 5, bx = (this.r() - .5) * 16, a = place(s + ds, u, -20);
      const cap = this.r() < .6, path = t => V(a.x + bx * t * t + noise(t * 2, u) * 6, a.y + (h + 6) * t, a.z + noise(u, t * 2) * 6);
      this.solid(s + ds - 45, s + ds + 45, this.rockTube(path, t => t > .995 ? .05 : r * (1.5 - .8 * Math.pow(t, .55)) * (cap && t > .84 ? 1.75 * Math.sqrt(Math.max(.02, 1 - ((t - .92) / .08) ** 2 * .9)) : 1), { segs: 130, sides: 46, amp: .30, k: .84 }));
    }
    this.pass(s - 270, .06 * w * side, 38); this.pass(s - 30, -.08 * w * side, 38); this.pass(s + 270, .32 * w * side, 38); this.pass(s + 380, .34 * w * side, 36);
  }
  slab() {
    const s = this.s0, side = this.r() < .5 ? 1 : -1, w = T.width(s);
    [[-195, side], [235, -side]].forEach(([ds, d]) => {
      const a = place(s + ds - 25, -d * w * 1.02, -8), b = place(s + ds + 25, d * (w + 44), 184);
      this.solid(s + ds - 70, s + ds + 70, this.rockTube(t => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t), t => 12.5 + 4 * Math.sin(t * 3), { segs: 170, amp: .32, k: .86 }));
      this.pass(s + ds, d * w * .30, 24);
    });
  }
  spurs(two) { const a = two ? -1 : 1, s = this.s0; this.pass(s - 250, -a * T.width(s) * .24, 34); this.pass(s + 290, a * T.width(s) * .24, 34); }

  tunnel() {
    const len = 170 + this.r() * 90, a = this.s0 - len / 2, Ri = 51, Rh = 64, W = T.width(this.s0) + 46, top = 128, P = [], I = [], seed = this.r() * 40, SN = Math.round(len / 2.6), FN = 110, JN = 34;
    const inner = (f, k = 1) => [Math.cos(f) * Ri * k, Math.sin(f) * Rh * k], sg = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e), outer = f => [sg(Math.cos(f), .32) * W, Math.pow(Math.max(0, Math.sin(f)), .26) * top];
    const put = (s, u, y, amp, ds) => { const p = place(s + ds, u, y - 3), k = noise3(p.x / 24 + seed, p.y / 17, p.z / 24) * amp + noise3(p.x / 7, p.y / 4.5 + seed, p.z / 7) * amp * .33; return [p, k]; };
    const grid = (nx, ny, fn, want) => { const b = P.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const p = fn(i / nx, j / ny); P.push(p.x, p.y, p.z); } // kierunek ścianek ustalany głosowaniem: want(środek) = strona, z której mają być widoczne
      const q = k => V(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); let vote = 0; for (let j = 1; j < ny; j += Math.max(1, ny >> 3)) for (let i = 1; i < nx; i += Math.max(1, nx >> 4)) { const k = b + j * (nx + 1) + i, A = q(k), n = q(k + 1).sub(A).cross(q(k + nx + 1).sub(A)); vote += Math.sign(n.dot(want(A))); }
      const flip = vote < 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = b + j * (nx + 1) + i, m = k + nx + 1; flip ? I.push(k, m, k + 1, k + 1, m, m + 1) : I.push(k, k + 1, m, k + 1, m + 1, m); } };
    const rag = f => 9 * noise(f * 3 + seed, 3), S = v => a + len * v, inn = (f, v) => { const s = S(v), c = inner(f), [p, k] = put(s, c[0], c[1], 1, 0), o = T.at(s, place.o), nu = Math.cos(f), ny = Math.sin(f), d = Math.abs(k) * 6 + rockDetail(p.x, p.y, p.z, .8) * .7 + 1; return p.add(V(o.rx * nu * d, ny * d, o.rz * nu * d)); };
    const outr = (f, v) => { const c = outer(f), [p, k] = put(S(v), c[0], c[1] + 3, 1, 0); p.y += k * 14; return p; };
    const axis = A => { const r = T.project(A.x, A.z, -1, {}); return place(r.s, 0, 22).sub(A); }; grid(FN, SN, (x, y) => inn(x * Math.PI, y), axis); grid(FN, SN, (x, y) => outr(x * Math.PI, y), A => axis(A).negate());
    for (const e of [0, 1]) grid(FN, JN, (x, y) => { const f = x * Math.PI, p = inn(f, e), q = outr(f, e), t = y; p.lerp(q, t); const o = T.at(S(e), place.o), b = Math.sin(t * Math.PI) * (e ? 1 : -1) * Math.max(1.5, 13 + 13 * noise3(p.x / 22, p.y / 16 + seed, p.z / 22) + 4 * noise3(p.x / 6, p.y / 5, p.z / 6)); p.x += o.tx * b; p.z += o.tz * b; return p; }, () => { const o = T.at(S(e), {}); return V(o.tx, 0, o.tz).multiplyScalar(e ? 1 : -1); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); this.add(g, this.w.rock);
    this.solid(a - 6, a + len + 6, [{ c: 2, a, b: a + len, Ri: Ri * 1.03, Rh: Rh * 1.02, top: top + 4, W }]); this.pass(a - 40, 0, 32); this.pass(a + len / 2, 0, 31); this.pass(a + len + 40, 0, 32);
    // lampy w środku
    const lg = new THREE.SphereGeometry(.7, 10, 8), lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.2, 2) });
    for (let s = a + 18; s < a + len - 10; s += 24) for (const f of [.24, .76]) { const c = inner(f * Math.PI, .97), m = new THREE.Mesh(lg, lm); m.position.copy(place(s, c[0], c[1] - 3)); this.group.add(m); }
  }

  // --- konstrukcje ---
  beam(list, a, b, w, h = w) { const d = V(0, 0, 0).subVectors(b, a), l = d.length(), g = new THREE.BoxGeometry(w, h, l), m = new THREE.Matrix4().lookAt(b, a, Math.abs(d.y / l) > .95 ? V(1, 0, 0) : UP); m.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); g.applyMatrix4(m); list.push(g); }
  bridge() {
    const s = this.s0, W = T.width(s) + 62, y = 84, st = [], co = [], sh = [], P = (u, h, d) => { const o = T.at(s, place.o); return V(o.x + o.rx * u + o.tx * d, h, o.z + o.rz * u + o.tz * d); };
    this.beam(co, P(-W, y + 1.2, 0), P(W, y + 1.2, 0), 11, 1.6);
    for (const d of [-5, 5]) {
      this.beam(st, P(-W, y, d), P(W, y, d), .9, 1.4); this.beam(st, P(-W, y - 11, d), P(W, y - 11, d), .9, 1.2); this.beam(st, P(-W, y + 3.2, d), P(W, y + 3.2, d), .22);
      for (let u = -W, i = 0; u < W - 1; u += 9, i++) { const v = Math.min(W, u + 9); this.beam(st, P(u, y, d), P(u, y - 11, d), .55); this.beam(st, i % 2 ? P(u, y, d) : P(u, y - 11, d), i % 2 ? P(v, y - 11, d) : P(v, y, d), .5); this.beam(st, P(u, y + 1.4, d), P(u, y + 3.2, d), .16); }
    }
    for (let u = -W; u < W; u += 9) this.beam(st, P(u, y - 11, -5), P(u, y - 11, 5), .45);
    const pu = 37; for (const e of [-1, 1]) {
      for (const d of [-5, 5]) { this.beam(co, P(e * pu, -20, d * 1.7), P(e * pu, y - 11.5, d), 3.6, 4.2); sh.push({ c: 1, a: P(e * pu, -20, d * 1.7), b: P(e * pu, y - 11, d), r: 2 }); }
      for (let h = 14; h < y - 14; h += 19) { const k = d => d * (1.7 - .7 * h / (y - 11)); this.beam(co, P(e * pu, h, k(-5)), P(e * pu, h, k(5)), 1.8, 2.2); sh.push({ c: 1, a: P(e * pu, h, k(-5)), b: P(e * pu, h, k(5)), r: 1.1 }); }
    }
    for (const d of [-4, 4]) for (const h of [y + 1, y - 5, y - 10]) sh.push({ c: 1, a: P(-W, h, d), b: P(W, h, d), r: 2.6 });
    this.add(mergeSimple(st), this.mat.steel); this.add(mergeSimple(co), this.mat.concrete); this.solid(s - 25, s + 25, sh); this.pass(s, this.r() < .5 ? 0 : (this.r() - .5) * 30, 34);
  }
  turbines() {
    const w = T.width(this.s0); if (!this.blade) {
      const sh = new THREE.Shape(); sh.moveTo(-.7, 0); sh.bezierCurveTo(-1.9, 6, -2.2, 9, -1.6, 14); sh.lineTo(-.25, 41); sh.lineTo(.25, 41); sh.lineTo(1, 12); sh.lineTo(.7, 0);
      this.blade = new THREE.ExtrudeGeometry(sh, { depth: .5, bevelEnabled: true, bevelSize: .15, bevelThickness: .3, bevelSegments: 2 }); this.blade.translate(0, 0, -.25);
    }
    [[-165, -.48, 82], [85, .46, 90], [345, -.44, 80]].forEach(([ds, f, hub], i) => {
      const s = this.s0 + ds, u = f * w, base = place(s, u, -20), o = T.at(s, {}), yaw = Math.atan2(-o.tx, -o.tz), h = place(s, u, hub), g = new THREE.CylinderGeometry(1.5, 3.1, hub + 20, 28); g.translate(base.x, (hub - 20) / 2, base.z); this.add(g, this.mat.white);
      const n = new THREE.CapsuleGeometry(1.9, 7, 6, 16).rotateX(Math.PI / 2); const nm = this.add(n, this.mat.white); nm.position.copy(h).y += .6; nm.rotation.y = yaw;
      const rot = new THREE.Group(); rot.position.copy(h); rot.position.x += -o.tx * 5.4; rot.position.z += -o.tz * 5.4; rot.position.y += .6; rot.rotation.order = 'YXZ'; rot.rotation.y = yaw + Math.PI;
      const hubm = new THREE.Mesh(new THREE.SphereGeometry(2, 20, 14), this.mat.white); rot.add(hubm); const spin = new THREE.Group(); rot.add(spin);
      for (let b = 0; b < 3; b++) { const m = new THREE.Mesh(this.blade, this.mat.white); m.rotation.z = b * Math.PI * 2 / 3; m.castShadow = true; spin.add(m); } this.group.add(rot);
      const c = rot.position.clone(), blades = [0, 1, 2].map(() => ({ c: 1, a: c, b: V(0, 0, 0), r: 1.1 })), dir = i % 2 ? 1 : -1, rate = .95 + i * .12;
      this.dyn.push(t => { const a = (t * rate * dir + i) % (Math.PI * 2); spin.rotation.z = a; const Rx = Math.cos(rot.rotation.y), Rz = -Math.sin(rot.rotation.y); blades.forEach((q, b) => { const k = a + b * Math.PI * 2 / 3, x = -Math.sin(k) * 40; q.b.set(c.x + Rx * x, c.y + Math.cos(k) * 40, c.z + Rz * x); }); });
      this.solid(s - 30, s + 30, [{ c: 1, a: base, b: h, r: 2.2 }, ...blades]); this.pass(s, u > 0 ? -.04 * w : .05 * w, 29);
    });
  }
  cable() {
    const s = this.s0, W = T.width(s) + 90, y = 74, P = (u, off, d) => { const k = u / W; return place(s, u, y + off + 62 * k * k).add(V(T.at(s, place.o).tx * d, 0, place.o.tz * d)); }, sh = [];
    for (const d of [-6, 6]) { const pts = []; for (let i = 0; i <= 24; i++) pts.push(P((i / 12 - 1) * W, 0, d)); this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, .32, 6), this.mat.rope); for (let i = 0; i < 24; i += 2) sh.push({ c: 1, a: pts[i], b: pts[i + 2], r: .5 }); }
    const ball = [], colr = new THREE.Color(); for (let i = 1; i < 14; i++) { const g = new THREE.SphereGeometry(1.5, 16, 12); g.translate(...P((i / 7 - 1) * W, 0, i % 2 ? 6 : -6).toArray()); tint(g, colr.set(i % 2 ? 0xd8301c : 0xf4f1ea)); ball.push(g); } this.add(mergeSimple(ball), this.mat.paint);
    for (const e of [-1, 1]) { const l = [], h = this.w.height(P(e * W, 0, 0).x, P(e * W, 0, 0).z), t = P(e * W, 0, 0).y; for (const d of [-6, 6]) this.beam(l, P(e * W, h - t - 4, d * 1.6), P(e * W, 4, d), 1.8); this.beam(l, P(e * W, 2, -9), P(e * W, 2, 9), 1.6); this.add(mergeSimple(l), this.mat.steel); }
    // wagoniki jeżdżą według wspólnego zegara
    const body = new THREE.BoxGeometry(5, 4.4, 8).translate(0, -8, 0), arm = new THREE.BoxGeometry(.4, 6, .4).translate(0, -3, 0), win = new THREE.BoxGeometry(5.1, 1.7, 7.2).translate(0, -7.3, 0);
    for (const [d, sg] of [[-6, 1], [6, -1]]) { const g = new THREE.Group(); for (const [q, m] of [[body, this.mat.steel], [arm, this.mat.dark], [win, this.mat.dark]]) { const k = new THREE.Mesh(q, m); k.castShadow = true; g.add(k); } this.group.add(g); const o = T.at(s, {}); g.rotation.y = Math.atan2(o.rx, o.rz); const cap = { c: 1, a: V(0, 0, 0), b: V(0, 0, 0), r: 2.8 }; sh.push(cap);
      this.dyn.push(t => { g.position.copy(P(Math.sin(t * .16 * sg + d) * W * .85, 0, d)); cap.a.copy(g.position); cap.b.copy(g.position); cap.a.y -= 6.5; cap.b.y -= 9.4; }); }
    this.solid(s - 30, s + 30, sh); this.pass(s, (this.r() - .5) * 50, 36);
  }
  start() {
    const st = [], W = 48, H = 72, P = (u, y, d) => { const o = T.at(0, place.o); return V(o.x + o.rx * u + o.tx * d, y, o.z + o.rz * u + o.tz * d); };
    const tower = (a, b, k) => { const n = 11; for (let i = 0; i < n; i++) { const q = t => c => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t).add(c); const A = q(i / n), B = q((i + 1) / n), c4 = k; for (let j = 0; j < 4; j++) { this.beam(st, A(c4[j]), B(c4[j]), .5); this.beam(st, A(c4[j]), B(c4[(j + 1) % 4]), .26); this.beam(st, A(c4[j]), A(c4[(j + 1) % 4]), .26); } } };
    const o = T.at(0, {}), c = (u, y, d) => V(o.rx * u + o.tx * d, y, o.rz * u + o.tz * d);
    for (const e of [-1, 1]) tower(P(e * W, -18, 0), P(e * W, H, 0), [c(-2, 0, -2), c(2, 0, -2), c(2, 0, 2), c(-2, 0, 2)]); tower(P(-W, H, 0), P(W, H, 0), [c(0, -2, -2), c(0, 2, -2), c(0, 2, 2), c(0, -2, 2)]);
    this.add(mergeSimple(st), this.mat.dark);
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 256; const x = cv.getContext('2d'); x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 2048, 256); x.fillStyle = '#121417'; for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2 && (i < 18 || i > 45)) x.fillRect(i * 32, j * 32, 32, 32); x.font = '900 190px "Saira Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('START', 1024, 140);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const m = this.w.patch(new THREE.MeshStandardMaterial({ map: tx, roughness: .8 }));
    for (const f of [0, 1]) { const b = this.add(new THREE.PlaneGeometry(W * 2 - 6, 11.5), m); b.position.copy(P(0, H - 8, f ? .4 : -.4)); b.rotation.y = Math.atan2(o.tx, o.tz) + (f ? 0 : Math.PI); }
    this.solid(-15, 15, [{ c: 1, a: P(-W, H, 0), b: P(W, H, 0), r: 2.4 }, { c: 1, a: P(-W, H - 8, 0), b: P(W, H - 8, 0), r: 4.5 }, ...[-1, 1].map(e => ({ c: 1, a: P(e * W, -18, 0), b: P(e * W, H, 0), r: 2.4 }))]); this.pass(0, 0, 36);
  }

  // --- bramki z pylonów (jak w wyścigach lotniczych) ---
  makeGates() {
    const Hh = 25, g = new THREE.CylinderGeometry(.6, 2.7, Hh, 20, 24, false); g.translate(0, Hh / 2, 0); const p = g.attributes.position, c = []; for (let i = 0; i < p.count; i++) { const k = p.getY(i) / Hh, red = (k > .2 && k < .4) || (k > .6 && k < .8); c.push(...(red ? [.80, .06, .03] : [.93, .92, .88])); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const list = [], o = {};
    for (let i = 0; i < PLAN.length; i++) {
      const s = slot(i) + STEP / 2, clear = !this.items.some(q => s > q.a - 40 && s < q.b + 40), w = T.width(s) - 36, u = Math.max(-w, Math.min(w, this.lineAt(s, o).u)); if (clear) list.push({ s, u, half: 21 });
    }
    const im = this.pylons = new THREE.InstancedMesh(g, this.mat.paint, list.length * 2); im.castShadow = true; im.frustumCulled = false; const m = new THREE.Matrix4(), q = V(0, 0, 0);
    list.forEach((G, i) => { G.i = i; for (const e of [0, 1]) { place(G.s, G.u + (e ? 1 : -1) * G.half, 0, q); const h = Math.max(-1, this.w.height(q.x, q.z) - .5); m.makeTranslation(q.x, h, q.z); im.setMatrixAt(i * 2 + e, m); G[e ? 'R' : 'L'] = V(q.x, h, q.z); } G.c = place(G.s, G.u, 24); G.top = 46; this.gates.push(G); });
    this.group.add(im);
  }
  makeLine() { // gładka linia przelotu dla botów
    const L = this.line.map(p => [T.wrap(p[0]), p[1], p[2]]).sort((a, b) => a[0] - b[0]), n = L.length; this.pts = L;
    const gap = (a, b) => T.wrap(b[0] - a[0]) || T.L, slope = (i, c) => { const a = L[(i - 1 + n) % n], b = L[i], d = L[(i + 1) % n]; return (d[c] - a[c]) / (gap(a, b) + gap(b, d)); };
    const raw = (s, o) => { s = T.wrap(s); let i = L.findIndex(p => p[0] > s); if (i < 0) i = 0; const j = (i - 1 + n) % n, a = L[j], b = L[i], d = gap(a, b), t = T.wrap(s - a[0]) / d, h = [2 * t ** 3 - 3 * t * t + 1, (t ** 3 - 2 * t * t + t) * d, 3 * t * t - 2 * t ** 3, (t ** 3 - t * t) * d]; const e = c => h[0] * a[c] + h[1] * slope(j, c) + h[2] * b[c] + h[3] * slope(i, c); o.u = e(1); o.y = e(2); return o; };
    // próbkowanie i wygładzenie, żeby linia dała się wylatać
    const m = Math.round(T.L / 10), MM = m, h = T.L / m, o = {}; let U = new Float32Array(m), Y = new Float32Array(m); for (let i = 0; i < m; i++) { raw(i * h, o); U[i] = o.u; Y[i] = o.y; }
    const box = (A, r) => A.map((_, i) => { let q = 0; for (let k = -r; k <= r; k++) q += A[(i + k + m) % m]; return q / (2 * r + 1); }); for (let k = 0; k < 3; k++) { U = box(U, 6); Y = box(Y, 6); } const q = new THREE.Vector3(), low = Y.map((y, i) => { let m = 15; for (const e of [-14, 0, 14]) { place(i * h, U[i] + e, 0, q); m = Math.max(m, this.w.height(q.x, q.z) + 12.5); } return m; }); Y = box(Y.map((y, i) => { let m = y; for (let k = -4; k <= 4; k++) m = Math.max(m, low[(i + k + MM) % MM]); return m; }), 4);
    this.lineAt = (s, o) => { const q = T.wrap(s) / h, i = Math.floor(q) % m, j = (i + 1) % m, f = q - Math.floor(q); o.u = U[i] + (U[j] - U[i]) * f; o.y = Y[i] + (Y[j] - Y[i]) * f; return o; };
  }
  /** Najostrzejszy skręt optymalnej linii w zakresie [s + a, s + b]: krzywizna ze znakiem (+ w prawo). */
  bend(s, a, b) {
    if (!this.bends) { const n = Math.round(T.L / 15), o = {}, P = Array.from({ length: n }, (_, i) => { this.lineAt(i * T.L / n, o); return place(i * T.L / n, o.u, 0); }); this.bends = Float32Array.from(P, (p, i) => { const q = P[(i - 3 + n) % n], r = P[(i + 3) % n], ax = p.x - q.x, az = p.z - q.z, bx = r.x - p.x, bz = r.z - p.z; return Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2); }); }
    const n = this.bends.length, h = T.L / n; let m = 0; for (let d = a; d <= b; d += h) { const k = this.bends[Math.floor(T.wrap(s + d) / h) % n]; if (Math.abs(k) > Math.abs(m)) m = k; } return m;
  }
  safeS(s) { // bezpieczne miejsce odrodzenia przed s
    for (let k = 0; k < 60; k++, s -= 30) { const w = T.wrap(s); if (!this.items.some(q => [0, T.L, -T.L].some(o => w + o > q.a - 260 && w + o < q.b + 25)) && !SPUR_NEAR(w)) return w; } return T.wrap(s);
  }
  update(t) { for (const f of this.dyn) f(t); }

  /** Czy kula (p, r) dotyka przeszkody? s, u – rzut punktu na tor. */
  hit(p, r, s, u) {
    for (const it of this.items) {
      let q = s; if (q > it.b + 1000) q -= T.L; else if (q < it.a - 1000) q += T.L; if (q < it.a || q > it.b) continue;
      for (const c of it.shapes) {
        if (c.c === 1) { if (segDist(p, c.a, c.b) < c.r + r) return it; }
        else if (q > c.a && q < c.b && p.y < c.top && Math.abs(u) < c.W) { const m = r * .6, a = Math.abs(u) + m, y = Math.max(0, p.y + 3 + m); if ((a / c.Ri) ** 2 + (y / c.Rh) ** 2 > 1) return it; }
      }
    } return null;
  }
}
const SPUR_NEAR = s => PLAN.some((k, i) => { if (!k.startsWith('spurs')) return false; const d = T.wrap(s - slot(i) + T.L / 2) - T.L / 2; return d > -560 && d < 360; });
function tint(g, c) { const n = g.attributes.position.count, a = []; for (let i = 0; i < n; i++) a.push(c.r, c.g, c.b); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); }
