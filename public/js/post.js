// Obraz końcowy: scena z głębią, rozmycie ruchu liczone z prawdziwej prędkości pikseli, pył w powietrzu.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const NJ = 7;
export class SceneBlurPass extends Pass {
  constructor(scene, cam) {
    super(); this.scene = scene; this.cam = cam; this.samples = 4; this.prevVP = new THREE.Matrix4(); this.jets = []; this.prevJet = new Map(); this.first = true; this.shutter = 1 / 48; this.dt = 1 / 60; this.steps = 12; this.make(4, 4);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tC: { value: null }, tD: { value: null }, iVP: { value: new THREE.Matrix4() }, pVP: { value: new THREE.Matrix4() }, jInv: { value: Array.from({ length: NJ }, () => new THREE.Matrix4()) }, jPrev: { value: Array.from({ length: NJ }, () => new THREE.Matrix4()) }, nj: { value: 0 }, k: { value: 1 }, steps: { value: 12 }, red: { value: 0 }, vig: { value: 1 }, nf: { value: new THREE.Vector2(1, 16000) } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 v; uniform sampler2D tC, tD; uniform mat4 iVP, pVP, jInv[${NJ}], jPrev[${NJ}]; uniform int nj, steps; uniform float k, red, vig; uniform vec2 nf;
      vec3 ok(vec3 q){ return (q.r >= 0. && q.g >= 0. && q.b >= 0. && q.r + q.g + q.b < 4000.) ? min(q, vec3(40.)) : vec3(0.); }
      float lz(float d){ return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
      void main(){ float d = texture2D(tD, v).r; vec4 h = iVP * vec4(v * 2. - 1., d * 2. - 1., 1.); vec3 rel = h.xyz / h.w; vec4 pc = pVP * vec4(rel, 1.); bool jet = false; vec4 c0 = texture2D(tC, v);
        if (d < 1. && c0.a < .5) for (int i = 0; i < ${NJ}; i++) { if (i >= nj) break; vec3 l = (jInv[i] * vec4(rel, 1.)).xyz; if (abs(l.x) < 7.2 && l.y > -2.2 && l.y < 4.2 && l.z > -11.5 && l.z < 10.) { pc = jPrev[i] * vec4(l, 1.); jet = true; break; } }
        vec2 vel = (v - (pc.xy / pc.w * .5 + .5)) * k; if (pc.w <= 0.) vel = vec2(0.); float L = length(vel); vel *= min(1., .11 / max(L, 1e-5));
        float z = lz(d), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 s = ok(c0.rgb); float w = 1.;
        if (L > .0006) for (int i = 0; i < steps; i++) { vec2 p = v - vel * ((float(i) + j) / float(steps) - .5); if (p.x < 0. || p.x > 1. || p.y < 0. || p.y > 1.) continue; float zs = lz(texture2D(tD, p).r); vec4 c = texture2D(tC, p); if (!jet && c.a < .5 && zs < z) continue; if (jet && c.a > .5 && zs > z) continue; s += ok(c.rgb); w += 1.; }
        s /= w; float r = dot(v - .5, v - .5); s *= 1. - .38 * vig * smoothstep(.14, .62, r); s = mix(s, vec3(dot(s, vec3(.3, .6, .1))) * vec3(.55, .5, .5), red * smoothstep(.02, .4, r)); gl_FragColor = vec4(s, 1.); }` });
    this.quad = new FullScreenQuad(this.mat);
  }
  make(w, h) { this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); }
  setSize(w, h) { this.make(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }
  reset() { this.first = true; }
  /** jets: obiekty 3D poruszające się razem z kamerą lub obok niej. */
  render(renderer, write) {
    const c = this.cam, u = this.mat.uniforms, now = P.copy(c.position); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c);
    VP.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); T.makeTranslation(now.x, now.y, now.z); const REL = M.multiplyMatrices(VP, T); u.iVP.value.copy(REL).invert(); if (this.first) { this.prevVP.copy(VP); this.prevJet.clear(); this.first = false; } u.pVP.value.multiplyMatrices(this.prevVP, T);
    const L = this.jets.slice(0, NJ); u.nj.value = L.length; L.forEach((g, i) => { const m = g.matrixWorld, q = this.prevJet.get(g) ?? m; u.jInv.value[i].copy(m).invert().multiply(T); u.jPrev.value[i].multiplyMatrices(this.prevVP, q); });
    const keep = new Map(); for (const g of L) keep.set(g, (this.prevJet.get(g) ?? new THREE.Matrix4()).copy(g.matrixWorld)); this.prevJet = keep; this.prevVP.copy(VP);
    u.tC.value = this.rt.texture; u.tD.value = this.rt.depthTexture; u.nf.value.set(c.near, c.far); u.k.value = Math.min(3, this.shutter / Math.max(this.dt, .002)); u.steps.value = this.steps; renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
}
const VP = new THREE.Matrix4(), T = new THREE.Matrix4(), M = new THREE.Matrix4(), P = new THREE.Vector3();

/** Drobiny pyłu nieruchome w powietrzu: przelatując obok kamery rysują smugi. */
export class Streaks {
  constructor(scene, n = 420) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    this.u = { vel: { value: new THREE.Vector3() }, a: { value: 0 }, asp: { value: 1 }, cam: { value: new THREE.Vector3() } };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 seed; uniform vec3 vel, cam; uniform float asp; varying float vA; varying float vY; const vec3 B = vec3(74., 46., 74.);
      void main(){ vec3 p = mod(seed.xyz * B - cam, B) - B * .5, q = p + vel * .011 * (.6 + seed.w); vec4 a = projectionMatrix * viewMatrix * vec4(cam + p, 1.), b = projectionMatrix * viewMatrix * vec4(cam + q, 1.); vA = 0.; vY = position.y;
        if (a.w < 1. || b.w < 1.) { gl_Position = vec4(2., 2., 2., 1.); return; } vec2 d = (b.xy / b.w - a.xy / a.w) * vec2(asp, 1.); float l = length(d); vec2 n = l > 1e-5 ? vec2(-d.y, d.x) / l : vec2(0., 1.); vec4 c = mix(a, b, position.x); c.xy += n * vec2(1. / asp, 1.) * position.y * (.0009 + .012 / c.w * (.4 + seed.w)) * c.w;
        gl_Position = c; vA = smoothstep(37., 20., length(p)) * smoothstep(2., 9., length(p)) * (.35 + .65 * seed.w); }`,
      fragmentShader: 'varying float vA, vY; uniform float a; void main(){ gl_FragColor = vec4(vec3(1.15, 1.08, .98), vA * a * (1. - vY * vY)); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 8; scene.add(this.m);
  }
  update(cam, vel, a, asp) { this.u.cam.value.copy(cam.position); this.u.vel.value.copy(vel); this.u.a.value = a; this.u.asp.value = asp; this.m.visible = a > .01; }
}
