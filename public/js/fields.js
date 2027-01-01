// Druga mapa: rozległa, prawie płaska okolica z polami, lasami, wioskami, rzeką i lotniskiem, do walki w powietrzu.
// Fields podszywa się pod World (te same metody), a Meadow pod Course, więc lot, kabina, wybuchy i kamera działają bez zmian.
import * as THREE from 'three';
import { World, SKY, installChunks } from './world.js';
import { SIZE, HALF, MAP, rng, noise, fbm, smooth, clamp, pause, track as T } from './terrain.js';
import { riverMaterial } from './river.js';

const GC = 16, GN = SIZE / GC + 1, FM = 2048, V3 = THREE.Vector3, TAU = Math.PI * 2;
export const EDGE = 4700;                 // dalej niż tyle od środka: „wracaj do walki”
const RUN = { x: 0, z: -250, l: 1900, w: 46, y: 12 };  // pas startowy
const riverZ = x => 1750 + 720 * Math.sin(x / 1500) + 240 * Math.sin(x / 520 + 1.3), riverSlope = x => .48 * Math.cos(x / 1500) + .4615 * Math.cos(x / 520 + 1.3);
const riverD = (x, z) => Math.abs(z - riverZ(x)) / Math.sqrt(1 + riverSlope(x) ** 2);

/** Wysokość terenu: łagodne fale, dolina rzeki, płaskie lotnisko i wzgórza na obrzeżach. */
function ground(x, z) {
  let h = 15 + fbm(x / 1700 + 3, z / 1700, 3) * 24 + fbm(x / 430 + 9, z / 430, 2) * 5; h = Math.max(h, 4 + (h - 4) * .15);
  const e = Math.max(Math.abs(x), Math.abs(z)); if (e > 4800) h += smooth(4800, 6100, e) * (95 + 210 * (1 - Math.abs(noise(x / 900 + 40, z / 900)) * 1.6));
  const ax = Math.max(0, Math.abs(x - RUN.x) - RUN.l / 2 - 120), az = Math.max(0, Math.abs(z - RUN.z - 90) - 260), a = smooth(0, 420, Math.hypot(ax, az)); h = RUN.y + (h - RUN.y) * a;
  const d = riverD(x, z); if (d < 260) { h = 3.2 + (h - 3.2) * smooth(48, 260, d); h = -5 + (h + 5) * smooth(24, 50, d); } return h;
}

/** Układ pól: drzewo podziałów w lekko zakrzywionym układzie współrzędnych, więc miedze i drogi nie są prostą kratką. */
class Plots {
  constructor() {
    const r = this.r = rng(4711); this.leaves = []; this.cuts = []; const B = 7600, grow = (x0, z0, x1, z1, lv) => {
      const w = x1 - x0, h = z1 - z0, big = Math.max(w, h); if (big < 210 + r() * 260 || (lv > 9 && big < 620)) { const f = { x0, z0, x1, z1, i: this.leaves.length }; this.leaves.push(f); return f; }
      const vert = w * (.8 + r() * .4) > h, k = .36 + r() * .28, c = vert ? x0 + w * k : z0 + h * k; this.cuts.push({ vert, c, a: vert ? z0 : x0, b: vert ? z1 : x1, lv });
      return vert ? { vert, c, lo: grow(x0, z0, c, z1, lv + 1), hi: grow(c, z0, x1, z1, lv + 1) } : { vert, c, lo: grow(x0, z0, x1, c, lv + 1), hi: grow(x0, c, x1, z1, lv + 1) }; };
    this.root = grow(-B, -B, B, B, 0);
  }
  /** Świat -> układ pól i z powrotem. */
  bend(x, z, o) { const c = .9553, s = .2955, a = x * c - z * s, b = x * s + z * c; o[0] = a + 190 * noise(x / 2300 + 7, z / 2300) + 34 * noise(x / 520, z / 520 + 5); o[1] = b + 190 * noise(x / 2300 + 51, z / 2300 + 9) + 34 * noise(x / 520 + 31, z / 520); return o; }
  unbend(a, b) { const c = .9553, s = .2955, o = [0, 0]; let x = a * c + b * s, z = -a * s + b * c; for (let i = 0; i < 7; i++) { this.bend(x, z, o); const da = a - o[0], db = b - o[1]; x += da * c + db * s; z += -da * s + db * c; } return [x, z]; }
  at(a, b) { let n = this.root; while (n.lo) n = (n.vert ? a : b) < n.c ? n.lo : n.hi; return n; }
}

//          nazwa: kolor sRGB, rozrzut, kod (0 łąka, 1 zboże, 2 orna ziemia, 3 rzepak, 4 zielona uprawa, 5 las, 6 trawnik)
const CROPS = [[[104, 124, 58], 14, 0, 3], [[186, 160, 92], 16, 1, 3.2], [[98, 76, 54], 10, 2, 1.5], [[196, 178, 52], 10, 3, 1.1], [[78, 116, 52], 12, 4, 2.8], [[142, 146, 76], 12, 4, 1.6]];

export class Fields extends World {
  height(x, z) { const a = clamp((x + HALF) / GC, 0, GN - 1.001), b = clamp((z + HALF) / GC, 0, GN - 1.001), i = a | 0, j = b | 0, f = a - i, g = b - j, H = this.H, k = j * GN + i; return f + g < 1 ? H[k] + (H[k + 1] - H[k]) * f + (H[k + GN] - H[k]) * g : H[k + GN + 1] + (H[k + GN] - H[k + GN + 1]) * (1 - f) + (H[k + 1] - H[k + GN + 1]) * (1 - g); }

  async build(progress, low) {
    installChunks(); this.low = low; this.ribs = []; this.chunks = []; this.plants = []; this.boulders = []; this.solids = new Map(); this.lots = [];
    const files = this.loadAssets(low, f => progress(f * .5, 'Loading fields and sky')); this.makeNoiseTexture(); await files;
    const step = async (p, t, fn) => { progress(p, t); await pause(); fn.call(this); };
    await step(.54, 'Shaping the land', this.makeLand); await step(.64, 'Ploughing the fields', this.makePlots); await step(.74, 'Building roads and villages', this.makeTowns); await step(.80, 'Painting the land', this.paint);
    this.rock = this.rockMaterial(false); this.rockFar = this.rock; await step(.84, 'Planting trees', this.makeTrees); await step(.89, 'Filling the river', this.makeMesh); this.makeSky(); this.makeWater(); this.makeAirfield();
  }

