// Wybuchy: wolumetryczna kula ognia przechodząca w kłębiący się dym, fala uderzeniowa, płonące smugi, odłamki skał,
// wtórne eksplozje i pożary po uderzeniu. Ogień i dym są liczone promieniem przez trójwymiarowy szum.
import * as THREE from 'three';
import { HALF, SIZE, SUN, rng } from './world.js';

const V3 = THREE.Vector3, A = new V3(), B = new V3(), C = new V3(), N = new V3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), rand = (a, b) => a + Math.random() * (b - a), R = () => Math.random() * 2 - 1;
const SOOT = [.105, .092, .084], SAND = [.62, .43, .29], STEAM = [.80, .83, .84], EMBER = [9, 3.4, .7], LIFE = 7, POOL = 5;

/** Kafelkujący się szum 3D „kalafiorowy” (odwrócony Worley): R trzy oktawy, G dwie drobniejsze. */
export function volumeNoise(S = 48) {
  const r = rng(404), D = new Uint8Array(S * S * S * 2), lay = n => ({ n, p: Float32Array.from({ length: n * n * n * 3 }, () => r()) }), L = [3, 6, 12, 8, 16].map(lay);
  const near = (l, x, y, z) => { const n = l.n, fx = x * n, fy = y * n, fz = z * n, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz); let d = 9; for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = ix + a, Y = iy + b, Z = iz + c, k = (((Z + n) % n) * n * n + ((Y + n) % n) * n + (X + n) % n) * 3, e = X + l.p[k] - fx, f = Y + l.p[k + 1] - fy, g = Z + l.p[k + 2] - fz, q = e * e + f * f + g * g; if (q < d) d = q; } return 1 - Math.min(1, Math.sqrt(d)); };
  for (let z = 0, i = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, i += 2) { const X = x / S, Y = y / S, Z = z / S; D[i] = 255 * Math.min(1, near(L[0], X, Y, Z) * .58 + near(L[1], X, Y, Z) * .28 + near(L[2], X, Y, Z) * .14); D[i + 1] = 255 * Math.min(1, near(L[3], X, Y, Z) * .62 + near(L[4], X, Y, Z) * .38); }
  const t = new THREE.Data3DTexture(D, S, S, S); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const FIRE = steps => `precision highp sampler3D; uniform sampler3D tVol; uniform sampler2D tMap; uniform float cave; uniform vec3 c, sd; uniform vec4 dirS; uniform float rad, age, heat, thin; varying vec3 vP;\n#include <fog_pars_fragment>
  // p w promieniach kuli; gęstość: kłęby wycinane szumem, który z czasem się przetacza i rozwiewa brzegi
  float dens(vec3 p, out float n){ float r = length(p); vec3 u = p / max(r, 1e-3), q = p * .43 + sd - u * age * .050; q.y -= age * .035; float lobe = texture(tVol, u * .21 + sd * 1.7).r; // duże bąble, żeby chmura nie była kulą
    n = texture(tVol, q + (lobe - .5) * .12).r; float e = texture(tVol, q * 2.3 + n * .16).g, g = texture(tVol, q * 5.1 - age * .02).g; n = n * .62 + e * .30 + g * .14; return clamp((n * 1.72 - r / (.62 + .62 * lobe) * .92 + .08 - thin) * 5.2, 0., 1.); }
  vec3 glow(float t){ return t < .02 ? vec3(0.) : mix(mix(vec3(.55, .045, .004), vec3(2.6, .62, .06), smoothstep(.10, .42, t)), mix(vec3(4.2, 1.55, .26), vec3(7.2, 4.6, 1.9), smoothstep(.80, 1.25, t)), smoothstep(.40, .80, t)) * smoothstep(.02, .22, t); }
  void main(){ vec3 d = normalize(vRel), o = cameraPosition - c; float b = dot(o, d), RR = rad * 1.22, h = b * b - dot(o, o) + RR * RR; if (h < 0.) discard; h = sqrt(h); float t0 = max(-b - h, .3), t1 = -b + h; if (t1 < t0) discard;
    float st = (t1 - t0) / ${steps}., j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), T = 1.; vec3 L = vec3(0.), S = vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)});
    for (int i = 0; i < ${steps}; i++) { vec3 w = cameraPosition + d * (t0 + st * (float(i) + .22 + j * .56)), p = (w - c) / rad; p -= dirS.xyz * dot(p, dirS.xyz) * dirS.w; float n, k = dens(p, n); if (k < .01) continue;
      vec4 m = texture2D(tMap, (w.xz + ${HALF}.) / ${SIZE}.); k *= smoothstep(-3., 2.5, w.y - m.b * (1. - cave)); if (k < .01) continue;
      float r = length(p), hot = heat * 1.30 - r * .62 + (.60 - n) * 1.9 - .05, n2, s1 = dens(p + S * .16, n2), s2 = dens(p + S * .42, n2), sh = exp(-(s1 * 1.5 + s2 * 2.2)), lit = smoothstep(m.r - 5., m.r + 6., w.y);
      float a = 1. - exp(-k * st / rad * 11.); vec3 alb = mix(vec3(.050, .043, .040), vec3(.125, .112, .104), clamp(age * .17, 0., 1.)); vec3 col = alb * (vec3(.52, .56, .66) * (.45 + .55 * clamp(p.y * .5 + .5, 0., 1.)) + vec3(3.0, 2.65, 2.15) * sh * lit) + glow(hot) * (.55 + .45 * k); col += vec3(1.5, .42, .08) * alb * max(heat, 0.) * 2.2;
      L += T * a * col; T *= 1. - a; if (T < .02) break; }
    float al = 1. - T; if (al < .004) discard; vec3 col = L / al; col = mix(col, aerial(col), smoothstep(80., 400., length(o))); gl_FragColor = vec4(col * al, al); }`;

