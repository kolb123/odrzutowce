// Odrzutowce: wczytywanie modeli, materiały, ruchome powierzchnie sterowe, dopalacz, smugi.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { asset, noise, rng } from './world.js';
import { WIDE, flameGeometry, flameMaterial, nozzleMaterial } from './flame.js';

export const COLORS = [['Szkarłat', '#c4161a'], ['Kobalt', '#1450d2'], ['Limonka', '#8fc412'], ['Pomarańcz', '#ea5a0a'], ['Turkus', '#0fa8a0'], ['Fiolet', '#6b2fc4'], ['Biel', '#e9e8e2'], ['Grafit', '#17191d']];
/** Różnice są niewielkie, żeby wygrywał pilot, a nie maszyna. */
export const JETS = [
  { id: 'jastrzab', name: 'Jastrząb', info: 'Lekki i zwrotny, jeden silnik', speed: 1, accel: 1, turn: 1.03, roll: 1.1 },
  { id: 'husarz', name: 'Husarz', info: 'Trudno wykrywalny, mocno przyspiesza', speed: .985, accel: 1.1, turn: 1, roll: .98 },
  { id: 'wicher', name: 'Wicher', info: 'Delta z kaczkami, najciaśniej skręca', speed: .985, accel: .97, turn: 1.07, roll: 1.12 },
  { id: 'grom', name: 'Grom', info: 'Ciężki, dwa silniki, najszybszy', speed: 1.03, accel: 1.03, turn: .96, roll: .88 }];
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), CDN = 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/';

