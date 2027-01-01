// Przebieg tajnych tuneli: czysta matematyka, bez Three.js. Wlot i wylot leżą w prawej ścianie kanionu, a środek
// tunelu przecina zakręt, więc droga jest krótsza niż po rzece.
import { track as T, noise, SCALE as K } from './terrain.js';

export const DS = 3, OUT = 150; // m między próbkami osi; m osi wystającej do kanionu
/** a, b: miejsca wlotu i wylotu na torze; hue: barwa kryształów. */
export const TUNNELS = [{ a: 985 * K, b: 3600 * K, side: 1, hue: [.10, .85, 1.0] }, { a: 5560 * K, b: 7470 * K, side: 1, hue: [.85, .25, 1.0] }, { a: 12240 * K, b: 14600 * K, side: 1, hue: [1.0, .55, .12] }];

function path(t) {
  const A = T.at(t.a, {}), B = T.at(t.b, {}), e = t.side, at = (s, u) => { const o = T.at(s, {}); return [o.x + o.rx * u * e, o.z + o.rz * u * e]; };
  const m1 = at(t.a, T.width(t.a) + 12), m2 = at(t.b, T.width(t.b) + 12), an = .40, dir = (o, k) => { const x = o.tx * Math.cos(an) + o.rx * e * Math.sin(an) * k, z = o.tz * Math.cos(an) + o.rz * e * Math.sin(an) * k, l = Math.hypot(x, z); return [x / l, z / l]; }, d1 = dir(A, 1), d2 = dir(B, -1);
  // krzywa Béziera od wlotu do wylotu, z prostymi odcinkami na zewnątrz
  const c = Math.hypot(m2[0] - m1[0], m2[1] - m1[1]), h = c * .40, P = [m1, [m1[0] + d1[0] * h, m1[1] + d1[1] * h], [m2[0] - d2[0] * h, m2[1] - d2[1] * h], m2], fine = [];
  for (let i = 0; i <= 3000; i++) { const q = i / 3000, r = 1 - q; fine.push([0, 1].map(k => r * r * r * P[0][k] + 3 * r * r * q * P[1][k] + 3 * r * q * q * P[2][k] + q * q * q * P[3][k])); }
  const pts = []; for (let k = Math.round(OUT / DS); k > 0; k--) pts.push([m1[0] - d1[0] * k * DS, m1[1] - d1[1] * k * DS]); const first = pts.length; let acc = 0, last = fine[0]; pts.push(last); for (const p of fine) { for (;;) { const x = p[0] - last[0], z = p[1] - last[1]; acc = Math.hypot(x, z); if (acc < DS) break; last = [last[0] + x * DS / acc, last[1] + z * DS / acc]; pts.push(last); } } const end = pts.length - 1; for (let k = 1; k <= OUT / DS; k++) pts.push([m2[0] + d2[0] * k * DS, m2[1] + d2[1] * k * DS]);
  const n = pts.length, X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), R = new Float64Array(n);
  for (let i = 0; i < n; i++) { X[i] = pts[i][0]; Z[i] = pts[i][1]; const k = Math.min(1, Math.max(0, Math.min(i - first, end - i) / 70)), s = k * k * (3 - 2 * k), q = (i - first) / (end - first); Y[i] = 45 + s * (9 * Math.sin(q * 9.4) + 4); R[i] = 37 + s * (18 * Math.max(0, Math.sin(q * Math.PI * 3 - .5)) ** 3 + 3 * noise(i * .05, t.a)); } // miejscami tunel rozszerza się w grotę
  return { ...t, X, Y, Z, R, n, first, end, arc: t.b - t.a, len: (end - first) * DS };
}
export const makePaths = () => TUNNELS.map(path);
