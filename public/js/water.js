// Woda w ruchu: kilwater, kręgi, bryzgi i kanistry paliwa ukryte pod powierzchnią.
import * as THREE from 'three';
import { track as T, noise, ARENA } from './world.js';

const V3 = THREE.Vector3, A = new V3(), B = new V3(), rand = (a, b) => a + Math.random() * (b - a), R = () => Math.random() * 2 - 1;
export const riverU = s => 24 * Math.sin(s / 173) + 9 * Math.sin(s / 61); // środek nurtu

/** Spieniony ślad na powierzchni, rozchodzący się za maszyną. */
class Wake {
  constructor(scene, uni, n = 64) {
    this.n = n; this.p = []; this.acc = 0; const g = this.g = new THREE.BufferGeometry(), I = []; this.P = new Float32Array(n * 6); this.D = new Float32Array(n * 4); for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('d', new THREE.BufferAttribute(this.D, 2)); g.setIndex(I);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: uni, vertexShader: 'attribute vec2 d; varying vec2 q; varying vec3 w; void main(){ q = d; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 q; varying vec3 w; uniform sampler2D tNoise, tMap; uniform float time; void main(){ float e = abs(q.x), n = texture2D(tNoise, w.xz * .11).r * .6 + texture2D(tNoise, w.xz * .37 + time * .02).a * .5; float a = (smoothstep(.62, .92, e) * smoothstep(1., .94, e) * 1.1 + smoothstep(.55, 0., e) * .75) * q.y; a *= smoothstep(.30, .62, n + q.y * .28); gl_FragColor = vec4(vec3(.80, .83, .81), clamp(a, 0., .92)); }' })); this.m.frustumCulled = false; this.m.renderOrder = 2; scene.add(this.m);
  }
  update(dt, pos, vel, k) {
    for (const q of this.p) { q.t += dt; q.w += dt * (7 + 9 * Math.exp(-q.t * 1.5)); } this.acc += dt; if (k > .02 && this.acc > .018) { this.acc = 0; const l = Math.hypot(vel.x, vel.z) || 1; this.p.unshift({ x: pos.x, z: pos.z, rx: -vel.z / l, rz: vel.x / l, w: 2.2, k, t: 0 }); if (this.p.length > this.n) this.p.pop(); } else if (k <= .02 && this.p.length && this.acc > .018) { this.acc = 0; if (this.p[0].k > 0) this.p.unshift({ ...this.p[0], k: 0 }); }
    while (this.p.length && this.p.at(-1).t > 3.4) this.p.pop(); const L = this.p.length; this.m.visible = L > 1; if (L < 2) return;
    for (let i = 0; i < this.n; i++) { const q = this.p[Math.min(i, L - 1)], f = i < L ? q.k * Math.max(0, 1 - q.t / 3.4) ** 1.3 : 0, o = i * 6, c = i * 4; this.P[o] = q.x + q.rx * q.w; this.P[o + 1] = .10; this.P[o + 2] = q.z + q.rz * q.w; this.P[o + 3] = q.x - q.rx * q.w; this.P[o + 4] = .10; this.P[o + 5] = q.z - q.rz * q.w; this.D[c] = 1; this.D[c + 1] = f; this.D[c + 2] = -1; this.D[c + 3] = f; }
    this.g.attributes.position.needsUpdate = this.g.attributes.d.needsUpdate = true;
  }
}

