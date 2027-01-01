// Tajne tunele za wodospadami: skróty przez skałę. Moduł buduje wnętrza i kryształy, wycina otwory w ścianach kanionu
// i podmienia wysokość terenu, gdy maszyna leci pod ziemią (world.hole, world.ceil).
import * as THREE from 'three';
import { HALF, SIZE, RIB, noise3, rng, track as T } from './terrain.js';
import { makePaths } from './secret-path.js';

const V3 = THREE.Vector3, SIDES = 44, CUT = 1.0;

export class Secrets {
  constructor(scene, world) {
    this.world = world; this.paths = makePaths(); this.group = new THREE.Group(); scene.add(this.group); this.on = null; this.i = 0; world.uni.cave = { value: 0 };
    world.secrets = this.paths.flatMap(p => [{ s: p.a - 16, side: p.side, secret: true }, { s: p.b + 16, side: p.side, secret: true }]); // tu extras-falls.js stawia zasłony z wody
    this.mat = this.material(); this.paths.forEach((p, k) => this.build(p, k)); this.openings();
  }

  /** Skała jaskini: ta sama co ściany, ale oświetlona blaskiem kryształów zapisanym w wierzchołkach. */
  material() {
    const m = this.world.rockMaterial(false), base = m.onBeforeCompile; m.defines.CAVE = 1;
    m.onBeforeCompile = sh => { base(sh); const swap = (a, b) => { if (!sh.fragmentShader.includes(a)) console.warn('Cave: missing', a); sh.fragmentShader = sh.fragmentShader.replace(a, b); }; swap('smoothstep(.66, .82, wn.y', 'smoothstep(.70, .88, abs(wn.y)'); swap('* mix(.62, .95, low) * (1. - peb)', '* 0.'); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 glow; varying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        { vec3 wk = cameraPosition + vRel; vec2 um = (wk.xz + ${HALF}.) / ${SIZE}., e = vec2(${(10 / SIZE).toFixed(7)}, 0.); float hk = max(texture2D(tMap, um).b, max(max(texture2D(tMap, um + e.xy).b, texture2D(tMap, um - e.xy).b), max(texture2D(tMap, um + e.yx).b, texture2D(tMap, um - e.yx).b))); if (hk < wk.y - 5.) discard; }`) // ściana tunelu kończy się kilka metrów za skałą: bez szpar przy skośnym wlocie i bez wystającej rury
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * vGlow * gO; reflectedLight.indirectSpecular *= .25;'); };
    m.customProgramCacheKey = () => 'cave'; return m;
  }

  build(p, k) {
    const r = rng(700 + k), col = new THREE.Color(...p.hue), cry = [], P = [], G = [], I = [], C = [], n = p.n, s0 = p.first - 36, s1 = p.end + 36, dir = i => { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), x = p.X[b] - p.X[a], z = p.Z[b] - p.Z[a], l = Math.hypot(x, z); return [x / l, z / l]; };
    const wall = (i, a, d = 0) => { const [tx, tz] = dir(i), R = p.R[i], cx = Math.cos(a), cy = Math.sin(a), floor = cy < 0 ? .84 : 1, x = p.X[i] - tz * cx * R, y = p.Y[i] + cy * R * floor, z = p.Z[i] + tx * cx * R, q = noise3(x / 19 + k * 7, y / 14, z / 19) * 3.4 + noise3(x / 6, y / 4.4, z / 6 + k) * 1.3 + d, e = Math.max(-1.5, q); return [x - tz * cx * e, y + cy * e, z + tx * cx * e, tz * cx, -cy, -tx * cx]; }; // nierówności tylko na zewnątrz, żeby nic nie zwężało przelotu
    for (let i = p.first + 8; i < p.end - 6; i += 7 + (r() * 7 | 0)) for (let c = 0; c < 2; c++) { const a = r() < .5 ? -.95 + r() * .7 : Math.PI + .95 - r() * .7, up = r() < .25 ? Math.PI * (.3 + r() * .4) : a; cry.push({ i, a: up, p: wall(i, up, .3), k: .7 + r() * 1.5 }); }
    for (let i = s0; i <= s1; i++) for (let j = 0; j <= SIDES; j++) { const a = (j % SIDES) / SIDES * Math.PI * 2, w = wall(i, a); P.push(w[0], w[1], w[2]); let g = 0; for (const q of cry) { if (Math.abs(q.i - i) > 34) continue; const x = q.p[0] - w[0], y = q.p[1] - w[1], z = q.p[2] - w[2], d2 = x * x + y * y + z * z + 9; g += q.k * Math.max(.12, (x * w[3] + y * w[4] + z * w[5]) / Math.sqrt(d2) + .25) * 210 / (d2 + 60); } g = Math.min(g, 4.2); G.push(.03 + col.r * g + g * g * .02, .032 + col.g * g + g * g * .02, .04 + col.b * g + g * g * .02); C.push(0); }
    const W = SIDES + 1; for (let i = 0; i < s1 - s0; i++) for (let j = 0; j < SIDES; j++) { const a = i * W + j; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    const step = 60; for (let from = 0; from < s1 - s0; from += step) { // kawałki po ok. 180 m, żeby działało odcinanie niewidocznych
      const m = Math.min(step, s1 - s0 - from), g = new THREE.BufferGeometry(), cut = (A, c) => new THREE.Float32BufferAttribute(A.slice(from * W * c, (from + m + 1) * W * c), c); g.setAttribute('position', cut(P, 3)); g.setAttribute('glow', cut(G, 3)); g.setAttribute('cav', cut(C, 1)); g.setIndex(I.slice(0, m * SIDES * 6)); g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i <= m; i++) { const a = i * W, b = a + SIDES, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
      const o = new THREE.Mesh(g, this.mat); if (!from && !k) { const q = new V3(p.X[p.first + 20], p.Y[p.first + 20], p.Z[p.first + 20]), v = new V3().fromBufferAttribute(g.attributes.position, 46 * W), nn = new V3().fromBufferAttribute(N, 46 * W); this.flip = nn.dot(q.sub(v)) < 0; } if (this.flip) { const ix = g.index.array; for (let t = 0; t < ix.length; t += 3) { const x = ix[t]; ix[t] = ix[t + 1]; ix[t + 1] = x; } for (let t = 0; t < N.array.length; t++) N.array[t] *= -1; } this.group.add(o); }
    // kryształy: sześciokątne słupki w pękach
    const geo = new THREE.CylinderGeometry(.42, .55, 1, 6, 1).translate(0, .5, 0), tip = new THREE.ConeGeometry(.42, .55, 6).translate(0, 1.27, 0), pos = [], nor = []; for (const q of [geo.toNonIndexed(), tip.toNonIndexed()]) { pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); } const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const cm = new THREE.ShaderMaterial({ uniforms: { c: { value: col } }, vertexShader: 'varying vec3 vN, vV; varying float h; void main(){ h = position.y; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 vN, vV; varying float h; uniform vec3 c; void main(){ float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(c * (.35 + 1.15 * h) + (c * .7 + .3) * (.18 + pow(f, 2.5) * 1.5 + smoothstep(.9, 1.5, h) * .8), 1.); }' }), per = 6, im = new THREE.InstancedMesh(cg, cm, cry.length * per), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new V3(0, 1, 0), d = new V3(); let c = 0;
    for (const q of cry) for (let j = 0; j < per; j++) { d.set(q.p[3] + (r() - .5) * 1.1, q.p[4] + (r() - .5) * 1.1, q.p[5] + (r() - .5) * 1.1).normalize(); Q.setFromUnitVectors(up, d); const w = Math.min(1.7, q.k * (.5 + r() * .8)); M.compose(new V3(q.p[0] + (r() - .5) * 3.4 * q.k, q.p[1] + (r() - .5) * 2.4 * q.k, q.p[2] + (r() - .5) * 3.4 * q.k), Q, new V3(w, Math.min(8.5, w * (2 + r() * 3.4)), w)); im.setMatrixAt(c++, M); } im.computeBoundingSphere(); this.group.add(im);
  }

  /** Otwory: fragmenty ściany wewnątrz wlotu znikają. Zmieniony materiał dostają tylko kawałki ściany przy wlotach. */
  openings() {
    const m = this.world.rockMaterial(false), base = m.onBeforeCompile, A = [], B = []; for (const p of this.paths) for (const [a, b] of [[p.first - 30, p.first + 62], [p.end + 30, p.end - 62]]) { A.push(new THREE.Vector4(p.X[a], p.Y[a], p.Z[a], p.R[p.first])); B.push(new V3(p.X[b], p.Y[b], p.Z[b])); } const n = A.length; m.defines.HOLES = n;
    m.onBeforeCompile = sh => { base(sh); sh.uniforms.hA = { value: A }; sh.uniforms.hB = { value: B }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 hA[${n}]; uniform vec3 hB[${n}];`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec3 wk = cameraPosition + vRel; float rg = texture2D(tNoise, vec2(wk.x + wk.z, wk.y) * .037).r - .5; for (int i = 0; i < ${n}; i++) { vec3 ab = hB[i] - hA[i].xyz, q = wk - hA[i].xyz; float t = dot(q, ab) / dot(ab, ab); if (t > 0. && t < 1. && length((q - ab * t) * vec3(1., q.y - ab.y * t < 0. ? 1.30 : 1.06, 1.)) < hA[i].w * ${CUT.toFixed(2)} + rg * 5.) discard; } }`); };
    m.customProgramCacheKey = () => 'holes'; const L = RIB.ds * RIB.rows, near = new Set(); for (const p of this.paths) for (const s of [p.a, p.b]) for (let d = -250; d <= 250; d += 50) near.add(Math.floor(T.wrap(s + d) / L) % RIB.chunks); for (const c of near) this.world.ribs[c].material = m; this.clear();
  }
  /** Głazy i rośliny, które wisiałyby w wyciętym otworze, znikają. */
  clear() {
    const at = (x, y, z, pad) => this.paths.some(p => { for (let i = Math.max(0, p.first - 26); i < p.n; i += 3) { if (i > p.first + 46 && i < p.end - 46) continue; if (i > p.end + 26) break; const R = p.R[i] + pad; if ((p.X[i] - x) ** 2 + (p.Z[i] - z) ** 2 < R * R && y > p.Y[i] - R * .92 && y < p.Y[i] + R) return true; } return false; });
    const seen = new Set(); for (const b of this.world.boulders) { const a = b.instanceMatrix; if (seen.has(a)) continue; seen.add(a); let hit = false; for (let i = 0; i < b.count; i++) { const o = i * 16, m = a.array; if (at(m[o + 12], m[o + 13], m[o + 14], 5)) { for (let k = 0; k < 11; k++) m[o + k] = 0; hit = true; } } if (hit) a.needsUpdate = true; }
    for (const q of this.world.plants) { const a = q.geometry.attributes.iPos; let hit = false; for (let i = 0; i < a.count; i++) if (at(a.array[i * 4], a.array[i * 4 + 1], a.array[i * 4 + 2], 2)) { a.array[i * 4 + 3] = 0; hit = true; } if (hit) a.needsUpdate = true; }
  }

  /** Woła model lotu co krok. Zwraca zdarzenie 'veil' przy przejściu przez zasłonę wody. */
  follow(f) {
    const P = f.pos, W = this.world; let ev = null; const d2 = (p, i) => (p.X[i] - P.x) ** 2 + (p.Y[i] - P.y) ** 2 + (p.Z[i] - P.z) ** 2;
    if (!this.on) { for (const p of this.paths) for (const [a, b, m] of [[0, p.first + 40, p.first], [p.end - 40, p.n, p.end]]) { if (d2(p, m) > 48000) continue; let bi = a, bd = 1e12; for (let i = a; i < b; i += 2) { const q = d2(p, i); if (q < bd) { bd = q; bi = i; } } if (bd < (p.R[bi] * 1.05) ** 2) { this.on = p; this.i = bi; this.side = bi < p.first || bi > p.end ? 0 : 1; } } }
    else { const p = this.on; let bi = this.i, bd = 1e12; for (let i = Math.max(0, this.i - 14); i < Math.min(p.n, this.i + 15); i++) { const q = d2(p, i); if (q < bd) { bd = q; bi = i; } } this.i = bi; if (bd > (p.R[bi] * 1.25) ** 2 || bi < 2 || bi > p.n - 3) { this.on = null; } else { const s = bi < p.first - 2 || bi > p.end + 2 ? 0 : 1; if (s !== this.side) { this.side = s; ev = 'veil'; } } }
    const p = this.on; W.hole = p ? this.floor : null; W.ceil = p ? this.roof : null; const deep = !!p && this.side === 1; W.uni.cave.value = deep ? 1 : 0; f.cave = deep; f.path = p; if (deep) { const q = Math.min(1, Math.max(0, (this.i - p.first) / (p.end - p.first))); f.pro.s = T.wrap(p.a + p.arc * q); f.pro.u = 0; f.pro.i = Math.round(f.pro.s / T.ds) % T.n; this.was = true; } else if (this.was) { this.was = false; T.project(P.x, P.z, -1, f.pro); } return ev;
  }
  /** Najbliższa próbka osi w poziomie; o kilkadziesiąt metrów wokół maszyny, żeby działało też dla kamery i odłamków. */
  sample(x, z) { const p = this.on; let bi = -1, bd = 1e12; for (let i = Math.max(0, this.i - 34); i < Math.min(p.n, this.i + 35); i += 2) { const q = (p.X[i] - x) ** 2 + (p.Z[i] - z) ** 2; if (q < bd) { bd = q; bi = i; } } this.sd = bd; return bi; }
  floor = (x, z, h) => { const p = this.on; if (!p) return h; const i = this.sample(x, z), R = p.R[i]; if (this.sd >= R * R) return h; return Math.min(h, p.Y[i] - Math.sqrt(R * R - this.sd) * .84); };
  roof = (x, z, h) => { const p = this.on; if (!p) return 1e9; const i = this.sample(x, z), R = p.R[i]; if (this.sd >= R * R) return 1e9; const y = p.Y[i] + Math.sqrt(R * R - this.sd); return h > y ? y : 1e9; };
}
