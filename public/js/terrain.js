// Matematyka świata: szum, tor, wysokość terenu i siatka ścian. Bez Three.js, bo liczą to też wątki (worker.js).
/** Mapa z adresu strony: ?map=fields to płaska okolica do walki, bez parametru jest kanion. */
export const ARENA = new URLSearchParams(globalThis.location?.search ?? '').get('map') === 'fields';
export const SCALE = 1.6;                      // długość i promienie zakrętów względem pierwszej wersji toru (18,3 km)
export const SIZE = 12288, HALF = SIZE / 2, MAP = ARENA ? 1024 : SIZE / 8; // MAP: bok tekstury z cieniami, 8 m na piksel
export const CELL = 4, N = SIZE / CELL + 1;          // siatka wysokości co 4 m
const DS = 8;                                  // krok próbek toru
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const pause = () => new Promise(r => setTimeout(r));

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- szum -------------------------------------------------------------
const perm = new Uint8Array(512);
{ const r = rng(77), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const GX = new Float32Array(256), GY = new Float32Array(256);
for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i * 2.399963); GY[i] = Math.sin(i * 2.399963); }
export function noise(x, y, wrap = 256) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const m = v => ((v % wrap) + wrap) % wrap & 255;
  const x0 = m(xi), x1 = m(xi + 1), y0 = perm[m(yi)], y1 = perm[m(yi + 1)];
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (h, a, b) => GX[h] * a + GY[h] * b;
  const a = g(perm[x0 + y0], fx, fy), b = g(perm[x1 + y0], fx - 1, fy), c = g(perm[x0 + y1], fx, fy - 1), d = g(perm[x1 + y1], fx - 1, fy - 1);
  return 1.5 * (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v);
}
export const fbm = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= .5; } return s; };
export const noise3 = (x, y, z) => (noise(x + y * .53, z - y * .31) + noise(y + z * .47 + 40, x - z * .29) + noise(z + x * .41 + 80, y - x * .37)) / 1.8;

// Kolejność przeszkód na trasie; odcinki co STEP metrów
export const PLAN = ARENA ? Array(28).fill('open') : ['start', 'arch', 'pillars', 'spurs', 'spurs2', 'bridge', 'turbines', 'arch', 'tunnel', 'cable', 'pillars', 'slab', 'spurs2', 'spurs', 'arch2', 'bridge',
  'turbines', 'tunnel', 'pillars', 'cable', 'slab', 'spurs', 'arch', 'pillars', 'spurs2', 'tunnel', 'arch2', 'open'];

