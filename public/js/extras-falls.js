// Wodospady: woda spada z krawędzi kanionu po prawdziwym kształcie ściany, u stóp mgiełka i strumień do rzeki.
import * as THREE from 'three';
import { HALF, SIZE, RIB, SPURS, rng, track as T } from './terrain.js';
import { wall, reach, rowOf, fogUniforms, LIT } from './extras-kit.js';

const LEN = 120, MIST = 46;

export class Falls {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); this.sites = [...(ctx.world.secrets ?? []).map(q => ({ ...q, H: this.rim(q), cols: 45 })), ...this.find(5).slice(0, ctx.quality() ? 5 : 3)]; const uni = { ...fogUniforms(), ...ctx.world.uni }; this.mist = [];
    this.water = new THREE.ShaderMaterial({ fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: uni,
      vertexShader: `attribute vec4 aF; varying vec4 vF; varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){ vF = aF; vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `${LIT(HALF, SIZE)} uniform float time; varying vec4 vF; varying vec3 vW;\n#include <fog_pars_fragment>
      // vF: w poprzek 0..1, czas spływania [s], stromość 0..1, ziarno. Wzór liczony w czasie spływania sam się rozciąga, gdy woda przyspiesza.
      void main(){ float x = vF.x * (vF.w > 40. ? 74. : 18.), f = vF.y - time, st = vF.z; vec2 u = vec2(x * .055 + vF.w, f * .16);
        float a = texture2D(tNoise, u).r, b = texture2D(tNoise, vec2(x * .17 + vF.w, f * .37)).a, c = texture2D(tNoise, vec2(x * .41, f * .9)).b, n = a * .5 + b * .32 + c * .18;
        float e = min(vF.x, 1. - vF.x) * 2., thick = step(40., vF.w), edge = smoothstep(.0, mix(.55, .20, thick), e + (n - .5) * mix(.9, .35, thick)), s = smoothstep(.40, .66, n + e * .10);
        vec3 deep = mix(vec3(.10, .115, .10), vec3(.24, .25, .24), st), col = mix(deep, vec3(.86, .90, .93), s * mix(.55, 1., st)); float l = lit(vW);
        col *= vec3(.40, .43, .50) + vec3(1.30, 1.20, 1.04) * l; float al = edge * mix(mix(.55, .75, s), mix(mix(.42, .80, thick), .97, s), st) * smoothstep(0., .8, vF.y);
        gl_FragColor = vec4(col, al);\n#include <fog_fragment>\n}` });
    for (const s of this.sites) this.build(s);
    this.makeMist();
  }

  /** Najbardziej strome ściany z dala od przeszkód, najchętniej na zewnętrznej stronie zakrętu, bo tam widać je z daleka. */
  find(n) {
    const { world, course } = this.ctx, list = [], gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, T.L - d); };
    for (let s = 0; s < T.L; s += 24) {
      if ((world.secrets ?? []).some(q => gap(s, q.s) < 420) || course.items.some(q => { const m = (q.a + q.b) / 2; return gap(s, T.wrap(m)) < (q.b - q.a) / 2 + 45; }) || SPURS.some(q => gap(s, q.s) < 150) || course.gates.some(g => gap(s, g.s) < 40)) continue;
      for (const side of [1, -1]) { const w = wall(world, rowOf(s), side), X = reach(w.pts), H = Math.min(400, Math.max(...w.pts.filter(p => p.d < 190).map(p => p.y))); if (H < 125) continue; const lo = X[Math.round(H * .28)], hi = X[Math.round(H * .88)]; if (!(hi < 900) || hi > 150) continue; list.push({ s, side, H, score: (hi - lo) / (H * .6) + side * T.at(s + 40, {}).k * 260 }); }
    }
    list.sort((a, b) => a.score - b.score); const out = []; for (const c of list) { if (out.length >= n) break; if (out.every(q => gap(q.s, c.s) > 1500)) out.push(c); } return out;
  }

  rim(q) { const w = wall(this.ctx.world, rowOf(q.s), q.side); return Math.min(400, Math.max(...w.pts.filter(p => p.d < 190).map(p => p.y))); }
  build(site) {
    const COLS = site.cols ?? 11, { world } = this.ctx, r0 = rowOf(site.s), cols = [], G = 9.81; let foot = null;
    for (let j = 0; j < COLS; j++) {
      const w = wall(world, r0 + j - (COLS >> 1), site.side), X = reach(w.pts), lipY = site.H * .90, lip = w.pts.findIndex(p => p.y > lipY), path = [], L = w.pts[lip < 1 ? w.pts.length - 1 : lip]; let tau = 0;
      const back = w.pts.filter(p => p.d >= L.d && p.d < L.d + 13).reverse(); back.forEach((p, i) => { if (i) tau += Math.hypot(p.d - back[i - 1].d, p.y - back[i - 1].y) / 4; path.push({ d: p.d, y: Math.min(p.y, L.y + 5) + .7, tau, st: .35 }); });
      let d = L.d - .6, y = L.y + .5, vx = 3.2, vy = -.5; // swobodny spadek, który ślizga się po wystających półkach
      for (let k = 0; k < 900 && y > 9; k++) { const dt = .025; vy = Math.max(-34, vy - G * dt); d -= vx * dt; y += vy * dt; tau += dt; const rock = X[Math.max(0, Math.round(y))] - .9; if (d > rock) { const push = d - rock; d = rock; vx = Math.min(7, 1.2 + push * 2.5); if (push > .5) vy *= .8; } else vx *= .998; if (k % 3 === 0) path.push({ d, y, tau, st: 1 }); }
      const end = { d, y, tau }; if (j === COLS >> 1) foot = end;
      let i = w.pts.length - 1; while (i > 0 && w.pts[i].d > d) i--; let last = end; for (; i > 0 && w.pts[i].y > .15; i--) { const p = w.pts[i]; tau += Math.hypot(p.d - last.d, p.y - last.y) / 5.5; path.push({ d: p.d, y: p.y + .45, tau, st: 0 }); last = p; } // strumień po dnie do rzeki
      cols.push({ w, path });
    }
    const even = p => { const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i].d - p[i - 1].d, p[i].y - p[i - 1].y)); const out = []; let k = 0; for (let i = 0; i < LEN; i++) { const q = L[L.length - 1] * i / (LEN - 1); while (k < L.length - 2 && L[k + 1] < q) k++; const f = Math.min(1, (q - L[k]) / Math.max(.001, L[k + 1] - L[k])), a = p[k], b = p[k + 1]; out.push({ d: a.d + (b.d - a.d) * f, y: a.y + (b.y - a.y) * f, tau: a.tau + (b.tau - a.tau) * f, st: a.st + (b.st - a.st) * f }); } return out; };
    const grid = cols.map(c => even(c.path)); // wygładzenie w poprzek, ale nigdy w głąb skały
    for (let it = 0; it < 3; it++) { const g = grid.map(c => c.map(p => p.d)); for (let j = 0; j < COLS; j++) for (let i = 0; i < LEN; i++) { const a = g[Math.max(0, j - 1)][i], b = g[Math.min(COLS - 1, j + 1)][i]; grid[j][i].d = Math.min(grid[j][i].d, (a + b + g[j][i]) / 3); } }
    const P = new Float32Array(COLS * LEN * 3), F = new Float32Array(COLS * LEN * 4), I = [], seed = site.s * .013 % 7 + (site.secret ? 50 : 0);
    for (let i = 0; i < LEN; i++) { let tau = 0; for (let j = 0; j < COLS; j++) tau += grid[j][i].tau / COLS; for (let j = 0; j < COLS; j++) { const p = grid[j][i], o = cols[j].w.o, u = p.d * site.side, k = i * COLS + j; P[k * 3] = o.x + o.rx * u; P[k * 3 + 1] = p.y; P[k * 3 + 2] = o.z + o.rz * u; F.set([j / (COLS - 1), tau, p.st, seed], k * 4); if (i && j) I.push(k, k - 1, k - COLS, k - 1, k - COLS - 1, k - COLS); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.BufferAttribute(F, 4)); g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.water); m.renderOrder = 2; this.group.add(m);
    const o = cols[COLS >> 1].w.o, at = (d, y) => new THREE.Vector3(o.x + o.rx * d * site.side, y, o.z + o.rz * d * site.side); site.foot = at(foot.d - 2, foot.y); site.dir = new THREE.Vector3(-o.rx * site.side, 0, -o.rz * site.side); site.top = P[1]; site.mesh = m;
    const mid = grid[COLS >> 1]; this.mist.push({ site, side: new THREE.Vector3(o.tx, 0, o.tz), pts: mid.filter(p => p.st > .9).map(p => at(p.d - 1, p.y)) });
  }

  makeMist() { // jedna siatka dla wszystkich wodospadów; ruch liczy karta graficzna
    const r = rng(5), n = this.mist.length * MIST, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = new Float32Array(n * 4), D = new Float32Array(n * 4); let k = 0;
    for (const { site, side, pts } of this.mist) for (let i = 0; i < MIST; i++, k++) { const low = i < MIST * .68, p = low ? site.foot : pts[Math.floor(pts.length * (.25 + .7 * r()))], w = (r() - .5) * (low ? 40 : 14); A.set([p.x + side.x * w, p.y + (low ? 0 : 2), p.z + side.z * w, r()], k * 4); D.set([site.dir.x * (low ? 1 : .35), low ? .5 + r() : .15, site.dir.z * (low ? 1 : .35), low ? .55 + r() * .65 : .5], k * 4); }
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iD', new THREE.InstancedBufferAttribute(D, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ fog: true, transparent: true, depthWrite: false, uniforms: { ...fogUniforms(), ...this.ctx.world.uni },
      vertexShader: `attribute vec4 iA, iD; uniform float time; varying vec2 q; varying vec3 vW, vS;\n#include <fog_pars_vertex>\nvoid main(){ float a = fract(time * .17 + iA.w * 7.31), R = mix(5., 25., sqrt(a)) * iD.w; q = position.xy; vS = vec3(iA.w, a, iD.w); vec3 c = iA.xyz + iD.xyz * vec3(15., 11., 15.) * a; vec4 mvPosition = viewMatrix * vec4(c, 1.); mvPosition.xy += position.xy * R; vW = c + transpose(mat3(viewMatrix)) * vec3(position.xy * R, 0.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `${LIT(HALF, SIZE)} varying vec2 q; varying vec3 vW, vS;\n#include <fog_pars_fragment>\nvoid main(){ float r = dot(q, q); if (r > 1.) discard; vec2 u = q * .13 + vS.x * vec2(9.1, 4.7); float n = texture2D(tNoise, u + vS.y * .06).r * .6 + texture2D(tNoise, u * 2.6 - vS.y * .1).b * .4, a = smoothstep(.25, .95, (1. - r) * (.35 + 1.3 * n)) * .17 * sin(vS.y * 3.1416) * smoothstep(0., 5., vW.y - texture2D(tMap, (vW.xz + ${HALF}.) / ${SIZE}.).b) * smoothstep(6., 30., length(vRel)); gl_FragColor = vec4(vec3(.42, .45, .52) + vec3(1.0, .94, .84) * lit(vW), a);\n#include <fog_fragment>\n}` })); m.frustumCulled = false; m.renderOrder = 6; this.fog = m; this.group.add(m);
  }
  update() { const c = this.ctx.camera.position; let near = false; for (const s of this.sites) { const d = Math.hypot(s.foot.x - c.x, s.foot.z - c.z); s.mesh.visible = d < 3600; near ||= d < 1700; } this.fog.visible = near; }
}