export class JetFactory {
  constructor(low) { this.low = low; this.types = []; this.wait = []; }
  /** Najpierw maszyna gracza, reszta dociąga się w tle. */
  async load(world, first) {
    this.world = world; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); this.dot = new THREE.CanvasTexture(c); this.puff = puffTexture();
    this.draco = new DRACOLoader().setDecoderPath(CDN); this.loader = new GLTFLoader().setDRACOLoader(this.draco);
    const std = (o, solid = true) => world.patch(new THREE.MeshStandardMaterial(o), solid ? function jetpart(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.;'); } : undefined), hot = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
    this.mats = { glass: std({ color: 0x1c160c, metalness: .35, roughness: .05, transparent: true, opacity: .46, envMapIntensity: 2.6 }, false), cock: std({ vertexColors: true, roughness: .66 }), dark: std({ color: 0x050506, roughness: .92 }), lens: std({ color: 0x07070b, metalness: .9, roughness: .07, envMapIntensity: 1.5 }), strip: std({ color: 0x8a9a62, emissive: 0x9fd060, emissiveIntensity: .22, roughness: .6 }), screen: std({ color: 0x010202, emissive: 0x2fd0a0, emissiveIntensity: .9 }), navR: hot(7, .15, .1), navG: hot(.1, 6, 1) };
    this.flameGeo = flameGeometry();
    await this.type(first, true); this.rest = (async () => { for (let i = 0; i < JETS.length; i++) if (!this.types[i]) await this.type(i, false).catch(e => console.error('Model', JETS[i].id, e)); })();
  }
  type(i, own) { return this.wait[i] ??= this.fetchType(i, own).catch(e => { this.wait[i] = null; throw e; }); }
  async fetchType(i, own) {
    const id = JETS[i].id, S = own && !this.low ? 4096 : 2048, tex = async (k, srgb, size) => { const b = await (await fetch(asset(`jets/${id}_${k}.webp`))).blob(), bm = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }), t = new THREE.Texture(bm); t.flipY = false; t.anisotropy = own ? 12 : 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    const [g, meta, map, nrm, orm] = await Promise.all([this.loader.loadAsync(asset(`jets/${id}.glb`)), fetch(asset(`jets/${id}.json`)).then(r => r.json()), tex('c', 1, S), tex('n', 0, S), tex('m', 0, S / 2)]);
    const parts = {}; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (!o.isMesh) return; o.geometry.applyMatrix4(o.matrixWorld); const multi = o.parent !== g.scene, base = (multi ? o.parent.name : o.name).replace(/\.?\d+$/, ''), dark = multi && o.material.name === 'dark'; if (base === 'low' && dark) return; parts[dark ? 'dark' + base : base] = o.geometry; }); // drugi materiał kadłuba to wnętrza wlotów
    const T = this.types[i] = { i, id, meta, map, nrm, orm, parts, spec: JETS[i] }; T.chunks = splitHull(parts.low, meta); this.onType?.(i); return T;
  }
  hullMaterial(T, accent, debris, power = { value: 0 }) { const nzl = { value: new THREE.Vector4(...T.meta.noz[0]) };
    const m = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.nrm, aoMap: T.orm, roughnessMap: T.orm, metalnessMap: T.orm, roughness: 1, metalness: 1, envMapIntensity: .95, side: debris ? THREE.DoubleSide : THREE.FrontSide }); m.normalScale.set(1.15, -1.15); const burn = { value: 0 }; m.userData = { accent, burn }; if (debris) m.defines.DEBRIS = 1;
    return this.world.patch(m, function hullx(sh) { sh.uniforms.accent = accent; sh.uniforms.burn = burn; sh.uniforms.nzl = nzl; sh.uniforms.power = power;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb = position; vOn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 accent; uniform vec4 nzl; uniform float burn, power; varying vec3 vOb, vOn;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nvec4 nT = texture2D(normalMap, vNormalMapUv); float lm = dot(diffuseColor.rgb, vec3(.33)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(accent, vec3(dot(accent, vec3(.33))), .10) * clamp(.42 + lm * 1.9, .3, 1.), nT.b);')
        .replace('#include <normal_fragment_maps>', 'vec3 mapN = vec3(nT.xy * 2. - 1., 0.); mapN.z = sqrt(max(0., 1. - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale; normal = normalize(tbn * mapN);')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          #ifdef DEBRIS
            float sc = smoothstep(.30, .72, texture2D(tNoise, vOb.xz * .23 + vOb.y * .11).r + burn * .5 - .25); if (!gl_FrontFacing) sc = 1.; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .010, .009) + .03 * texture2D(tNoise, vOb.xz * .9).g, sc * .93); roughnessFactor = mix(roughnessFactor, .92, sc);
            float ho = gl_FrontFacing ? smoothstep(.60, .78, texture2D(tNoise, vOb.zx * .31 + vOb.y * .2).r) * .55 : 1.; totalEmissiveRadiance += vec3(5.5, 1.25, .16) * ho * pow(max(0., 1. - burn), 1.6); // rozżarzone rozdarcia stygną
          #else
            { vec2 q = vec2(abs(vOb.x) - abs(nzl.x), vOb.y - nzl.y); q.x *= vOb.x < 0. ? -1. : 1.; float r = length(q), d = nzl.z - vOb.z, in_ = step(-.15, d) * step(d, 2.4) * step(r, nzl.w * 1.35) * smoothstep(-.05, -.4, dot(normalize(vOn).xy, q / max(r, .01))); // ścianki dyszy: osmalone i oświetlone żarem turbiny
              diffuseColor.rgb *= 1. - .62 * in_; totalEmissiveRadiance += in_ * mix(vec3(1.25, .30, .045), vec3(5., 2.1, .6), power) * (.10 + smoothstep(.1, 1.3, d));
              float cap = smoothstep(.6, .9, normalize(vOn).z) * step(.12, d) * step(d, 2.4) * step(r, nzl.w * 1.2), R = r / nzl.w, an = atan(q.y, q.x), nn = texture2D(tNoise, q * .9).r, ring = exp(-pow((R - .34) * 11., 2.)) + exp(-pow((R - .68) * 11., 2.)) * .85, spoke = pow(.5 + .5 * cos(an * 12.), 14.) * smoothstep(.18, .3, R), hub = smoothstep(.20, .13, R); // model ma tu płaską zaślepkę: rysujemy na niej żar turbiny
              diffuseColor.rgb *= 1. - .93 * cap; totalEmissiveRadiance += cap * mix(vec3(1.5, .33, .05) * (.30 + ring * 1.25 + spoke * .45 + nn * .5), vec3(4.6, 1.9, .5) * (.5 + ring + nn * .6), power) * (1. - hub * .8); }
          #endif`)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.;'); });
  }
  make(kind, color, num) { return new Jet(this, kind, color, num); }
}