// ---- tor --------------------------------------------------------------
const HARM = ARENA ? [] : [[2, 430, 4.36], [3, 320, .1], [5, 205, 3.02], [7, 45, 3.5]]; // mało wysokich składowych = długie, łagodne zakręty (promień od ok. 1300 m)
export const track = (() => {
  const M = 20000, pts = [], len = [0];
  for (let i = 0; i <= M; i++) {
    const t = i / M * Math.PI * 2; let r = 2550; for (const [k, a, p] of HARM) r += a * Math.sin(k * t + p); r *= SCALE;
    pts.push([r * Math.cos(t), r * Math.sin(t)]);
    if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const L = len[M], n = Math.round(L / DS), ds = L / n, X = new Float64Array(n), Z = new Float64Array(n), TX = new Float64Array(n), TZ = new Float64Array(n), K = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds; while (len[j + 1] < s) j++;
    const f = (s - len[j]) / (len[j + 1] - len[j]); X[i] = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f; Z[i] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
  }
  const w = i => (i + n) % n;
  for (let i = 0; i < n; i++) { const a = X[w(i + 1)] - X[w(i - 1)], b = Z[w(i + 1)] - Z[w(i - 1)], l = Math.hypot(a, b); TX[i] = a / l; TZ[i] = b / l; }
  for (let i = 0; i < n; i++) { const a = w(i - 3), b = w(i + 3); K[i] = (TX[a] * TZ[b] - TZ[a] * TX[b]) / (6 * ds); } // + skręt w prawo
  const wrap = s => ((s % L) + L) % L;
  const at = (s, o = {}) => {
    const q = wrap(s) / ds, i = Math.floor(q) % n, j = (i + 1) % n, f = q - Math.floor(q);
    o.x = X[i] + (X[j] - X[i]) * f; o.z = Z[i] + (Z[j] - Z[i]) * f;
    let tx = TX[i] + (TX[j] - TX[i]) * f, tz = TZ[i] + (TZ[j] - TZ[i]) * f; const l = Math.hypot(tx, tz);
    o.tx = tx / l; o.tz = tz / l; o.rx = -o.tz; o.rz = o.tx; o.k = K[i] + (K[j] - K[i]) * f; return o;
  };
  /** Rzut punktu na tor: s wzdłuż, u w prawo od osi. hint = poprzedni indeks. */
  const project = (x, z, hint = -1, o = {}, span = 40) => {
    let bi = 0, bd = 1e18;
    if (hint < 0) { for (let i = 0; i < n; i++) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } }
    else for (let k = -span; k <= span; k++) { const i = w(hint + k), d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    const dx = x - X[bi], dz = z - Z[bi];
    o.i = bi; o.s = wrap(bi * ds + dx * TX[bi] + dz * TZ[bi]); o.u = -dx * TZ[bi] + dz * TX[bi]; return o;
  };
  const pn = (s, f, seed) => { const a = s / L * Math.PI * 2; return noise(Math.cos(a) * f + seed, Math.sin(a) * f + seed * 1.7); };
  const base = s => ARENA ? 1e5 : 84 + 22 * pn(s, 9, 13.3), tun = PLAN.flatMap((k, i) => k === 'tunnel' ? [i * L / PLAN.length] : []);
  const width = s => { let w = base(s); for (const t of tun) { let d = Math.abs(wrap(s) - t); d = Math.min(d, L - d); if (d < 330) w += (Math.max(w, 112) - w) * (1 - smooth(165, 330, d)); } return w; }; // w tunelach kanion jest szerszy niż sam tunel
  const rim = s => ARENA ? 1e5 : 172 + 48 * pn(s, 4, 31.7);
  return { L, n, ds, X, Z, TX, TZ, K, at, project, wrap, width, rim };
})();

// Ostrogi skalne wchodzące w kanion naprzemiennie (slalom). side: +1 = prawa ściana.
export const SPURS = [];
export function spurs(list) { SPURS.push(...list); }
/** Wolne miejsce od osi toru do ściany po danej stronie, razem z ostrogami. */
export function room(s, side) { const T = track; let w = T.width(s); for (const p of SPURS) if (p.side === side) { const d = Math.abs(T.wrap(s - p.s + T.L / 2) - T.L / 2); if (d < 150) w = Math.min(w, p.reach + Math.max(0, d - 60) * 1.1); } return w; }


export const STEP = track.L / PLAN.length, slot = i => i * STEP;
PLAN.forEach((k, i) => { if (k.startsWith('spurs')) { const a = k === 'spurs' ? 1 : -1, s = slot(i); spurs([{ s: s - 250, side: a, reach: 42 }, { s: s + 290, side: -a, reach: 46 }]); } });

