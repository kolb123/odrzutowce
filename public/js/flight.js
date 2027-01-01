// Model lotu: nośność prostopadła do skrzydeł, opór, opór indukowany, grawitacja, ograniczenie przeciążeń.
import * as THREE from 'three';
import { track as T } from './world.js';
import { room, ARENA } from './terrain.js';

const AHEAD = {}, BANK = 1.40, G = 9.81, V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const CRUISE = 240, AB_MAX = 350;
const f = new V3(), r = new V3(), u = new V3(), rh = new V3(), uh = new V3(), acc = new V3(), tmp = new V3(), nrm = new V3(), P = new V3(), m = new THREE.Matrix4(), qd = new THREE.Quaternion();

export class Flight {
  constructor(world, course) {
    this.w = world; this.c = course; this.pos = new V3(); this.vel = new V3(); this.acc = new V3(); this.q = new THREE.Quaternion(); this.up = new V3(0, 1, 0);
    this.input = { x: 0, y: 0, ab: 0, brake: 0, yaw: 0, hold: false }; this.pro = { i: 0, s: 0, u: 0 }; this.setJet(null, null); this.reset(0, 0, 36, CRUISE);
  }
  /** Osiągi i punkty kolizji konkretnej maszyny. */
  setJet(spec, meta) { this.k = spec ?? { speed: 1, accel: 1, turn: 1, roll: 1 }; const h = meta?.half ?? 6.4, a = meta?.nose ?? 9.5, b = meta?.tail ?? 8.5, t = meta?.tip ?? [6.4, 0, 3]; this.pts = [[0, 0, 0, 1], [0, -.1, a - 1.4, .45], [-h + .25, t[1], -t[2] + .8, .35], [h - .25, t[1], -t[2] + .8, .35], [0, .2, -b + 1.4, .9]]; }
  reset(s, u, y, speed) {
    const o = T.at(s, {}); this.pos.set(o.x + o.rx * u, y, o.z + o.rz * u); this.vel.set(o.tx, 0, o.tz).multiplyScalar(speed); this.up.set(0, 1, 0); this.speed = speed; this.n = 1; this.nCmd = 1; this.ax = this.ay = 0; this.ab = 0; this.roll = this.pitch = 0; this.p = this.pr = this.vx = this.vy = this.alpha = this.beta = 0; this.acc.set(0, 0, 0); this.bank = 0; this.keep = 0; this.hold = this.side = this.turned = this.spin = this.idle = 0; this.rolls ??= 0;
    this.resets = (this.resets ?? 0) + 1; this.lf = G; this.rud = 0; this.inv = false; this.load = 0; this.sub = this.skim = this.dive = 0; this.deep = 0; this.inW = false; this.minV = 120; this.fuel ??= 60; this.dead = 0; this.near = 99; this.scrape = 0; this.over = 0; T.project(this.pos.x, this.pos.z, -1, this.pro); this.orient();
  }
  /** Start w dowolnym miejscu mapy: pozycja i kierunek lotu. */
  place(pos, dir, speed) { this.reset(0, 0, pos.y, speed); this.pos.copy(pos); this.vel.copy(dir).normalize().multiplyScalar(speed); T.project(pos.x, pos.z, -1, this.pro); this.orient(); }
  orient() { // dziób = kierunek lotu + kąt natarcia
    f.copy(this.vel).normalize(); u.copy(this.up).addScaledVector(f, -this.up.dot(f)).normalize(); this.up.copy(u); r.crossVectors(f, u); m.makeBasis(r, u, tmp.copy(f).negate()); this.q.setFromRotationMatrix(m); qd.setFromAxisAngle(tmp.set(1, 0, 0), this.alpha); this.q.multiply(qd); qd.setFromAxisAngle(tmp.set(0, 1, 0), -this.beta); this.q.multiply(qd);
  }
  /** Zwraca 'crash' przy zderzeniu. expert = pełna kontrola przechylenia. */
  step(dt, expert, draft, ghost) {
    if (this.secrets && this.secrets.follow(this) === 'veil') this.veil = true;
    const I = this.input, v = this.speed; f.copy(this.vel).divideScalar(v); u.copy(this.up).addScaledVector(f, -this.up.dot(f)).normalize(); r.crossVectors(f, u);
    const K = this.k, nMax = clamp((v / (46 - 20 * this.sub)) ** 2, 2, 9 - 2 * this.sub) * K.turn, pMax = (ARENA ? 3.8 : 3.1) * K.roll; let rollRate; // jak prawdziwy myśliwiec: do 9 g, ok. 180 stopni na sekundę
    // drążek: sprężyna krytycznie tłumiona, więc klawisz daje płynny ruch zamiast skoku
    const spring = (x, vx, to, w) => { const e = Math.exp(-w * dt), d = x - to, c = vx + w * d; return [to + (d + c * dt) * e, (vx - w * c * dt) * e]; };
    [this.ax, this.vx] = spring(this.ax, this.vx, I.x, Math.abs(I.x) > Math.abs(this.ax) ? 6.5 : 8); [this.ay, this.vy] = spring(this.ay, this.vy, I.y, I.hold ? ARENA ? 20 : 11 : 7);
    if (I.aim) {
      // Celowanie myszą: gracz pokazuje kierunek, a instruktor sam przechyla maszynę, ciągnie i kontruje, aż dziób trafi w celownik.
      // Małe poprawki robi na płasko, duże w przechyle; gdy cel jest głęboko pod spodem, odwraca maszynę na plecy. A/D przejmuje sam przechył.
      const aMax = (ARENA ? clamp(v, 105, 172) * (I.brake ? 1.15 : 1) : clamp(v * .84, 58, 122) * (I.brake ? 1.18 : 1)) * K.turn, A = 17 * K.roll; rh.crossVectors(f, UP); const flat = rh.length(); if (flat > .05) rh.divideScalar(flat); else rh.copy(r); uh.crossVectors(rh, f); P.copy(I.aim);
      if (!expert && !this.cave) { const q0 = v * .9, low = Math.max(0, this.w.height(this.pos.x, this.pos.z), this.w.height(this.pos.x + f.x * q0, this.pos.z + f.z * q0)), sink = -Math.sqrt(aMax * Math.max(0, this.pos.y - low - 4)) / v; if (P.y < sink) { P.y = Math.max(sink, -1); P.normalize(); } } // nurkuje najwyżej tak stromo, żeby zdążyć wyrównać
      const c = clamp(f.dot(P), -1, 1), ang = Math.acos(c); tmp.copy(P).addScaledVector(f, -c); if (tmp.lengthSq() > 1e-8) tmp.normalize(); else if (c < 0) tmp.copy(u); else tmp.set(0, 0, 0); tmp.multiplyScalar(Math.min(aMax, ang * 2.8 * v)).addScaledVector(uh, G * flat);
      this.inv = this.inv ? ang > .2 : ang > .5; const lx = tmp.dot(rh), ly = tmp.dot(uh), fl = G * 1.3 * flat; P.copy(rh).multiplyScalar(Math.sign(lx) * Math.max(0, Math.abs(lx) - 7)).addScaledVector(uh, this.inv ? ly : Math.max(ly, fl)); let e = Math.atan2(P.dot(r), P.dot(u)); if (Math.abs(e) > 2.8 && Math.abs(this.p) > .2) e = Math.abs(e) * Math.sign(this.p);
      const pw = I.x ? I.x * pMax : Math.sign(e) * Math.min(pMax, Math.sqrt(2 * A * Math.abs(e)) * .75, Math.abs(e) * 6.5) * clamp(P.length() / 6, 0, 1); this.p += clamp((pw - this.p) * (1 - Math.exp(-dt * 16)), -A * 1.7 * dt, A * 1.7 * dt); rollRate = this.p; this.bank = null;
      const k = 1 - Math.exp(-dt * 11); this.lf += (clamp(tmp.dot(u), this.inv ? 0 : -42, aMax + G) - this.lf) * k; this.rud += (clamp(tmp.dot(r), -13, 13) - this.rud) * k; this.load = Math.abs(this.lf); acc.copy(u).multiplyScalar(this.lf).addScaledVector(r, this.rud + I.yaw * 12);
      let keep = 0; if (!ARENA && !this.cave && !this.over) { const q = T.project(this.pos.x + this.vel.x * 1.4, this.pos.z + this.vel.z * 1.4, this.pro.i, AHEAD, 70), b = Math.sign(q.u); keep = -b * clamp((Math.abs(q.u) - room(q.s, b) + 32) * .8, 0, 26); } this.keep += (keep - this.keep) * (1 - Math.exp(-dt * 4)); acc.addScaledVector(rh, this.keep);
      this.n += (clamp(this.lf / G * (ARENA ? .46 : .74) + (ARENA ? .54 : .26), -9, 9.4) - this.n) * (1 - Math.exp(-dt * 12)); this.ax = clamp(this.p / pMax, -1, 1); this.ay = clamp((this.lf - G) / aMax, -1, 1); this.vx = this.vy = 0;
    } else if (expert) {
      const want = this.ax * pMax; this.p += (want - this.p) * (1 - Math.exp(-dt * 4)); rollRate = this.p; this.bank = null;
      const nT = this.ay >= 0 ? 1 + this.ay * (nMax - 1) : 1 + this.ay * 4; this.n += (clamp(nT * (Math.abs(this.ay) < .03 ? clamp(u.y, .2, 1) : 1), -3, nMax) - this.n) * (1 - Math.exp(-dt * 4.5)); acc.copy(u).multiplyScalar(this.n * G).addScaledVector(r, I.yaw * 14);
    } else if (I.hold) {
      // Klawiatura i pad: swobodny lot jak w symulatorach. A/D obraca bez ograniczeń (beczki, lot na plecach), puszczone zostawia maszynę
      // w tej pozycji. W/S działa względem kabiny: w przechyle „do siebie” to ostry skręt, na plecach ciągnie w stronę ziemi.
      const A = 17 * K.roll, e = Math.sign(I.x); rh.crossVectors(f, UP); const flat = rh.length(); if (flat > .05) rh.divideScalar(flat); else rh.copy(r); uh.crossVectors(rh, f); const cur = Math.atan2(u.dot(rh), u.dot(uh)), gam = Math.asin(clamp(f.y, -1, 1)); let pw = 0;
      if (e) { this.hold = e === this.side ? this.hold + dt : 0; this.side = e; this.bank = null; pw = I.x * pMax * (1 + .42 * clamp((this.hold - .4) / .5, 0, 1)); } // dłużej trzymany klawisz kręci szybciej
      else { this.side = 0;
        if (this.bank === null) { const q = cur + this.p * .07, out = Math.abs(q) < .07 || (Math.abs(q) < .26 && this.p * cur <= 0), back = Math.PI - Math.abs(q); this.bank = out ? 0 : back < .20 ? Math.PI : NaN; } // blisko poziomu (albo pleców) sama dociąga do równego lotu
        if (this.bank === this.bank && Math.abs(f.y) < .55 && Math.abs(this.ay) < .5) { let d = this.bank - cur; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); pw = clamp(d * 5, -1.6, 1.6); } else if (Math.abs(f.y) >= .55) this.bank = NaN; }
      this.p += clamp((pw - this.p) * (1 - Math.exp(-dt * 18)), -A * 1.7 * dt, A * 1.7 * dt); rollRate = this.p;
      // ruch zadany: bez drążka tor jest prosty, a sam przechył daje łagodny skręt; drążek dokłada siłę wzdłuż pionu kabiny
      const s = Math.sin(cur), side = Math.abs(u.y), pull = this.ay * (ARENA ? clamp(v, 105, 172) * (I.brake ? 1.15 : 1) : clamp(v * .84, 58, 122) * (I.brake ? 1.18 : 1) * (1 - .38 * clamp((side - .8) / .15, 0, 1))) * K.turn / G, // W i S skręcają tak samo mocno; hamulec i mała prędkość zacieśniają zakręt, a w locie poziomym ruch góra-dół jest spokojniejszy
        rise = ARENA ? 1 : clamp((side - .26) / .48, 0, 1); // w dużym przechyle skręt jest płaski: maszyna nie ucieka w górę ani w dół
      this.load = Math.abs(pull * this.ay) * G; acc.copy(rh).multiplyScalar(s * (ARENA ? 4 : 11) * (1 - Math.abs(this.ay)) * flat); tmp.copy(u).multiplyScalar(pull * G); tmp.y *= rise; acc.add(tmp);
      const trim = Math.abs(gam) < (ARENA ? .04 : .32) ? Math.max(1 - Math.abs(this.ay) / .12, 1 - rise) : 0; if (trim > 0) acc.addScaledVector(uh, clamp(-gam * 1.1 * v, -15, 15) * trim); // mały kąt wznoszenia sam wygasa, duży zostaje
      // pomoc przy ziemi: łagodne opadanie zostanie zatrzymane, ale prawdziwe nurkowanie z drążkiem kończy się zderzeniem
      if (!this.cave) { const q0 = v * .9, low = Math.max(0, this.w.height(this.pos.x, this.pos.z), this.w.height(this.pos.x + f.x * q0, this.pos.z + f.z * q0)), sink = Math.max(0, -this.vel.y), need = sink * sink / (2 * Math.max(2, this.pos.y - low - 4)); if (need > 7) acc.y += Math.min(need * 1.1, 44) * (acc.y < -14 ? .25 : 1); }
      let keep = 0; if (!ARENA && !this.cave && !this.over) { const q = T.project(this.pos.x + this.vel.x * 1.4, this.pos.z + this.vel.z * 1.4, this.pro.i, AHEAD, 70), b = Math.sign(q.u); keep = -b * clamp((Math.abs(q.u) - room(q.s, b) + 32) * .8, 0, 26); } this.keep += (keep - this.keep) * (1 - Math.exp(-dt * 4)); acc.addScaledVector(rh, this.keep * (1 - .8 * Math.abs(this.ay)) + I.yaw * 9);
      acc.y += G; this.n += (clamp(acc.dot(u) / G * (ARENA ? .46 : .74) + (ARENA ? .54 : .26), -9, 9.4) - this.n) * (1 - Math.exp(-dt * 12));
    } else {
      // mysz i autopilot: komputer pokładowy jak w prawdziwym myśliwcu: drążek obraca maszynę, a puszczony drążek trzyma przechył bez kiwania.
      // Siła nośna sama dobiera się tak, żeby lot w zakręcie był równy; drążek na siebie w przechyle zacieśnia zakręt.
      rh.crossVectors(f, UP).normalize(); uh.crossVectors(rh, f); const gam = Math.asin(clamp(f.y, -1, 1)); let want = this.ay * (this.ay < 0 ? .62 : .54);
      // pilnowanie wysokości: nurkowanie najwyżej tak strome, żeby zdążyć wyrównać; drążek do oporu pozwala wejść w wodę
      const cb = Math.max(.13, u.dot(uh)), q0 = v * .9, low = this.cave ? -1e3 : Math.max(0, this.w.height(this.pos.x, this.pos.z), this.w.height(this.pos.x + f.x * q0, this.pos.z + f.z * q0)), high = Math.max(0, this.pos.y - low - 4);
      if (want < 0) { const full = clamp((-this.ay - .85) / .15, 0, 1), pull = clamp((cb * nMax - Math.cos(gam)) * G * .6, 2, 46); want = Math.max(want, -Math.sqrt(2 * pull * high) / v * (1 + .2 * full) - .09 * full); }
      // największy przechył, przy którym skrzydła zdążą jeszcze zatrzymać opadanie przed ziemią
      const sink = Math.max(0, -this.vel.y), BK = Math.min(BANK, Math.acos(clamp((Math.cos(gam) * G + sink * sink / (2 * Math.max(2, high))) / (nMax * G * .9), 0, .97)));
      const cur = Math.atan2(u.dot(rh), u.dot(uh)), A = 15 * K.roll; let pw;
      { const c = Math.sign(this.ax) * Math.abs(this.ax) ** 1.25, e = clamp(Math.sign(c) * Math.min(BANK, Math.atan(Math.abs(c) * 74 * K.turn / G)), -BK, BK) - cur; pw = Math.sign(e) * Math.min(pMax, Math.sqrt(2 * A * Math.abs(e)) * .75, Math.abs(e) * 7); } // wychylenie zadaje przechył wprost
      this.p += clamp((pw - this.p) * (1 - Math.exp(-dt * 16)), -A * 1.6 * dt, A * 1.6 * dt); rollRate = this.p;
      const push = clamp(-this.ay, 0, 1), aV = clamp((want - gam) * 2.7 * v, -72, 76), lev = Math.cos(gam) / cb, flat = clamp((cb - .5) / .35, 0, 1);
      // w mocnym przechyle poprawki wysokości nie mogą rozbujać zakrętu: oddanie drążka tylko go luzuje, a samo trzymanie wysokości prawie go nie zmienia
      const nLo = lev * (this.ay < -.05 ? .5 : .68), nHi = this.ay > .05 ? lev + (nMax - lev) * this.ay : lev * 1.4, nT = clamp((aV / G + Math.cos(gam)) / cb, nLo + (-2.5 - 4 * push - nLo) * flat, Math.min(nMax, nHi + (nMax - nHi) * flat)); this.n += (nT - this.n) * (1 - Math.exp(-dt * 9)); acc.copy(u).multiplyScalar(this.n * G);
      // gdy tor lotu za 1,4 s kończy się na ścianie, maszyna lekko się od niej odsuwa (bez zmiany przechyłu)
      let keep = 0; if (!ARENA && !this.cave && !this.over) { const q = T.project(this.pos.x + this.vel.x * 1.4, this.pos.z + this.vel.z * 1.4, this.pro.i, AHEAD, 70), e = Math.sign(q.u); keep = -e * clamp((Math.abs(q.u) - room(q.s, e) + 32) * .8, 0, 26); } this.keep += (keep - this.keep) * (1 - Math.exp(-dt * 4)); acc.addScaledVector(rh, this.keep + I.yaw * 9);
    }
    // licznik beczek dla tricks.js: pełny obrót w jedną stronę, także z krótką przerwą; zawrócenie albo dłuższy postój zaczyna od nowa
    { const w = Math.abs(this.p), e = Math.sign(this.p); this.idle = w < .3 ? this.idle + dt : 0; if (this.idle > .8 || (w > .25 && e !== this.spin)) { this.turned = 0; this.spin = e; } this.turned += w * dt; if (this.turned > 5.9) { this.turned -= 2 * Math.PI; this.rolls++; } }
    const aT = clamp(this.n * 1.0 * (230 / Math.max(150, v)) ** 1.2, -4, 14) * Math.PI / 180; this.alpha += (aT - this.alpha) * (1 - Math.exp(-dt * 9)); this.beta += (I.yaw * .07 + this.p * .010 - this.beta) * (1 - Math.exp(-dt * 6));
    this.roll += (rollRate / pMax - this.roll) * Math.min(1, dt * 10); this.pitch += ((this.n - 1) / 8 - this.pitch) * Math.min(1, dt * 8);
    // ciąg i opór
    const abOn = I.ab > .3 && this.fuel > 0 && !I.brake; this.ab = abOn ? 1 : 0; if (abOn) this.fuel = Math.max(0, this.fuel - dt * 14); if (!this.fuel && I.ab > .3) this.dry = .4; this.dry = Math.max(0, (this.dry ?? 0) - dt); if (this.dry) this.ab = 0;
    const T1 = (this.ab ? 60 : 30) * K.accel, thrust = I.brake ? 4 : this.ab ? T1 : T1 * (I.thr ?? 1), vm = (this.ab ? AB_MAX : CRUISE) * K.speed, base = T1 / (vm * vm); let drag = (base * (1 - draft * .16) + (I.brake ? .00105 : 0)) * v * v + Math.max(0, this.n * this.n - 4) * .10;
    if (this.over > 0) drag += 16;
    // nurkowanie: im stromiej w dół, tym mocniej maszyna się rozpędza; wyprowadzenie oddaje część prędkości
    this.dive += (clamp((-f.y - .12) / .55, 0, 1) - this.dive) * (1 - Math.exp(-dt * 6)); drag -= clamp(-f.y, -.3, 1) * 26 * (1 - this.sub);
    // woda: opór i wypór rosną z zanurzeniem, płaskie zejście kończy się ślizgiem
    const river = this.w.height(this.pos.x, this.pos.z) < -.5, dep = river ? clamp((1 - this.pos.y) / 2.4, 0, 1) : 0; this.sub = dep; drag += dep * Math.min(150, .0040 * v * v); let lift = dep * 12.6;
    this.skim = river && this.pos.y < 3 && dep < .95 ? clamp(1 - this.pos.y / 3, 0, 1) * (1 - Math.max(0, dep - .6) * 2) : 0; if (this.skim > 0 && this.vel.y < 1 && I.y > -.35 && f.y > -.34) { lift += this.skim * 105 * Math.min(1, (v / 190) ** 2); drag += this.skim * 5; }
    if (river && this.pos.y > -.4 && this.pos.y < 4.5 && Math.abs(I.y) < .3 && Math.abs(f.y) < .16) lift += clamp((.9 - this.pos.y) * 24 - this.vel.y * 8, -70, 70); // bez ruchu drążka maszyna trzyma się tafli
    f.multiplyScalar(thrust - drag); acc.add(f).addScaledVector(UP, lift - G); this.acc.copy(acc);
    this.vel.addScaledVector(acc, dt); this.speed = this.vel.length(); this.minV = dep > .05 ? 48 : Math.min(120, this.minV + dt * 62); if (this.speed < this.minV) { this.vel.multiplyScalar(this.minV / this.speed); this.speed = this.minV; }
    f.copy(this.vel).normalize(); qd.setFromAxisAngle(f, rollRate * dt); this.up.copy(u).applyQuaternion(qd); this.orient();
    const sub = Math.ceil(this.speed * dt / 2.2), h = dt / sub; this.scrape = Math.max(0, this.scrape - dt * 3);
    for (let i = 0; i < sub; i++) { this.pos.addScaledVector(this.vel, h); if (!this.cave) T.project(this.pos.x, this.pos.z, this.pro.i, this.pro, 4); if (this.collide(ghost)) return 'crash'; }
    // przejście przez powierzchnię: uderzenie zależy od kąta, a zdarzenie `surf` odbiera grafika i dźwięk
    if (!this.inW && river && this.pos.y < .2) { this.inW = true; const vy = -this.vel.y, slam = clamp((vy - 14) / 110, 0, 1); this.surf = { out: false, k: clamp(.35 + vy / 75, .35, 1.6) }; this.vel.multiplyScalar(1 - .34 * slam); this.vel.y *= 1 - .45 * slam; this.speed = this.vel.length(); }
    else if (this.inW && (this.pos.y > 1.5 || !river)) { this.inW = false; if (this.pos.y > 1) this.surf = { out: true, k: clamp(.3 + this.vel.y / 45, .3, 1.35) }; }
    // muśnięcie skrzydłem albo ślizg są bezpieczne, ale maszyna całkiem pod wodą (albo uderzająca w nią stromo) się rozpada
    this.deep = river && this.pos.y < -2.2 ? this.deep + dt : 0; if (!ghost && (this.deep > .1 || (river && this.pos.y < -.6 && this.vel.y < -46))) { this.hitKind = 'water'; this.hitPt = 0; this.hitN = new V3(0, 1, 0); return 'crash'; }
    // za wysoko albo poza kanionem
    const out = ARENA ? this.pos.y > 2400 || Math.max(Math.abs(this.pos.x), Math.abs(this.pos.z)) > 4700 : !this.cave && (this.pos.y > T.rim(this.pro.s) + 55 || Math.abs(this.pro.u) > T.width(this.pro.s) + 230); this.over = out ? this.over + dt : Math.max(0, this.over - dt * 2); if (this.over > (ARENA ? 20 : 14)) return 'crash'; // zwykle wcześniej trafia rakieta (sam.js)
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
