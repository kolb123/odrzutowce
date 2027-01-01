// Obrona przeciwlotnicza: kto wyleci nad kanion, zostaje namierzony i ostrzelany. Rakieta goni z dużą prędkością,
// ale traci cel, gdy maszyna schowa się z powrotem między ścianami. Wyrzutnie stoją na krawędzi co kilkaset metrów.
import * as THREE from 'three';
import { track as T, rng } from './terrain.js';

const V3 = THREE.Vector3, A = new V3(), B = new V3(), C = new V3(), Q = new THREE.Quaternion(), UP = new V3(0, 1, 0), R = () => Math.random() * 2 - 1;
const LOCK = .9, GAP = 1.1, SPEED = 540, SMOKE = [.78, .77, .75], FIRE = [9, 4.6, 1.5], CSS = `
#sam{position:absolute;inset:0;pointer-events:none}#sam .box{position:absolute;left:0;top:0;width:64px;height:64px;margin:-32px;border:3px solid var(--red);opacity:.95}#sam .box::after{content:"";position:absolute;inset:-9px;border:2px dashed var(--red);animation:samr 1.1s linear infinite}
#sam p{position:absolute;left:50%;top:30%;transform:translateX(-50%);margin:0;padding:7px 18px;border-radius:6px;background:var(--red);color:#fff;text-shadow:none;font:800 26px/1.1 var(--head);white-space:nowrap}#sam.hot p{animation:samb .28s steps(2) infinite}#sam.hot::before{content:"";position:absolute;inset:0;box-shadow:inset 0 0 120px rgba(255,40,16,.55);animation:samb .28s steps(2) infinite}
#sam .m{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px;border:3px solid #ffb02e;transform-origin:50% 50%;border-radius:50%}#sam .m span{position:absolute;left:28px;top:-3px;font:700 15px Saira,sans-serif;white-space:nowrap;color:#ffd08a}
@keyframes samr{to{transform:rotate(90deg)}}@keyframes samb{50%{opacity:.35}}@media(prefers-reduced-motion:reduce){#sam *,#sam::before{animation:none!important}}`;

