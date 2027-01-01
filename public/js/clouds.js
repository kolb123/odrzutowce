// Chmury przestrzenne: warstwa kłębiastych chmur liczona promieniami w zmniejszonym obrazie i wygładzana między klatkami.
// Kolejność w klatce: promienie (mały obraz) -> złożenie z poprzednimi klatkami -> nałożenie w scenie przed cząsteczkami, z testem głębi.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const V2 = THREE.Vector2, V3 = THREE.Vector3, M4 = THREE.Matrix4, f = x => x.toFixed(5), TILE = 15000;
/** Cień chmur na ziemi: te uniformy trafiają do wszystkich materiałów terenu (world.js). */
export const SHADE = { tWea: { value: null }, cOff: { value: new V2() }, cSh: { value: 0 }, cB: { value: 950 } };
export const shadeGLSL = `uniform sampler2D tWea; uniform vec2 cOff; uniform float cSh, cB; float cloudShade(vec3 p, vec2 s){ return cSh > 0. ? 1. - cSh * smoothstep(.40, .64, texture2D(tWea, (p.xz + s * max(0., cB - p.y) + cOff) / ${TILE}.).r) : 1.; }`; // s: pochylenie promieni słońca

const NOISE = `precision highp float; precision highp int; varying vec2 vS; uniform float slice;
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 h3(ivec3 p, int per, uint s){ p = ((p % per) + per) % per; return vec3(pcg(uvec3(p) + s * uvec3(17u, 59u, 83u))) / 4294967295.; }
float worley(vec3 p, int per, uint s){ ivec3 i = ivec3(floor(p)); vec3 q = fract(p); float d = 1.; for (int z = -1; z < 2; z++) for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { ivec3 o = ivec3(x, y, z); vec3 r = vec3(o) + h3(i + o, per, s) - q; d = min(d, dot(r, r)); } return 1. - sqrt(d); }
float gr(ivec3 i, vec3 q, int per, uint s){ return dot(normalize(h3(i, per, s) * 2. - 1. + 1e-4), q); }
float perlin(vec3 p, int per, uint s){ ivec3 i = ivec3(floor(p)); vec3 q = fract(p), u = q * q * q * (q * (q * 6. - 15.) + 10.); const ivec2 e = ivec2(0, 1);
  return mix(mix(mix(gr(i, q, per, s), gr(i + e.yxx, q - vec3(e.yxx), per, s), u.x), mix(gr(i + e.xyx, q - vec3(e.xyx), per, s), gr(i + e.yyx, q - vec3(e.yyx), per, s), u.x), u.y), mix(mix(gr(i + e.xxy, q - vec3(e.xxy), per, s), gr(i + e.yxy, q - vec3(e.yxy), per, s), u.x), mix(gr(i + e.xyy, q - vec3(e.xyy), per, s), gr(i + e.yyy, q - vec3(e.yyy), per, s), u.x), u.y), u.z); }
float remap(float x, float a, float b, float c, float d){ return c + (x - a) / (b - a) * (d - c); }
`;
/** Kształt: r = duże kłęby, g = średnie, b = drobne strzępy. */
const SHAPE = NOISE + `void main(){ vec3 p = vec3(vS, slice); float pf = 0., a = .5; for (int i = 0; i < 4; i++) { int k = 4 << i; pf += perlin(p * float(k), k, uint(i)) * a; a *= .5; } pf = clamp(pf * .9 + .5, 0., 1.);
  float w1 = worley(p * 4., 4, 11u) * .625 + worley(p * 8., 8, 12u) * .25 + worley(p * 16., 16, 13u) * .125, w2 = worley(p * 6., 6, 21u) * .625 + worley(p * 12., 12, 22u) * .25 + worley(p * 24., 24, 23u) * .125, w3 = worley(p * 12., 12, 31u) * .6 + worley(p * 24., 24, 32u) * .4;
  gl_FragColor = vec4(clamp(remap(pf, 0., 1., w1 * .75, 1.), 0., 1.), w2, w3, 1.); }`;
