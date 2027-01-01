// Model lotu: nośność prostopadła do skrzydeł, opór, opór indukowany, grawitacja, ograniczenie przeciążeń.
import * as THREE from 'three';
import { track as T } from './world.js';

const G = 9.81, V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const CRUISE = 275, AB_MAX = 390;
const f = new V3(), r = new V3(), u = new V3(), rh = new V3(), uh = new V3(), L = new V3(), acc = new V3(), tmp = new V3(), nrm = new V3(), P = new V3(), m = new THREE.Matrix4(), qd = new THREE.Quaternion();

export class Flight {
  constructor(world, course) {
    this.w = world; this.c = course; this.pos = new V3(); this.vel = new V3(); this.acc = new V3(); this.q = new THREE.Quaternion(); this.up = new V3(0, 1, 0);
    this.input = { x: 0, y: 0, ab: 0, brake: 0, yaw: 0 }; this.pro = { i: 0, s: 0, u: 0 }; this.setJet(null, null); this.reset(0, 0, 36, CRUISE);
  }
  /** Osiągi i punkty kolizji konkretnej maszyny. */
  setJet(spec, meta) { this.k = spec ?? { speed: 1, accel: 1, turn: 1, roll: 1 }; const h = meta?.half ?? 6.4, a = meta?.nose ?? 9.5, b = meta?.tail ?? 8.5, t = meta?.tip ?? [6.4, 0, 3]; this.pts = [[0, 0, 0, 1], [0, -.1, a - 1.4, .45], [-h + .25, t[1], -t[2] + .8, .35], [h - .25, t[1], -t[2] + .8, .35], [0, .2, -b + 1.4, .9]]; }
  reset(s, u, y, speed) {
    const o = T.at(s, {}); this.pos.set(o.x + o.rx * u, y, o.z + o.rz * u); this.vel.set(o.tx, 0, o.tz).multiplyScalar(speed); this.up.set(0, 1, 0); this.speed = speed; this.n = 1; this.nCmd = 1; this.ax = this.ay = 0; this.ab = 0; this.roll = this.pitch = 0; this.p = this.pr = this.pa = this.vx = this.vy = this.alpha = this.beta = 0; this.acc.set(0, 0, 0); this.tb = null;
    this.sub = this.skim = this.dive = 0; this.deep = 0; this.inW = false; this.minV = 120; this.vb = 0; this.vroll = 0; this.fuel ??= 60; this.dead = 0; this.near = 99; this.scrape = 0; this.over = 0; T.project(this.pos.x, this.pos.z, -1, this.pro); this.orient();
  }
  orient() { // dziób = kierunek lotu + kąt natarcia
    f.copy(this.vel).normalize(); u.copy(this.up).addScaledVector(f, -this.up.dot(f)).normalize(); this.up.copy(u); r.crossVectors(f, u); m.makeBasis(r, u, tmp.copy(f).negate()); this.q.setFromRotationMatrix(m); qd.setFromAxisAngle(tmp.set(1, 0, 0), this.alpha); this.q.multiply(qd); qd.setFromAxisAngle(tmp.set(0, 1, 0), -this.beta); this.q.multiply(qd); if (this.vroll) { qd.setFromAxisAngle(tmp.set(0, 0, -1), this.vroll); this.q.multiply(qd); }
  }
  /** Beczka: pełny obrót wokół osi, tor lotu bez zmian. */
  barrel(dir) { if (this.vb) return false; this.vb = dir; this.vt = 0; return true; }
  /** Zwraca 'crash' przy zderzeniu. expert = pełna kontrola przechylenia. */
  step(dt, expert, draft, ghost) {
    if (this.secrets && this.secrets.follow(this) === 'veil') this.veil = true;
    const I = this.input, v = this.speed; f.copy(this.vel).divideScalar(v); u.copy(this.up).addScaledVector(f, -this.up.dot(f)).normalize(); r.crossVectors(f, u);
    const K = this.k, nMax = clamp((v / (50 - 24 * this.sub)) ** 2, 2, 15.8 - 6 * this.sub) * K.turn, pMax = 4.7 * K.roll; let rollRate;
    // drążek: sprężyna krytycznie tłumiona, więc klawisz daje płynny ruch zamiast skoku
    const spring = (x, vx, to, w) => { const e = Math.exp(-w * dt), d = x - to, c = vx + w * d; return [to + (d + c * dt) * e, (vx - w * c * dt) * e]; };
    [this.ax, this.vx] = spring(this.ax, this.vx, I.x, Math.abs(I.x) > Math.abs(this.ax) ? 12.5 : 10); [this.ay, this.vy] = spring(this.ay, this.vy, I.y, 11);
    if (expert) {
      const want = this.ax * pMax; this.p += (want - this.p) * (1 - Math.exp(-dt * 6.5)); rollRate = this.p; this.tb = null; this.pa = 0;
      const nT = this.ay >= 0 ? 1 + this.ay * (nMax - 1) : 1 + this.ay * 4; this.n += (clamp(nT * (Math.abs(this.ay) < .03 ? clamp(u.y, .2, 1) : 1), -3, nMax) - this.n) * (1 - Math.exp(-dt * 7)); acc.copy(u).multiplyScalar(this.n * G).addScaledVector(r, I.yaw * 14);
    } else {
      // asysta: gracz zadaje skręt, maszyna najpierw się przechyla, potem „ciągnie”; zakręt bierze się z siły nośnej
      rh.crossVectors(f, UP).normalize(); uh.crossVectors(rh, f); const lim = nMax * G * .97, gam = Math.asin(clamp(f.y, -1, 1)), want = this.ay * (this.ay < 0 ? 1.02 : .74), cx = Math.sign(this.ax) * Math.abs(this.ax) ** 1.18;
      const aL = cx * Math.min(lim, 155 * K.turn) + I.yaw * 12, aV = clamp((want - gam) * 3.8 * v, -240, 124) + G * Math.cos(gam); L.copy(rh).multiplyScalar(aL).addScaledVector(uh, aV); const push = clamp(-this.ay, 0, 1), len = L.length(); if (len > lim * (1 + .65 * push)) L.multiplyScalar(lim * (1 + .65 * push) / len);
      const phi = Math.atan2(L.dot(rh), Math.max(L.dot(uh), 8 + Math.abs(aL) * .15)), cur = Math.atan2(u.dot(rh), u.dot(uh)), wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)); this.tb = this.tb === null ? cur : wrap(this.tb + wrap(phi - this.tb) * (1 - Math.exp(-dt * 12))); const e = wrap(this.tb - cur);
      // przechylenie narasta i wygasa łagodnie: ograniczone jest przyspieszenie obrotu, a nie tylko jego prędkość
      const pw = Math.sign(e) * Math.min(pMax * .88, Math.sqrt(2 * 17 * K.roll * Math.abs(e)) * .85, Math.abs(e) * 5.6), am = 25 * K.roll; this.pa += (clamp((pw - this.p) * 14, -am, am) - this.pa) * (1 - Math.exp(-dt * 30)); this.p += this.pa * dt; rollRate = this.p;
      const nT = clamp(L.dot(u) / G, -3.2 - 18 * push, nMax); this.n += (nT - this.n) * (1 - Math.exp(-dt * 14)); acc.copy(u).multiplyScalar(this.n * G); tmp.copy(L).sub(acc); acc.addScaledVector(tmp, .30);
    }
    const aT = clamp(this.n * 1.0 * (230 / Math.max(150, v)) ** 1.2, -4, 14) * Math.PI / 180; this.alpha += (aT - this.alpha) * (1 - Math.exp(-dt * 9)); this.beta += (I.yaw * .07 + this.p * .010 - this.beta) * (1 - Math.exp(-dt * 6));
    this.roll += (rollRate / pMax - this.roll) * Math.min(1, dt * 10); this.pitch += ((this.n - 1) / 13 - this.pitch) * Math.min(1, dt * 8);
    // ciąg i opór
    const abOn = I.ab > .3 && this.fuel > 0 && !I.brake; this.ab = abOn ? 1 : 0; if (abOn) this.fuel = Math.max(0, this.fuel - dt * 14); if (!this.fuel && I.ab > .3) this.dry = .4; this.dry = Math.max(0, (this.dry ?? 0) - dt); if (this.dry) this.ab = 0;
    const T1 = (this.ab ? 78 : 38) * K.accel, thrust = I.brake ? 4 : T1, vm = (this.ab ? AB_MAX : CRUISE) * K.speed, base = T1 / (vm * vm); let drag = (base * (1 - draft * .16) + (I.brake ? .00105 : 0)) * v * v + Math.max(0, this.n * this.n - 4) * .062;
    if (this.over > 0) drag += 16;
    // nurkowanie: im stromiej w dół, tym mocniej maszyna się rozpędza; wyprowadzenie oddaje część prędkości
    this.dive += (clamp((-f.y - .12) / .55, 0, 1) - this.dive) * (1 - Math.exp(-dt * 6)); drag -= clamp(-f.y, -.3, 1) * 26 * (1 - this.sub);
    // woda: opór i wypór rosną z zanurzeniem, płaskie zejście kończy się ślizgiem
    const river = this.w.height(this.pos.x, this.pos.z) < -.5, dep = river ? clamp((1 - this.pos.y) / 2.4, 0, 1) : 0; this.sub = dep; drag += dep * Math.min(150, .0040 * v * v); let lift = dep * 12.6;
    this.skim = river && this.pos.y < 3 && dep < .95 ? clamp(1 - this.pos.y / 3, 0, 1) * (1 - Math.max(0, dep - .6) * 2) : 0; if (this.skim > 0 && this.vel.y < 1 && I.y > -.35 && f.y > -.34) { lift += this.skim * 105 * Math.min(1, (v / 190) ** 2); drag += this.skim * 5; }
    if (river && this.pos.y > -.4 && this.pos.y < 4.5 && Math.abs(I.y) < .3 && Math.abs(f.y) < .16) lift += clamp((.9 - this.pos.y) * 24 - this.vel.y * 8, -70, 70); // bez ruchu drążka maszyna trzyma się tafli
    f.multiplyScalar(thrust - drag); acc.add(f).addScaledVector(UP, lift - G); this.acc.copy(acc);
    this.vel.addScaledVector(acc, dt); this.speed = this.vel.length(); this.minV = dep > .05 ? 48 : Math.min(120, this.minV + dt * 62); if (this.speed < this.minV) { this.vel.multiplyScalar(this.minV / this.speed); this.speed = this.minV; }
    f.copy(this.vel).normalize(); qd.setFromAxisAngle(f, rollRate * dt); this.up.copy(u).applyQuaternion(qd); if (this.vb) { this.vt += dt / (.78 / K.roll); const t = Math.min(1, this.vt); this.vroll = this.vb * 6.2832 * (t * t * (3 - 2 * t)); if (t >= 1) { this.vb = 0; this.vroll = 0; } } this.orient();
    const sub = Math.ceil(this.speed * dt / 2.2), h = dt / sub; this.scrape = Math.max(0, this.scrape - dt * 3);
    for (let i = 0; i < sub; i++) { this.pos.addScaledVector(this.vel, h); if (!this.cave) T.project(this.pos.x, this.pos.z, this.pro.i, this.pro, 4); if (this.collide(ghost)) return 'crash'; }
    // przejście przez powierzchnię: uderzenie zależy od kąta, a zdarzenie `surf` odbiera grafika i dźwięk
    if (!this.inW && river && this.pos.y < .2) { this.inW = true; const vy = -this.vel.y, slam = clamp((vy - 14) / 110, 0, 1); this.surf = { out: false, k: clamp(.35 + vy / 75, .35, 1.6) }; this.vel.multiplyScalar(1 - .34 * slam); this.vel.y *= 1 - .45 * slam; this.speed = this.vel.length(); }
    else if (this.inW && (this.pos.y > 1.5 || !river)) { this.inW = false; if (this.pos.y > 1) this.surf = { out: true, k: clamp(.3 + this.vel.y / 45, .3, 1.35) }; }
    // muśnięcie skrzydłem albo ślizg są bezpieczne, ale maszyna całkiem pod wodą (albo uderzająca w nią stromo) się rozpada
    this.deep = river && this.pos.y < -2.2 ? this.deep + dt : 0; if (!ghost && (this.deep > .1 || (river && this.pos.y < -.6 && this.vel.y < -46))) { this.hitKind = 'water'; this.hitPt = 0; this.hitN = new V3(0, 1, 0); return 'crash'; }
    // za wysoko albo poza kanionem
    const out = !this.cave && (this.pos.y > T.rim(this.pro.s) + 55 || Math.abs(this.pro.u) > T.width(this.pro.s) + 230); this.over = out ? this.over + dt : Math.max(0, this.over - dt * 2); if (this.over > 14) return 'crash'; // zwykle wcześniej trafia rakieta (sam.js)
    return null;
  }
  collide(ghost) {
    let near = 60; r.set(1, 0, 0).applyQuaternion(this.q); u.set(0, 1, 0).applyQuaternion(this.q); f.set(0, 0, -1).applyQuaternion(this.q);
    for (let pi = 0; pi < this.pts.length; pi++) { const [x, y, z, rad] = this.pts[pi];
      P.copy(this.pos).addScaledVector(r, x).addScaledVector(u, y).addScaledVector(f, z); const h = this.w.height(P.x, P.z), gap = P.y - rad - h;
      if (gap < 0) {
        this.w.normal(P.x, P.z, nrm); const vn = this.vel.dot(nrm);
        if (!ghost && vn < -.33 * this.speed && vn < -24) { this.hitPt = pi; this.hitN = nrm.clone(); return true; } // stromo w skałę: wybuch; pod małym kątem: otarcie
        if (vn < 0) { this.vel.addScaledVector(nrm, -vn * 1.25); this.vel.multiplyScalar(ghost ? 1 : .985); this.speed = this.vel.length(); }
        this.pos.addScaledVector(nrm, Math.min(3, -gap * Math.max(.25, nrm.y) + .05)); this.scrape = 1; this.scrapeAt = P.clone(); this.wet = h < 0;
      } else near = Math.min(near, h < 0 && P.y > 0 ? P.y - rad : gap);
      if (this.w.ceil) { const raw = this.w.hole; this.w.hole = null; const top = this.w.ceil(P.x, P.z, this.w.height(P.x, P.z)); this.w.hole = raw; if (P.y + rad > top) { if (!ghost && this.vel.y > .30 * this.speed) { this.hitPt = pi; this.hitN = new V3(0, -1, 0); return true; } if (this.vel.y > 0) this.vel.y *= -.25; this.pos.y -= Math.min(3, P.y + rad - top + .05); this.scrape = 1; this.scrapeAt = P.clone(); } else near = Math.min(near, top - P.y - rad); }
      if (!ghost && !this.cave) { const it = this.c.hit(P, rad, this.pro.s, this.pro.u); if (it) { this.hitKind = it.kind; this.hitPt = pi; this.hitN = null; return true; } }
    }
    // bliskość ścian po bokach (premia za nisko i blisko)
    for (const e of [-1, 1]) for (const d of [14, 24]) { P.copy(this.pos).addScaledVector(rh.set(-this.vel.z, 0, this.vel.x).normalize(), e * d); if (this.w.height(P.x, P.z) > this.pos.y) near = Math.min(near, d - 5); if (!ghost && !this.cave && this.c.hit(P, 2, this.pro.s, this.pro.u + e * d)) near = Math.min(near, d - 5); }
    this.near = near; return false;
  }
}