export class Sam {
  constructor(scene, world, fx, snd, hud) {
    Object.assign(this, { scene, world, fx, snd }); this.out = 0; this.fired = 0; this.live = []; this.beepT = 0; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const el = this.el = document.createElement('div'); el.id = 'sam'; el.hidden = true; el.innerHTML = '<div class="box"></div><p role="alert"></p>'; hud.append(el); this.box = el.firstChild; this.msg = el.lastChild;
    this.sites(); const body = new THREE.CylinderGeometry(.16, .16, 3.6, 14).rotateX(Math.PI / 2), nose = new THREE.ConeGeometry(.16, .7, 14).rotateX(-Math.PI / 2).translate(0, 0, -2.15), fin = new THREE.BoxGeometry(1.05, .03, .55).translate(0, 0, 1.45), fin2 = new THREE.BoxGeometry(.03, 1.05, .55).translate(0, 0, 1.45), mid = new THREE.BoxGeometry(.7, .03, .4).translate(0, 0, -.5);
    const white = world.patch(new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: .45, metalness: .2 })), dark = world.patch(new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .5, metalness: .4 })); this.pool = Array.from({ length: 6 }, () => { const g = new THREE.Group(); for (const [q, m] of [[body, white], [nose, dark], [fin, dark], [fin2, dark], [mid, dark]]) { const o = new THREE.Mesh(q, m); o.castShadow = true; g.add(o); } const f = new THREE.Mesh(new THREE.ConeGeometry(.26, 3.4, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 3.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5, 1.8), transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); g.add(f); g.visible = false; scene.add(g); return { g, f, on: false, p: new V3(), v: new V3(), t: 0, acc: 0 }; });
  }
  /** Ciężarówki z czterema pojemnikami rakiet i obracający się radar, po obu stronach kanionu. */
  sites() {
    const r = rng(515), n = 38, mat = this.world.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .2 })), P = [], N = [], K = [], c = new THREE.Color(), box = (w, h, d, x, y, z, col, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.rotateX(rx); g.translate(x, y, z); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); c.set(col); for (let i = 0; i < g.attributes.position.count; i++) K.push(c.r, c.g, c.b); };
    box(2.9, .6, 10, 0, 1.3, 0, 0x4b4a38); box(2.8, 2.2, 2.6, 0, 2.6, -3.9, 0x5d5b43); box(2.5, .8, .1, 0, 3.05, -5.24, 0x0e1214); for (const x of [-1.25, 1.25]) for (const z of [-3.8, -.6, 1.2, 3.4]) { const g = new THREE.CylinderGeometry(.68, .68, .55, 18).rotateZ(Math.PI / 2).translate(x, .68, z).toNonIndexed(); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); c.set(0x17181a); for (let i = 0; i < g.attributes.position.count; i++) K.push(c.r, c.g, c.b); } for (const x of [-.85, .85]) for (const y of [0, 1.5]) { box(1.3, 1.3, 7.2, x, 4.2 + y, 1.4, 0x6a6749, -.62); box(1.05, 1.05, .1, x, 6.32 + y, 4.37, 0x2a2b22, -.62); } box(3.2, .4, .5, 0, 2, 3.6, 0x3a3a2e);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); const im = new THREE.InstancedMesh(g, mat, n), M = new THREE.Matrix4(); im.castShadow = im.receiveShadow = true; this.at = [];
    for (let i = 0; i < n; i++) { const s = (i + .2 + r() * .6) / n * T.L, o = T.at(s, {}); let best = null; for (const side of i % 2 ? [1, -1] : [-1, 1]) for (let u = T.width(s) + 88; u < T.width(s) + 185; u += 12) { const x = o.x + o.rx * u * side, z = o.z + o.rz * u * side, h = this.world.height(x, z), y = this.world.normal(x, z, A).y; if (!best || y > best.y + .02) best = { x, z, h, y, side }; } const yaw = Math.atan2(o.rx * best.side, o.rz * best.side); M.compose(C.set(best.x, best.h - .15, best.z), Q.setFromAxisAngle(UP, yaw), A.set(1.5, 1.5, 1.5)); im.setMatrixAt(i, M); this.at.push(new V3(best.x, best.h + 9, best.z)); } im.computeBoundingSphere(); im.frustumCulled = false; this.scene.add(im);
  }
  fire(target, vel) { // wyrzutnia przed maszyną, ok. półtora kilometra dalej: pilot ma 2-3 s na ucieczkę
    const m = this.pool.find(q => !q.on); if (!m) return; let b = null, bd = 1e12; for (const p of this.at) { const d = p.distanceTo(target), k = Math.abs(d - 1500) + (A.subVectors(p, target).dot(vel) < 0 ? 450 : 0); if (k < bd) { bd = k; b = p; } }
    m.on = true; m.t = 0; m.acc = 0; m.lost = false; m.p.copy(b); m.v.copy(UP).multiplyScalar(90).add(A.subVectors(target, b).normalize().multiplyScalar(60)); m.g.visible = true; this.live.push(m); this.fired++;
    for (let i = 0; i < 26; i++) { A.set(R() * 14, Math.random() * 5, R() * 14); this.fx.emit(B.copy(b).setY(b.y - 6), A, { c: SMOKE, life: 1.6 + Math.random() * 1.6, s0: 1.5, s1: 8 + Math.random() * 5, a: .6, drag: 1.3 }); } this.snd?.whoosh?.(1.2, 200); this.snd?.boom?.(.16);
  }
  /** s: { pos, vel, active, high }. Zwraca true, gdy rakieta trafiła gracza. */
  update(dt, s, cam) {
    let hit = false; this.out = s.active && s.high ? this.out + dt : Math.max(0, this.out - dt * 2.5); if (!s.active) this.out = 0;
    if (this.out > LOCK && this.live.filter(m => !m.lost).length < 3 && (this.next = (this.next ?? 0) - dt) <= 0) { this.next = GAP; this.fire(s.pos, s.vel); } if (!this.out) this.next = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const m = this.live[i]; m.t += dt; if ((!s.high || !s.active) && !m.lost && m.t > .25) { m.lost = true; if (s.active) this.evaded = true; } const v = Math.min(SPEED, 110 + m.t * 165); A.copy(m.v).normalize();
      if (!m.lost && m.t > .28) { const d = m.p.distanceTo(s.pos), lead = Math.min(1.2, d / SPEED); B.copy(s.pos).addScaledVector(s.vel, lead).sub(m.p).normalize(); const an = Math.acos(Math.min(1, Math.max(-1, A.dot(B)))), k = an < 1e-4 ? 1 : Math.min(1, dt * (2.4 + m.t * 2.2) / an); A.lerp(B, k).normalize(); } else if (m.lost) A.y -= dt * .9, A.normalize();
      m.v.copy(A).multiplyScalar(v); const step = v * dt; let boom = m.t > 8;
      if (!m.lost && s.active) { B.subVectors(s.pos, m.p); const along = Math.min(step, Math.max(0, B.dot(A))); if (B.addScaledVector(A, -along).length() < 9) { hit = true; boom = true; m.p.copy(s.pos).addScaledVector(A, -5); } }
      if (!hit) m.p.addScaledVector(m.v, dt); if (m.p.y < Math.max(0, this.world.height(m.p.x, m.p.z)) + 1) boom = true;
      // ogień silnika i gęsta biała smuga
      m.acc += step; while (m.acc > 2.6) { m.acc -= 2.6; B.copy(m.p).addScaledVector(A, -m.acc - 3); C.set(R(), R(), R()).multiplyScalar(1.6); this.fx.emit(B, C, { c: SMOKE, life: 2.2 + Math.random() * 1.6, s0: .55, s1: 2.6 + Math.random() * 1.6, a: .62, drag: .8, up: .6 }); if (Math.random() < .3) this.fx.emit(B, C.addScaledVector(A, -40), { type: 2, life: .25, s0: .12, s1: .04, c: FIRE, st: .02, drag: 1 }); }
      m.g.position.copy(m.p); m.g.quaternion.setFromUnitVectors(B.set(0, 0, -1), A); m.g.scale.setScalar(1.7); m.f.scale.set(1, 1, .8 + Math.random() * .5);
      if (boom) { m.on = false; m.g.visible = false; this.live.splice(i, 1); this.fx.big?.(m.p.clone(), C.copy(m.v).multiplyScalar(.08).clone(), hit ? .45 : .55); if (!hit) this.snd?.boom?.(Math.min(.5, 60 / m.p.distanceTo(cam.position))); }
    }
    this.hud(dt, s, cam); return hit;
  }
  hud(dt, s, cam) {
    const el = this.el, near = this.live.filter(m => !m.lost), on = s.active && (this.out > .15 || near.length > 0); el.hidden = !on; if (!on) { for (const m of el.querySelectorAll('.m')) m.remove(); return; } el.classList.toggle('hot', near.length > 0);
    const txt = near.length ? 'MISSILE! Dive back into the canyon' : 'You are being locked on! Return to the canyon'; if (this.msg.textContent !== txt) this.msg.textContent = txt; const put = (e, p, w = 0) => { C.copy(p).project(cam); let x = C.x, y = C.y; const back = C.z > 1; if (back) { x = -x; y = -Math.abs(y) - 1; } const k = Math.max(Math.abs(x), Math.abs(y)); if (w && (k > .9 || back)) { x *= .9 / k; y *= .9 / k; } e.style.transform = `translate(${((x * .5 + .5) * innerWidth).toFixed(1)}px,${((-y * .5 + .5) * innerHeight).toFixed(1)}px)`; };
    put(this.box, s.pos); this.box.style.scale = String(Math.max(1, 2.6 - this.out * 1.8)); const tags = [...el.querySelectorAll('.m')]; near.forEach((m, i) => { let t = tags[i]; if (!t) { t = document.createElement('div'); t.className = 'm'; t.append(document.createElement('span')); el.append(t); } put(t, m.p, 1); t.firstChild.textContent = `${Math.round(m.p.distanceTo(s.pos))} m`; }); tags.slice(near.length).forEach(t => t.remove());
    const d = near.reduce((q, m) => Math.min(q, m.p.distanceTo(s.pos)), 1e9); if ((this.beepT -= dt) <= 0) { this.beepT = near.length ? Math.max(.06, Math.min(.32, d / 2600)) : .42; this.snd?.tone?.(near.length ? 1480 : 920, .05, near.length ? .10 : .07, 'square'); }
  }
  clear() { for (const m of this.live) { m.on = false; m.g.visible = false; } this.live.length = 0; this.out = 0; }
}