/** Pogoda z góry: r = gdzie są chmury, g = jak wysoko sięgają. */
const WEATHER = NOISE + `void main(){ vec3 p = vec3(vS, .37); float a = 0., k = .55; for (int i = 0; i < 4; i++) { int q = 5 << i; a += perlin(p * float(q), q, uint(40 + i)) * k; k *= .5; } float c = worley(p * 13., 13, 51u), big = perlin(p * 3., 3, 61u);
  float r = a * 1.15 + (c - .52) * .62 + big * .30 + .36; gl_FragColor = vec4(clamp(r, 0., 1.), clamp(.55 + a * 1.1 + (c - .5) * .7, 0., 1.), 0., 1.); }`;
const FULL = 'varying vec2 vS; void main(){ vS = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const march = (o, SUN, FOG, N, L) => `precision highp float; precision highp sampler3D; in vec2 vS; layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD;
uniform sampler3D tCl; uniform sampler2D tWea, tPD; uniform vec2 cOff, jit; uniform vec3 cp; uniform mat4 iVP, pVP; uniform float fr, skip, wind, fogD; uniform vec2 nf;
const vec3 SUN = vec3(${f(SUN.x)}, ${f(SUN.y)}, ${f(SUN.z)}), FOGC = vec3(${FOG.map(f).join(', ')}); const float B = ${f(o.base)}, H = ${f(o.top - o.base)}, FAR = ${f(o.far)};
float rm(float x, float a, float b){ return clamp((x - a) / (b - a), 0., 1.); }
float low(vec3 p, out float h, out float cov){ h = (p.y - B) / H; cov = 0.; if (h <= 0. || h >= 1.) return 0.; vec2 w = textureLod(tWea, (p.xz + cOff) / ${TILE}., 0.).rg; float top = mix(.30, 1., w.g); cov = smoothstep(${f(o.c0)}, ${f(o.c1)}, w.r) * (1. - smoothstep(top * .35, top, h)) * smoothstep(0., .07, h); if (cov < .01) return 0.;
  float b = textureLod(tCl, (p + vec3(cOff.x, 0., cOff.y) * 1.15) / vec3(${f(o.s0)}, ${f(o.s0 * .8)}, ${f(o.s0)}), 0.).r; return rm(b, 1. - cov * ${f(o.k)}, 1.) * (.45 + .55 * cov); }
