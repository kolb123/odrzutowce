// Świat w Three.js: skały ze zdjęciowych tekstur, niebo, woda, roślinność, światło kanionu.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SIZE, HALF, CELL, N, CW, MN, RIB, rng, noise, track, smooth, clamp, pause, nearest } from './terrain.js';
export * from './terrain.js';

const SUN_EL = 47.846 * Math.PI / 180, SUN_U = .59504, SKY_V0 = .484375; // z env.json (zdjęcie nieba)
export const SUN = new THREE.Vector3(-.649 * Math.cos(SUN_EL), Math.sin(SUN_EL), .761 * Math.cos(SUN_EL)).normalize();
const A = 'assets/', V = '?v=' + (document.querySelector('meta[name=assets]')?.content ?? ''); // wersja z serwera: pliki można bezpiecznie trzymać w pamięci podręcznej
export const asset = n => A + n + V;

export class World {
  constructor() { this.group = new THREE.Group(); const u = () => ({ value: null }); this.uni = { time: { value: 0 }, tMap: u(), tNoise: u(), tGrad: u(), tAlb: u(), tNor: u(), tSky: u() }; }

  height(x, z) {
    const a = clamp((x + HALF) / CELL, 0, N - 1.001), b = clamp((z + HALF) / CELL, 0, N - 1.001), i = a | 0, j = b | 0, f = a - i, g = b - j, H = this.H, k = j * N + i;
    const h = (H[k] * (1 - f) + H[k + 1] * f) * (1 - g) + (H[k + N] * (1 - f) + H[k + N + 1] * f) * g; return this.hole ? this.hole(x, z, h) : h; // hole: gracz jest w tajnym tunelu
  }
  normal(x, z, o) { const e = 3; return o.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize(); }

  async build(progress, low) {
    installChunks(); let got = 0, cnt = 0; const files = this.loadAssets(low, f => { got = f; show(); });
    const show = () => progress(got * .45 + cnt * .42, got < 1 ? 'Wczytuję skały i niebo' : 'Rzeźbię kanion');
    this.makeNoiseTexture(); await this.compute(f => { cnt = f; show(); }); await files;
    progress(.88, 'Ustawiam słońce'); await pause(); this.makeMapTexture();
    progress(.90, 'Składam kanion'); await pause(); this.rock = this.rockMaterial(false); this.rockFar = this.rockMaterial(true);
    this.makeRibbon(); await this.makeChunks(); this.makeSky(); this.makeWater(); this.makePlants(); this.makeBoulders();
  }

  async loadAssets(low, prog) {
    const names = ['sky', 'veg_c', 'veg_n', ...[0, 1, 2, 3, 4].flatMap(i => [`g${i}_c`, `g${i}_n`])]; let done = 0; const total = names.length + 1;
    const blob = async n => { const r = await fetch(asset(n)); if (!r.ok) throw new Error('Brak pliku ' + n); return r.blob(); }, tick = v => { prog(++done / total); return v; };
    const bmp = n => blob(n + '.webp').then(b => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(tick);
    const rocks = new GLTFLoader().loadAsync(asset('rocks.glb')).then(tick), im = Object.fromEntries(await Promise.all(names.map(async n => [n, await bmp(n)]))); this.rocksGltf = await rocks; this.vegInfo = await (await fetch(asset('veg.json'))).json();
    const S = low ? 1024 : 2048, cv = new OffscreenCanvas(S, S), cx = cv.getContext('2d', { willReadFrequently: true });
    for (const [k, uni] of [['c', 'tAlb'], ['n', 'tNor']]) { // tablica 5 tekstur: 0 klif, 1 skała, 2 ziemia, 3 trawa, 4 żwir
      const D = new Uint8Array(S * S * 4 * 5); for (let i = 0; i < 5; i++) { cx.drawImage(im[`g${i}_${k}`], 0, 0, S, S); D.set(cx.getImageData(0, 0, S, S).data, i * S * S * 4); await pause(); }
      const t = new THREE.DataArrayTexture(D, S, S, 5); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = low ? 4 : 12; t.needsUpdate = true; this.uni[uni].value = t;
    }
    const tex = (b, mip) => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = mip ? 4 : 1; t.needsUpdate = true; return t; };
    const sky = tex(im.sky, false); sky.wrapS = THREE.RepeatWrapping; this.uni.tSky.value = sky; this.vegC = tex(im.veg_c, true); this.vegN = tex(im.veg_n, true);
  }

