// Fajerwerki na mecie: duży pokaz przed własną maszyną, mały nad bramą startową, gdy kończy ktoś inny.
import * as THREE from 'three';
import { rng, track as T } from './terrain.js';

const SHELLS = 12, SPARKS = 210, RISE = 1.1, LIFE = 2.9, COL = [[2.6, .07, .05], [2.8, 1.15, .06], [.08, 1.7, .28], [.08, .42, 2.8], [1.7, .10, 2.4], [2.6, .22, 1.0], [2.8, .55, .04]]; // nasycone, bo meta jest pod słońce i na jasnym niebie biel by zginęła

export class Fireworks {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); this.s = Array.from({ length: SHELLS }, () => ({ at: -99 })); this.queue = []; this.done = 0; const n = SHELLS * SPARKS, D = new Float32Array(n * 4), K = new Float32Array(n * 2), r = rng(3);
    for (let i = 0; i < n; i++) { const y = r() * 2 - 1, a = r() * 6.2832, q = Math.sqrt(1 - y * y); D.set([Math.cos(a) * q, y, Math.sin(a) * q, .82 + .18 * r()], i * 4); K.set([i / SPARKS | 0, r()], i * 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iD', new THREE.InstancedBufferAttribute(D, 4)); g.setAttribute('iK', new THREE.InstancedBufferAttribute(K, 2)); g.instanceCount = n;
    const arr = f => ({ value: Array.from({ length: SHELLS }, f) }); this.u = { sP: arr(() => new THREE.Vector4(0, 0, 0, -1)), sC: arr(() => new THREE.Vector4(1, 1, 1, 60)) };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 iD; attribute vec2 iK; uniform vec4 sP[${SHELLS}], sC[${SHELLS}]; varying vec2 q; varying vec4 vC;
      vec3 path(vec4 s, float v, float age){ float up = age - ${RISE}; if (up < 0.) { float k = max(0., age - iK.y * .28) / ${RISE}; return s.xyz - vec3(0., 130. * (1. - k) * (1. - k), 0.) + iD.xyz * iK.y * 1.2; } return s.xyz + iD.xyz * iD.w * v * (1. - exp(-1.9 * up)) / 1.9 - vec3(0., 3.2 * up * up, 0.); }
      void main(){ int i = int(iK.x + .5); vec4 s = sP[i], c = sC[i]; q = position.xy; vC = vec4(0.); float age = s.w; if (age < 0. || age > ${(RISE + LIFE).toFixed(1)}) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float up = age - ${RISE}, k = clamp(up / ${LIFE}, 0., 1.); vec4 a = viewMatrix * vec4(path(s, c.w, max(0., age - (up < 0. ? .05 : .12 + .16 * k))), 1.), b = viewMatrix * vec4(path(s, c.w, age), 1.); if (a.z > -2. || b.z > -2.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec2 d = b.xy - a.xy; float l = length(d); d = l > .001 ? d / l : vec2(0., 1.); vec4 p = mix(a, b, position.x); float w = max(.5, -p.z * .0032); p.xy += vec2(-d.y, d.x) * position.y * w + d * (position.x * 2. - 1.) * w;
        float tw = k > .45 ? .45 + .55 * step(.4, fract(iK.y * 17. + age * 9.)) : 1.; vC = up < 0. ? vec4(5., 3.4, 1.6, .5 * iK.y) : vec4(mix(vec3(9.), c.rgb, smoothstep(0., .14, up)), min(1., pow(1. - k, 1.1) * 1.5) * tw); gl_Position = projectionMatrix * p; }`,
      fragmentShader: 'varying vec2 q; varying vec4 vC; void main(){ float a = exp(-q.y * q.y * 3.5) * smoothstep(0., .25, q.x) * vC.a; gl_FragColor = vec4(vC.rgb, a); }' })); this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 9; this.group.add(this.m);
  }
  shoot(s, u, y, col, size) { const f = this.s.reduce((a, b) => a.at < b.at ? a : b); f.at = this.t; f.pop = false; f.p = this.ctx.place(s, u, y); f.c = COL[col % COL.length]; f.size = size; }
  event(n) { if (n === 'finish') { this.mine = this.t; for (let i = 0; i < 16; i++) this.queue.push({ at: this.t + .15 + i * .42 + (i % 3) * .12, ahead: 1, i }); } }
  update(dt, t) {
    this.t = t; const { me, room, snd, camera } = this.ctx, r = room?.();
    if (r?.players) { const d = r.phase === 'race' || r.phase === 'results' ? r.players.filter(p => p.time != null).length : 0; if (d > this.done && !(t - (this.mine ?? -99) < 3)) for (let i = 0; i < 4; i++) this.queue.push({ at: t + i * .5, i }); this.done = d; }
    while (this.queue.length && this.queue[0].at <= t) { const q = this.queue.shift(); if (q.ahead) { const s = T.project(me.pos.x, me.pos.z, -1, {}).s + 600 + (q.i % 4) * 75; this.shoot(s, ((q.i * 37) % 11 / 10 - .5) * 130, 195 + (q.i * 29) % 7 * 9, q.i, 135 + (q.i * 13) % 5 * 16); } else this.shoot(20, (q.i - 1.5) * 50, 175 + (q.i % 2) * 22, q.i + 1, 130); }
    let live = false; this.s.forEach((f, i) => { const age = t - f.at, on = f.p && age < RISE + LIFE && age >= 0; this.u.sP.value[i].set(f.p?.x ?? 0, f.p?.y ?? 0, f.p?.z ?? 0, on ? age : -1); if (!on) return; live = true; this.u.sC.value[i].set(...f.c, f.size); if (!f.pop && age > RISE) { f.pop = true; snd?.boom?.(Math.min(.22, 60 / f.p.distanceTo(camera.position))); } }); this.m.visible = live;
  }
}
