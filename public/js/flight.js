// Model lotu: nośność prostopadła do skrzydeł, opór, opór indukowany, grawitacja, ograniczenie przeciążeń.
import * as THREE from 'three';
import { track as T } from './world.js';

const G = 9.81, V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const CRUISE = 275, AB_MAX = 390;
const f = new V3(), r = new V3(), u = new V3(), rh = new V3(), uh = new V3(), L = new V3(), acc = new V3(), tmp = new V3(), nrm = new V3(), P = new V3(), m = new THREE.Matrix4(), qd = new THREE.Quaternion();

export class Flight {
  constructor(world, course) {
    this.w = world; this.c = course; this.pos = new V3(); this.vel = new V3(); this.acc = new V3(); this.q = new THREE.Quaternion(); this.up = new V3(0, 1, 0);
    this.input = { x: 0, y: 0, ab: 0, brake: 0, yaw: 0 }; this.pro = { i: 0, s: 0, u: 0 }; this.reset(0, 0, 36, CRUISE);
  }
  reset(s, u, y, speed) {
    const o = T.at(s, {}); this.pos.set(o.x + o.rx * u, y, o.z + o.rz * u); this.vel.set(o.tx, 0, o.tz).multiplyScalar(speed); this.up.set(0, 1, 0); this.speed = speed; this.n = 1; this.nCmd = 1; this.ax = this.ay = 0; this.ab = 0; this.roll = this.pitch = 0; this.acc.set(0, 0, 0);
    this.fuel ??= 60; this.dead = 0; this.near = 99; this.scrape = 0; this.over = 0; T.project(this.pos.x, this.pos.z, -1, this.pro); this.orient();
  }
  orient() { // dziób = kierunek lotu + kąt natarcia
    f.copy(this.vel).normalize(); u.copy(this.up).addScaledVector(f, -this.up.dot(f)).normalize(); this.up.copy(u); r.crossVectors(f, u); m.makeBasis(r, u, tmp.copy(f).negate()); this.q.setFromRotationMatrix(m); qd.setFromAxisAngle(tmp.set(1, 0, 0), clamp(this.n * 1.05 * (230 / Math.max(150, this.speed)) ** 1.2, -5, 14) * Math.PI / 180); this.q.multiply(qd);
  }
  /** Zwraca 'crash' przy zderzeniu. expert = pełna kontrola przechylenia. */
  step(dt, expert, draft, ghost) {
    const I = this.input, v = this.speed; f.copy(this.vel).divideScalar(v); u.copy(this.up).addScaledVector(f, -this.up.dot(f)).normalize(); r.crossVectors(f, u);
    const nMax = clamp((v / 50) ** 2, 2, 15.8); let direct = 0, rollRate;
    if (expert) {
      const k = 1 - Math.exp(-dt * 9); this.ax += (I.x - this.ax) * k; this.ay += (I.y - this.ay) * k; rollRate = this.ax * 4.1;
      const nT = this.ay >= 0 ? 1 + this.ay * (nMax - 1) : 1 + this.ay * 4; this.nCmd += (clamp(nT * (Math.abs(this.ay) < .03 ? clamp(u.y, .2, 1) : 1), -3, nMax) - this.nCmd) * (1 - Math.exp(-dt * 6)); this.n = this.nCmd;
      acc.copy(u).multiplyScalar(this.n * G).addScaledVector(r, I.yaw * 14);
    } else {
      // asysta: gracz zadaje skręt i kąt wznoszenia, automat dobiera przechylenie i ciągnie
      const k = 1 - Math.exp(-dt * 7.5); this.ax += (I.x - this.ax) * (1 - Math.exp(-dt * 9)); this.ay += (I.y - this.ay) * k;
      rh.crossVectors(f, UP).normalize(); uh.crossVectors(rh, f); const lim = nMax * G * .97, gam = Math.asin(clamp(f.y, -1, 1)), want = this.ay * .72;
      const aL = this.ax * Math.min(lim, 152) + I.yaw * 12, aV = clamp((want - gam) * 3.8 * v, -92, 118) + G * Math.cos(gam);
      L.copy(rh).multiplyScalar(aL).addScaledVector(uh, aV); const len = L.length(); if (len > lim) L.multiplyScalar(lim / len);
      const phi = Math.atan2(L.dot(rh), Math.max(L.dot(uh), 9 + Math.abs(aL) * .16)), cur = Math.atan2(u.dot(rh), u.dot(uh)); let e = phi - cur; if (e > Math.PI) e -= 2 * Math.PI; if (e < -Math.PI) e += 2 * Math.PI;
      rollRate = clamp(e * 11, -6, 6); this.n = clamp(L.dot(u) / G, -3.2, nMax); acc.copy(u).multiplyScalar(this.n * G); tmp.copy(L).sub(acc); direct = .55; acc.addScaledVector(tmp, direct);
    }
    this.roll += (rollRate / 4.5 - this.roll) * Math.min(1, dt * 10); this.pitch += ((this.n - 1) / 13 - this.pitch) * Math.min(1, dt * 8);
    // ciąg i opór
    const abOn = I.ab > .3 && this.fuel > 0 && !I.brake; this.ab = abOn ? 1 : 0; if (abOn) this.fuel = Math.max(0, this.fuel - dt * 14); if (!this.fuel && I.ab > .3) this.dry = .4; this.dry = Math.max(0, (this.dry ?? 0) - dt); if (this.dry) this.ab = 0;
    const thrust = this.ab ? 78 : I.brake ? 4 : 38, vm = this.ab ? AB_MAX : CRUISE, base = (this.ab ? 78 : 38) / (vm * vm); let drag = (base * (1 - draft * .16) + (I.brake ? .00105 : 0)) * v * v + Math.max(0, this.n * this.n - 4) * .062;
    if (this.over > 0) drag += 16;
    f.multiplyScalar(thrust - drag); acc.add(f).addScaledVector(UP, -G); this.acc.copy(acc);
    this.vel.addScaledVector(acc, dt); this.speed = this.vel.length(); if (this.speed < 120) { this.vel.multiplyScalar(120 / this.speed); this.speed = 120; }
    f.copy(this.vel).normalize(); qd.setFromAxisAngle(f, rollRate * dt); this.up.copy(u).applyQuaternion(qd); this.orient();
    const sub = Math.ceil(this.speed * dt / 2.2), h = dt / sub; this.scrape = Math.max(0, this.scrape - dt * 3);
    for (let i = 0; i < sub; i++) { this.pos.addScaledVector(this.vel, h); T.project(this.pos.x, this.pos.z, this.pro.i, this.pro, 4); if (this.collide(ghost)) return 'crash'; }
    // za wysoko albo poza kanionem
    const out = this.pos.y > T.rim(this.pro.s) + 55 || Math.abs(this.pro.u) > T.width(this.pro.s) + 230; this.over = out ? this.over + dt : Math.max(0, this.over - dt * 2); if (this.over > 4.5) return 'crash';
    return null;
  }
  collide(ghost) {
    let near = 60; r.set(1, 0, 0).applyQuaternion(this.q); u.set(0, 1, 0).applyQuaternion(this.q); f.set(0, 0, -1).applyQuaternion(this.q);
    for (const [x, y, z, rad] of PTS) {
      P.copy(this.pos).addScaledVector(r, x).addScaledVector(u, y).addScaledVector(f, z); const h = Math.max(this.w.height(P.x, P.z), .1), gap = P.y - rad - h;
      if (gap < 0) {
        if (h <= .11) nrm.set(0, 1, 0); else this.w.normal(P.x, P.z, nrm); const vn = this.vel.dot(nrm);
        if (!ghost && vn < -.33 * this.speed) return true; // stromo w skałę: wybuch; pod małym kątem: otarcie
        if (vn < 0) { this.vel.addScaledVector(nrm, -vn * 1.25); this.vel.multiplyScalar(ghost ? 1 : .985); this.speed = this.vel.length(); }
        this.pos.addScaledVector(nrm, Math.min(3, -gap * Math.max(.25, nrm.y) + .05)); this.scrape = 1; this.scrapeAt = P.clone(); this.wet = h <= .11;
      } else near = Math.min(near, gap);
      if (!ghost) { const it = this.c.hit(P, rad, this.pro.s, this.pro.u); if (it) { this.hitKind = it.kind; return true; } }
    }
    // bliskość ścian po bokach (premia za nisko i blisko)
    for (const e of [-1, 1]) for (const d of [14, 24]) { P.copy(this.pos).addScaledVector(rh.set(-this.vel.z, 0, this.vel.x).normalize(), e * d); if (this.w.height(P.x, P.z) > this.pos.y) near = Math.min(near, d - 5); if (!ghost && this.c.hit(P, 2, this.pro.s, this.pro.u + e * d)) near = Math.min(near, d - 5); }
    this.near = near; return false;
  }
}
const PTS = [[0, 0, 0, 1], [0, -.1, 8, .5], [-6.1, 0, -3, .35], [6.1, 0, -3, .35], [0, .2, -7, .9]];