  /** Teren liczony równolegle w wątkach. */
  async compute(prog) {
    const jobs = [], J = 64; for (let j = 0; j < N; j += J) jobs.push({ kind: 'rows', a: j, b: Math.min(N, j + J) }); for (let c = 0; c < RIB.chunks; c++) jobs.push({ kind: 'rib', a: c });
    this.H = new Float32Array(N * N); this.rib = []; Object.assign(this, nearest()); let next = 0, done = 0; const total = jobs.length;
    await Promise.all(Array.from({ length: clamp((navigator.hardwareConcurrency || 4) - 1, 2, 10) }, () => new Promise((ok, bad) => {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), go = () => { if (next >= total) { w.terminate(); return ok(); } w.postMessage({ id: next, ...jobs[next++] }); };
      w.onerror = e => bad(new Error('Wątek terenu: ' + e.message)); w.onmessage = ({ data: { id, out } }) => { const j = jobs[id]; if (j.kind === 'rows') this.H.set(out, j.a * N); else this.rib[j.a] = out; prog(++done / total); go(); }; go();
    })));
  }

  // Cztery kafelkujące się szumy w kanałach RGBA oraz ich gradienty (woda)
  makeNoiseTexture() {
    const S = 512, d = new Uint8Array(S * S * 4), f = (x, y, base, oct) => { let s = 0, a = .5, b = base; for (let i = 0; i < oct; i++) { s += a * noise(x * b + i * 31, y * b + i * 57, b); a *= .5; b *= 2; } return s; };
    for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k += 4) { const u = x / S, v = y / S; d[k] = clamp(128 + 190 * f(u, v, 4, 6), 0, 255); d[k + 1] = clamp(255 * (1 - Math.abs(f(u, v, 8, 5)) * 2.6), 0, 255); d[k + 2] = clamp(128 + 200 * f(u, v, 16, 4), 0, 255); d[k + 3] = clamp(128 + 200 * f(u, v, 32, 4), 0, 255); }
    const mk = D => { const t = new THREE.DataTexture(D, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
    const e = new Uint8Array(S * S * 4), at = (x, y, c) => d[(((y + S) % S) * S + (x + S) % S) * 4 + c];
    for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k += 4) for (const [c, o] of [[0, 0], [3, 2]]) { e[k + o] = clamp(128 + (at(x + 1, y, c) - at(x - 1, y, c)) * 4, 0, 255); e[k + o + 1] = clamp(128 + (at(x, y + 1, c) - at(x, y - 1, c)) * 4, 0, 255); }
    this.uni.tNoise.value = mk(d); this.uni.tGrad.value = mk(e);
  }

  // R = wysokość cienia, G = rozmyta wysokość (okluzja), B = teren, A = odległość od toru
  makeMapTexture() {
    const S = 1024, st = SIZE / S, H = this.H, G = new Float32Array(S * S), q = st / CELL; let max = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const h = H[(j * q + 1) * N + i * q + 1]; G[j * S + i] = h; if (h > max) max = h; }
    const hl = Math.hypot(SUN.x, SUN.z), tan = SUN.y / hl, hx = SUN.x / hl, hz = SUN.z / hl, sh = new Float32Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let best = -50;
      for (let t = 1.6, dt = 1; ; t += dt, dt = Math.min(3, dt * 1.06)) { const drop = t * st * tan; if (max - drop <= best) break; const a = Math.round(i + hx * t), b = Math.round(j + hz * t); if (a < 0 || b < 0 || a >= S || b >= S) break; const v = G[b * S + a] - drop; if (v > best) best = v; }
      sh[j * S + i] = best; }
    const blur = (src, r) => { const t = new Float32Array(S * S), o = new Float32Array(S * S), w = 2 * r + 1;
      for (let j = 0; j < S; j++) { let s = 0; for (let k = -r; k <= r; k++) s += src[j * S + clamp(k, 0, S - 1)]; for (let i = 0; i < S; i++) { t[j * S + i] = s / w; s += src[j * S + Math.min(S - 1, i + r + 1)] - src[j * S + Math.max(0, i - r)]; } }
      for (let i = 0; i < S; i++) { let s = 0; for (let k = -r; k <= r; k++) s += t[clamp(k, 0, S - 1) * S + i]; for (let j = 0; j < S; j++) { o[j * S + i] = s / w; s += t[Math.min(S - 1, j + r + 1) * S + i] - t[Math.max(0, j - r) * S + i]; } } return o; };
    const bl = blur(blur(G, 6), 5), shb = blur(sh, 1), px = new Uint16Array(S * S * 4), hf = THREE.DataUtils.toHalfFloat, D = this.dist;
    for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) { const a = (i + .5) / 2, b = (j + .5) / 2, x = a | 0, y = b | 0, f = a - x, g = b - y, m = y * MN + x, r = Math.sqrt; px[k * 4] = hf(shb[k]); px[k * 4 + 1] = hf(bl[k]); px[k * 4 + 2] = hf(G[k]); px[k * 4 + 3] = hf((r(D[m]) * (1 - f) + r(D[m + 1]) * f) * (1 - g) + (r(D[m + MN]) * (1 - f) + r(D[m + MN + 1]) * f) * g); }
    const t = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.uni.tMap.value = t;
  }

  /** Tunele nie są częścią mapy wysokości: dopisuje ich cień i mrok w środku. */
  roofs(list) {
    const S = 1024, t = this.uni.tMap.value, px = t.image.data, hf = THREE.DataUtils.toHalfFloat, hl = Math.hypot(SUN.x, SUN.z), tan = SUN.y / hl, o = {};
    const inside = (x, z, q) => { track.project(x, z, -1, o); let s = o.s; if (s < q.a - 1000) s += track.L; if (s > q.b + 1000) s -= track.L; return s > q.a && s < q.b && Math.abs(o.u) < q.W; };
    for (const q of list) { const c = track.at((q.a + q.b) / 2, {}), R = (q.b - q.a) / 2 + 190, i0 = Math.floor((c.x - R + HALF) / 8), i1 = Math.ceil((c.x + R + HALF) / 8), j0 = Math.floor((c.z - R + HALF) / 8), j1 = Math.ceil((c.z + R + HALF) / 8);
      for (let j = Math.max(0, j0); j < Math.min(S, j1); j++) for (let i = Math.max(0, i0); i < Math.min(S, i1); i++) { const x = (i + .5) * 8 - HALF, z = (j + .5) * 8 - HALF, k = (j * S + i) * 4; let sh = false; for (let h = 58; h <= q.top && !sh; h += 14) { const m = h / tan; sh = inside(x + SUN.x / hl * m, z + SUN.z / hl * m, q); }
        const v = Math.max(THREE.DataUtils.fromHalfFloat(px[k]), sh ? 60 : -50); px[k] = hf(v); if (inside(x, z, { ...q, a: q.a + 8, b: q.b - 8 })) px[k + 1] = hf(190); } }
    t.needsUpdate = true;
  }

  /** Dodaje do materiału cień kanionu, okluzję i ciepłe światło odbite od skał. */
  patch(mat, extra) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.uni);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMap; uniform sampler2D tNoise; uniform float time;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 wq = cameraPosition + vRel; vec4 mT = texture2D(tMap, (wq.xz + ${HALF}.) / ${SIZE}.);
          float lit = smoothstep(mT.r - 4., mT.r + 5., wq.y + 2.), occ = clamp((mT.g - wq.y) / 130., 0., 1.), ao = 1. - .66 * occ;
          reflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= lit;
          reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * ao + diffuseColor.rgb * vec3(.36, .225, .15) * occ * .85;
          reflectedLight.indirectSpecular *= mix(vec3(1.), vec3(.55, .40, .30), occ);
          /*MORE*/ }`);
      extra?.(sh);
    };
    mat.customProgramCacheKey = () => (extra ? extra.name + JSON.stringify(mat.defines ?? 0) : 'p');
    return mat;
  }

  rockMaterial(cut) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); if (cut) m.defines.CUT = 1;
    return this.patch(m, function rock(sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying float vCav; attribute float cav;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWN = normal; vCav = cav;');
      sh.fragmentShader = sh.fragmentShader.replace('uniform float time;', `uniform float time;
        varying vec3 vWN; varying float vCav; uniform highp sampler2DArray tAlb, tNor; vec3 gN, cA, nA; float gR = .95, gO = 1., gFar = 0.;
        vec3 lin(vec3 c){ return pow(c, vec3(2.2)); } vec3 desat(vec3 c, float k){ return mix(c, dot(c, vec3(.3, .6, .1)) * vec3(1.14, .98, .82), k); }
        void samp(float L, vec2 uv, vec2 dx, vec2 dy){ // dwie losowo przesunięte próbki: nie widać powtarzania
          float k = texture2D(tNoise, uv * .043).r * 9., f = fract(k), i = floor(k); vec2 oa = fract(sin(vec2(3.1, 7.7) * i) * 17.3), ob = fract(sin(vec2(3.1, 7.7) * (i + 1.)) * 17.3);
          vec3 a = textureGrad(tAlb, vec3(uv + oa, L), dx, dy).rgb, b = textureGrad(tAlb, vec3(uv + ob, L), dx, dy).rgb; float w = smoothstep(.2, .8, f + dot(b - a, vec3(.5)));
          cA = lin(mix(a, b, w)); nA = mix(textureGrad(tNor, vec3(uv + oa, L), dx, dy).xyz, textureGrad(tNor, vec3(uv + ob, L), dx, dy).xyz, w); }
        void face(vec2 p, vec2 dx, vec2 dy, float fd, out vec3 c, out vec3 n){ // ściana: klif w dwóch skalach i drobna skała z bliska
          samp(0., p / 31., dx / 31., dy / 31.); c = cA; n = vec3((nA.xy - .5) * 2.7, nA.z);
          vec3 big = lin(textureGrad(tAlb, vec3(p / 143. + .31, 0.), dx / 143., dy / 143.).rgb); c *= mix(vec3(1.), big / vec3(.213, .089, .030), .42); vec2 nb = textureGrad(tNor, vec3(p / 143. + .31, 0.), dx / 143., dy / 143.).xy - .5; n.xy += nb * 1.5;
          float jf = exp(-gFar / 130.); if (jf > .10) { jf -= .10; // spękane bloki: komórki o nieregularnych krawędziach, każda z własnym odcieniem i nachyleniem
            float zone = smoothstep(.36, .56, texture2D(tNoise, p * .0061 + .37).r) * jf; if (zone > .03) { vec2 q = p / vec2(5.2, 3.1) + (texture2D(tNoise, p * .019).rb - .5) * 2.1 + (texture2D(tNoise, p * .11).ga - .5) * .28, ip = floor(q), fp = q - ip, di = vec2(0.), id = vec2(0.); float f1 = 9., f2 = 9.;
              for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), h = fract(sin(vec2(dot(ip + g, vec2(127.1, 311.7)), dot(ip + g, vec2(269.5, 183.3)))) * 43758.5453), r = g + .12 + h * .76 - fp; float d = max(abs(r.x), abs(r.y)) * .55 + length(r) * .45; if (d < f1) { f2 = f1; f1 = d; di = r; id = h; } else if (d < f2) f2 = d; }
              float e = f2 - f1, wd = fwidth(q.x + q.y) * .6, cr = (1. - smoothstep(.015, .075 + wd, e)) * zone; c *= mix(1., .24, cr) * (1. + (id.x - .5) * .42 * zone); n.xy += ((id - .5) * .85 - di * smoothstep(.30, .02, e) * 1.5) * zone; n.z *= mix(1., .45, cr); } }
          if (fd > .02) { vec3 d = lin(textureGrad(tAlb, vec3(p / 5.7, 1.), dx / 5.7, dy / 5.7).rgb), m = textureGrad(tNor, vec3(p / 5.7, 1.), dx / 5.7, dy / 5.7).xyz; c *= mix(vec3(1.), d / vec3(.121, .058, .028), .6 * fd); n.xy += (m.xy - .5) * 2.3 * fd; n.z *= mix(1., m.z, fd); } }`)
        .replace('#include <color_fragment>', `
        { vec3 wp = cameraPosition + vRel, wn = normalize(vWN), dX = dFdx(vRel), dY = dFdy(vRel); float far = length(vRel); gFar = far;
          #ifdef CUT
            if (texture2D(tMap, (wp.xz + ${HALF}.) / ${SIZE}.).a < 189.) discard;
          #endif
          float n0 = texture2D(tNoise, wp.xz * .0021).r, n1 = texture2D(tNoise, wp.xz * .0117 + wp.y * .003).r, n2 = texture2D(tNoise, wp.xz * .071).r, fd = exp(-far / 260.);
          float lev = smoothstep(.66, .82, wn.y + (n1 - .5) * .22 + (n2 - .5) * .12); vec3 col = vec3(0.), dn = vec3(0.); float ao = 0.;
          if (lev < .99) {
            vec2 b = pow(abs(wn.xz) + 1e-3, vec2(5.)); b /= b.x + b.y; vec3 c, n;
            if (b.x > .03) { face(wp.zy, dX.zy, dY.zy, fd, c, n); col += c * b.x; dn += vec3(0., n.y, n.x) * b.x; ao += n.z * b.x; }
            if (b.y > .03) { face(wp.xy, dX.xy, dY.xy, fd, c, n); col += c * b.y; dn += vec3(n.xy, 0.) * b.y; ao += n.z * b.y; }
            float sy = wp.y + (n0 - .5) * 26., b1 = texture2D(tNoise, vec2(.37, sy * .0049)).r, b2 = texture2D(tNoise, vec2(.11, sy * .021)).r; // barwy warstw
            vec3 t = mix(vec3(1.55, 1.48, 1.5), vec3(1.95, 2.0, 2.15), smoothstep(.38, .62, b1)); t = mix(t, vec3(2.25, 2.75, 3.6), smoothstep(.55, .68, b2) * .7); t = mix(t, vec3(1.25, .98, .92), smoothstep(.55, .70, 1. - b2) * .6);
            float st = texture2D(tNoise, vec2((wp.x + wp.z) * .014, wp.y * .0013)).r * .7 + texture2D(tNoise, vec2((wp.x - wp.z) * .06, wp.y * .004)).r * .3; // zacieki lakieru pustynnego
            col = desat(col, .22) * t * mix(1., .42, smoothstep(.52, .66, st) * smoothstep(20., 60., wp.y));
            float dust = smoothstep(.20, .52, wn.y + (n2 - .5) * .35 + (n1 - .5) * .2); col = mix(col, vec3(.44, .27, .165) * (.78 + .5 * n2), dust * .34); // piasek nawiany na półki
          }
          if (lev > .01) {
            vec3 g = vec3(0.), gn = vec3(0.); vec2 p = wp.xz;
            float peb = smoothstep(3.6, 1.7, wp.y + (n2 - .5) * 3.4), low = 1. - smoothstep(16., 42., wp.y), gr = smoothstep(.44, .60, n1 * .62 + n0 * .2 + n2 * .18) * mix(.62, .95, low) * (1. - peb), di = 1. - peb - gr * (1. - peb);
            if (di > .01) { samp(2., p / 8.3, dX.xz / 8.3, dY.xz / 8.3); vec3 c = desat(cA, .15) * mix(vec3(1.02, .82, .74), vec3(1.12, 1.02, 1.05), n0); g += c * di; gn += nA * di; }
            if (gr > .01) { samp(3., p / 15.7, dX.xz / 15.7, dY.xz / 15.7); vec3 c = desat(cA, .42) * mix(vec3(1.05, .98, 1.0), vec3(1.5, 1.22, 1.15), n2); g += c * gr; gn += nA * gr; }
            if (peb > .01) { samp(4., p / 6.1, dX.xz / 6.1, dY.xz / 6.1); g += cA * vec3(1.15, 1.02, .95) * peb; gn += nA * peb; }
            gn /= di + gr + peb; g /= di + gr + peb; g *= .72 + .56 * n1; vec2 q = (gn.xy - .5) * 2.4;
            col = mix(col, g, lev); dn = mix(dn, vec3(q.x, 0., q.y), lev); ao = mix(ao, gn.z, lev);
          }
          float wet = smoothstep(1.5, .15, wp.y + (n2 - .5) * .8); col *= mix(1., .42, wet); gR = mix(.96, .38, wet);
          gO = clamp(ao, 0., 1.) * clamp(1. + vCav * 1.5, .24, 1.); col *= 1. + max(vCav, 0.) * .46;
          if (wp.y < 0.) { float ca = min(texture2D(tNoise, wp.xz * .083 + time * vec2(.031, .017)).g, texture2D(tNoise, wp.xz * .107 - time * vec2(.022, .029)).g); col *= 1.6 + 5. * pow(ca, 7.) * smoothstep(0., -1.5, wp.y) * exp(wp.y * .06); }
          diffuseColor.rgb = col; gN = normalize(wn + (dn - wn * dot(dn, wn))); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
        .replace('/*MORE*/', 'reflectedLight.indirectDiffuse *= gO; reflectedLight.indirectSpecular *= gO * gO; reflectedLight.directDiffuse *= mix(1., gO, .4);');
    });
  }

  makeRibbon() { // ściany kanionu: trzy poziomy szczegółu na wspólnych wierzchołkach
    const { rows, W } = RIB, V = (rows + 1) * W, ix = [1, 2, 4].map(st => {
      const a = [], q = (A, B, C, D) => a.push(A, B, C, B, D, C); for (let r = 0; r < rows; r += st) for (let m = 0; m < W - 1; m += st) { const k = r * W + m; q(k, k + st, k + st * W, k + st * W + st); }
      for (let m = 0; m < W - 1; m += st) { q(V + m, V + m + st, m, m + st); const e = rows * W + m; q(e, e + st, V + W + m, V + W + m + st); } return new THREE.BufferAttribute(new Uint16Array(a), 1); });
    this.ribs = this.rib.map((d, c) => { const at = { position: new THREE.BufferAttribute(d.pos, 3), normal: new THREE.BufferAttribute(d.nr, 4, true), cav: new THREE.BufferAttribute(d.cav, 1, true) }, geo = ix.map(i => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(i); return g; }); geo[0].computeBoundingSphere(); geo[1].boundingSphere = geo[2].boundingSphere = geo[0].boundingSphere;
      const m = new THREE.Mesh(geo[2], this.rock); m.receiveShadow = m.castShadow = true; m.matrixAutoUpdate = false; const b = geo[0].boundingSphere; m.userData = { x: b.center.x, z: b.center.z, geo }; this.group.add(m); return m; }); this.rib = null;
  }

  async makeChunks() {
    const C = 128, G = SIZE / CELL / C, H = this.H, idx = {};
    const index = n => idx[n] ??= (() => { const a = [], v = n + 1; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * v + i; a.push(k, k + v, k + 1, k + 1, k + v, k + v + 1); }
      const edge = []; for (let i = 0; i <= n; i++) edge.push(i); for (let i = 1; i <= n; i++) edge.push(i * v + n); for (let i = n - 1; i >= 0; i--) edge.push(n * v + i); for (let i = n - 1; i >= 0; i--) edge.push(i * v);
      for (let e = 0; e < edge.length - 1; e++) { const A = edge[e], B = edge[e + 1], S = v * v + e; a.push(A, B, S, B, S + 1, S); } return { attr: new THREE.BufferAttribute(new Uint16Array(a), 1), edge }; })();
    this.chunks = [];
    const make = (ci, cj, step) => {
      const n = C / step, v = n + 1, ix = index(n), E = ix.edge.length, P = new Float32Array((v * v + E) * 3), Q = new Int8Array((v * v + E) * 4), g = Math.max(1, step >> 1), h = (i, j) => H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
      for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) { const a = ci * C + i * step, b = cj * C + j * step, near = this.dist[Math.min(MN - 1, Math.round(b / 4)) * MN + Math.min(MN - 1, Math.round(a / 4))] < 205 * 205; P[k * 3] = a * CELL - HALF; P[k * 3 + 1] = h(a, b) - (near ? 1.2 + step * .4 : 0); P[k * 3 + 2] = b * CELL - HALF;
        const nx = h(a - g, b) - h(a + g, b), nz = h(a, b - g) - h(a, b + g), ny = 2 * g * CELL, l = 127 / Math.hypot(nx, ny, nz); Q[k * 4] = nx * l; Q[k * 4 + 1] = ny * l; Q[k * 4 + 2] = nz * l; }
      ix.edge.forEach((s, e) => { const k = v * v + e; P[k * 3] = P[s * 3]; P[k * 3 + 1] = P[s * 3 + 1] - 6 - step * 5; P[k * 3 + 2] = P[s * 3 + 2]; Q.copyWithin(k * 4, s * 4, s * 4 + 4); });
      const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); ge.setIndex(ix.attr); ge.computeBoundingSphere(); return ge;
    };
    for (let cj = 0; cj < G; cj++) { for (let ci = 0; ci < G; ci++) {
      const x = (ci + .5) * C * CELL - HALF, z = (cj + .5) * C * CELL - HALF; let near = 1e12; for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) near = Math.min(near, this.dist[(cj * 32 + b * 8) * MN + ci * 32 + a * 8]);
      const fine = near < 330 * 330, lods = fine ? [1, 2, 4, 8] : [4, 4, 4, 8], gs = {}, mesh = new THREE.Mesh(undefined, this.rockFar); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      const geo = lods.map(s => gs[s] ??= make(ci, cj, s)); mesh.geometry = geo[3]; mesh.userData = { x, z, geo }; this.chunks.push(mesh); this.group.add(mesh);
    } if (cj % 4 === 3) await pause(); }
    const R = 26000, far = new THREE.Shape([[-R, -R], [R, -R], [R, R], [-R, R]].map(p => new THREE.Vector2(...p))), e = HALF - 30; far.holes.push(new THREE.Path([[-e, -e], [-e, e], [e, e], [e, -e]].map(p => new THREE.Vector2(...p))));
    const fg = new THREE.ShapeGeometry(far); fg.rotateX(-Math.PI / 2); fg.translate(0, 120, 0); this.group.add(new THREE.Mesh(fg, this.rock));
  }

  makeSky() {
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...this.uni, env: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform sampler2D tSky; uniform float env; ${SKY}
      void main(){ vec3 d = normalize(vD), c = sky(d); float s = max(dot(d, SUN), 0.);
        c += vec3(1., .93, .82) * (smoothstep(.99985, .99996, s) * 60. + pow(s, 900.) * 5.) * (1. - env);
        if (env > .5) c = mix(c, vec3(.27, .165, .10), smoothstep(.02, -.10, d.y));
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.; gl_FragColor = vec4(max(c, 0.), 1.); }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 64, 40), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.group.add(this.sky);
  }
  environment(renderer) {
    const p = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), this.skyMat.clone()); m.material.uniforms = { ...this.uni, env: { value: 1 } }; s.add(m); const t = p.fromScene(s, 0, .1, 1000).texture; p.dispose(); return t;
  }

  makeWater() {
    const m = new THREE.ShaderMaterial({ transparent: true, fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: '\n#include <fog_pars_vertex>\nvoid main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `uniform sampler2D tMap, tNoise, tGrad, tSky; uniform highp sampler2DArray tAlb; uniform float time;\n#include <fog_pars_fragment>\n${SKY}
      vec4 M(vec2 p){ return texture2D(tMap, (p + ${HALF}.) / ${SIZE}.); } vec2 G(vec2 p){ return texture2D(tGrad, p).rg - .502; } vec2 F2(vec2 p){ return texture2D(tGrad, p).ba - .502; }
      void main(){ vec3 wp = cameraPosition + vRel; vec3 v = normalize(vRel); float dist = length(vRel); vec4 m = M(wp.xz); float depth = -m.b; if (depth < -3.5) discard; vec2 p = wp.xz; bool under = cameraPosition.y < 0.;
        vec2 q = G(p * .017 + time * vec2(.011, .006)) * .55 + G(p.yx * .049 - time * vec2(.019, .012)) * .8 + F2(p * .031 + time * vec2(-.014, .021)) * .5 * exp(-dist / 220.) + F2(p.yx * .083 + time * .03) * .5 * exp(-dist / 90.);
        q *= .62 * mix(1., .28, smoothstep(40., 900., dist)); vec3 n = normalize(vec3(-q.x, 1., -q.y)), r = reflect(v, n), rs = reflect(v, normalize(vec3(-q.x * .30, 1., -q.y * .30))); rs.y = max(abs(rs.y), .004); r.y = abs(r.y) + .004; r = normalize(r);
        if (under) { vec3 nd = normalize(vec3(-q.x * 1.6, 1., -q.y * 1.6)), tr = refract(v, -nd, 1.33); float ls = smoothstep(m.r - 5., m.r + 6., 2.); vec3 deep = vec3(.030, .066, .052) * (1. + .8 * ls), c = deep; if (dot(tr, tr) > .01) { tr.y = max(tr.y, .02); c = mix(deep, sky(normalize(tr)) * vec3(.70, .95, .86) * mix(.55, 1.05, ls) + vec3(1., .9, .7) * pow(clamp(dot(normalize(tr), SUN), 0., 1.), 90.) * 7. * ls, smoothstep(.48, .72, v.y)); }
          c += vec3(.35, .5, .45) * pow(texture2D(tNoise, p * .09 + time * .02).g, 9.) * .5; gl_FragColor = vec4(aerial(c), 1.); return; }
        vec3 ref = sky(r); float t = 9., best = -1.; vec3 hb = wp; float kb = 0.; // odbicie ścian: najwyższy horyzont na drodze promienia, płynne przejście w niebo
        for (int i = 0; i < 18; i++) { vec3 h = wp + rs * t; vec4 k = M(h.xz); float o = (k.b - h.y) / t; if (o > best) { best = o; hb = h; kb = k.r; } t *= 1.25; }
        if (best > -.09) { float l = smoothstep(kb - 8., kb + 8., hb.y + 3.); vec3 c = pow(textureLod(tAlb, vec3((hb.x + hb.z) / 61., hb.y / 43., 0.), 5.).rgb, vec3(2.2)); c = mix(c, vec3(dot(c, vec3(.33))) * vec3(1.14, .98, .82), .3) * 1.9; ref = mix(ref, c * mix(vec3(.30, .30, .34), vec3(1.45, 1.36, 1.25), l), smoothstep(-.09, .05, best)); }
        float lit = smoothstep(m.r - 5., m.r + 6., wp.y + 1.), F = .02 + .98 * pow(1. - clamp(dot(-v, n), 0., 1.), 5.);
        vec3 body = mix(vec3(.185, .135, .075), vec3(.052, .072, .045), smoothstep(-.5, 5., depth)) * mix(.30, 1.35, lit);
        vec3 col = mix(body, ref, F) + vec3(1., .9, .74) * pow(clamp(dot(r, SUN), 0., 1.), 900.) * 9. * lit;
        float foam = smoothstep(.9, -.5, depth + (texture2D(tNoise, p * .06 + time * .01).r - .5) * 2.4) * smoothstep(.5, .72, texture2D(tNoise, p * .19 - time * .015).a); col += foam * .30 * mix(.3, 1., lit);
        gl_FragColor = vec4(max(col, 0.), smoothstep(-1.2, .9, depth) * mix(.97, .80, (1. - F) * exp(-dist / 70.)));
        #include <fog_fragment>\n}` });
    Object.assign(m.uniforms, this.uni); const w = this.water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), m); w.renderOrder = 1; this.group.add(w);
  }

  // Rośliny: skany 3D sfotografowane z 8 stron, wybór i mieszanie widoków w shaderze
  makePlants() {
    const info = this.vegInfo, vert = `attribute vec4 iPos; attribute vec4 iDat; varying vec2 vA, vB; varying float vMix, vTint; varying vec3 vR, vU, vF;`;
    const place = `vec3 toC = cameraPosition - iPos.xyz; float el = clamp(toC.y / max(length(toC), 1.), 0., .9); vec3 Fh = normalize(vec3(toC.x, 0., toC.z)); vR = vec3(Fh.z, 0., -Fh.x); vU = normalize(vec3(0., 1., 0.) - Fh * el * .75); vF = normalize(Fh + vec3(0., el, 0.));
      float an = (atan(toC.x, toC.z) + iDat.y) / 6.2831853 * 8., fr = fract(an), f0 = floor(an); vMix = fr; vTint = iDat.w; vec2 q = vec2(position.x + .5, position.y); vA = vec2((mod(f0, 8.) + q.x) / 8., (iDat.x + q.y) / 8.); vB = vec2((mod(f0 + 1., 8.) + q.x) / 8., vA.y);
      vec3 transformed = iPos.xyz + vR * position.x * iPos.w + vU * (position.y - iDat.z) * iPos.w;`;
    const frag = `uniform sampler2D vC, vN2; varying vec2 vA, vB; varying float vMix, vTint; varying vec3 vR, vU, vF;`;
    const pick = `float mk = smoothstep(.25, .75, vMix); vec3 nT = mix(texture2D(vN2, vA).rgb, texture2D(vN2, vB).rgb, mk); float al = nT.b;`, un = { vC: { value: this.vegC }, vN2: { value: this.vegN } };
    const mat = this.patch(new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide, alphaToCoverage: true, transparent: false }), function plant(sh) {
      Object.assign(sh.uniforms, un); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vert).replace('#include <begin_vertex>', place);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + frag).replace('#include <map_fragment>', `${pick} al = (al - .42) / max(fwidth(al), .0001) + .5; if (al < .05) discard; diffuseColor.rgb = pow(mix(texture2D(vC, vA).rgb, texture2D(vC, vB).rgb, mk), vec3(2.2)) * vTint; diffuseColor.a = clamp(al, 0., 1.);`)
        .replace('#include <normal_fragment_maps>', 'vec2 nq = nT.rg * 2. - 1.; vec3 Nw = vR * nq.x + vU * nq.y + vF * sqrt(max(0., 1. - dot(nq, nq))); Nw = normalize(Nw + vec3(0., .35, 0.)); normal = normalize((viewMatrix * vec4(Nw, 0.)).xyz);')
        .replace('/*MORE*/', 'reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .95, .7) * .34 * lit;'); });
    const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); dep.onBeforeCompile = sh => { Object.assign(sh.uniforms, un); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vert).replace('#include <begin_vertex>', place); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + frag).replace('#include <map_fragment>', `${pick} if (al < .42) discard;`); };
    const r = rng(11), T = track, o = {}, nv = new THREE.Vector3(), SEG = 96, quad = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0); this.plants = [];
    const flush = (L, x, z, far, cast) => { const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('normal', quad.attributes.normal); g.setAttribute('uv', quad.attributes.uv); const P = new Float32Array(L.length * 4), D = new Float32Array(L.length * 4), c = new THREE.Vector3(); L.forEach((q, i) => { P.set(q.p, i * 4); D.set(q.d, i * 4); c.x += q.p[0]; c.y += q.p[1]; c.z += q.p[2]; }); c.divideScalar(L.length || 1); let R = 0; for (const q of L) R = Math.max(R, Math.hypot(q.p[0] - c.x, q.p[1] - c.y, q.p[2] - c.z) + q.p[3]);
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iDat', new THREE.InstancedBufferAttribute(D, 4)); g.instanceCount = L.length; g.boundingSphere = new THREE.Sphere(c, R); const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.castShadow = cast; m.receiveShadow = false; m.userData = { x, z, d: far }; this.plants.push(m); this.group.add(m); };
    for (let g = 0; g < SEG; g++) {
      const near = [], big = [];
      const put = (cnt, rows, sc, ok) => { for (let n = 0, tr = 0; n < cnt && tr < cnt * 4; tr++) { const s = (g + r()) / SEG * T.L, w = T.width(s); T.at(s, o); const u = (r() * 2 - 1) * (w + 70), x = o.x + o.rx * u, z = o.z + o.rz * u, h = this.height(x, z); this.normal(x, z, nv); const cl = noise(x / 46, z / 46) + noise(x / 13, z / 13) * .5; if (nv.y < .74 || !ok(h, cl, Math.abs(u) / w)) continue; const row = rows[(r() * rows.length) | 0], I = info[row], k = sc[0] + (sc[1] - sc[0]) * r() ** 1.6; (row < 5 ? big : near).push({ p: [x, h - (row === 0 ? .40 : .12) * k, z, I.size * k], d: [row, r() * 6.283, I.base, (.8 + r() * .45) * (row === 5 || row === 6 ? 1.9 : 1)] }); n++; } };
      put(54, [0], [1.5, 3.3], (h, c) => h > 1.4 && h < 15 && c > -.05); put(26, [1, 2], [.8, 1.9], (h, c) => h > 4 && h < 70 && c > -.15);
      put(230, [3, 4], [.7, 1.7], (h, c) => h > 1.4 && c > -.32); put(260, [5, 6], [1.4, 3], (h, c) => h > 1.2 && c > -.6); put(420, [7], [1.3, 2.6], (h, c) => h > .9 && h < 40 && c > -.45);
      T.at((g + .5) / SEG * T.L, o); if (big.length) flush(big, o.x, o.z, 2600, true); if (near.length) flush(near, o.x, o.z, 520, false);
    }
  }

  makeBoulders() {
    const src = [], low = {}; this.rocksGltf.scene.updateMatrixWorld(true); this.rocksGltf.scene.traverse(m => { if (m.isMesh) { m.geometry.applyMatrix4(m.matrixWorld); this.patch(m.material, function boulder(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 wb = cameraPosition + vRel; float a = texture2D(tNoise, wb.xz * .031 + wb.y * .017).r, b = texture2D(tNoise, wb.zx * .17 + wb.y * .09).g; diffuseColor.rgb *= mix(vec3(.62, .58, .60), vec3(1.42, 1.30, 1.18), smoothstep(.30, .70, a)) * (.80 + .45 * b); }`); }); m.material.roughness = .95; m.material.color.setRGB(1.25, .92, .78); if (m.name.startsWith('low_')) low[m.name.slice(4)] = m; else src.push(m); } });
    const r = rng(23), T = track, o = {}, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), SEG = 96; this.boulders = [];
    for (let g = 0; g < SEG; g++) for (let t = 0; t < 2; t++) {
      const S = src[(g + t) % src.length], cnt = 52, im = new THREE.InstancedMesh(S.geometry, S.material, cnt); let n = 0;
      for (let tr = 0; tr < cnt * 4 && n < cnt; tr++) { const s = (g + r()) / SEG * T.L, w = T.width(s); T.at(s, o); const side = r() < .5 ? -1 : 1, u = side * (r() < .62 ? w * (.72 + r() * .5) : r() * w * .8), x = o.x + o.rx * u, z = o.z + o.rz * u, h = this.height(x, z); if (h < -1.2 || h > 60 || noise(x / 38, z / 38) < -.25) continue;
        const k = .7 + r() ** 3 * (Math.abs(u) > w * .7 ? 15 : 5); e.set((r() - .5) * .9, r() * 6.3, (r() - .5) * .9); m4.compose(p.set(x, h - k * .06, z), q.setFromEuler(e), s3.set(k, k * (.8 + r() * .5), k)); im.setMatrixAt(n++, m4); }
      im.count = n; im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; T.at((g + .5) / SEG * T.L, o); im.userData = { x: o.x, z: o.z, d: 330 }; this.boulders.push(im); this.group.add(im);
      const L = low[S.name], fm = new THREE.InstancedMesh(L.geometry, L.material, 1); fm.instanceMatrix = im.instanceMatrix; fm.count = n; fm.boundingSphere = im.boundingSphere; fm.receiveShadow = true; fm.userData = { x: o.x, z: o.z, d: 1500, from: 330 }; this.boulders.push(fm); this.group.add(fm);
    }
  }

  update(cam, time, detail) {
    this.uni.time.value = time; const D = m => Math.hypot(m.userData.x - cam.x, m.userData.z - cam.z);
    for (const c of this.chunks) { const d = Math.max(0, D(c) - 300) / detail; c.geometry = c.userData.geo[d < 420 ? 0 : d < 1250 ? 1 : d < 3000 ? 2 : 3]; }
    for (const c of this.ribs) { const d = D(c) / detail; c.geometry = c.userData.geo[d < 520 ? 0 : d < 1300 ? 1 : 2]; c.castShadow = D(c) < 420 + 330 * Math.min(1, detail); }
    for (const p of this.plants) p.visible = D(p) < p.userData.d * detail; for (const p of this.boulders) { const d = D(p) / detail; p.visible = d < p.userData.d && d >= (p.userData.from ?? 0); }
  }
}

export function mergeSimple(list) {
  const P = [], Nn = [], I = [], C = []; let b = 0, col = list.every(g => g.attributes.color);
  for (const g of list) { const p = g.attributes.position; for (const v of p.array) P.push(v); for (const v of g.attributes.normal.array) Nn.push(v); if (col) for (const v of g.attributes.color.array) C.push(v); if (g.index) for (const i of g.index.array) I.push(i + b); else for (let i = 0; i < p.count; i++) I.push(i + b); b += p.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}

// ---- wspólny GLSL: niebo ze zdjęcia i perspektywa powietrzna ----------------
const f3 = v => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`, SKY_GAIN = 1.75;
export const FOG = [.4316 * SKY_GAIN * .98, .4638 * SKY_GAIN * .98, .5613 * SKY_GAIN * .98];
const SKY = `
#ifndef SKYDEF
#define SKYDEF
const vec3 SUN = ${f3(SUN)};
vec3 sky(vec3 d){ float v = .5 + asin(clamp(d.y, -1., 1.)) / 3.14159265, u = ${SUN_U} + (atan(d.z, d.x) - ${Math.atan2(SUN.z, SUN.x).toFixed(5)}) / 6.2831853;
  vec3 c = textureLod(tSky, vec2(u, max((v - ${SKY_V0}) / ${(1 - SKY_V0).toFixed(6)}, .004)), 0.).rgb; return pow(c, vec3(2.2222)) * ${(2 * SKY_GAIN).toFixed(3)}; }
#endif
`;
function installChunks() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vRel;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvFogDepth = -mvPosition.z; vRel = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; uniform float fogDensity; varying float vFogDepth; varying vec3 vRel;
  vec3 aerial(vec3 col){ float d = length(vRel), cy = cameraPosition.y, py = cy + vRel.y, dw = 0.;
    if (py < 0. || cy < 0.) { dw = cy >= 0. ? d * -py / max(cy - py, .001) : py >= 0. ? d * -cy / max(py - cy, .001) : d; float dp = max(0., -min(cy, 0.)); vec3 wc = vec3(.034, .076, .060) * (cy < 0. ? 1.7 * exp(-dp * .06) : 1.); col = col * exp(-dw * vec3(.120, .052, .066)) + wc * (1. - exp(-dw * .075)); }
    vec3 v = vRel / max(d, .001); float k = clamp(vRel.y / 260., -8., 8.);
    float avg = exp(-max(cameraPosition.y, 0.) / 260.) * (abs(k) > .002 ? (1. - exp(-k)) / k : 1.), od = d * fogDensity * (.35 + avg), s = max(dot(v, ${f3(SUN)}), 0.);
    if (cy < 0.) od = 0.; vec3 ext = exp(-od * vec3(.72, .95, 1.35)); return col * ext + (fogColor + vec3(1., .82, .6) * pow(s, 6.) * .35) * (1. - exp(-od)); } // niebieski rozprasza się najmocniej
  #endif`;
  C.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = aerial(gl_FragColor.rgb);\n#endif';
}