class Jet {
  constructor(F, kind, color, num) {
    this.F = F; this.group = new THREE.Group(); this.accent = { value: new THREE.Color(COLORS[color][1]) }; this.num = num; this.ab = 0; this.prevQ = new THREE.Quaternion(); this.rate = v3(0, 0, 0); this.dist = 0;
    this.fl = { power: { value: 0 }, time: { value: 0 }, tNoise: F.world.uni.tNoise }; this.flameMat = flameMaterial(this.fl); 
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: F.dot, color: 0xff7a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.group.add(this.halo);
    this.vapor = [-1, 1].map(sx => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: F.puff, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); s.userData.sx = sx; s.scale.set(6.2, 1.6, 1); s.renderOrder = 5; this.group.add(s); return s; }); this.setKind(kind);
  }
  setKind(kind) {
    const F = this.F, T = F.types[kind] ?? F.types.find(Boolean); this.want = kind; if (!F.types[kind]) F.type(kind, false).then(() => { if (this.want === kind && !this.gone) this.setKind(kind); }, () => {}); if (this.T === T) return; this.T = T; this.clearBody();
    const B = this.body = new THREE.Group(), hull = this.hull = F.hullMaterial(T, this.accent, false, this.fl.power), [gx, gy, , gr] = T.meta.noz[0], M = { ...F.mats, hull, glow: this.burn = nozzleMaterial(this.fl, [gx, gy, gr]) }; this.detail = new THREE.Group(); this.fine = new THREE.Group(); this.movers = [];
    const add = (geo, mat, to, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = false; to.add(m); return m; };
    for (const [n, geo] of Object.entries(T.parts)) {
      if (n === 'low') { this.far = add(geo, hull, B); this.far.visible = false; } else if (n.startsWith('mv_')) { const h = T.meta.hinges[n.slice(3)]; if (!h) continue; const a = v3(h[0], h[2], -h[1]), b = v3(h[3], h[5], -h[4]), ax = b.sub(a).normalize(); if ((Math.abs(ax.y) > .7 ? ax.y : ax.x) < 0) ax.negate(); const p = new THREE.Group(), m = add(geo, hull, p); p.position.copy(a); m.position.copy(a).negate(); this.detail.add(p); this.movers.push({ p, ax, n: n.slice(3), a: 0 }); }
      else { const m = add(geo, M[n] ?? M.dark, /cock|screen|lens|dark/.test(n) ? this.fine : this.detail, n !== 'glass' && !/nav|strip|glow|screen/.test(n)); if (n === 'glass') { m.renderOrder = 3; this.pane = m; } }
    }
    this.detail.add(this.fine); B.add(this.detail); this.flames = T.meta.noz.map(([x, y, z, r]) => { const m = new THREE.Mesh(F.flameGeo, this.flameMat); m.position.set(x, y, z - .12); m.userData.r = r; m.renderOrder = 4; B.add(m); return m; });
    const nz = T.meta.noz, h = T.meta.half; this.halo.position.set(0, nz[0][1], nz[0][2] + .3); for (const s of this.vapor) s.position.set(s.userData.sx * h * .42, .62, .6); this.tips = [-1, 1].map(s => v3(T.meta.tip[0] * s, T.meta.tip[1], T.meta.tip[2]));
    this.numMat?.map.dispose(); this.numMat?.dispose(); const nm = this.numMat = new THREE.MeshStandardMaterial({ map: numberTexture(this.num), transparent: true, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.FrontSide }); for (const [x, y, z, nx, nzz, sz] of T.meta.num) for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz * .5), nm), n = v3(s * nx, nzz, 0).normalize(); m.position.set(s * x, z, -y).addScaledVector(n, .02); m.up.set(-n.y * Math.sign(n.x), Math.abs(n.x), 0); m.lookAt(m.position.clone().add(n)); m.renderOrder = 2; this.detail.add(m); }
    this.group.add(B);
  }
  clearBody() { if (!this.body) return; this.body.removeFromParent(); this.hull.dispose(); this.burn?.dispose(); }
  setLook(color, num, kind) { this.accent.value.set(COLORS[color][1]); if (num !== undefined && num !== this.num) { this.num = num; this.numMat.map.dispose(); this.numMat.map = numberTexture(num); } if (kind !== undefined && kind !== this.want) this.setKind(kind); }
  update(dt, t, st) { // st: ab, n, brake, yaw, dist
    const g = this.group, k = 1 - Math.exp(-dt * 9); Q.copy(this.prevQ).invert().multiply(g.quaternion); if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w); this.prevQ.copy(g.quaternion); const inv = 2 / Math.max(dt, .004), c = (v, m) => Math.max(-m, Math.min(m, v)); this.rate.x += (c(Q.x * inv, 2) - this.rate.x) * k; this.rate.y += (c(-Q.y * inv, 2) - this.rate.y) * k; this.rate.z += (c(-Q.z * inv, 6) - this.rate.z) * k;
    const roll = c(this.rate.z / 3.6, 1), pit = c(this.rate.x / .55, 1), yaw = c((st.yaw ?? 0) + this.rate.y * .35, 1), br = st.brake ? 1 : 0, far = (this.dist = st.dist ?? 0) > 130; this.far.visible = far; this.detail.visible = !far; this.fine.visible = this.dist < 75 && !this.inside; if (this.pane) this.pane.visible = !this.inside;
    if (!far) for (const m of this.movers) { const R = m.n.endsWith('R') ? 1 : m.n.endsWith('L') ? -1 : 0, w = m.n.slice(0, 3); const a = w === 'ail' ? -roll * .40 * R + br * .25 : w === 'flp' ? .05 + c(st.n / 15, 1) * .16 + br * .5 : w === 'rud' ? yaw * .35 + br * R * .5 : w === 'can' ? pit * .30 - br * .5 : -pit * .26 - roll * .14 * R; m.a += (a - m.a) * (1 - Math.exp(-dt * 14)); m.p.quaternion.setFromAxisAngle(m.ax, m.a); }
    this.ab += (st.ab - this.ab) * Math.min(1, dt * 7); const p = this.ab; this.fl.power.value = p; this.fl.time.value = t % 100; for (const f of this.flames) { f.visible = p > .03; const r = f.userData.r; f.scale.set(r * WIDE, r * WIDE, r * (3 + p * 14.5 + Math.sin(t * 61) * .35 * p)); }
    const nz = this.T.meta.noz, H = this.group.userData.heat ??= { a: v3(0, 0, 0), b: v3(0, 0, 0), k: 0, r: 0 }; H.a.set(0, nz[0][1], nz[0][2] + .3); H.b.set(0, nz[0][1], nz[0][2] + 8 + p * 9); H.k = .55 + p * .9; H.r = Math.abs(nz[0][0]) + nz[0][3] * 1.5; // drżące powietrze za dyszą rysuje post.js
    this.halo.scale.setScalar(1.6 + p * 2.2); this.halo.material.opacity = .04 + p * .13; const v = Math.max(0, Math.min(1, (Math.abs(st.n) - 8.5) / 5)); for (const s of this.vapor) { s.material.opacity += (v * (.30 + .22 * Math.random()) - s.material.opacity) * Math.min(1, dt * 9); s.visible = s.material.opacity > .01; }
  }
  dispose() { this.gone = true; this.clearBody(); this.flameMat.dispose(); this.numMat.map.dispose(); this.numMat.dispose(); this.group.removeFromParent(); }
}
const Q = new THREE.Quaternion();

