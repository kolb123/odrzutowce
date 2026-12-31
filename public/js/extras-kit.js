// Wspólne klocki dodatków: pręty, scalanie siatek, przekrój ściany kanionu.
import * as THREE from 'three';
import { RIB, track as T } from './terrain.js';

const A = new THREE.Vector3(), B = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0);
/** Pręt o przekroju kwadratowym między punktami; bez denek, bo końce chowają się w węzłach. */
export function bar(a, b, w) {
  A.subVectors(b, a); const l = A.length(), h = w / 2, P = [], N = [], I = []; M.lookAt(b, a, Math.abs(A.y / l) > .95 ? SIDE : UP); M.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([x, y], f) => { for (const [s, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { B.set(x * h - y * h * s, y * h + x * h * s, z * l / 2).applyMatrix4(M); P.push(B.x, B.y, B.z); B.set(x, y, 0).transformDirection(M); N.push(B.x, B.y, B.z); } const k = f * 4; I.push(k, k + 1, k + 2, k, k + 2, k + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}
export function tint(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
/** Scala siatki z atrybutami position, normal, color. */
export function merge(list) {
  let n = 0, m = 0; for (const g of list) { n += g.attributes.position.count; m += g.index ? g.index.count : g.attributes.position.count; } const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3).fill(1), I = new Uint32Array(m); let b = 0, k = 0;
  for (const g of list) { P.set(g.attributes.position.array, b * 3); N.set(g.attributes.normal.array, b * 3); if (g.attributes.color) C.set(g.attributes.color.array, b * 3); const c = g.attributes.position.count; if (g.index) for (const i of g.index.array) I[k++] = i + b; else for (let i = 0; i < c; i++) I[k++] = i + b; b += c; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
export const fogUniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);

export const ROWS = RIB.rows * RIB.chunks, rowOf = s => Math.round(T.wrap(s) / RIB.ds) % ROWS;
/** Przekrój prawdziwej, wyświetlanej ściany w danym wierszu siatki: punkty { d, y } od osi toru na zewnątrz. side: 1 prawa, -1 lewa. */
export function wall(world, row, side) {
  row = ((row % ROWS) + ROWS) % ROWS; const c = Math.floor(row / RIB.rows), r = row % RIB.rows, p = world.ribs[c].userData.geo[0].attributes.position.array, o = T.at(row * RIB.ds, {}), out = [];
  for (let k = 0; k <= RIB.M; k++) { const q = (r * RIB.W + RIB.M + side * k) * 3; out.push({ d: ((p[q] - o.x) * o.rx + (p[q + 2] - o.z) * o.rz) * side, y: p[q + 1] }); } return { pts: out, o, s: row * RIB.ds, side };
}
/** Jak blisko osi toru wystaje skała na każdej wysokości (co 1 m). */
export function reach(pts, top = 420) {
  const X = new Float32Array(top).fill(1e9); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], lo = Math.max(0, Math.floor(Math.min(a.y, b.y))), hi = Math.min(top - 1, Math.ceil(Math.max(a.y, b.y))); for (let y = lo; y <= hi; y++) { const f = Math.abs(b.y - a.y) < .01 ? 0 : Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y))); X[y] = Math.min(X[y], a.d + (b.d - a.d) * f); } }
  return X;
}
/** Oświetlenie wspólne dla własnych shaderów: cień kanionu z mapy świata. */
export const LIT = (HALF, SIZE) => `uniform sampler2D tMap, tNoise; float lit(vec3 w){ float r = texture2D(tMap, (w.xz + ${HALF}.) / ${SIZE}.).r; return smoothstep(r - 5., r + 6., w.y); }`;