export class Water {
  constructor(scene, world, fx) {
    Object.assign(this, { scene, world, fx }); this.wakes = new Map(); this.acc = new Map(); this.rings = [];
    const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...world.uni, k: { value: 0 } }, vertexShader: 'varying vec2 v; varying vec3 w; void main(){ v = uv * 2. - 1.; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: 'varying vec2 v; varying vec3 w; uniform sampler2D tNoise; uniform float k; void main(){ float r = length(v), n = texture2D(tNoise, w.xz * .13).r; float a = smoothstep(.55, .85, r + (n - .5) * .3) * smoothstep(1., .90, r) + smoothstep(.75, .1, r) * .7 * (1. - k); gl_FragColor = vec4(vec3(.82, .85, .83), clamp(a * smoothstep(.28, .6, n + .25) * (1. - k) * 1.1, 0., .9)); }' });
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rm.clone()); m.material.uniforms = { ...world.uni, k: { value: 1 } }; m.visible = false; m.renderOrder = 2; scene.add(m); this.rings.push({ m, t: 9, s: 1 }); }
    if (ARENA) this.pods = []; else this.makePods(); // kanistry są tylko w rzece kanionu
  }
  wet(p) { return this.world.height(p.x, p.z) < -.4; }
  ring(p, s) { const q = this.rings.reduce((a, b) => a.t > b.t ? a : b); q.t = 0; q.s = s; q.m.position.set(p.x, .13, p.z); q.m.rotation.y = Math.random() * 6; }
  /** Wejście w wodę albo wyskok: korona, płachty do przodu i kręgi. */
  splash(p, v, k, out) {
    const F = this.fx, l = Math.hypot(v.x, v.z) || 1, fx = v.x / l, fz = v.z / l, sp = Math.min(260, v.length()); this.ring(p, 13 * k); this.ring(A.copy(p).addScaledVector(v, .05), 8 * k);
    for (let i = 0; i < 70 * k; i++) { const a = Math.random() * 6.283, u = rand(9, 34) * k; A.set(Math.cos(a) * rand(4, 17) * k, u, Math.sin(a) * rand(4, 17) * k).addScaledVector(B.set(fx, 0, fz), sp * rand(.05, out ? .55 : .35)); B.set(p.x + R() * 3, .4, p.z + R() * 3); F.emit(B, A, { c: FOAM, type: 3, life: rand(.9, 2) * Math.sqrt(k), s0: .5, s1: rand(2, 5.5) * k, a: .85, g: 22, drag: .6, st: .016 }); }
    for (let i = 0; i < 60 * k; i++) { const a = Math.random() * 6.283; A.set(Math.cos(a) * rand(5, 26), rand(10, 42) * k, Math.sin(a) * rand(5, 26)).addScaledVector(B.set(fx, 0, fz), sp * rand(.1, .6)); B.set(p.x, .5, p.z); F.emit(B, A, { c: DROP, life: rand(.8, 1.9), s0: .10, s1: .06, a: .8, g: 26, drag: .35, st: .016 }); }
  }
  /** Ruch nad, po i pod powierzchnią. k: siła śladu zależna od wysokości. */
  move(id, p, v, dt, ab, near) {
    const wet = this.wet(p), sp = v.length(); let w = this.wakes.get(id); const k = wet && p.y > -2.5 && p.y < 11 ? Math.min(1, sp / 170) * (p.y < 2.2 ? 1 : Math.max(0, 1 - (p.y - 2.2) / 9) * .62) : 0; if (!w && k > 0) this.wakes.set(id, w = new Wake(this.scene, this.world.uni)); w?.update(dt, p, v, k); if (!wet || !near) return;
    let a = (this.acc.get(id) ?? 0) + dt; const F = this.fx, l = Math.hypot(v.x, v.z) || 1, rx = -v.z / l, rz = v.x / l;
    while (a > .012) { a -= .012; if (p.y > -1.6 && p.y < 3) { // ślizg: dwie płachty wody na boki i pióropusz z tyłu
        for (const e of [-1, 1]) { A.set(rx * e * rand(9, 25), rand(7, 19), rz * e * rand(9, 25)).multiplyScalar(Math.min(1.25, sp / 200)).addScaledVector(v, rand(.18, .5)); B.copy(p).addScaledVector(v, -.02 * Math.random()).setY(.3); B.x += rx * e * rand(.6, 3); B.z += rz * e * rand(.6, 3); F.emit(B, A, { c: FOAM, type: 3, life: rand(.55, 1.15), s0: .35, s1: rand(1.6, 4.2), a: .85, g: 23, drag: .7, st: .020 }); }
        A.set(R() * 4, rand(12, 30), R() * 4).multiplyScalar(Math.min(1.2, sp / 210)).addScaledVector(v, .30); B.copy(p).addScaledVector(v, -.045).setY(.3); F.emit(B, A, { c: FOAM, type: 3, life: rand(.8, 1.7), s0: .8, s1: rand(3, 6.5), a: .75, g: 19, drag: .8, st: .010 }); if (Math.random() < .8) { A.set(rx * R() * 20, rand(10, 26), rz * R() * 20).addScaledVector(v, rand(.3, .7)); F.emit(B, A, { c: DROP, life: rand(.5, 1.2), s0: .08, s1: .05, a: .8, g: 27, drag: .3, st: .016 }); }
      } else if (p.y >= 3 && p.y < 14 && Math.random() < .55 * (1 - (p.y - 3) / 11) * (ab ? 1.6 : 1)) { A.set(rx * R() * 15, rand(4, 13), rz * R() * 15).addScaledVector(v, .14); B.copy(p).addScaledVector(v, -.05).setY(.3); F.emit(B, A, { c: FOAM, type: 3, life: rand(.7, 1.3), s0: 1, s1: rand(3, 6), a: .45, g: 12, drag: 1 }); }
      else if (p.y <= -1.6) for (let i = 0; i < (ab ? 3 : 2); i++) { A.set(R() * 3, rand(1, 4), R() * 3).addScaledVector(v, .10); B.copy(p).addScaledVector(v, -.03 - Math.random() * .02).add(A2.set(R() * 1.6, R(), R() * 1.6)); F.emit(B, A, { c: BUB, life: rand(.5, 1.4), s0: .12, s1: rand(.35, 1.3), a: .34, drag: 2, up: 7 }); } }
    this.acc.set(id, a);
  }
  /** Woda ściekająca z maszyny po wynurzeniu. */
  drip(p, v, k) { if (Math.random() < k) { A.copy(v).multiplyScalar(rand(.72, .93)); A.x += R() * 6; A.y += R() * 3; A.z += R() * 6; B.copy(p).add(A2.set(R() * 4, R() * .6, R() * 4)); this.fx.emit(B, A, { c: DROP, life: rand(.5, 1.1), s0: .07, s1: .05, a: .7, g: 20, drag: .5, st: .012 }); this.fx.emit(B, A, { c: FOAM, type: 3, life: rand(.35, .8), s0: .3, s1: 1.7, a: .22 * k, drag: 1.3 }); } }

  // --- kanistry paliwa pod wodą; słup światła zdradza je z góry ---
  makePods() {
    this.pods = []; const G = new THREE.Group(), body = new THREE.CapsuleGeometry(1, 2.2, 8, 20).rotateZ(Math.PI / 2), mat = this.world.patch(new THREE.MeshStandardMaterial({ color: 0xd9a21c, roughness: .35, metalness: .5, emissive: 0xffa81e, emissiveIntensity: 1.1 })), band = new THREE.TorusGeometry(1.06, .13, 8, 28).rotateY(Math.PI / 2), dark = this.world.patch(new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .5, metalness: .6 }));
    const beam = new THREE.CylinderGeometry(.7, 1.3, 30, 20, 1, true).translate(0, 15, 0); this.beam = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.world.uni, vertexShader: 'varying vec2 v; varying float e; void main(){ v = uv; vec4 p = modelViewMatrix * vec4(position, 1.); e = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 v; varying float e; uniform float time; void main(){ gl_FragColor = vec4(vec3(1., .62, .16) * e * (1. - v.y) * (.34 + .08 * sin(time * 3.)), 1.); }' });
    for (let s = 420; s < T.L - 300; s += 640) { let best = null; for (let d = -120; d <= 120; d += 20) { const q = T.at(s + d, {}), u = riverU(s + d), x = q.x + q.rx * u, z = q.z + q.rz * u, h = this.world.height(x, z); if (h < -12 && (!best || h < best.h)) best = { x, z, h, s: s + d }; } if (!best) continue; const g = new THREE.Group(), b = new THREE.Mesh(body, mat); g.add(b); for (const e of [-.75, .75]) { const m = new THREE.Mesh(band, dark); m.position.x = e; g.add(m); } const l = new THREE.Mesh(beam, this.beam); l.renderOrder = 3; g.add(l); g.position.set(best.x, 1.1, best.z); g.userData.spin = b; G.add(g); this.pods.push({ g, s: best.s, p: g.position, off: 0 }); } this.scene.add(G);
  }
  /** Zwraca true, gdy maszyna zebrała kanister. */
  pick(p, dt, t) { let got = false; for (const q of this.pods) { if (q.off > 0) { q.off -= dt; q.g.visible = q.off <= 0; continue; } const d2 = (q.p.x - p.x) ** 2 + (q.p.z - p.z) ** 2; q.g.visible = d2 < 1e6; if (d2 > 1e6) continue; q.g.rotation.y = t % 6.283; q.p.y += Math.sin(t * 1.7 + q.s) * dt * .4; if (d2 < 150 && Math.abs(q.p.y - p.y) < 7) { q.off = 25; q.g.visible = false; got = true; for (let i = 0; i < 40; i++) { A.set(R(), R(), R()).multiplyScalar(16); this.fx.emit(q.p, A, { c: GOLD, type: 2, life: rand(.4, 1), s0: .16, s1: .05, st: .02, drag: 2 }); } } } return got; }
  update(dt) { for (const q of this.rings) { if (q.t > 2.2) { q.m.visible = false; continue; } q.t += dt; const k = Math.min(1, q.t / 2.2); q.m.visible = true; q.m.scale.setScalar(q.s * (.35 + 1.5 * (1 - (1 - k) ** 2))); q.m.material.uniforms.k.value = k; } }
}
const A2 = new V3(), FOAM = [.86, .89, .88], DROP = [1.15, 1.2, 1.2], BUB = [.62, .86, .82], GOLD = [7, 4, .9];