/** Dzieli uproszczony kadłub na postrzępione fragmenty, z których składa się wrak. */
function splitHull(geo, M) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count / 3, h = M.half, a = M.nose, b = M.tail, tz = M.tip[2], twin = M.num[0][0] > .5, fx = twin ? M.num[0][0] : 0;
  const seeds = [['nose', 0, 0, -a * .84], ['nose2', 0, 0, -a * .58], ['mid', -.7, .3, -a * .22], ['mid', .7, .3, -a * .22], ['mid', 0, -.7, .3], ['core', 0, .4, b * .30], ['rear', -.7, 0, b * .62], ['rear', .7, 0, b * .62], ['rear', 0, .1, b * .95], ['wingL', -h * .40, 0, tz * .45], ['wingR', h * .40, 0, tz * .45], ['tipL', -h * .80, 0, tz * .85], ['tipR', h * .80, 0, tz * .85], ['stab', -h * .46, 0, b * .95], ['stab', h * .46, 0, b * .95], ...(twin ? [['fin', -fx, 1.9, b * .74], ['fin', fx, 1.9, b * .74]] : [['fin', 0, 2.1, b * .62], ['fin', 0, 1.3, b * .82]])];
  const r = rng(77), J = k => (r() - .5) * k; seeds.push(...seeds.map(([t, x, y, z]) => [t, x + J(1.5), y + J(.7), z + J(2.2)]), ...seeds.filter(q => /mid|core|rear|wing/.test(q[0])).map(([t, x, y, z]) => [t, x + J(2), y + J(.9), z + J(2.6)])); // drobniejsze, nierówne odłamki
  const bins = seeds.map(() => []); for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += P.getX(i * 3 + k) / 3; y += P.getY(i * 3 + k) / 3; z += P.getZ(i * 3 + k) / 3; } const jx = noise(x * 1.9 + 7, z * 1.9) * .8 + noise(x * 5, z * 5 + 3) * .35, jz = noise(z * 1.7 + 20, y * 2 + x) * .9; let best = 0, bd = 1e9; seeds.forEach((s, j) => { const d = ((x + jx - s[1]) * .95) ** 2 + ((y - s[2]) * 1.25) ** 2 + ((z + jz - s[3]) * .8) ** 2; if (d < bd) { bd = d; best = j; } }); bins[best].push(i); }
  return bins.map((T, j) => { if (T.length < 4) return null; const c = v3(0, 0, 0), p = new Float32Array(T.length * 9), nn = new Float32Array(T.length * 9), u = new Float32Array(T.length * 6); T.forEach((t, q) => { for (let k = 0; k < 3; k++) { const s = t * 3 + k, o = (q * 3 + k); p[o * 3] = P.getX(s); p[o * 3 + 1] = P.getY(s); p[o * 3 + 2] = P.getZ(s); nn[o * 3] = N.getX(s); nn[o * 3 + 1] = N.getY(s); nn[o * 3 + 2] = N.getZ(s); u[o * 2] = U.getX(s); u[o * 2 + 1] = U.getY(s); c.x += p[o * 3]; c.y += p[o * 3 + 1]; c.z += p[o * 3 + 2]; } }); c.divideScalar(T.length * 3); let r = 0; for (let k = 0; k < p.length; k += 3) { p[k] -= c.x; p[k + 1] -= c.y; p[k + 2] -= c.z; r = Math.max(r, Math.hypot(p[k], p[k + 1], p[k + 2])); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); q.setAttribute('uv', new THREE.BufferAttribute(u, 2)); q.computeBoundingSphere(); return { geo: q, c, r, tag: seeds[j][0], flat: /wing|tip|stab|fin/.test(seeds[j][0]) }; }).filter(Boolean);
}