// ---- wysokość terenu --------------------------------------------------
function bench(h, S, a, b) { const q = h / S, f = q - Math.floor(q); return S * (Math.floor(q) + smooth(a, b, f)); }
const ridge = v => 1 - Math.abs(v) * 2;
const O = {};
export function heightAt(x, z, i0) {
  const T = track, p = T.project(x, z, i0, O, 5), s = p.s, u = p.u, d = Math.abs(u);
  const lo = fbm(x / 900 + 5, z / 900, 3), md = fbm(x / 210, z / 210 + 40, 3), hi = fbm(x / 47 + 90, z / 47, 4);
  let plateau = T.rim(s) + lo * 60 + md * 16 + hi * 6;
  const butte = smooth(.16, .24, fbm(x / 620 + 60, z / 620 + 20, 2) + md * .12) * smooth(150, 330, d);
  plateau += butte * (85 + lo * 60);
  let w = T.width(s), wallW = 54 + md * 40;
  for (const sp of SPURS) {
    let ds = s - sp.s; if (ds > T.L / 2) ds -= T.L; if (ds < -T.L / 2) ds += T.L;
    if (Math.abs(ds) < 130 && Math.sign(u) === sp.side) { const g = Math.exp(-((Math.abs(ds + hi * 16) / 40) ** 4)); w += (sp.reach - w) * g; wallW += (24 - wallW) * g; plateau += (T.rim(s) * .82 - plateau) * g * .5; }
  }
  // żebra i zatoki w ścianie: duże zlewnie, średnie przypory, drobne kominy
  const gully = ridge(noise(x / 95 + 7, z / 95)) * 13 + ridge(noise(x / 34 + 3, z / 34 + 9)) * 8 + ridge(noise(x / 15 + 31, z / 15)) * 3.2 + md * 34 + hi * 9;
  const k = (d + gully * smooth(w * .45, w + 20, d) - w) / wallW;
  const riv = Math.abs(u - 24 * Math.sin(s / 173) - 9 * Math.sin(s / 61)), rw = 21 + 7 * Math.sin(s / 410);
  let floor = 3.6 + hi * 3.4 + md * 3 + smooth(30, 80, d) * 5;
  floor += (-17 - hi * 2 - floor) * (1 - smooth(rw * .42, rw + 15, riv));
  if (k <= 0) return floor;
  const c = Math.min(k, 1), wall = c < .34 ? .24 * Math.pow(c / .34, 1.35) : .24 + .76 * Math.pow((c - .34) / .66, .66); // piarg, potem urwisko
  let h = floor + (plateau - floor) * wall; const wav = md * 5 + lo * 10, on = smooth(.16, .32, k);
  h += (bench(h + wav, 46, .42, .86) - wav - h) * .62 * on; h += (bench(h + wav, 13, .35, .9) - wav - h) * .45 * on;
  return h + hi * 3 * Math.min(k, 1);
}