  makeLand() {
    const H = this.H = new Float32Array(GN * GN); for (let j = 0, k = 0; j < GN; j++) for (let i = 0; i < GN; i++, k++) H[k] = ground(i * GC - HALF, j * GC - HALF);
    const px = new Uint16Array(MAP * MAP * 4), hf = THREE.DataUtils.toHalfFloat, st = SIZE / MAP, lo = hf(-200), far = hf(1000); for (let j = 0, k = 0; j < MAP; j++) for (let i = 0; i < MAP; i++, k += 4) { const h = hf(this.height((i + .5) * st - HALF, (j + .5) * st - HALF)); px[k] = lo; px[k + 1] = px[k + 2] = h; px[k + 3] = far; }
    const t = new THREE.DataTexture(px, MAP, MAP, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.uni.tMap.value = t;
  }

  /** Rodzaj każdego pola: lasy tam, gdzie pozwala szum, reszta losowo. */
  makePlots() {
    const P = this.plots = new Plots(), r = rng(99), sum = CROPS.reduce((a, c) => a + c[3], 0);
    for (const f of P.leaves) { const [x, z] = P.unbend((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2); f.x = x; f.z = z; const e = Math.max(Math.abs(x), Math.abs(z)), air = Math.abs(x - RUN.x) < RUN.l / 2 + 260 && Math.abs(z - RUN.z - 90) < 420;
      const wood = e > 4900 || (!air && fbm(x / 1500 + 21, z / 1500 + 4, 2) + (r() - .5) * .22 > .27); let q = r() * sum, c = CROPS[0]; for (const k of CROPS) if ((q -= k[3]) < 0) { c = k; break; } if (air) c = CROPS[0]; f.wood = wood && riverD(x, z) > 90; const s = c[1];
      f.rgb = f.wood ? [52 + r() * 8, 64 + r() * 8, 34 + r() * 5] : c[0].map(v => v + (r() - .5) * 2 * s); f.code = f.wood ? 5 : air ? 6 : c[2]; f.turn = (f.x1 - f.x0 > f.z1 - f.z0 ? 0 : Math.PI / 2) + .3; f.hedge = !air && r() < .42; f.air = air; }
  }

  /** Drogi biegną po najstarszych miedzach, a wioski wyrastają na skrzyżowaniach. */
  makeTowns() {
    const P = this.plots, r = rng(2024), cuts = P.cuts.filter(c => c.lv < 6), hop = 26; this.roads = []; const grid = this.roadGrid = new Map(), cell = (x, z) => Math.floor(x / 64) * 4096 + Math.floor(z / 64);
    for (const c of cuts) { const n = Math.max(2, Math.round((c.b - c.a) / hop)), pts = []; for (let i = 0; i <= n; i++) { const q = c.a + (c.b - c.a) * i / n, [x, z] = c.vert ? P.unbend(c.c, q) : P.unbend(q, c.c); pts.push([x, z]); } const w = c.lv < 4 ? 3.6 : 2.3;
      let run = []; const flush = () => { if (run.length > 2) this.roads.push({ pts: run, w, paved: c.lv < 4, lv: c.lv }); run = []; }; for (const p of pts) { const out = Math.max(Math.abs(p[0]), Math.abs(p[1])) > 5300 || (Math.abs(p[0] - RUN.x) < RUN.l / 2 + 130 && Math.abs(p[1] - RUN.z - 60) < 230); if (out) flush(); else run.push(p); } flush(); }
    for (const R of this.roads) for (const p of R.pts) { const k = cell(p[0], p[1]); (grid.get(k) ?? grid.set(k, []).get(k)).push(p[0], p[1], R.w); }
    this.nearRoad = (x, z, pad) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get(cell(x + a * 64, z + b * 64)); if (l) for (let i = 0; i < l.length; i += 3) if ((l[i] - x) ** 2 + (l[i + 1] - z) ** 2 < (l[i + 2] + pad + 13) ** 2) { const d = this.roadDist(l, i, x, z); if (d < l[i + 2] + pad) return true; } } return false; };
    this.roadDist = (l, i, x, z) => { let m = Math.hypot(l[i] - x, l[i + 1] - z); for (const j of [i - 3, i + 3]) if (j >= 0 && j < l.length) { const ax = l[i], az = l[i + 1], bx = l[j] - ax, bz = l[j + 1] - az, L = bx * bx + bz * bz; if (L > 1 && L < 2000) { const t = clamp(((x - ax) * bx + (z - az) * bz) / L, 0, 1); m = Math.min(m, Math.hypot(ax + bx * t - x, az + bz * t - z)); } } return m; };
    // skrzyżowania głównych dróg
    const main = this.roads.filter(q => q.lv < 5), spots = []; for (const A of main) for (const e of [A.pts[0], A.pts[A.pts.length - 1]]) { const [x, z] = e; if (Math.max(Math.abs(x), Math.abs(z)) > 4300 || riverD(x, z) < 170 || (Math.abs(x) < 1500 && Math.abs(z - RUN.z) < 700) || spots.some(s => Math.hypot(s.x - x, s.z - z) < 1250)) continue; spots.push({ x, z }); } this.towns = spots.slice(0, 13);
    const free = (x, z, d) => !this.lots.some(q => Math.hypot(q.x - x, q.z - z) < (q.w + q.d) * .36 + d), put = (kind, x, z, a, w, d, h) => { const y = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => this.height(x + (i * w * Math.cos(a) - j * d * Math.sin(a)) / 2, z + (i * w * Math.sin(a) + j * d * Math.cos(a)) / 2))); const q = { kind, x, z, y, a, w, d, h, r: r() }; this.lots.push(q); this.solid(q); return q; }; this.put = put;
    this.towns.forEach((t, k) => { const size = k < 4 ? 430 : 260; let church = false; for (const R of this.roads) for (let i = 1; i < R.pts.length - 1; i++) { const [x, z] = R.pts[i], D = Math.hypot(x - t.x, z - t.z); if (D > size) continue; const [x1, z1] = R.pts[i + 1], [x0, z0] = R.pts[i - 1], l = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / l, tz = (z1 - z0) / l, a = Math.atan2(tz, tx);
        for (const e of [-1, 1]) { if (r() > .93 - D / size * .55) continue; const off = R.w + 11 + r() * 7, hx = x - tz * off * e + tx * (r() - .5) * 9, hz = z + tx * off * e + tz * (r() - .5) * 9; if (riverD(hx, hz) < 75) continue;
          if (!church && D < 120 && R.paved) { const cx = x - tz * 30 * e, cz = z + tx * 30 * e; if (free(cx, cz, 18) && !this.nearRoad(cx, cz, 13)) { put('church', cx, cz, a + Math.PI / 2, 30, 12, 11); church = true; continue; } }
          const big = r() < .3, w = big ? 16 : 11, d = big ? 9.5 : 8.5; if (free(hx, hz, 7) && !this.nearRoad(hx, hz, 6)) put(big ? 'long' : 'house', hx, hz, a + (e > 0 ? Math.PI : 0) + (r() - .5) * .08, w, d, big ? 6 : 5);
          if (r() < .34) { const o2 = off + 24 + r() * 16, bx = x - tz * o2 * e, bz = z + tx * o2 * e; if (free(bx, bz, 8) && !this.nearRoad(bx, bz, 8)) put(r() < .4 ? 'barn' : 'house', bx, bz, a + (r() < .5 ? Math.PI / 2 : 0), 11, 8.5, 5); } } } });
    // samotne gospodarstwa
    for (let n = 0, k = 0; n < 46 && k < 900; k++) { const x = (r() - .5) * 9000, z = (r() - .5) * 9000; if (riverD(x, z) < 110 || !this.nearRoad(x, z, 46) || this.nearRoad(x, z, 15) || !free(x, z, 60) || (Math.abs(x) < 1300 && Math.abs(z - RUN.z) < 520)) continue; const a = r() * TAU; put('long', x, z, a, 16, 9.5, 6); const b = a + Math.PI / 2; put('barn', x + Math.cos(b) * 30, z + Math.sin(b) * 30, a, 25, 13, 7); if (r() < .6) put('silo', x + Math.cos(b) * 30 + Math.cos(a) * 19, z + Math.sin(b) * 30 + Math.sin(a) * 19, 0, 7, 7, 15); n++; }
  }

  // ---- bryły do zderzeń: siatka 64 m ----
  cell(x, z) { return Math.floor(x / 64) * 4096 + Math.floor(z / 64); }
  solid(q) { const R = Math.hypot(q.w, q.d) / 2; for (let a = Math.floor((q.x - R) / 64); a <= Math.floor((q.x + R) / 64); a++) for (let b = Math.floor((q.z - R) / 64); b <= Math.floor((q.z + R) / 64); b++) { const k = a * 4096 + b; (this.solids.get(k) ?? this.solids.set(k, []).get(k)).push(q); } }
  hit(p, r) {
    const l = this.solids.get(this.cell(p.x, p.z)); if (!l) return null;
    for (const q of l) { const dx = p.x - q.x, dz = p.z - q.z; if (q.tree) { if (dx * dx + dz * dz < (q.r + r) ** 2 && p.y - r < q.top) return TREE; continue; }
      const c = Math.cos(q.a), s = Math.sin(q.a), u = Math.abs(dx * c + dz * s) - q.w / 2, v = Math.abs(-dx * s + dz * c) - q.d / 2; if (u > r || v > r) continue; const roof = q.kind === 'silo' ? 3 : q.d * .42 * clamp(-v / (q.d / 2), 0, 1); if (p.y - r < q.y + q.h + roof + (q.kind === 'church' && Math.abs(dx * c + dz * s - q.w * .36) < 5 ? 26 : 0)) return HOUSE; } return null;
  }

  /** Mapa pól widziana z góry: kolory (tField) i kody z kierunkiem bruzd (tCode); ten sam obraz służy za radar. */
  paint() {
    const P = this.plots, st = SIZE / FM, C = new Uint8Array(FM * FM * 4), K = new Uint8Array(FM * FM * 2), W = 129, wp = new Float32Array(W * W * 2), o = [0, 0]; for (let j = 0, k = 0; j < W; j++) for (let i = 0; i < W; i++, k += 2) { P.bend(i * SIZE / (W - 1) - HALF, j * SIZE / (W - 1) - HALF, o); wp[k] = o[0]; wp[k + 1] = o[1]; }
    for (let j = 0, k = 0; j < FM; j++) for (let i = 0; i < FM; i++, k++) { const fx = (i + .5) / FM * (W - 1), fz = (j + .5) / FM * (W - 1), a = fx | 0, b = fz | 0, u = fx - a, v = fz - b, q = (b * W + a) * 2, L = c => (wp[q + c] * (1 - u) + wp[q + 2 + c] * u) * (1 - v) + (wp[q + W * 2 + c] * (1 - u) + wp[q + W * 2 + 2 + c] * u) * v, x = L(0), z = L(1), f = P.at(x, z), e = Math.min(x - f.x0, f.x1 - x, z - f.z0, f.z1 - z), m = e < 7 && !f.air ? .55 : 0, [R, G, B] = f.rgb;
      C[k * 4] = R + (70 - R) * m; C[k * 4 + 1] = G + (88 - G) * m; C[k * 4 + 2] = B + (42 - B) * m; C[k * 4 + 3] = 255; K[k * 2] = (e < 7 ? 0 : f.code) * 32 + 8; K[k * 2 + 1] = ((f.turn % Math.PI) / Math.PI) * 255; }
    const dot = (x, z, r, rgb, k, code) => { const ci = (x + HALF) / st, cj = (z + HALF) / st, n = Math.ceil(r / st); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const i = Math.round(ci) + a, j = Math.round(cj) + b; if (i < 0 || j < 0 || i >= FM || j >= FM) continue; const d = Math.hypot(i - ci, j - cj) * st; if (d > r) continue; const q = j * FM + i, w = k * (1 - smooth(r * .6, r, d)); for (let c = 0; c < 3; c++) C[q * 4 + c] += (rgb[c] - C[q * 4 + c]) * w; if (code !== undefined && w > .4) K[q * 2] = code * 32 + 8; } };
    for (const h of this.lots) dot(h.x, h.z, 24, [96, 116, 60], .85, 6);
    for (const R of this.roads) for (let i = 0; i < R.pts.length - 1; i++) for (let t = 0; t < 1; t += .2) { const [x, z] = R.pts[i], [x1, z1] = R.pts[i + 1]; dot(x + (x1 - x) * t, z + (z1 - z) * t, R.paved ? 7.5 : 5.5, R.paved ? [118, 116, 110] : [156, 136, 104], .8, 6); }
    const tex = (d, f, lin) => { const t = new THREE.DataTexture(d, FM, FM, f); t.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; t.minFilter = lin ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter; t.generateMipmaps = lin; t.anisotropy = lin ? 8 : 1; t.needsUpdate = true; return t; }; this.uni.tField = { value: tex(C, THREE.RGBAFormat, true) }; this.uni.tCode = { value: tex(K, THREE.RGFormat, false) };
    const S = 380, cv = this.plan = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), im = x.createImageData(S, S), span = EDGE * 2.12; for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k += 4) { const X = (i / S - .5) * span, Z = (j / S - .5) * span, q = (clamp(Math.round((Z + HALF) / st), 0, FM - 1) * FM + clamp(Math.round((X + HALF) / st), 0, FM - 1)) * 4, w = riverD(X, Z) < 44, run = Math.abs(X - RUN.x) < RUN.l / 2 && Math.abs(Z - RUN.z) < 34; im.data.set(w ? [70, 130, 165, 235] : run ? [205, 205, 205, 235] : [C[q] * .62, C[q + 1] * .62, C[q + 2] * .62, 225], k); } x.putImageData(im, 0, 0); this.span = span;
  }

  fieldMaterial() {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); this.hot(m);
    return this.patch(m, function field(sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('uniform float time;', 'uniform float time; uniform sampler2D tField, tCode; uniform highp sampler2DArray tAlb, tNor; varying vec3 vWN; vec3 gN; float gR = .96; vec3 lin(vec3 c){ return c * (c * (c * .305306 + .682171) + .012523); }')
        .replace('#include <color_fragment>', `
        { vec3 wp = cameraPosition + vRel, wn = normalize(vWN); float far = length(vRel); vec2 p = wp.xz, uv = (p + ${HALF}.) / ${SIZE}., dx = dFdx(p), dy = dFdy(p), cd = texture2D(tCode, uv).rg; float ty = floor(cd.r * 255. / 32.), an = cd.g * 3.14159265, u = dot(p, vec2(-sin(an), cos(an)));
          vec3 col = lin(texture2D(tField, uv).rgb); float n0 = texture2D(tNoise, p * .00041).r, n1 = texture2D(tNoise, p * .0031).r, n2 = texture2D(tNoise, p * .023).r, soil = ty == 2. ? 1. : 0., crop = ty > .5 && ty < 4.5 ? 1. : 0., wood = ty == 5. ? 1. : 0.;
          col *= (.48 + .50 * n1) * (.80 + .40 * n0) * (.86 + .28 * n2); col = max(mix(vec3(dot(col, vec3(.3, .6, .1))), col, 1.22), 0.);
          // bruzdy, ścieżki technologiczne i pasy po koszeniu
          float fw = length(vec2(dot(dx, vec2(-sin(an), cos(an))), dot(dy, vec2(-sin(an), cos(an))))), row = (.5 + .5 * sin(u * 2.6)) * (1. - smoothstep(.35, 1.1, fw)), tr = abs(fract(u / 23.) - .5) * 23., tram = (1. - smoothstep(.35, .9 + fw, abs(tr - .95))) * (1. - smoothstep(4., 12., fw)), band = smoothstep(-.25, .25, sin(u * .29)) * (1. - smoothstep(3., 9., fw));
          col *= 1. - crop * (row * (soil > .5 ? .30 : .20) + tram * .34) - (ty == 0. || ty == 6. ? band * .11 : 0.);
          #ifndef LITE
          float fd = exp(-far / 380.); if (fd > .03) { float L = soil > .5 || wood > .5 ? 2. : 3.; vec2 q = p / (soil > .5 ? 7.3 : 10.9); vec3 a = lin(textureGrad(tAlb, vec3(q, L), dx / 10., dy / 10.).rgb), av = lin(textureLod(tAlb, vec3(q, L), 9.).rgb); float g = dot(a, vec3(.35, .5, .15)) / max(.01, dot(av, vec3(.35, .5, .15))); col *= mix(1., clamp(g, .35, 1.9), .85 * fd); vec2 nq = textureGrad(tNor, vec3(q, L), dx / 10., dy / 10.).xy - .5; wn = normalize(wn + vec3(nq.x, 0., nq.y) * 1.5 * fd); }
          #endif
          float hill = smoothstep(70., 150., wp.y); col = mix(col, vec3(.045, .062, .026) * (.6 + .8 * n2), hill * .85);
          float wet = smoothstep(3., .6, wp.y + (n2 - .5) * 1.6); col = mix(col, vec3(.20, .165, .105) * (.7 + .6 * n2), wet); gR = mix(.97, .5, smoothstep(.9, .1, wp.y));
          diffuseColor.rgb = col; gN = wn; }`)
        .replace('#include <envmap_physical_pars_fragment>', '#include <envmap_physical_pars_fragment>\n#define getIBLRadiance(a, b, c) vec3(0.)')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);');
    });
  }

  makeMesh() {
    const C = 32, G = (GN - 1) / C, H = this.H, mat = this.fieldMaterial(), idx = {}; const index = n => idx[n] ??= (() => { const a = [], v = n + 1, edge = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * v + i; a.push(k, k + v, k + 1, k + 1, k + v, k + v + 1); } for (let i = 0; i <= n; i++) edge.push(i); for (let i = 1; i <= n; i++) edge.push(i * v + n); for (let i = n - 1; i >= 0; i--) edge.push(n * v + i); for (let i = n - 1; i >= 0; i--) edge.push(i * v); for (let e = 0; e < edge.length - 1; e++) { const A = edge[e], B = edge[e + 1], S = v * v + e; a.push(A, B, S, B, S + 1, S); } return { attr: new THREE.BufferAttribute(new Uint16Array(a), 1), edge }; })();
    const h = (i, j) => H[clamp(j, 0, GN - 1) * GN + clamp(i, 0, GN - 1)]; this.cut = (ci, cj, step) => { const n = C / step, v = n + 1, ix = index(n), E = ix.edge.length, P = new Float32Array((v * v + E) * 3), Q = new Int8Array((v * v + E) * 4); for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) { const a = ci * C + i * step, b = cj * C + j * step, nx = h(a - 1, b) - h(a + 1, b), nz = h(a, b - 1) - h(a, b + 1), l = 127 / Math.hypot(nx, 2 * GC, nz); P[k * 3] = a * GC - HALF; P[k * 3 + 1] = h(a, b); P[k * 3 + 2] = b * GC - HALF; Q[k * 4] = nx * l; Q[k * 4 + 1] = 2 * GC * l; Q[k * 4 + 2] = nz * l; } ix.edge.forEach((s, e) => { const k = v * v + e; P[k * 3] = P[s * 3]; P[k * 3 + 1] = P[s * 3 + 1] - 3 - step * 3; P[k * 3 + 2] = P[s * 3 + 2]; Q.copyWithin(k * 4, s * 4, s * 4 + 4); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); g.setIndex(ix.attr); g.computeBoundingSphere(); return g; };
    for (let cj = 0; cj < G; cj++) for (let ci = 0; ci < G; ci++) { const m = new THREE.Mesh(this.cut(ci, cj, 8), mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData = { x: (ci + .5) * C * GC - HALF, z: (cj + .5) * C * GC - HALF, ci, cj, geo: { 8: m.geometry }, lod: 8 }; this.chunks.push(m); this.group.add(m); }
    const R = 26000, e = HALF - 20, s = new THREE.Shape([[-R, -R], [R, -R], [R, R], [-R, R]].map(p => new THREE.Vector2(...p))); s.holes.push(new THREE.Path([[-e, -e], [-e, e], [e, e], [e, -e]].map(p => new THREE.Vector2(...p)))); const fg = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, 95, 0), far = new THREE.Mesh(fg, this.patch(new THREE.MeshStandardMaterial({ color: 0x3d4a28, roughness: 1 }))); this.group.add(far);
    // wstęgi dróg
    const geo = (sel, w) => { const P = [], I = [], U = []; for (const q of this.roads.filter(sel)) { const b = P.length / 3; let L = 0; q.pts.forEach(([x, z], i) => { const A = q.pts[Math.max(0, i - 1)], B = q.pts[Math.min(q.pts.length - 1, i + 1)], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = -(B[1] - A[1]) / l, nz = (B[0] - A[0]) / l; if (i) L += Math.hypot(x - q.pts[i - 1][0], z - q.pts[i - 1][1]); const wet = riverD(x, z) < 62; for (const e of [-1, 1]) { const X = x + nx * q.w * e, Z = z + nz * q.w * e; P.push(X, wet ? Math.max(4.2, this.height(X, Z) + .3) : this.height(X, Z) + .22, Z); U.push(e * .5 + .5, L / 9); } if (i) { const k = b + i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
    const strip = paved => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'), r = rng(5); x.fillStyle = paved ? '#6b6a66' : '#9a8561'; x.fillRect(0, 0, 64, 128); for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,250,235'},${r() * .12})`; x.fillRect(r() * 64, r() * 128, 2, 2); } if (paved) { x.fillStyle = '#e9e6dc'; x.fillRect(31, 0, 3, 64); x.fillRect(3, 0, 2, 128); x.fillRect(59, 0, 2, 128); } else { x.fillStyle = 'rgba(70,92,44,.75)'; x.fillRect(27, 0, 10, 128); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    for (const paved of [true, false]) { const m = new THREE.Mesh(geo(q => q.paved === paved), this.patch(new THREE.MeshStandardMaterial({ map: strip(paved), roughness: .95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide }))); m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); }
    this.makeBuildings();
  }

  // ---- domy: ściany i dachy osobno, każdy egzemplarz ma swój kolor ----
  makeBuildings() {
    const facade = (base, wood) => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'), r = rng(17); x.fillStyle = base; x.fillRect(0, 0, 512, 256); for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .07})`; x.fillRect(r() * 512, r() * 256, 3, 2); } if (wood) { x.strokeStyle = 'rgba(0,0,0,.28)'; for (let i = 0; i < 512; i += 13) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); } x.fillStyle = '#3a2a20'; x.fillRect(190, 92, 130, 164); x.strokeStyle = '#d9d2c2'; x.lineWidth = 7; x.strokeRect(190, 92, 130, 164); x.beginPath(); x.moveTo(190, 92); x.lineTo(320, 256); x.moveTo(320, 92); x.lineTo(190, 256); x.stroke(); }
      else { x.fillStyle = 'rgba(60,54,48,.55)'; x.fillRect(0, 232, 512, 24); const win = (a, b) => { x.fillStyle = '#f3efe6'; x.fillRect(a - 5, b - 5, 58, 70); x.fillStyle = '#2c3a46'; x.fillRect(a, b, 48, 60); x.fillStyle = 'rgba(190,215,235,.35)'; x.fillRect(a, b, 48, 24); x.fillStyle = '#f3efe6'; x.fillRect(a + 22, b, 4, 60); x.fillRect(a, b + 27, 48, 4); }; for (const a of [40, 134, 330, 424]) win(a, 104); x.fillStyle = '#5b3a24'; x.fillRect(232, 118, 54, 114); x.strokeStyle = '#efe9dc'; x.lineWidth = 6; x.strokeRect(232, 118, 54, 114); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    const tiles = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), r = rng(8); x.fillStyle = '#d8d2cc'; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 16; j++) for (let i = 0; i < 17; i++) { const s = 168 + r() * 70; x.fillStyle = `rgb(${s},${s * .97},${s * .94})`; x.fillRect(i * 16 - (j % 2) * 8, j * 16, 15, 14); } x.fillStyle = 'rgba(0,0,0,.30)'; for (let j = 0; j < 16; j++) x.fillRect(0, j * 16 + 13, 256, 3); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    const mk = (P, U, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const q = g.toNonIndexed(); q.computeVertexNormals(); return q; }; // bryła 1×1×1: ściany z dwoma szczytami; dach z okapem
    const gable = .84, wall = (() => { const P = [], U = [], I = [], quad = (a, b, c, d, u = 1) => { const k = P.length / 3; P.push(...a, ...b, ...c, ...d); U.push(0, 0, u, 0, u, 1, 0, 1); I.push(k, k + 1, k + 2, k, k + 2, k + 3); }, h = .5; quad([-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h]); quad([h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h]); for (const e of [1, -1]) { quad([e * h, 0, e * h], [e * h, 0, -e * h], [e * h, 1, -e * h], [e * h, 1, e * h], .45); const k = P.length / 3; P.push(e * h, 1, e * h, e * h, 1, -e * h, e * h, 2, 0); U.push(0, .92, .1, .92, .05, 1); I.push(k, k + 1, k + 2); } return mk(P, U, I); })();
    const roof = (() => { const P = [], U = [], I = []; for (const e of [1, -1]) { const k = P.length / 3; P.push(-.55, .84, e * .58, .55, .84, e * .58, .55, 2.03, 0, -.55, 2.03, 0); U.push(0, 0, 3, 0, 3, 1.4, 0, 1.4); e > 0 ? I.push(k, k + 1, k + 2, k, k + 2, k + 3) : I.push(k, k + 2, k + 1, k, k + 3, k + 2); } return mk(P, U, I); })();
    const plaster = this.patch(new THREE.MeshStandardMaterial({ map: facade('#efe8da'), roughness: .9 })), planks = this.patch(new THREE.MeshStandardMaterial({ map: facade('#c9b79d', true), roughness: .9 })), tile = this.patch(new THREE.MeshStandardMaterial({ map: tiles(), roughness: .82, side: THREE.DoubleSide })), flat = this.patch(new THREE.MeshStandardMaterial({ roughness: .55, metalness: .25 }));
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new V3(0, 1, 0), P = new V3(), S = new V3(), c = new THREE.Color(), WALL = [0xffffff, 0xfff3dc, 0xf6e6cf, 0xf2d9c0, 0xe7ecee, 0xffe9b8], ROOF = [0x9c4a32, 0x8a3f2d, 0x6f4636, 0x5a5552, 0xa85a3c], BARN = [0xb5452f, 0x9a5a3a, 0x8c8478];
    const all = (kinds, geo, mat, size, color, sy = 1) => { const L = this.lots.filter(q => kinds.includes(q.kind)); if (!L.length) return; const m = new THREE.InstancedMesh(geo, mat, L.length); L.forEach((q, i) => { M.compose(P.set(q.x, q.y - .6, q.z), Q.setFromAxisAngle(UP, -q.a), size(q, S)); m.setMatrixAt(i, M); m.setColorAt(i, c.set(color(q))); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m); };
    const box = (q, s) => s.set(q.w, q.h + .6, q.d), pick = (A, q) => A[Math.floor(q.r * 997) % A.length]; const scaleRoof = g => g; // szczyt ma wysokość ściany, więc dachy są strome jak na wsi
    all(['house', 'long', 'church'], wall, plaster, box, q => q.kind === 'church' ? 0xffffff : pick(WALL, q)); all(['barn'], wall, planks, box, q => pick(BARN, q)); all(['house', 'long', 'barn', 'church'], scaleRoof(roof), tile, box, q => q.kind === 'barn' ? pick([0x6b6762, 0x7c4536, 0x55504c], q) : pick(ROOF, q)); all(['silo'], new THREE.CylinderGeometry(.5, .5, 1, 22).translate(0, .5, 0), flat, box, () => 0xc9ced2); all(['silo'], new THREE.SphereGeometry(.5, 22, 10, 0, TAU, 0, Math.PI / 2).scale(1, .22, 1).translate(0, 1, 0), flat, box, () => 0xaeb4b8);
    // wieże kościołów i kominy
    const ch = this.lots.filter(q => q.kind === 'church'), tw = new THREE.InstancedMesh(new THREE.BoxGeometry(6.5, 24, 6.5).translate(0, 12, 0), this.patch(new THREE.MeshStandardMaterial({ color: 0xf1ebdf, roughness: .9 })), Math.max(1, ch.length)), sp = new THREE.InstancedMesh(new THREE.ConeGeometry(5.1, 15, 4).rotateY(Math.PI / 4).translate(0, 31.4, 0), this.patch(new THREE.MeshStandardMaterial({ color: 0x3f5a52, roughness: .6, metalness: .3 })), Math.max(1, ch.length)); ch.forEach((q, i) => { M.compose(P.set(q.x + Math.cos(q.a) * q.w * .36, q.y - .5, q.z + Math.sin(q.a) * q.w * .36), Q.setFromAxisAngle(UP, -q.a), S.set(1, 1, 1)); tw.setMatrixAt(i, M); sp.setMatrixAt(i, M); }); tw.count = sp.count = ch.length; for (const m of [tw, sp]) { m.castShadow = true; m.computeBoundingSphere(); this.group.add(m); }
    const hs = this.lots.filter(q => q.kind === 'house' || q.kind === 'long'), ck = new THREE.InstancedMesh(new THREE.BoxGeometry(.9, 3.4, .9), this.patch(new THREE.MeshStandardMaterial({ color: 0x8d5a45, roughness: .9 })), Math.max(1, hs.length)); hs.forEach((q, i) => { M.compose(P.set(q.x + Math.cos(q.a) * q.w * .24 - Math.sin(q.a) * 1.3, q.y + q.h * 1.9, q.z + Math.sin(q.a) * q.w * .24 + Math.cos(q.a) * 1.3), Q.setFromAxisAngle(UP, -q.a), S.set(1, 1, 1)); ck.setMatrixAt(i, M); }); ck.castShadow = true; ck.computeBoundingSphere(); this.group.add(ck);
  }

  /** Skany z kanionu są suche i rzadkie: tu dostają soczystą zieleń i gęstsze korony. */
  leafy() { const q = this.plantMaterial(), own = q.mat.onBeforeCompile; q.mat.onBeforeCompile = sh => { own(sh); sh.fragmentShader = sh.fragmentShader.replace('vec3(2.2)) * vTint;', 'vec3(2.2)) * vTint * mix(vec3(.62, 1.0, .40), vec3(.95, 1.05, .50), fract(vTint * 7.)) * 1.02;').replace('(al - .42)', '(al - .20)'); }; return q; }
  /** Drzewa to te same skany co rośliny kanionu, tylko większe: las, żywopłoty przy miedzach, sady przy domach, brzegi rzeki. */
  makeTrees() {
    const info = this.vegInfo, { mat, dep } = this.leafy(), quad = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), r = rng(31337), tiles = new Map(), cap = this.low ? 24000 : 62000; let count = 0;
    const add = (x, z, kind, tall) => { if (count >= cap || Math.max(Math.abs(x), Math.abs(z)) > 6050) return; const y = this.height(x, z); if (y < 1.6 || this.nearRoad(x, z, 3.5)) return; const l = this.solids.get(this.cell(x, z)); if (l && l.some(q => !q.tree && Math.hypot(q.x - x, q.z - z) < q.w * .6 + 3)) return; if (Math.abs(x - RUN.x) < RUN.l / 2 + 160 && Math.abs(z - RUN.z - 60) < 200) return;
      const v = info[kind], k = tall / v.h, key = Math.floor((x + HALF) / 512) * 64 + Math.floor((z + HALF) / 512); let t = tiles.get(key); if (!t) tiles.set(key, t = { p: [], d: [] }); t.p.push(x, y - .25, z, v.size * k); t.d.push(kind, r() * TAU, v.base, .78 + r() * .5); this.solid({ tree: true, x, z, w: 2, d: 2, r: Math.min(3.2, tall * .17), top: y + tall * .86 }); count++; };
    const fir = (x, z) => add(x, z, r() < .5 ? 1 : 2, 13 + r() * 9), leaf = (x, z, a = 8, b = 8) => add(x, z, r() < .16 ? 0 : r() < .5 ? 3 : 4, a + r() * b);
    for (const h of this.lots) if (h.kind !== 'silo') for (let i = 0; i < 6; i++) { const a = r() * TAU, d = h.w * .7 + 5 + r() * 20; leaf(h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, 5, 7); }
    const P = this.plots; for (const f of P.leaves) if (f.hedge && !f.wood && Math.max(Math.abs(f.x), Math.abs(f.z)) < 4900) { const side = r() < .5; for (let t = 0; t < 1; t += 9 / (side ? f.x1 - f.x0 : f.z1 - f.z0)) if (r() < .74) { const [x, z] = side ? P.unbend(f.x0 + (f.x1 - f.x0) * t, f.z0 + 2 + r() * 3) : P.unbend(f.x0 + 2 + r() * 3, f.z0 + (f.z1 - f.z0) * t); leaf(x, z, 5, 9); } }
    for (let x = -5000; x < 5000; x += 13) for (const e of [-1, 1]) if (r() < .34) leaf(x, riverZ(x) + e * (58 + r() * 26) * Math.sqrt(1 + riverSlope(x) ** 2), 7, 9);
    const W = P.leaves.filter(f => f.wood && Math.max(Math.abs(f.x), Math.abs(f.z)) < 5500).sort((a, b) => Math.max(Math.abs(a.x), Math.abs(a.z)) - Math.max(Math.abs(b.x), Math.abs(b.z))), area = W.reduce((s, f) => s + (f.x1 - f.x0) * (f.z1 - f.z0), 0), per = Math.max(62, area / (cap - count)); for (const f of W) { const n = Math.round((f.x1 - f.x0) * (f.z1 - f.z0) / per), pine = fbm(f.x / 900, f.z / 900 + 70, 2) > -.06; for (let i = 0; i < n; i++) { const [x, z] = P.unbend(f.x0 + 5 + r() * (f.x1 - f.x0 - 10), f.z0 + 5 + r() * (f.z1 - f.z0 - 10)); (r() < .86) === pine ? fir(x, z) : leaf(x, z, 11, 8); } }
    for (const [key, t] of tiles) { const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('normal', quad.attributes.normal); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(t.p), 4)); g.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(t.d), 4)); g.instanceCount = t.p.length / 4; const x = (Math.floor(key / 64) + .5) * 512 - HALF, z = (key % 64 + .5) * 512 - HALF; g.boundingSphere = new THREE.Sphere(new V3(x, 60, z), 420); const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.receiveShadow = false; m.matrixAutoUpdate = false; m.userData = { x, z }; this.plants.push(m); this.group.add(m); } this.trees = count;
  }

  makeWater() {
    const mat = riverMaterial(this, SKY), P = [], R = [], D = [], I = [], C = 8, hw = 74; let s = 0, n = 0; for (let x = -HALF; x <= HALF; x += 24, n++) { const k = riverSlope(x), l = Math.hypot(1, k), tx = 1 / l, tz = k / l; s += 24 * l; for (let j = 0; j <= C; j++) { const q = (j / C * 2 - 1) * hw; P.push(x - tz * q, 0, riverZ(x) + tx * q); R.push(s, q, 0, 40); D.push(tx, tz); if (n && j < C) { const a = (n - 1) * (C + 1) + j; I.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 4)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 2)); g.setIndex(I); g.computeBoundingSphere(); this.water = new THREE.Mesh(g, mat); this.water.renderOrder = 1; this.group.add(this.water);
  }

  makeAirfield() {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const x = c.getContext('2d'), r = rng(3); x.fillStyle = '#5a5b5c'; x.fillRect(0, 0, 2048, 64); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${r() < .6 ? '0,0,0' : '255,255,255'},${r() * .10})`; x.fillRect(r() * 2048, r() * 64, 3 + r() * 9, 1); } x.fillStyle = '#f2f1ec'; x.fillRect(0, 2, 2048, 1.5); x.fillRect(0, 60.5, 2048, 1.5); for (let i = 130; i < 1920; i += 54) x.fillRect(i, 31, 32, 2); for (const e of [22, 1994]) for (let j = 6; j < 58; j += 7) if (j < 28 || j > 33) x.fillRect(e, j, 32, 4); for (const e of [330, 1690]) { x.fillRect(e, 14, 28, 8); x.fillRect(e, 42, 28, 8); }
    for (const [a, t, q] of [[78, '09', -1], [1970, '27', 1]]) { x.save(); x.translate(a, 32); x.rotate(q * Math.PI / 2); x.font = '900 26px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 0, 0); x.restore(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
    const lay = (w, d, px, pz, mat, y = .12) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat); m.position.set(px, RUN.y + y, pz); m.receiveShadow = true; this.group.add(m); return m; }, off = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }, tar = this.patch(new THREE.MeshStandardMaterial({ color: 0x77787a, roughness: .95, ...off })); lay(RUN.l, RUN.w, RUN.x, RUN.z, this.patch(new THREE.MeshStandardMaterial({ map: t, roughness: .92, ...off })), .16);
    lay(1500, 18, RUN.x, RUN.z + 105, tar); for (const e of [-741, -240, 240, 741]) lay(18, 92, RUN.x + e, RUN.z + 62, tar, .10); lay(520, 110, RUN.x, RUN.z + 168, tar, .10);
    const steel = this.patch(new THREE.MeshStandardMaterial({ color: 0x8fa0a8, roughness: .5, metalness: .55, side: THREE.DoubleSide })), dark = this.patch(new THREE.MeshStandardMaterial({ color: 0x1b2024, roughness: .8 })), white = this.patch(new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: .8 })), glass = this.patch(new THREE.MeshStandardMaterial({ color: 0x1d3440, roughness: .08, metalness: .6 })), add = (g, m, px, y, pz) => { const o = new THREE.Mesh(g, m); o.position.set(px, RUN.y + y, pz); o.castShadow = o.receiveShadow = true; this.group.add(o); return o; };
    for (let i = 0; i < 5; i++) { const X = RUN.x - 200 + i * 78, Z = RUN.z + 262; add(new THREE.CylinderGeometry(25, 25, 46, 28, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(0), steel, X, 0, Z); add(new THREE.CircleGeometry(25, 28, 0, Math.PI), steel, X, 0, Z + 23); add(new THREE.PlaneGeometry(38, 15).rotateY(Math.PI), dark, X, 7.5, Z - 22.9); this.solid({ kind: 'hangar', x: X, z: Z, y: RUN.y, a: 0, w: 48, d: 46, h: 17 }); }
    const X = RUN.x + 250, Z = RUN.z + 236; add(new THREE.BoxGeometry(8, 26, 8), white, X, 13, Z); add(new THREE.CylinderGeometry(8.2, 6.6, 5, 8), glass, X, 28.5, Z); add(new THREE.CylinderGeometry(8.8, 8.8, .8, 8), white, X, 31.4, Z); add(new THREE.BoxGeometry(44, 8, 15), white, X + 32, 4, Z); this.solid({ kind: 'tower', x: X, z: Z, y: RUN.y, a: 0, w: 15, d: 15, h: 31 }); this.solid({ kind: 'hall', x: X + 32, z: Z, y: RUN.y, a: 0, w: 44, d: 15, h: 8 });
  }

  update(cam, time, detail) {
    this.uni.time.value = time; if (!this.still && this.group.parent) { this.still = true; this.group.updateMatrixWorld(true); this.group.updateMatrixWorld = () => {}; }
    const L = this.last ??= {}; if (L.d === detail && (cam.x - L.x) ** 2 + (cam.z - L.z) ** 2 < 400) return; L.d = detail; L.x = cam.x; L.z = cam.z; let made = 0;
    for (const c of this.chunks) { const q = c.userData, d = Math.max(0, Math.hypot(q.x - cam.x, q.z - cam.z) - 360) / detail, lod = d < 700 ? 1 : d < 1800 ? 2 : d < 3600 ? 4 : 8; if (lod === q.lod) continue; if (!q.geo[lod]) { if (++made > 10) { L.x = 1e9; continue; } q.geo[lod] = this.cut(q.ci, q.cj, lod); } q.lod = lod; c.geometry = q.geo[lod]; }
    for (const p of this.plants) { const d = Math.hypot(p.userData.x - cam.x, p.userData.z - cam.z); p.visible = d < 1500 + 3600 * Math.min(1, detail); p.castShadow = !this.lite && d < 620; }
  }
}
const TREE = { kind: 'tree' }, HOUSE = { kind: 'house' };

/** Zastępuje tor z przeszkodami: żadnych bramek, tylko domy i drzewa do omijania. */
export class Meadow {
  constructor(world) { this.w = world; this.group = new THREE.Group(); this.items = []; this.gates = []; }
  lineAt(s, o) { o.u = 0; o.y = 190; return o; }
  bend() { return 0; } safeS(s) { return T.wrap(s); } update() {}
  hit(p, r) { return p.y > 420 ? null : this.w.hit(p, r); }
}