function numberTexture(n) { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.font = '900 118px "Saira Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(236,236,230,.92)'; x.fillText(String(n).padStart(2, '0'), 128, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function puffTexture() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = rng(8); for (let i = 0; i < 90; i++) { const a = r() * 6.3, d = Math.pow(r(), .7) * 40, X = 64 + Math.cos(a) * d, Y = 64 + Math.sin(a) * d, R = 8 + r() * 16, g = x.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); }

/** Wstęga za końcówką skrzydła, zwrócona do kamery. */
export class Trail {
  constructor(scene, color, width = .32, n = 70, step = .022) {
    this.n = n; this.step = step; this.w = width; this.acc = 0; this.p = []; const g = this.g = new THREE.BufferGeometry(); this.P = new Float32Array(n * 6); this.C = new Float32Array(n * 8); const I = []; for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.C, 4)); const uv = new Float32Array(n * 4); for (let i = 0; i < n; i++) uv.set([.5, 0, .5, 1], i * 4); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(I); this.m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: Trail.soft(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m); this.c = new THREE.Color(color);
  }
  clear() { this.p.length = 0; }
  update(dt, pos, str, cam) {
    this.acc += dt; const last = this.p[0]; if (last && last.v.distanceToSquared(pos) > 90000) this.clear();
    if (!this.p.length || this.acc > this.step) { this.acc = 0; this.p.unshift({ v: pos.clone(), a: str }); if (this.p.length > this.n) this.p.pop(); } else { this.p[0].v.copy(pos); this.p[0].a = str; }
    const T = Trail, k = this.p.length; let max = 0;
    for (let i = 0; i < this.n; i++) { const q = this.p[Math.min(i, k - 1)], a = this.p[Math.max(0, Math.min(i, k - 1) - 1)].v, b = this.p[Math.min(k - 1, i + 1)].v; T.d.subVectors(b, a); T.e.subVectors(cam, q.v); T.d.cross(T.e).normalize(); const w = this.w * (1 + i / this.n * 3.6), f = i < k ? q.a * Math.min(1, i / 3) * (1 - i / (this.n - 1)) ** 1.4 * Math.min(1, Math.max(0, (T.e.length() - 9) / 16)) : 0; if (f > max) max = f;
      const o = i * 6, c = i * 8; this.P[o] = q.v.x + T.d.x * w; this.P[o + 1] = q.v.y + T.d.y * w; this.P[o + 2] = q.v.z + T.d.z * w; this.P[o + 3] = q.v.x - T.d.x * w; this.P[o + 4] = q.v.y - T.d.y * w; this.P[o + 5] = q.v.z - T.d.z * w; for (const j of [0, 4]) { this.C[c + j] = this.c.r; this.C[c + j + 1] = this.c.g; this.C[c + j + 2] = this.c.b; this.C[c + j + 3] = f; } }
    this.m.visible = max > .01; if (this.m.visible) { this.g.attributes.position.needsUpdate = true; this.g.attributes.color.needsUpdate = true; }
  }
  dispose() { this.m.removeFromParent(); this.g.dispose(); this.m.material.dispose(); }
}
Trail.soft = () => Trail.tx ??= (() => { const d = new Uint8Array(32 * 4).fill(255); for (let i = 0; i < 32; i++) d[i * 4 + 3] = 255 * Math.sin((i + .5) / 32 * Math.PI) ** 2; const t = new THREE.DataTexture(d, 1, 32); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
Trail.d = v3(0, 0, 0); Trail.e = v3(0, 0, 0);