// ---- najbliższa próbka toru (siatka co 16 m) ---------------------------
export const CW = 16, MN = SIZE / CW + 1;
export function nearest() {
  const T = track, near = new Int32Array(MN * MN).fill(-1), dist = new Float32Array(MN * MN).fill(1e12);
  for (let i = 0; i < T.n; i += 2) {
    const ci = Math.round((T.X[i] + HALF) / CW), cj = Math.round((T.Z[i] + HALF) / CW), R = 34;
    for (let b = Math.max(0, cj - R); b <= Math.min(MN - 1, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(MN - 1, ci + R); a++) { const D = (a * CW - HALF - T.X[i]) ** 2 + (b * CW - HALF - T.Z[i]) ** 2, k = b * MN + a; if (D < dist[k]) { dist[k] = D; near[k] = i; } }
  }
  for (let b = 0; b < MN; b++) for (let a = 0; a < MN; a++) { const k = b * MN + a; if (near[k] < 0) { const x = a * CW - HALF, z = b * CW - HALF; for (let i = 0; i < T.n; i += 24) { const D = (x - T.X[i]) ** 2 + (z - T.Z[i]) ** 2; if (D < dist[k]) { dist[k] = D; near[k] = i; } } } }
  return { near, dist };
}
/** Wiersze [j0, j1) mapy wysokości co 4 m; daleko od toru interpolacja co 16 m. */
export function heightRows(j0, j1, { near, dist }) {
  const Q = CW / CELL, out = new Float32Array((j1 - j0) * N), cache = {}, row = b => cache[b] ??= Float32Array.from({ length: MN }, (_, a) => heightAt(a * CW - HALF, b * CW - HALF, near[b * MN + a]));
  for (let j = j0; j < j1; j++) { const b = Math.min(MN - 2, (j / Q) | 0), g = j / Q - b, A = row(b), B = row(b + 1);
    for (let i = 0; i < N; i++) { const a = Math.min(MN - 2, (i / Q) | 0), f = i / Q - a, k = b * MN + a;
      out[(j - j0) * N + i] = dist[k] < 340 * 340 ? heightAt(i * CELL - HALF, j * CELL - HALF, near[k + (f > .5 ? 1 : 0) + (g > .5 ? MN : 0)]) : (A[a] * (1 - f) + A[a + 1] * f) * (1 - g) + (B[a] * (1 - f) + B[a + 1] * f) * g; } }
  return out;
}

// ---- wstęga kanionu: gęsta siatka wzdłuż toru z półkami i szczelinami ----
export const RIB = { U: 200, M: 120, rows: 48, chunks: 192 }; RIB.W = RIB.M * 2 + 1; RIB.ds = track.L / (RIB.rows * RIB.chunks);
/** Przesunięcie skały wzdłuż normalnej: bryły, warstwy o różnej twardości, pionowe spękania. */
/** Bloki piaskowca: warstwy pocięte pionowymi spękaniami, każdy blok trochę wysunięty albo cofnięty. */
const hash3 = (a, b, c) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function blocks(x, y, z) {
  const wy = y + noise(x / 90 + 3, z / 90) * 9; let out = 0;
  for (const [h, w, a] of [[17, 21, 1], [7.5, 10, .62]]) { const l = Math.floor(wy / h), o = hash3(l, 7, h | 0) * w, X = x + noise(z / 31, y / 26 + l) * 5 + o, Z = z + noise(x / 31 + 9, y / 26 + l) * 5 + o * 1.7; out += (hash3(Math.floor(X / w), Math.floor(Z / w), l) - .5) * 2 * a; } return out;
}
export function rockDetail(x, y, z, steep) {
  const wy = y + noise(x / 130, z / 130) * 7, L = noise(wy * .19, 7.3) * .9 + noise(wy * .47, 3.1) * .55, led = Math.tanh(L * 3.4);
  const cr = Math.abs(noise((x + z * .6) / 11 + noise(y / 30, x / 40) * .5, (z - x * .6) / 11 + y / 95)), crack = 1 - smooth(.01, .11, cr);
  return steep * (noise3(x / 17, y / 12, z / 17) * 1.9 + noise3(x / 5.5, y / 3.6, z / 5.5) * .85 + led * 1.35 - crack * 2.2 + blocks(x, y, z) * 1.05) + (1 - steep) * noise3(x / 7, y / 7, z / 7) * .4;
}
export function ribbon(c) {
  const { U, M, rows, W, ds } = RIB, R = rows + 3, st = 2, K = U / st, PAD = 9, Q = R + PAD * 2, P = new Float32Array(R * W * 3), o = {};
  for (const e of [-1, 1]) {
    // wysokości i zagęszczenie liczone z zapasem wierszy; wygładzenie wzdłuż toru usuwa „zęby” i rozciągnięte tekstury
    const H = new Float32Array(Q * (K + 1)); let F = new Float32Array(Q * (K + 1));
    for (let r = 0; r < Q; r++) { const s = (c * rows + r - 1 - PAD) * ds; track.at(s, o); const i0 = Math.round(track.wrap(s) / track.ds) % track.n, b = r * (K + 1); for (let k = 0; k <= K; k++) { H[b + k] = heightAt(o.x + o.rx * e * k * st, o.z + o.rz * e * k * st, i0); if (k) F[b + k] = F[b + k - 1] + Math.hypot(st * .7, (H[b + k] - H[b + k - 1]) * .7); } const t = F[b + K]; for (let k = 0; k <= K; k++) F[b + k] /= t; }
    for (let it = 0, w = 3; it < 3; it++) { const G = new Float32Array(F.length); for (let r = 0; r < Q; r++) for (let k = 0; k <= K; k++) { let v = 0; for (let q = -w; q <= w; q++) v += F[clamp(r + q, 0, Q - 1) * (K + 1) + k]; G[r * (K + 1) + k] = v / (2 * w + 1); } F = G; }
    for (let r = 0; r < R; r++) { const s = (c * rows + r - 1) * ds, b = (r + PAD) * (K + 1); track.at(s, o); for (let m = e < 0 ? 1 : 0, k = 0; m <= M; m++) { const t = m / M; while (k < K - 1 && F[b + k + 1] < t) k++; const f = clamp((t - F[b + k]) / Math.max(1e-7, F[b + k + 1] - F[b + k]), 0, 1), u = e * (k + f) * st, q = (r * W + M + e * m) * 3; P[q] = o.x + o.rx * u; P[q + 1] = H[b + k] + (H[b + k + 1] - H[b + k]) * f; P[q + 2] = o.z + o.rz * u; } }
  }
  const nor = (A, r, m, out) => { const a = ((Math.max(0, r - 1)) * W + m) * 3, b = ((Math.min(R - 1, r + 1)) * W + m) * 3, c = (r * W + Math.max(0, m - 1)) * 3, d = (r * W + Math.min(W - 1, m + 1)) * 3, x1 = A[b] - A[a], y1 = A[b + 1] - A[a + 1], z1 = A[b + 2] - A[a + 2], x2 = A[d] - A[c], y2 = A[d + 1] - A[c + 1], z2 = A[d + 2] - A[c + 2]; let x = y2 * z1 - z2 * y1, y = z2 * x1 - x2 * z1, z = x2 * y1 - y2 * x1; const l = Math.hypot(x, y, z) || 1; out[0] = x / l; out[1] = y / l; out[2] = z / l; };
  const D = new Float32Array(P.length), dis = new Float32Array(R * W), n = [0, 0, 0];
  for (let r = 0; r < R; r++) for (let m = 0; m < W; m++) { nor(P, r, m, n); const q = (r * W + m) * 3, edge = smooth(0, 9, Math.min(m, W - 1 - m)), steep = smooth(.22, .6, 1 - n[1]), v = rockDetail(P[q], P[q + 1], P[q + 2], steep) * edge * (P[q + 1] < 1 ? .3 : 1); dis[r * W + m] = v; D[q] = P[q] + n[0] * v; D[q + 1] = P[q + 1] + n[1] * v * (steep > .5 ? .35 : 1); D[q + 2] = P[q + 2] + n[2] * v; }
  // wynik: rows+1 wierszy oraz dwa opuszczone fartuchy zasłaniające szpary
  const V = (rows + 1) * W, pos = new Float32Array((V + 2 * W) * 3), nr = new Int8Array((V + 2 * W) * 4), cav = new Int8Array(V + 2 * W);
  for (let r = 0; r <= rows; r++) for (let m = 0; m < W; m++) { const a = ((r + 1) * W + m) * 3, b = r * W + m; nor(D, r + 1, m, n); pos[b * 3] = D[a]; pos[b * 3 + 1] = D[a + 1]; pos[b * 3 + 2] = D[a + 2]; for (let k = 0; k < 3; k++) nr[b * 4 + k] = n[k] * 127; const g = (rr, mm) => dis[clamp(rr, 0, R - 1) * W + clamp(mm, 0, W - 1)]; cav[b] = clamp((dis[(r + 1) * W + m] - (g(r - 1, m) + g(r + 3, m) + g(r + 1, m - 3) + g(r + 1, m + 3)) / 4) * 55, -127, 127); }
  for (const [e, r] of [[0, 0], [1, rows]]) for (let m = 0; m < W; m++) { const a = r * W + m, b = V + e * W + m; for (let k = 0; k < 3; k++) { pos[b * 3 + k] = pos[a * 3 + k] - nr[a * 4 + k] / 127 * 3; nr[b * 4 + k] = nr[a * 4 + k]; } cav[b] = cav[a]; }
  return { pos, nr, cav };
}
