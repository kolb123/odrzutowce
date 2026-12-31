// Życie kanionu: pociągi na mostach, balony nad krawędzią i stada ptaków. Położenie wynika ze wspólnego zegara t,
// więc u wszystkich graczy jest takie samo; tylko płoszenie ptaków zależy od własnej maszyny.
import * as THREE from 'three';
import { HALF, SIZE, rng, track as T } from './terrain.js';
import { bar, merge, tint, wall, reach, rowOf, fogUniforms, LIT } from './extras-kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = V(0, 0, 0), S = V(1, 1, 1), UP = V(0, 1, 0);
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), DECK = 86;

export class Trains {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const { world, course } = ctx, mat = world.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .25 })), fixed = [];
    this.lines = course.items.filter(i => i.kind === 'bridge').map((it, i) => { const s = (it.a + it.b) / 2, o = T.at(s, {}), yaw = Math.atan2(o.rx, o.rz); // z siatki = kierunek jazdy (w poprzek kanionu)
      const L = { o, yaw, i, ends: [] }; for (const side of [-1, 1]) { const X = reach(wall(world, rowOf(s), side).pts); let d = 1e9; for (let y = DECK; y < DECK + 7; y++) d = Math.min(d, X[y]); L.ends.push(d < 900 ? d : T.width(s) + 40); fixed.push(...this.portal(L, side, L.ends[L.ends.length - 1])); }
      for (const g of [-.75, .75]) fixed.push(tint(bar(this.at(L, -L.ends[0] - 10, DECK + .12, g), this.at(L, L.ends[1] + 10, DECK + .12, g), .16), 0x5d5148)); return L; });
    const still = new THREE.Mesh(merge(fixed), mat); still.castShadow = still.receiveShadow = true; this.group.add(still);
    this.N = 7; const n = this.lines.length; this.loco = new THREE.InstancedMesh(this.locoGeo(), mat, n); this.cars = new THREE.InstancedMesh(this.carGeo(), mat, n * this.N); const cols = [0xb8431f, 0x2f6d8f, 0xd9a21b, 0x5c7a3a, 0xd8d4c8, 0x8c2f2a, 0x3d4f63], c = new THREE.Color();
    for (let i = 0; i < n * this.N; i++) this.cars.setColorAt(i, c.set(cols[(i * 3 + (i / this.N | 0)) % cols.length]));
    for (const m of [this.loco, this.cars]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
    this.lamp = new THREE.InstancedMesh(new THREE.CircleGeometry(.34, 14).translate(0, 3.15, 8.62), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 5.6) }), n); this.lamp.frustumCulled = false; this.group.add(this.lamp);
  }
  at(L, u, y, d = 0) { const o = L.o; return V(o.x + o.rx * u + o.tx * d, y, o.z + o.rz * u + o.tz * d); }
  /** Wlot tunelu kolejowego: betonowa rama osadzona w skale i ciemne wnętrze. */
  portal(L, side, d) {
    const g = [], q = new THREE.Matrix4().makeRotationY(L.yaw).setPosition(this.at(L, side * (d + 2), DECK)), add = (...a) => g.push(box(...a).applyMatrix4(q));
    for (const e of [-1, 1]) add(1.8, 11, 13, e * 4.1, 2.5, 0, 0xa9a294); add(10, 1.8, 13, 0, 8.3, 0, 0xa9a294); add(11.4, .9, 14, 0, 9.5, 0, 0x8d8678); add(6.6, 8.6, .4, 0, 3.6, -side * 2.9, 0x050506); return g;
  }
  locoGeo() { // spalinowóz, przód w +z
    const g = [box(2.9, .7, 17, 0, 1.15, 0, 0x23262a), box(2.2, 2.3, 11, 0, 2.6, -2.2, 0xc3411c), box(2.95, 3.1, 3.6, 0, 3.05, 5.2, 0xc3411c), box(2.4, 1.5, 1.9, 0, 2.2, 7.6, 0xc3411c), box(2.98, .42, 16.6, 0, 1.75, 0, 0xe9c33a), box(2.6, .95, .12, 0, 3.75, 7.02, 0x0d1114), box(3, .95, 1.7, 0, 3.75, 5.3, 0x0d1114), box(2.5, .22, 15, 0, 4.68, -.9, 0x2b2e33), box(1.2, .5, 1.8, 0, 4, -3, 0x33363b), box(1.2, .5, 1.8, 0, 4, -6, 0x33363b), box(3, .5, .4, 0, .8, 8.6, 0xe9c33a)];
    for (const z of [-5.6, 5.4]) g.push(box(2.3, .7, 4.4, 0, .62, z, 0x17191c)); this.wheels(g, [-7, -5.6, -4.2, 4, 5.4, 6.8]); return merge(g);
  }
  carGeo() { // platforma z kontenerem; biały kolor przejmuje barwę wagonu
    const g = [box(2.7, .4, 13.6, 0, 1.15, 0, 0x2c2a28), box(2.44, 2.6, 12.2, 0, 2.7, 0, 0xffffff)]; for (let i = 0; i < 20; i++) for (const e of [-1, 1]) g.push(box(.07, 2.3, .3, e * 1.24, 2.7, -5.7 + i * .6, 0xdedede)); for (const z of [-6.12, 6.12]) g.push(box(2.5, .16, .1, 0, 3.94, z, 0xc8c8c8), box(.12, 2.4, .1, 0, 2.7, z, 0x9a9a9a));
    for (const z of [-4.8, 4.8]) g.push(box(2.1, .5, 2.6, 0, .72, z, 0x17191c)); this.wheels(g, [-5.7, -3.9, 3.9, 5.7]); return merge(g);
  }
  wheels(g, list) { for (const z of list) for (const e of [-1, 1]) g.push(tint(new THREE.CylinderGeometry(.46, .46, .16, 14).rotateZ(Math.PI / 2).translate(e * .78, .5, z).toNonIndexed(), 0x3b3a39)); }
  update(dt, t) {
    const cam = this.ctx.camera.position; let far = true;
    this.lines.forEach((L, i) => {
      if (Math.hypot(L.o.x - cam.x, L.o.z - cam.z) < 4200) far = false; const span = L.ends[0] + L.ends[1] + 40, len = this.N * 14.6 + 20, period = (span + len) / 17 + 13, k = Math.floor(t / period + i * .47), q = (t / period + i * .47 - k) * period * 17, dir = (k + i) % 2 ? -1 : 1, from = dir > 0 ? -L.ends[0] - 20 : L.ends[1] + 20;
      const put = (mesh, n, back) => { const x = q - back, u = from + dir * x, vis = x > 0 && x < span; M.compose(this.at(L, u, DECK + .2), Q.setFromAxisAngle(UP, L.yaw + (dir > 0 ? 0 : Math.PI)), S.setScalar(vis ? 1 : 0)); mesh.setMatrixAt(n, M); };
      put(this.loco, i, 9); put(this.lamp, i, 9); for (let c = 0; c < this.N; c++) put(this.cars, i * this.N + c, 26 + c * 14.6);
    }); this.group.visible = !far; if (!far) for (const m of [this.loco, this.cars, this.lamp]) m.instanceMatrix.needsUpdate = true;
  }
}