export class Blasts {
  constructor(scene, world, fx, snd, wrecks, quality = 2) {
    Object.assign(this, { scene, world, fx, snd, wrecks }); this.vol = []; this.later = []; this.arcs = []; this.fires = []; this.rocks = []; this.list = []; world.uni.tVol = { value: volumeNoise() };
    const quad = new THREE.PlaneGeometry(2, 2), src = new THREE.ShaderMaterial({ fog: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: '#include <fog_pars_vertex>\nvoid main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}', fragmentShader: FIRE([14, 22, 34][quality]).replace('varying vec3 vP;', '') });
    for (let i = 0; i < POOL; i++) { const m = new THREE.Mesh(quad, src.clone()); m.material.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tVol: world.uni.tVol, tMap: world.uni.tMap, cave: world.uni.cave ?? { value: 0 }, c: { value: new V3() }, sd: { value: new V3() }, dirS: { value: new THREE.Vector4() }, rad: { value: 1 }, age: { value: 0 }, heat: { value: 0 }, thin: { value: 0 } }; m.frustumCulled = false; m.visible = false; m.renderOrder = 7; scene.add(m); this.vol.push({ m, u: m.material.uniforms, t: 99, k: 1, p: new V3(), v: new V3(), life: LIFE }); }
    // błysk i fala uderzeniowa
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.12, 'rgba(255,240,205,.85)'); g.addColorStop(.35, 'rgba(255,170,80,.24)'); g.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); this.flash.visible = false; this.flash.renderOrder = 9; scene.add(this.flash); this.ft = 9;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { a: { value: 0 } }, vertexShader: 'varying float e; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); e = 1. - abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float e; uniform float a; void main(){ gl_FragColor = vec4(vec3(1.25, 1.2, 1.12), a * pow(e, 5.) * .8); }' })); this.dome.visible = false; this.dome.renderOrder = 8; scene.add(this.dome);
    // odłamki skał: te same skany co głazy, w wersji uproszczonej
    const low = []; world.rocksGltf?.scene.traverse(m => { if (m.isMesh && m.name.startsWith('low_')) low.push(m); }); this.chips = low.slice(0, 2).map(m => { const I = new THREE.InstancedMesh(m.geometry, m.material, 40); I.count = 0; I.frustumCulled = false; I.castShadow = true; scene.add(I); return I; });
  }

  /** Pełna eksplozja. k = siła (1 = zbiornik paliwa odrzutowca), quiet = bez odłamków i pożaru (wtórna). */
  add(p, v, k = 1, quiet = false) {
    const h = this.world.height(p.x, p.z), wet = h < -.5, gap = p.y - Math.max(h, 0), solid = !wet && gap < 16, n = solid ? this.world.normal(p.x, p.z, N).clone() : new V3(0, 1, 0), o = this.vol.reduce((a, b) => a.t / a.life > b.t / b.life ? a : b), sp = v.length();
    o.t = 0; o.k = k; o.p.copy(p).addScaledVector(n, solid ? 5 * k : 0); o.v.copy(v).multiplyScalar(solid ? .05 : .16).addScaledVector(n, 5 * k); o.life = LIFE * (.55 + .45 * Math.min(1, k)); o.u.sd.value.set(Math.random(), Math.random(), Math.random()); A.copy(v).normalize(); o.u.dirS.value.set(A.x, A.y, A.z, solid ? 0 : Math.min(.30, sp / 900)); o.m.visible = true;
    if (!quiet) { this.ft = 0; this.fk = k; this.flash.position.copy(p).addScaledVector(n, 3); this.dt0 = 0; this.dome.position.copy(p); } this.fx.light.position.copy(p).addScaledVector(n, 8); this.fx.flash = Math.max(this.fx.flash, k * 1.5);
    const F = this.fx, cnt = q => Math.round(q * k); B.copy(v).multiplyScalar(solid ? .10 : .30);
    for (let i = 0; i < cnt(quiet ? 40 : 150); i++) { A.set(R(), R() + .15, R()).normalize().multiplyScalar(rand(20, 135)); if (solid && A.dot(n) < 0) A.addScaledVector(n, -1.7 * A.dot(n)); F.emit(p, A.add(B), { type: 2, life: rand(.4, 1.7), s0: .10, s1: .03, c: EMBER, st: .017, g: 15, drag: .8 }); }
    for (let i = 0; i < cnt(quiet ? 8 : 46); i++) { A.set(R(), R() + .4, R()).normalize().multiplyScalar(rand(6, 34)).add(B); F.emit(C.copy(p).add(A2.set(R(), R(), R()).multiplyScalar(5 * k)), A, { type: 2, life: rand(2.2, 5.5), s0: .075, s1: .03, c: [6, 1.9, .35], st: .004, g: 2.2, drag: 1.1, up: 3 }); } // żar unoszący się w powietrzu
    for (let i = 0; i < (quiet ? 3 : 11); i++) { A.set(R(), R() + .55, R()).normalize(); if (solid && A.dot(n) < .1) A.addScaledVector(n, .9 - A.dot(n)).normalize(); this.arcs.push({ p: p.clone(), v: A.clone().multiplyScalar(rand(26, 68) * Math.sqrt(k)).add(B), t: 0, life: rand(.9, 2.1), a: 0, k: rand(.6, 1.2) * Math.sqrt(k) }); }
    if (quiet) return; this.snd?.boom && k > .9 && this.snd.boom(.35);
    if (solid) {
      for (let i = 0; i < cnt(34); i++) { const a = Math.random() * 6.283; C.set(n.y, -n.x, 0); if (C.lengthSq() < .01) C.set(1, 0, 0); C.normalize(); A.crossVectors(n, C).multiplyScalar(Math.sin(a)).addScaledVector(C, Math.cos(a)).multiplyScalar(rand(14, 58)).addScaledVector(n, rand(2, 13)); F.emit(C.copy(p).addScaledVector(n, 1), A, { c: SAND, life: rand(1.6, 3.8), s0: 2, s1: rand(8, 17) * k, a: .55, g: 1, drag: 2.1 }); } // pył wzdłuż ściany
      for (let i = 0; i < 46; i++) { A.set(R(), R(), R()).normalize().addScaledVector(n, 1.15).normalize().multiplyScalar(rand(9, 48)); this.rocks.push({ p: p.clone().add(A2.set(R(), R(), R()).multiplyScalar(4)), v: A.clone().setY(A.y + rand(0, 14)), q: new THREE.Quaternion(Math.random(), Math.random(), Math.random(), Math.random()).normalize(), a: new V3(R(), R(), R()).normalize(), w: rand(3, 13), s: rand(.16, .5) + Math.random() ** 4 * 1.5, t: 0, d: 0, i: i % 2 }); }
      this.rocks = this.rocks.slice(-80); if (gap < 16) this.fire(p, 1.3 * k, rand(9, 14));
    } else if (wet && p.y < 25) { this.fire(C.copy(p).setY(.3), 1.1 * k, 6, true); for (let i = 0; i < cnt(34); i++) { A.set(R() * 26, rand(12, 52), R() * 26); F.emit(C.copy(p).setY(.4), A, { c: STEAM, life: rand(1, 2.6), s0: 1.2, s1: rand(5, 11) * k, a: .7, g: 20, drag: .7, type: 3, st: .012 }); } }
    // zbiorniki wybuchają jeszcze raz: przy większych kawałkach wraku
    for (const [t, q] of [[.32, .42], [.75, .34], [1.35, .26]]) if (k > .8) this.later.push({ t: t + Math.random() * .15, k: q * k, p: p.clone(), v: v.clone().multiplyScalar(.2) });
  }
  fire(p, k, life, wet = false) { const q = p.clone(); q.y = wet ? .2 : Math.max(p.y - 6, this.world.height(p.x, p.z) + .3); this.fires.push({ p: q, k, t: 0, life, a: 0, wet }); if (this.fires.length > 7) this.fires.shift(); }

  update(dt, cam) {
    for (let i = this.later.length - 1; i >= 0; i--) { const e = this.later[i]; if ((e.t -= dt) > 0) continue; this.later.splice(i, 1); const w = this.wrecks.list.at(-1), s = w?.broken && w.parts.filter(q => q.free && q.rest < 1 && q.p.distanceToSquared(e.p) < 8000)[Math.random() * 5 | 0]; this.add(s ? s.p : e.p, s ? s.v : e.v, e.k, true); this.snd?.boom?.(.3 * e.k + .08); }
    for (const o of this.vol) {
      if (o.t > o.life) { o.m.visible = false; continue; } o.t += dt; const t = o.t, k = o.k, u = o.u, r = 17.5 * Math.pow(k, .62) * (1 - Math.exp(-t * 6.2)) * (1 + .115 * t); o.v.multiplyScalar(Math.exp(-dt * 1.5)); o.v.y += (6.5 * Math.exp(-t * .5) * Math.sqrt(k)) * dt * 1.4; o.p.addScaledVector(o.v, dt);
      u.c.value.copy(o.p); u.rad.value = Math.max(.5, r); u.age.value = t * (1.5 - .5 * Math.min(1, k)); u.heat.value = 1.04 * Math.exp(-t * (.50 + .9 * (1 - Math.min(1, k)))) - .05 * t; u.thin.value = Math.max(0, t / o.life - .22) ** 1.25 * 1.55;
      const d = A.subVectors(cam.position, o.p).length(), f = Math.min(r * .5, Math.max(0, d - 2)); o.m.position.copy(o.p).addScaledVector(A.divideScalar(d || 1), f); o.m.quaternion.copy(cam.quaternion); const e = Math.max(1.2, d - f), s = d > r * 1.3 ? r * 1.24 * e / Math.sqrt(d * d - r * r * 1.5) : e * 2.6; o.m.scale.set(s, s, 1);
    }
    if (this.ft < .3) { this.ft += dt; const q = Math.exp(-this.ft * 34), s = this.fk; this.flash.visible = true; this.flash.scale.setScalar((70 + this.ft * 300) * s); this.flash.material.color.setRGB(7 * q, 5.6 * q, 3.8 * q); } else this.flash.visible = false;
    this.dt0 = (this.dt0 ?? 9) + dt; if (this.dt0 < .42) { const q = this.dt0 / .42; this.dome.visible = true; this.dome.scale.setScalar(4 + 120 * Math.sqrt(q)); this.dome.material.uniforms.a.value = (1 - q) ** 1.6; } else this.dome.visible = false;
    // płonące smugi: z przodu ogień, za nim ciemny dym
    for (let i = this.arcs.length - 1; i >= 0; i--) { const q = this.arcs[i]; q.t += dt; q.v.y -= 17 * dt; q.v.multiplyScalar(1 - .55 * dt); const h = Math.max(0, this.world.height(q.p.x, q.p.z)); if (q.t > q.life || q.p.y < h) { this.arcs.splice(i, 1); continue; } const l = q.v.length() * dt; q.a += l; q.p.addScaledVector(q.v, dt); while (q.a > 1.1) { q.a -= 1.1; const f = 1 - q.t / q.life; C.copy(q.p).addScaledVector(q.v, -q.a / Math.max(1, q.v.length())); A.copy(q.v).multiplyScalar(.10).add(A2.set(R(), R(), R())); this.fx.emit(C, A, { c: SOOT, life: rand(1.6, 3.2) * (.5 + f * .5), s0: .45 * q.k, s1: rand(2.4, 4.2) * q.k, a: .60, drag: 1.2, up: 2.4 }); if (Math.random() < .55 * f + .15) this.fx.emit(C, A, { type: 1, life: rand(.16, .42), s0: .55 * q.k, s1: 1.25 * q.k * (.4 + f), a: 1, drag: 1, up: 3 }); } }
    // pożar na ziemi (albo paliwo płonące na wodzie) i słup dymu
    for (let i = this.fires.length - 1; i >= 0; i--) { const q = this.fires[i]; q.t += dt; if (q.t > q.life) { this.fires.splice(i, 1); continue; } if (q.p.distanceToSquared(cam.position) > 2.2e6) continue; const f = Math.min(1, q.t * 3) * Math.min(1, (q.life - q.t) / 3); q.a += dt * 46 * f * Math.min(1.4, q.k); while (q.a > 1) { q.a--; C.copy(q.p).add(A2.set(R() * 3.4 * q.k, 0, R() * 3.4 * q.k)); if (!q.wet) C.y = Math.max(C.y - 2, this.world.height(C.x, C.z) + .2); A.set(R() * 1.4, rand(3, 8), R() * 1.4); if (Math.random() < .62) this.fx.emit(C, A, { type: 1, life: rand(.35, .85), s0: rand(.8, 1.5) * q.k, s1: rand(.5, 1.1) * q.k, a: .95, drag: .5, up: 7 }); else this.fx.emit(C.setY(C.y + 2.5 * q.k), A.set(2.2 + R(), rand(5, 9), 1 + R()), { c: q.wet && Math.random() < .4 ? STEAM : SOOT, life: rand(3, 5.5), s0: 1.3 * q.k, s1: rand(6, 11) * q.k, a: .5 * f, drag: .35, up: 2 }); } }
    this.stones(dt);
  }
  stones(dt) {
    const c = [0, 0]; for (const q of this.rocks) { q.t += dt; if (q.d < 1) { q.v.y -= 9.81 * dt; q.p.addScaledVector(q.v, dt); Q.setFromAxisAngle(q.a, q.w * dt); q.q.premultiply(Q); const h = this.world.height(q.p.x, q.p.z); if (h > 0 && q.p.y < h + q.s * .4) { this.world.normal(q.p.x, q.p.z, N); const vn = q.v.dot(N); q.p.y = h + q.s * .4; if (vn < 0) { q.v.addScaledVector(N, -vn * 1.36); q.v.multiplyScalar(.62); q.w *= .7; if (vn < -9 && q.s > .5) this.fx.emit(q.p, A.copy(N).multiplyScalar(4), { c: SAND, life: 1.5, s0: .8, s1: 4.5, a: .45, drag: 1.6 }); } if (q.v.lengthSq() < 3) q.d += dt * 3; } else if (h <= 0 && q.p.y < 0) { this.fx.spray(C.copy(q.p).setY(.3), q.v, .5 + q.s * .5); q.d = 9; q.t = 99; } }
      const I = this.chips[q.i % Math.max(1, this.chips.length)]; if (!I || q.t > 11 || c[q.i] >= 40) continue; M.compose(q.p, q.q, A.setScalar(q.s * Math.min(1, (11 - q.t) * 2))); I.setMatrixAt(c[q.i]++, M); }
    this.rocks = this.rocks.filter(q => q.t < 11); this.chips.forEach((I, i) => { I.count = c[i]; I.visible = c[i] > 0; if (c[i]) I.instanceMatrix.needsUpdate = true; });
  }
}
const A2 = new V3();