float dens(vec3 p, float lod, out float h){ float cov, d = low(p, h, cov); if (d <= 0.) return 0.; vec3 q = textureLod(tCl, (p + vec3(cOff.x, -wind * 2., cOff.y) * 1.3) / ${f(o.s1)}, 0.).rgb, q2 = textureLod(tCl, (p + (q - .5) * 46.) / ${f(o.s1 * .31)}, 0.).rgb; float e = q.g * .58 + q.b * .22 + q2.g * .20 * lod; e = mix(1. - e, e, clamp(h * 5., 0., 1.)); d = rm(d, (1. - e) * ${f(o.er)} * lod, 1.); return smoothstep(0., ${f(o.hard)}, d) * (.35 + .65 * d); }
float hg(float m, float g){ float q = g * g; return (1. - q) / pow(1. + q - 2. * g * m, 1.5) * .0795775; }
void main(){ oC = vec4(0., 0., 0., 1.); oD = vec4(FAR, 0., 0., 1.); vec4 w = iVP * vec4((vS + jit) * 2. - 1., 1., 1.); vec3 rd = normalize(w.xyz / w.w);
  float a = (B - cp.y) / rd.y, b = (B + H - cp.y) / rd.y; if (abs(rd.y) < 1e-4) { if (cp.y < B || cp.y > B + H) return; a = 0.; b = FAR; } float t0 = max(0., min(a, b)), t1 = min(FAR, max(a, b)); if (t1 <= t0) return;
  if (skip > .5 && t0 > 60.) { vec4 q = pVP * vec4(rd * t0, 1.); if (q.w > 0.) { vec2 u = q.xy / q.w * .5 + .5, e = 1.6 / vec2(textureSize(tPD, 0)) * ${f(o.px)}; if (u.x > .0 && u.x < 1. && u.y > 0. && u.y < 1.) { float m = max(max(texture(tPD, u + e).r, texture(tPD, u - e).r), max(texture(tPD, u + vec2(e.x, -e.y)).r, max(texture(tPD, u + vec2(-e.x, e.y)).r, texture(tPD, u).r))); if (m < 1. && nf.x * nf.y / (nf.y - m * (nf.y - nf.x)) < q.w * .96 - 12.) return; } } } // za skałą i tak nic nie widać
  float mu = dot(rd, SUN), P0 = mix(hg(mu, .72), hg(mu, -.22), .42), P1 = mix(hg(mu, .36), hg(mu, -.11), .42), P2 = .0795775; vec3 sunC = vec3(1., .935, .84) * ${f(o.sun)};
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(fr, 64.), vec2(.06711056, .00583715)))), T = 1., md = 0., mw = 0., h; vec3 C = vec3(0.); bool in_ = false; float zero = 0., t = t0 + n * max(${f(o.big)}, t0 * .05);
  for (int i = 0; i < ${N}; i++) { if (t > t1 || T < .015) break; vec3 p = cp + rd * t; float big = max(${f(o.big)}, t * .05), sm = max(9., t * ${f(o.fine * (N > 60 ? 1 : 1.7))});
    if (!in_) { float cv, d = low(p, h, cv); if (d > 0.) { in_ = true; zero = 0.; t = max(t0, t - big + sm * fract(n * 7.13 + .37)); } else t += cv > 0. ? big * .6 : big; continue; }
    float d = dens(p, smoothstep(${f(o.far * .75)}, 1500., t) * .75 + .25, h); if (d <= .002) { zero += 1.; if (zero > 5.) in_ = false; t += sm * (1. + zero * .25); continue; } zero = 0.;
    float od = 0., s = ${f(o.ls)}, q = 0., hh, cc; for (int j = 0; j < ${L}; j++) { vec3 lp = p + SUN * (q + s * .5); od += (j == 0 ? dens(lp, .9, hh) * 1.5 : low(lp, hh, cc)) * s; q += s; s *= 1.9; } od *= ${f(o.sig)};
    float S = d * ${f(o.sig)} * 1.25, tr = exp(-S * sm), pw = 1. - .62 * exp(-d * 9.); vec3 L0 = sunC * (exp(-od) * P0 + .60 * exp(-od * .36) * P1 + .30 * exp(-od * .12) * P2) * pw, am = mix(vec3(.20, .225, .265), vec3(.40, .50, .70), smoothstep(0., .8, h)) * (.5 + .5 * exp(-d * 2.5)) * ${f(o.amb)};
    vec3 I = L0 + am; C += T * (1. - tr) * I; md += T * (1. - tr) * t; mw += T * (1. - tr); T *= tr; t += sm; }
  if (mw < .004) return; md /= mw; T = (T - .015) / .985; T = clamp(T, 0., 1.);
  float cy = cp.y, k = clamp(rd.y * md / 260., -8., 8.), avg = exp(-max(cy, 0.) / 260.) * (abs(k) > .002 ? (1. - exp(-k)) / k : 1.), o2 = md * fogD * (.35 + avg) * 1.15; vec3 ex = exp(-o2 * vec3(.72, .95, 1.35)); C = C * ex + (FOGC + vec3(1., .82, .6) * pow(max(mu, 0.), 6.) * .35) * (1. - exp(-o2)) * (1. - T);
  float fd = 1. - smoothstep(FAR * .62, FAR * .96, md); oC = vec4(C * fd, mix(1., T, fd)); oD = vec4(md, 0., 0., 1.); }`;

const RESOLVE = `precision highp float; in vec2 vS; layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD; uniform sampler2D tC, tD, tH, tHD; uniform mat4 iVP, pVP; uniform float keep;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(tC, 0) - 1; vec4 c = texelFetch(tC, p, 0), m = vec4(0.), s = vec4(0.); float d = 1e9; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { ivec2 q = clamp(p + ivec2(x, y), ivec2(0), mx); vec4 v = texelFetch(tC, q, 0); m += v; s += v * v; d = min(d, texelFetch(tD, q, 0).r); } m /= 9.; s = sqrt(max(s / 9. - m * m, 0.));
  vec4 w = iVP * vec4(vS * 2. - 1., 1., 1.); vec3 rd = normalize(w.xyz / w.w); vec4 h = pVP * vec4(rd * d, 1.); vec2 u = h.xy / h.w * .5 + .5; float k = keep; if (h.w <= 0. || u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1.) k = 0.;
  vec4 old = clamp(texture(tH, u), m - s * 1.35 - .004, m + s * 1.35 + .004); oC = mix(c, old, k); oD = vec4(mix(d, min(texture(tHD, u).r, d * 1.15), k * .8), 0., 0., 1.); }`; // odległość bierzemy z najbliższego sąsiada, żeby brzeg chmury nie znikał na tle ziemi

const COMP = `varying vec2 vS; uniform sampler2D tC, tD; uniform mat4 iVP; uniform vec3 fwd; uniform vec2 nf; vec4 soft(vec2 u){ vec2 s = vec2(textureSize(tC, 0)), p = u * s - .5, f = fract(p); p -= f; vec2 f2 = f * f, f3 = f2 * f, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (p + w1 / g0 - .5) / s, b = (p + 1.5 + w3 / g1) / s; // gładkie powiększenie małego obrazu
      return (texture2D(tC, a) * g0.x + texture2D(tC, vec2(b.x, a.y)) * g1.x) * g0.y + (texture2D(tC, vec2(a.x, b.y)) * g0.x + texture2D(tC, b) * g1.x) * g1.y; }
    void main(){ vec4 c = soft(vS); if (c.a > .997) discard; ivec2 i = ivec2(floor(vS * vec2(textureSize(tD, 0)) - .5)), mx = textureSize(tD, 0) - 1; float dd = 1e9; for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) dd = min(dd, texelFetch(tD, clamp(i + ivec2(x, y), ivec2(0), mx), 0).r); vec4 w = iVP * vec4(vS * 2. - 1., 1., 1.); float z = max(nf.x * 1.05, dd * dot(normalize(w.xyz / w.w), fwd)); gl_FragDepth = clamp(nf.y / (nf.y - nf.x) * (1. - nf.x / z), 0., .999999); gl_FragColor = c; }`;
const HALTON = Array.from({ length: 16 }, (_, i) => { const h = (n, b) => { let r = 0, q = 1; while (n) { q /= b; r += q * (n % b); n = Math.floor(n / b); } return r; }; return [h(i + 1, 2) - .5, h(i + 1, 3) - .5]; });

export class Clouds {
  /** opt: wysokość warstwy, zasięg i wielkość chmur dla danej mapy. */
  constructor(renderer, scene, cam, { SUN, FOG, fogD, opt }) {
    this.cam = cam; this.level = -1; this.o = { base: 1650, top: 2850, far: 19000, c0: .29, c1: .70, s0: 1500, s1: 400, er: .55, k: .80, hard: .16, sig: .050, sun: 16.5, amb: 1, ls: 26, big: 80, fine: .0105, px: 3, ...opt }; this.SUN = SUN; this.FOG = FOG; this.fr = 0; this.first = true; this.prev = new M4(); SHADE.cB.value = this.o.base + 120; this.bake(renderer);
    const c = this.uni = { tCl: { value: this.vol.texture }, tWea: SHADE.tWea, tPD: { value: null }, cOff: SHADE.cOff, jit: { value: new V2() }, cp: { value: new V3() }, iVP: { value: new M4() }, pVP: { value: new M4() }, fr: { value: 0 }, skip: { value: 0 }, wind: { value: 0 }, fogD: { value: fogD }, nf: { value: new V2(1, 16000) }, fwd: { value: new V3() }, tC: { value: null }, tD: { value: null }, tH: { value: null }, tHD: { value: null }, keep: { value: .93 } };
    this.res = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: c, vertexShader: FULL.replace('varying', 'out'), fragmentShader: RESOLVE }); this.quad = new FullScreenQuad(this.res);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, uniforms: { ...c, tC: { value: null }, tD: { value: null } }, vertexShader: FULL, fragmentShader: COMP, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1.5; this.mesh.visible = false; scene.add(this.mesh); this.w = this.h = 0;
  }
  bake(r) {
    const q = new FullScreenQuad(), old = r.getRenderTarget(), mk = s => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { slice: { value: 0 } }, vertexShader: FULL, fragmentShader: s }), S = 64;
    const v = this.vol = new THREE.WebGL3DRenderTarget(S, S, S, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); v.texture.wrapS = v.texture.wrapT = v.texture.wrapR = THREE.RepeatWrapping; q.material = mk(SHAPE); for (let i = 0; i < S; i++) { q.material.uniforms.slice.value = (i + .5) / S; r.setRenderTarget(v, i); q.render(r); } q.material.dispose();
    const w = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); q.material = mk(WEATHER); r.setRenderTarget(w); q.render(r); q.material.dispose(); q.dispose(); r.setRenderTarget(old); SHADE.tWea.value = w.texture;
  }
  /** 0 = bez chmur, 1 = lekkie, 2 = pełne. */
  setLevel(n) { if (n === this.level) return; this.level = n; this.mat?.dispose(); this.mat = null; this.w = 0; SHADE.cSh.value = n ? this.o.shade ?? .55 : 0; if (n) this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: this.uni, vertexShader: FULL.replace('varying', 'out'), fragmentShader: march(this.o, this.SUN, this.FOG, n > 1 ? 88 : 48, n > 1 ? 5 : 3) }); else this.mesh.visible = false; }
  size(W, H) {
    const s = this.level > 1 ? .40 : .28, w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; (this.rt ?? []).forEach(q => q.dispose());
    this.rt = [0, 1, 2].map(() => { const t = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); return t; }); this.first = true;
  }
  /** Wołane przed rysowaniem sceny. depth = głębia z poprzedniej klatki (albo null). */
  render(renderer, W, H, depth, now, hide) {
    this.mesh.visible = this.level > 0 && !hide; if (!this.mesh.visible) { this.first = true; return; } this.size(W, H); const u = this.uni, c = this.cam, n = this.fr++ % 16; SHADE.cOff.value.set(now * 7 % (TILE * 40), now * 3.5 % (TILE * 40)); u.wind.value = now % 9000; c.updateMatrixWorld();
    VP.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); T.makeTranslation(c.position.x, c.position.y, c.position.z); u.iVP.value.multiplyMatrices(VP, T).invert(); if (this.first) this.prev.copy(VP); u.pVP.value.multiplyMatrices(this.prev, T); u.cp.value.copy(c.position); u.jit.value.set(HALTON[n][0] / this.w, HALTON[n][1] / this.h); u.fr.value = this.fr; u.nf.value.set(c.near, c.far); u.skip.value = depth && !this.first ? 1 : 0; u.tPD.value = depth; c.getWorldDirection(u.fwd.value);
    const [a, b, o] = this.rt; this.quad.material = this.mat; renderer.setRenderTarget(a); this.quad.render(renderer); u.tPD.value = null;
    u.tC.value = a.textures[0]; u.tD.value = a.textures[1]; u.tH.value = b.textures[0]; u.tHD.value = b.textures[1]; u.keep.value = this.first ? 0 : .93; this.quad.material = this.res; renderer.setRenderTarget(o); this.quad.render(renderer); this.rt = [a, o, b]; const m = this.mesh.material.uniforms; m.tC.value = o.textures[0]; m.tD.value = o.textures[1]; this.prev.copy(VP); this.first = false;
  }
}
const VP = new M4(), T = new M4();