export class Balloons {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const r = rng(91), n = 12, pal = [[0xd8321f, 0xf3ead6, 0xd8321f, 0xf0a81c], [0x1f5fa8, 0xf3ead6, 0x1f5fa8, 0x67b2d6], [0xe8a51b, 0x7a2a6e, 0xe8632a, 0x7a2a6e]];
    const mat = ctx.world.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: 0, side: THREE.DoubleSide })); this.sets = pal.map(p => { const m = new THREE.InstancedMesh(this.geo(p), mat, Math.ceil(n / 3)); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; });
    // nad kanionem, wyżej niż wolno latać (gra zawraca maszynę 55 m nad krawędzią)
    this.list = Array.from({ length: n }, (_, i) => { const s = (i + .2 + r() * .6) / n * T.L, o = T.at(s, {}), u = (r() - .5) * 260; return { x: o.x + o.rx * u, z: o.z + o.rz * u, y: Math.max(T.rim(s) + 88, ctx.world.height(o.x + o.rx * u, o.z + o.rz * u) + 48) + r() * 60, ph: r() * 6.3, k: 1.45 + r() * .5, w: .018 + r() * .014 }; }); if (!ctx.quality()) this.sets[2].visible = this.sets[1].visible = false; // słaby komputer: mniej balonów, ale w tych samych miejscach
  }
  geo(pal) {
    const G = 24, R = 18, P = [], N = [], C = [], I = [], c = new THREE.Color(), prof = v => { const a = v * Math.PI; return v < .62 ? [Math.sin(Math.min(1, v / .62) * Math.PI / 2) * 9.2, 9 + 9 * Math.cos(v / .62 * Math.PI / 2)] : [9.2 * Math.pow(Math.cos((v - .62) / .38 * Math.PI / 2 * .86), .8), 9 - (v - .62) / .38 * 12.5]; };
    for (let g = 0; g < G; g++) for (let j = 0; j < R; j++) { const b = P.length / 3; c.set(j > 5 && j < 8 ? pal[3] : pal[g % 2]); if (j > R - 3) c.set(pal[2]).multiplyScalar(.6); for (const [e, f] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const a = (g + e) / G * Math.PI * 2, [rad, y] = prof((j + f) / R), [r2, y2] = prof(Math.min(1, (j + f) / R + .01)), [r1, y1] = prof(Math.max(0, (j + f) / R - .01)), nr = y1 - y2, ny = r2 - r1, l = Math.hypot(nr, ny) || 1; P.push(Math.cos(a) * rad, y, Math.sin(a) * rad); const bulge = (e - .5) * .35, na = a + bulge; N.push(Math.cos(na) * nr / l, ny / l, Math.sin(na) * nr / l); C.push(c.r, c.g, c.b); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    const rest = [box(1.9, 1.35, 1.9, 0, -8.6, 0, 0x7a5230), box(2.05, .16, 2.05, 0, -7.9, 0, 0x3b2716), box(.5, .5, .5, 0, -5.9, 0, 0x55585c)]; for (const x of [-1, 1]) for (const z of [-1, 1]) rest.push(tint(bar(V(x * .9, -7.9, z * .9), V(x * 1.7, -3.4, z * 1.7), .07), 0x2a2a2a)); return merge([g, ...rest]);
  }
  update(dt, t) { this.list.forEach((b, i) => { const a = t * b.w + b.ph; M.compose(P.set(b.x + Math.sin(a) * 45, b.y + Math.sin(a * 2.3) * 7, b.z + Math.cos(a * .8) * 45), Q.setFromAxisAngle(UP, a * .7), S.setScalar(b.k)); this.sets[i % 3].setMatrixAt(i / 3 | 0, M); }); for (const m of this.sets) m.instanceMatrix.needsUpdate = true; }
}

const FLOCK = 18;
export class Birds {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const F = this.F = 7, r = rng(23), n = F * FLOCK, A = new Float32Array(n * 4), B = new Float32Array(n * 4); this.flocks = [];
    for (let f = 0, k = 0; f < F; f++) { // przy ścianach, z dala od środka trasy
      const s = (f + .35 + r() * .3) / F * T.L, side = r() < .5 ? -1 : 1, d = T.width(s) * .92, c = ctx.place(s, side * d, 0); c.y = Math.max(62, ctx.world.height(c.x, c.z) + 34) + r() * 22; this.flocks.push({ c, a: 0, dir: V(0, 0, 0) });
      for (let i = 0; i < FLOCK; i++, k++) { A.set([c.x, c.y, c.z, f], k * 4); B.set([r(), r(), r(), r()], k * 4); }
    }
    const g = new THREE.InstancedBufferGeometry(), pos = [0, 0, .75, .16, 0, 0, 0, .1, 0, 0, 0, .75, 0, .1, 0, -.16, 0, 0, 0, .1, 0, .16, 0, 0, 0, 0, -.85, 0, .1, 0, 0, 0, -.85, -.16, 0, 0], w = []; for (let i = 0; i < pos.length / 3; i++) w.push(0);
    for (const e of [-1, 1]) for (const T3 of [[[.08, .3], [.08, -.3], [.75, -.22]], [[.08, .3], [.75, -.22], [.75, .26]], [[.75, .26], [.75, -.22], [1.55, -.32]]]) for (const [x, z] of T3) { pos.push(e * x, .04, z); w.push(e * x); } // skrzydła: ramię i lotka
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = ctx.quality() ? n : 4 * FLOCK;
    this.u = { ...fogUniforms(), ...ctx.world.uni, clock: { value: 0 }, sc: { value: Array.from({ length: F }, () => new THREE.Vector4()) } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: this.u, vertexShader: `attribute float aW; attribute vec4 iA, iB; uniform float clock; uniform vec4 sc[${F}]; varying vec3 vW; varying float vK;\n#include <fog_pars_vertex>
      void main(){ vec4 s = sc[int(iA.w + .5)]; float sp = mix(.20, .34, iB.x), an = clock * sp + iB.y * 6.2832, R = 14. + 26. * iB.z; vec3 c = iA.xyz + vec3(cos(an) * R, (iB.w - .5) * 16. + sin(clock * .5 + iB.x * 9.) * 3., sin(an) * R);
        vec3 fd = vec3(-sin(an), 0., cos(an)); vec3 fl = normalize(s.xyz + (iB.xyz - .5) * 1.5 + vec3(0., .55, 0.)); c += fl * s.w * (55. + 45. * iB.z); vec3 f = normalize(mix(fd, fl, clamp(s.w * 1.6, 0., .9))), r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
        float rate = mix(6., 15., clamp(s.w * 2., 0., 1.)), ph = clock * rate * (.85 + .3 * iB.w) + iB.x * 20., glide = mix(smoothstep(-.2, .5, sin(clock * .7 + iB.y * 12.)), 1., clamp(s.w * 2., 0., 1.)), x = abs(aW), fa = sin(ph) * .75 * glide + .12, fb = sin(ph - .9) * .95 * glide; vec3 p = position * 1.7;
        if (x > 0.) { float in_ = min(x, .75), o = max(0., x - .75); p.y = (.04 + sin(fa) * in_ + sin(fb) * o) * 1.7; p.x = sign(aW) * (cos(fa) * in_ + cos(fb) * o) * 1.7; }
        vK = x; vW = c + r * p.x + u * p.y + f * p.z; vec4 mvPosition = viewMatrix * vec4(vW, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `${LIT(HALF, SIZE)} varying vec3 vW; varying float vK;\n#include <fog_pars_fragment>\nvoid main(){ vec3 c = mix(vec3(.80, .78, .74), vec3(.07, .065, .06), smoothstep(.62, .95, vK)); gl_FragColor = vec4(c * (vec3(.36, .38, .44) + vec3(1.0, .93, .8) * lit(vW)), 1.);\n#include <fog_fragment>\n}` })); m.frustumCulled = false; this.group.add(m);
  }
  update(dt, t) {
    this.u.clock.value = t % 10000; const { me } = this.ctx, p = me.pos, v = me.vel;
    this.flocks.forEach((f, i) => { P.subVectors(f.c, p); const d = P.length(), hit = d < 210 && !me.dead; if (hit && f.a < .05) f.dir.copy(P).setY(P.y * .3).normalize().addScaledVector(v, .5 / Math.max(1, me.speed)).normalize(); f.goal = hit ? 1 : (f.goal ?? 0) * Math.exp(-dt * .35); f.a += (f.goal - f.a) * Math.min(1, dt * (hit ? 1.5 : .8)); this.u.sc.value[i].set(f.dir.x, f.dir.y, f.dir.z, f.a); });
  }
}
