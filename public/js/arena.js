// Walka na mapie z polami: karabin, rakiety, celownik, życie, tabela zestrzeleń i radar. W pętli gry zastępuje obronę przeciwlotniczą (sam.js).
// Trafienia z karabinu liczy strzelec, rakiety ten, w kogo lecą (w boty: strzelec), a limitów i życia pilnuje serwer (class Arena).
import * as THREE from 'three';
import { EDGE } from './fields.js';
import { noise } from './terrain.js';
import { lab } from './keys.js';

const V3 = THREE.Vector3, A = new V3(), B = new V3(), C = new V3(), L = new V3(), D = new V3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), Z = new V3(0, 0, 1), ONE = new V3(1, 1, 1), R = () => Math.random() * 2 - 1, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const MUZZLE = 1050, RATE = .05, LIFE = 1.35, REACH = 1500, RELOAD = 30, LOCK_T = .8, LOCK_R = 3500, FIRE = [9, 4.6, 1.5], SMOKE = [.80, .79, .77];
const CSS = `
#cb{position:absolute;inset:0;pointer-events:none}#cb>*{position:absolute;left:0;top:0}#cb[hidden]{display:none}
#cb .ret{width:54px;height:54px;margin:-27px;border:2px solid #eafff2;border-radius:50%;opacity:.9}#cb .ret::before,#cb .ret::after{content:"";position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px;border-radius:50%;background:#eafff2}#cb .ret::after{width:74px;height:2px;margin:-1px -37px;border-radius:0;background:linear-gradient(90deg,#eafff2 12px,transparent 12px 62px,#eafff2 62px)}#cb .ret.on{border-color:#ff4b2e;box-shadow:0 0 14px rgba(255,75,46,.8)}
#cb .pip{width:18px;height:18px;margin:-9px;border:3px solid #ffd21e;border-radius:50%}#cb .pip.on{background:#ff4b2e;border-color:#ff4b2e}
#cb .box{width:58px;height:58px;margin:-29px;--t:#ff4b2e;background:linear-gradient(var(--t) 0 0) 0 0/16px 3px,linear-gradient(var(--t) 0 0) 0 0/3px 16px,linear-gradient(var(--t) 0 0) 100% 0/16px 3px,linear-gradient(var(--t) 0 0) 100% 0/3px 16px,linear-gradient(var(--t) 0 0) 0 100%/16px 3px,linear-gradient(var(--t) 0 0) 0 100%/3px 16px,linear-gradient(var(--t) 0 0) 100% 100%/16px 3px,linear-gradient(var(--t) 0 0) 100% 100%/3px 16px;background-repeat:no-repeat}
#cb .box.lock{--t:#ffd21e}#cb .box.lock.full{--t:#d8ff3e;outline:2px solid #d8ff3e;outline-offset:6px;border-radius:2px}#cb .box b{position:absolute;left:50%;top:-25px;transform:translateX(-50%);white-space:nowrap;font:700 15px Saira,sans-serif}#cb .box i{position:absolute;left:0;right:0;bottom:-12px;height:5px;background:rgba(20,15,12,.6)}#cb .box i::after{content:"";position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(var(--hp,1));background:#ff4b2e}#cb .box em{position:absolute;left:50%;bottom:-36px;transform:translateX(-50%);font:800 17px var(--head);color:#d8ff3e;white-space:nowrap}
#cb .arr{width:0;height:0;margin:-11px;border:11px solid transparent;border-left:22px solid #ff4b2e}#cb .hitm{left:50%;top:50%;width:34px;height:34px;margin:-17px;opacity:0;background:linear-gradient(45deg,transparent 46%,#fff 46% 54%,transparent 54%),linear-gradient(-45deg,transparent 46%,#fff 46% 54%,transparent 54%)}
#cb .arm{left:50%;top:auto;bottom:122px;transform:translateX(-50%);display:flex;gap:18px;align-items:center;font:700 17px Saira,sans-serif}#cb .hp{width:210px;height:12px;border-radius:3px;background:rgba(20,15,12,.6);overflow:hidden}#cb .hp i{display:block;height:100%;transform-origin:0 50%;background:#7dff8a}#cb .hp.low i{background:#ff4b2e}#cb .ms{display:flex;gap:7px}#cb .ms span{min-width:46px;padding:2px 8px;border-radius:4px;text-align:center;background:rgba(20,15,12,.55);color:#9b958c}#cb .ms span.fl{min-width:92px;white-space:nowrap}@media(max-width:800px){#hud.arena #lobby{bottom:190px}}#cb .ms span.ok{background:#d8ff3e;color:#14100e;text-shadow:none}
#cb .warn{left:50%;top:29%;transform:translateX(-50%);padding:7px 18px;border-radius:6px;background:#ff3a1e;color:#fff;text-shadow:none;font:800 26px/1.1 var(--head);white-space:nowrap}#cb .feed{left:28px;top:22px;margin:0;padding:0;list-style:none;display:grid;gap:4px;font:600 15px Saira,sans-serif}#cb .feed li{padding:3px 10px;border-radius:4px;background:rgba(20,15,12,.55);width:max-content}#cb .in{width:22px;height:22px;margin:-11px;border:3px solid #ffb02e;border-radius:50%}#cb .in::after{content:attr(data-d);position:absolute;left:28px;top:-2px;font:700 15px Saira,sans-serif;color:#ffd08a;white-space:nowrap}
#hud.arena #gate,#hud.arena #turn,#hud.arena #pos,#hud.arena #bestlap,#hud.arena #go,#hud.arena #lobby label[for=laps],#hud.arena #laps{display:none!important}#hud.arena #fpm{opacity:0}#hud.arena #board li{grid-template-columns:6px 1fr auto}#hud.arena #board b{display:none}#hud.arena #lobby{opacity:.9}#hud.arena.calm #lstate{display:none}
@media(max-height:640px){#cb .arm{bottom:92px}#cb .feed{top:12px}#hud.arena #tricks{display:none}}`;

export class Combat {
  /** c: wspólne obiekty gry z main.js (scene, world, parts, snd, net(), G, others, COLORS, flight(), me(), keys, mouse, note, style, down, cam). */
  constructor(c) {
    Object.assign(this, c); this.out = 0; this.live = []; this.fired = 0; this.evaded = false; this.hp = 100; this.alive = false; this.slots = [0, 0]; this.target = null; this.lock = 0; this.firing = false; this.fireT = 0; this.side = 1; this.hits = 0; this.hitT = 0; this.beep = 0; this.dodge = 0; this.rockets = new Map(); this.sparks = []; this.fl = [0, 0, 0]; this.flash = 0; this.seen = 0;
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); this.hud.classList.add('arena'); const el = this.el = document.createElement('div'); el.id = 'cb'; el.innerHTML = '<div class="box"><b></b><i></i><em></em></div><div class="arr"></div><div class="ret"></div><div class="pip"></div><div class="hitm"></div><div class="arm"><div class="hp"><i></i></div><div class="ms"><span></span><span></span><span class="fl"></span></div></div><div class="warn" role="alert" hidden></div><ul class="feed"></ul>'; this.hud.append(el); const q = s => el.querySelector(s); this.ui = { box: q('.box'), name: q('.box b'), lock: q('.box em'), arr: q('.arr'), ret: q('.ret'), pip: q('.pip'), hitm: q('.hitm'), hp: q('.hp'), bar: q('.hp i'), ms: [...el.querySelectorAll('.ms span')], warn: q('.warn'), feed: q('.feed') };
    this.N = 520; this.B = Array.from({ length: this.N }, () => ({ p: new V3(), v: new V3(), t: 0, own: false })); this.bi = 0; const tr = this.tr = new THREE.InstancedMesh(new THREE.CylinderGeometry(.11, .05, 1, 5, 1).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), this.N); tr.frustumCulled = false; tr.count = 0; tr.setColorAt(0, new THREE.Color(1, 1, 1)); this.scene.add(tr); this.own = new THREE.Color(9, 6.4, 2.2); this.foe = new THREE.Color(9, 2.6, 1.2);
    this.pool = this.models();
  }
  models() {
    const w = this.world, white = w.patch(new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: .45, metalness: .2 })), dark = w.patch(new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .5, metalness: .4 })), geo = [[new THREE.CylinderGeometry(.13, .13, 2.9, 14).rotateX(Math.PI / 2), white], [new THREE.ConeGeometry(.13, .5, 14).rotateX(-Math.PI / 2).translate(0, 0, -1.7), dark], [new THREE.BoxGeometry(.9, .03, .45).translate(0, 0, 1.15), dark], [new THREE.BoxGeometry(.03, .9, .45).translate(0, 0, 1.15), dark], [new THREE.BoxGeometry(.6, .03, .3).translate(0, 0, -.5), dark]];
    return Array.from({ length: 10 }, () => { const g = new THREE.Group(); for (const [a, m] of geo) g.add(new THREE.Mesh(a, m)); const f = new THREE.Mesh(new THREE.ConeGeometry(.22, 3, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 2.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5, 1.8), transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); g.add(f); g.scale.setScalar(1.5); g.visible = false; this.scene.add(g); return { g, f, on: false }; });
  }
  /** Odbiór zdarzeń z serwera. */
  listen(on) {
    on.hp = m => { if (m.id === this.net().id) { if (m.hp < this.hp - .5) { this.flash = 1; this.G.shake = Math.max(this.G.shake ?? 0, .35); this.snd.burst?.({ type: 'bandpass', q: 2.2, from: 2600, to: 500, vol: .8, len: .12 }); this.snd.burst?.({ from: 300, to: 60, vol: .9, len: .16 }); } this.hp = m.hp; if (m.hp === 100 && !m.by) this.alive = true; } else { const o = this.others.get(m.id); if (o) { if (m.hp < (o.hp ?? 100) && o.at) for (let i = 0; i < 2; i++) this.parts.sparks(A.copy(o.pose.pos).add(B.set(R() * 3, R(), R() * 3)), o.pose.vel, 3); o.hp = m.hp; } } };
    on.kill = m => this.fell(m);
    on.msl = m => this.rocket(m);
    on.mend = m => { const r = this.rockets.get(m.id); if (r) this.burst(r, m.hit); };
    on.ammo = m => { const t = performance.now() / 1000; this.slots = m.slots.map(s => s > 0 ? t + s : 0); this.fl = m.flares.map(s => s > 0 ? t + s : 0); };
    on.flr = m => this.drop(m.id);
  }
  who(id) { return id === this.net().id ? 'You' : this.room()?.players.find(p => p.id === id)?.name ?? 'Someone'; }
  fell(m) {
    const me = this.net().id, by = this.who(m.by), x = this.who(m.id), o = this.others.get(m.id); this.say(m.k === 'crash' && !m.by ? `${x} crashed` : `${by} ${m.k === 'missile' ? '➤' : '✕'} ${x}`, m.by === me ? '#d8ff3e' : m.id === me ? '#ff4b2e' : null);
    if (o) o.hp = 0; if (m.by === me && m.id !== me) { this.note(`${x} destroyed`, 1.8); this.style('Air kill', 600); [660, 880, 1320].forEach((f, i) => this.snd.tone(f, .16, .14, 'triangle', f, i * .07)); }
    if (m.id === me) { this.hp = 0; const was = this.alive; this.alive = false; if (was && !(this.G.dead > 0) && this.G.mode === 'fly') this.down(m.k === 'missile' ? 'sam' : 'shot', m.by ? by : ''); } if (this.target?.id === m.id) this.target = null;
  }
  say(text, color) { const li = document.createElement('li'); li.textContent = text; if (color) li.style.color = color; this.ui.feed.append(li); while (this.ui.feed.children.length > 5) this.ui.feed.firstChild.remove(); setTimeout(() => li.remove(), 7000); }
  /** Własne rozbicie (nie zestrzelenie). */
  crashed() { if (this.alive) { this.alive = false; this.net().send({ t: 'down' }); } this.lock = 0; this.firing = false; }
  /** Start z brzegu mapy w stronę środka, z dala od innych. */
  spawn(flight) {
    let best = null; for (let i = 0; i < 10; i++) { const a = Math.random() * 6.283, d = 2300 + Math.random() * 1300, x = Math.cos(a) * d, z = Math.sin(a) * d; let near = 1e9; for (const o of this.others.values()) if (o.at && !o.dead) near = Math.min(near, Math.hypot(o.pose.pos.x - x, o.pose.pos.z - z)); if (!best || near > best.near) best = { x, z, near }; }
    flight.place(A.set(best.x, this.world.height(best.x, best.z) + 330, best.z), B.set(-best.x, 0, -best.z), 240); flight.fuel = 100; this.hp = 100; this.net().send({ t: 'spawn' }); this.ask = .7; this.lock = 0; this.target = null;
  }
  foes() { const L = []; for (const o of this.others.values()) if (o.at && !o.dead && o.jet.group.visible) L.push(o); return L; }

  /** Punkt, w który trzeba celować, żeby pocisk spotkał się z celem. Zwraca kierunek w L i czas lotu. */
  lead(o, pos, vel) { let t = A.subVectors(o.pose.pos, pos).length() / MUZZLE; for (let i = 0; i < 3; i++) { L.subVectors(o.pose.pos, pos).addScaledVector(B.subVectors(o.pose.vel, vel), t).addScaledVector(o.pose.acc, .5 * t * t); t = L.length() / MUZZLE; } L.normalize(); return t; }
  shoot(p, v, own, color) { const b = this.B[this.bi = (this.bi + 1) % this.N]; b.p.copy(p); b.v.copy(v); b.t = LIFE; b.own = own; b.c = color; }

  /** Wołane co klatkę w miejscu sam.update(). Zwraca false: o śmierci decyduje serwer. */
  update(dt, s, cam) {
    const f = this.flight(), me = this.me(), G = this.G, on = s.active || (G.mode === 'fly' && !(G.dead > 0) && this.flying()), t = performance.now() / 1000, fw = C.copy(f.vel).normalize().clone(), pos = f.pos;
    if (on && (this.seen += dt) > 40 && !this.calm) { this.calm = true; this.hud.classList.add('calm'); } // ściągawka z klawiszami znika po chwili
    if (on && !this.alive && (this.ask = (this.ask ?? 0) - dt) <= 0) { this.ask = .7; this.net().send({ t: 'spawn' }); } // do skutku: połączenie mogło się jeszcze nie otworzyć
    this.pick(pos, fw, dt, on); const T = this.target, D0 = T ? T.pose.pos.distanceTo(pos) : 0; let tl = 0, aim = fw.clone(), ang = 9; if (T) { tl = this.lead(T, pos, f.vel); ang = L.angleTo(fw); this.aim = (this.aim ??= new V3()).copy(L); if (ang < .052 && D0 < REACH) aim.lerp(L, .75).normalize(); } // drobne niedociągnięcie poprawia celownik
    // karabin
    const want = on && this.alive && (this.keys.KeyJ || this.pad?.gun); this.firing = !!want; if (want) { this.fireT -= dt; while (this.fireT <= 0) { this.fireT += RATE; this.side = -this.side; A.set(this.side * 1.3, -.2, -6.5).applyQuaternion(f.q).add(pos); B.copy(aim).multiplyScalar(MUZZLE).add(f.vel); B.x += R() * 3.4; B.y += R() * 3.4; B.z += R() * 3.4; this.shoot(A, B, true, this.own); this.parts.emit(A, f.vel, { type: 2, life: .05, s0: .55, s1: .2, c: FIRE, st: 0 }); this.gunSound(1); } } else this.fireT = Math.max(0, this.fireT - dt);
    // strzały innych: widać i słychać
    for (const o of this.others.values()) if (o.at && !o.dead && o.d && o.d[14] & 16) { o.gt = (o.gt ?? 0) - dt; while (o.gt <= 0) { o.gt += RATE; A.set(0, 0, -7).applyQuaternion(o.pose.q).add(o.pose.pos); B.set(R() * .008, R() * .008, -1).applyQuaternion(o.pose.q).multiplyScalar(MUZZLE).add(o.pose.vel); this.shoot(A, B, false, this.foe); const d = o.pose.pos.distanceTo(cam.position); if (d < 900) this.gunSound(.5 * (1 - d / 900)); } }
    this.glow(dt); this.bullets(dt, t, cam); this.fly(dt, t, cam, on); if ((this.hitT -= dt) <= 0 && this.hits) { this.hitT = .1; for (const o of this.others.values()) if (o.got) { this.net().send({ t: 'hit', to: o.id, n: o.got }); o.got = 0; } this.hits = 0; }
    // rakieta: najpierw namierzenie
    const press = this.keys.KeyK || this.pad?.msl; if (press && !this.held && on) this.launch(t, f); this.held = press; if (this.keys.KeyR && !this.heldR && on) this.next(); this.heldR = this.keys.KeyR;
    for (const o of [me, ...this.others.values()]) { const hp = o === me ? this.hp : o.hp ?? 100, p = o === me ? pos : o.pose.pos; if (hp > 0 && hp < 50 && (o === me ? on : o.at && !o.dead) && p.distanceTo(cam.position) < 2600 && Math.random() < dt * (hp < 25 ? 48 : 22)) this.parts.smoke(A.copy(p).add(B.set(R(), .3, 5).applyQuaternion(o.pose.q)), o.pose.vel, hp < 25 ? 2.2 : 1.3); }
    this.draw(dt, t, cam, on, pos, fw, D0, ang); return false;
  }
  gunSound(k) { const t = this.snd.c?.currentTime; if (!t || t - (this.gs ?? 0) < .045) return; this.gs = t; this.snd.burst({ type: 'bandpass', q: .9, from: 1500 + Math.random() * 500, to: 260, vol: .55 * k, attack: .001, len: .055 }); this.snd.burst({ from: 420, to: 70, vol: .5 * k, attack: .001, len: .05 }); }

  pick(pos, fw, dt, on) {
    const list = on ? this.foes() : []; if (this.target && !list.includes(this.target)) { this.target = null; this.lock = 0; } let best = null, score = 1e9, cur = 1e9; for (const o of list) { const d = A.subVectors(o.pose.pos, pos).length(), a = A.divideScalar(d).angleTo(fw), q = a * 2600 + d * .6 + (d > 5200 ? 1e5 : 0); if (o === this.target) cur = q; if (q < score) { score = q; best = o; } }
    if (best && best !== this.target && (!this.target || (score < cur * .55 && performance.now() > (this.stick ?? 0)))) { this.target = best; this.lock = 0; } const T = this.target; if (!T) return; const d = A.subVectors(T.pose.pos, pos).length(), a = A.divideScalar(d).angleTo(fw), ok = d > 180 && d < LOCK_R && a < .42; this.lock = clamp(this.lock + (ok ? dt / LOCK_T : -dt * 2), 0, 1); if (this.lock > .05 && this.ready() >= 0 && (this.beep -= dt) <= 0) { this.beep = this.lock >= 1 ? .09 : .32 - .18 * this.lock; this.snd.tone(this.lock >= 1 ? 1250 : 820, .05, .045, 'square'); }
  }
  next() { const L = this.foes().sort((a, b) => a.pose.pos.distanceTo(this.flight().pos) - b.pose.pos.distanceTo(this.flight().pos)); if (!L.length) return; this.target = L[(L.indexOf(this.target) + 1) % L.length]; this.lock = 0; this.stick = performance.now() + 6000; }
  ready() { const t = performance.now() / 1000; return this.slots.findIndex(s => t >= s); }
  launch(t, f) {
    const i = this.ready(); if (i < 0) { this.note('Missiles reloading', .9); this.snd.miss(); return; } if (!this.target || this.lock < 1) { this.note('No lock: keep the enemy in front of you', 1.2); this.snd.miss(); return; }
    this.slots[i] = t + RELOAD; A.set(i ? 3.6 : -3.6, -.6, -1).applyQuaternion(f.q).add(f.pos); this.net().send({ t: 'fire', to: this.target.id, p: A.toArray().map(x => +x.toFixed(1)), v: f.vel.toArray().map(x => +x.toFixed(1)) }); this.fired++; this.snd.whoosh?.(1.5, 260); this.G.shake = Math.max(this.G.shake ?? 0, .25);
  }

  bullets(dt, t, cam) {
    const list = this.foes(); let n = 0; for (const b of this.B) { if (b.t <= 0) continue; b.t -= dt; if (b.own) for (const o of list) { // tor względem celu: pocisk nie przeskoczy maszyny między klatkami
          A.subVectors(b.p, o.pose.pos); B.subVectors(b.v, o.pose.vel); const k = clamp(-A.dot(B) / B.lengthSq(), 0, dt); if (A.addScaledVector(B, k).length() < 8.5) { b.t = 0; o.got = (o.got ?? 0) + 1; this.hits++; this.mark = 1; this.parts.sparks(C.copy(o.pose.pos).add(A.clampLength(0, 3)), o.pose.vel, 3); this.snd.tone(1900, .03, .07, 'square', 1200); break; } }
      b.p.addScaledVector(b.v, dt); if (b.t > 0 && b.p.y < 60) { const h = Math.max(0, this.world.height(b.p.x, b.p.z)); if (b.p.y < h) { b.t = 0; if (b.p.distanceTo(cam.position) < 1400) this.parts.dust(B.copy(b.p).setY(h + .5), A.set(0, 0, 0), .8); } } if (b.t <= 0) continue;
      const len = Math.min(16, (LIFE - b.t) * 900 + 2); M.compose(b.p, Q.setFromUnitVectors(Z, A.copy(b.v).normalize()), B.set(1, 1, len)); this.tr.setMatrixAt(n, M); this.tr.setColorAt(n++, b.c); }
    this.tr.count = n; this.tr.visible = n > 0; if (n) { this.tr.instanceMatrix.needsUpdate = true; this.tr.instanceColor.needsUpdate = true; }
  }

  /** Flary: serce kilkunastu płonących ładunków, które odciągają rakiety lecące w tę maszynę. */
  flare() { const t = performance.now() / 1000, i = this.fl.findIndex(s => t >= s); if (i < 0) { this.note('Flares reloading', .8); this.snd.miss(); return; } this.fl[i] = t + 20; this.net().send({ t: 'flare' }); this.drop(this.net().id); this.shed = performance.now(); }
  drop(id) {
    const own = id === this.net().id; if (own && performance.now() - (this.shed ?? -1e9) < 900) return; // własne już poleciały, serwer tylko potwierdza
    const o = own ? null : this.others.get(id), p = own ? this.flight().pos : o?.pose.pos, v = own ? this.flight().vel : o?.pose.vel, q = own ? this.flight().q : o?.pose.q; if (!p) return;
    for (let i = 0; i < 14; i++) this.sparks.push({ id, side: i % 2 ? 1 : -1, p: p.clone(), v: v.clone(), t: 2.4 + Math.random() * .9, d: (i >> 1) * .11 }); // parami, na obie strony
    if (p.distanceTo(this.cam.position) < 1200) for (let i = 0; i < 4; i++) this.snd.burst?.({ type: 'bandpass', q: 1.1, from: 2400, to: 500, vol: .45, len: .09, at: i * .07 });
    let n = 0; for (const r of this.rockets.values()) if (r.to === id && !r.lost && r.mine && r.p.distanceTo(p) < 1700 && Math.random() < .85) { r.lost = true; r.bait = this.sparks.at(-14 + (n++ % 4)); } if (own && n) { this.evaded = true; this.note('Missile fooled!', 1.2); }
  }
  glow(dt) { for (let i = this.sparks.length - 1; i >= 0; i--) { const s = this.sparks[i]; if ((s.d -= dt) > 0) continue; if (!s.on) { s.on = true; const o = s.id === this.net().id ? this.flight() : this.others.get(s.id)?.pose; if (o) { s.p.set(s.side * 1.4, -.3, 3).applyQuaternion(o.q).add(o.pos); s.v.set(s.side * (15 + Math.random() * 15), 7 - Math.random() * 15, -6 + Math.random() * 10).applyQuaternion(o.q).addScaledVector(o.vel, .97); } } if ((s.t -= dt) <= 0) { this.sparks.splice(i, 1); continue; } s.v.multiplyScalar(Math.exp(-dt * .42)); s.v.y -= 9 * dt; s.p.addScaledVector(s.v, dt); const k = Math.min(1, s.t); const w = k * clamp(s.p.distanceTo(this.cam.position) / 70, .5, 2.4); A.copy(s.v); this.parts.emit(s.p, A, { type: 2, life: .06, s0: .5 * w, s1: .4 * w, c: [15, 11, 6], st: .0016 }); this.parts.emit(s.p, A, { type: 2, life: .06, s0: 2.1 * w, s1: 1.7 * w, c: [1.1, .46, .12] }); if (Math.random() < dt * 32) this.parts.emit(s.p, A.set(R(), R(), R()), { c: SMOKE, life: 1.1 + Math.random(), s0: .4, s1: 2.6, a: .4, drag: 1, up: 1 }); } }

  // ---- rakiety: każdy komputer liczy ten sam lot, a o trafieniu decyduje ten, kogo dotyczy ----
  rocket(m) {
    const me = this.net().id, slot = this.pool.find(q => !q.on); if (!slot) return; slot.on = true; slot.g.visible = true; const r = { id: m.id, by: m.by, to: m.to, p: new V3(...m.p), v: new V3(...m.v), t: 0, acc: 0, slot, lost: false, mine: m.to === me || (m.by === me && !!this.room()?.players.find(p => p.id === m.to)?.bot), dud: m.to !== me && Math.random() < .15 }; this.rockets.set(m.id, r);
    if (m.to === me) { this.live.push(r); } else if (m.by !== me && r.p.distanceTo(this.cam.position) < 900) this.snd.whoosh?.(.8, 260);
  }
  burst(r, hit) { r.slot.on = false; r.slot.g.visible = false; this.rockets.delete(r.id); const i = this.live.indexOf(r); if (i >= 0) this.live.splice(i, 1); this.parts.big?.(r.p.clone(), C.copy(r.v).multiplyScalar(.1).clone(), hit ? .55 : .4); }
  fly(dt, t, cam, on) {
    const me = this.net().id, f = this.flight(); for (const r of [...this.rockets.values()]) {
      r.t += dt; const own = r.to === me, o = own ? null : this.others.get(r.to), tp = own ? f.pos : o?.pose.pos, tv = own ? f.vel : o?.pose.vel, alive = own ? on && !(this.G.dead > 0) : o && !o.dead, sp = Math.min(665, 255 + r.t * 320); A.copy(r.v).normalize(); if (!alive) r.lost = true;
      if (!r.lost && r.t > .2) { const d = r.p.distanceTo(tp); L.copy(tp).addScaledVector(tv, Math.min(1.5, d / sp)).sub(r.p).normalize(); const an = A.angleTo(L); if (an > 1.45 && r.t > 1) r.lost = true; A.lerp(L, an < 1e-4 ? 1 : Math.min(1, dt * 1.25 / an)).normalize();
        if (r.mine && r.dud && d < 260) r.lost = true; // czasem bot zdąży uskoczyć
        else if (own) { const pull = f.load ?? 0; r.dodge = d < 1700 && pull > 40 ? (r.dodge ?? 0) + dt * Math.min(1.5, pull / 95) : Math.max(Math.min(0, r.dodge ?? 0), (r.dodge ?? 0) - dt * .4); if (r.dodge > .9) { r.dodge = -.9; if (Math.random() < .7) { r.lost = true; this.evaded = true; this.note('Missile dodged!', 1.4); } } } }
      if (r.bait && r.bait.t > 0) A.lerp(L.subVectors(r.bait.p, r.p).normalize(), Math.min(1, dt * 3)); else if (r.lost) A.y -= dt * .7; r.v.copy(A.normalize()).multiplyScalar(sp); const step = sp * dt; let end = r.t > 10, hit = false; if (!r.lost && alive) { B.subVectors(tp, r.p); const k = clamp(B.dot(A), 0, step); if (B.addScaledVector(A, -k).length() < 11) { end = hit = true; } } r.p.addScaledVector(r.v, dt); if (r.p.y < Math.max(0, this.world.height(r.p.x, r.p.z)) + 1) end = true;
      r.acc += step; while (r.acc > 4) { r.acc -= 4; B.copy(r.p).addScaledVector(A, -r.acc - 3); this.parts.emit(B, C.set(R(), R(), R()), { c: SMOKE, life: 1.8 + Math.random() * 1.4, s0: .5, s1: 2.4 + Math.random() * 1.4, a: .6, drag: .8, up: .5 }); } const g = r.slot.g; g.position.copy(r.p); g.quaternion.setFromUnitVectors(B.set(0, 0, -1), A); r.slot.f.scale.z = .8 + Math.random() * .5;
      if (end) { if (r.mine) { this.net().send({ t: 'mres', id: r.id, hit }); this.burst(r, hit); } else if (r.t > 10.5 || r.p.y < 2) this.burst(r, false); } }
  }

  // ---- znaczniki na ekranie ----
  screen(p, cam) { D.copy(p).project(cam); return D.z > 1 ? null : [(D.x * .5 + .5) * innerWidth, (-D.y * .5 + .5) * innerHeight]; }
  draw(dt, t, cam, on, pos, fw, dist, ang) {
    const u = this.ui; this.el.hidden = !on; if (!on) return; const put = (e, q) => { e.style.display = q ? '' : 'none'; if (q) e.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; }, T = this.target, far = T ? clamp(dist, 150, 1500) : 700, good = T && ang < .05 && dist < REACH; cam.updateMatrixWorld();
    put(u.ret, this.screen(A.copy(pos).addScaledVector(fw, far), cam)); u.ret.className = good ? 'ret on' : 'ret'; put(u.pip, T && dist < 2200 ? this.screen(A.copy(pos).addScaledVector(this.aim, far), cam) : null); u.pip.className = good ? 'pip on' : 'pip';
    const q = T ? this.screen(T.pose.pos, cam) : null, seen = q && q[0] > 30 && q[0] < innerWidth - 30 && q[1] > 30 && q[1] < innerHeight - 30; put(u.box, seen ? q : null); if (seen) { u.box.className = this.lock >= 1 ? 'box lock full' : this.lock > .05 ? 'box lock' : 'box'; u.name.textContent = `${T.name}  ${Math.round(dist)} m`; u.box.style.setProperty('--hp', clamp((T.hp ?? 100) / 100, 0, 1)); u.lock.textContent = this.lock >= 1 ? this.ready() >= 0 ? `LOCKED · ${lab('msl')}` : 'RELOADING' : ''; }
    if (T && !seen) { A.copy(T.pose.pos).sub(cam.position).applyQuaternion(Q.copy(cam.quaternion).invert()); const a = Math.atan2(-A.y, A.x), r = Math.min(innerWidth, innerHeight) * .36; u.arr.style.display = ''; u.arr.style.transform = `translate(${(innerWidth / 2 + Math.cos(a) * r).toFixed(1)}px,${(innerHeight / 2 + Math.sin(a) * r).toFixed(1)}px) rotate(${a.toFixed(3)}rad)`; } else u.arr.style.display = 'none';
    this.mark = Math.max(0, (this.mark ?? 0) - dt * 5); u.hitm.style.opacity = this.mark; const rq = this.mark ? this.screen(A.copy(pos).addScaledVector(fw, far), cam) : null; if (rq) { u.hitm.style.left = rq[0] + 'px'; u.hitm.style.top = rq[1] + 'px'; }
    u.bar.style.transform = `scaleX(${clamp(this.hp / 100, 0, 1)})`; u.hp.className = this.hp < 35 ? 'hp low' : 'hp'; u.ms.forEach((e, i) => { if (i === 2) { const n = this.fl.filter(s => t >= s).length, w = n ? `FLARES ×${n}` : `FLARES ${Math.ceil(Math.min(...this.fl) - t)}`; if (e.textContent !== w) e.textContent = w; e.className = n ? 'fl ok' : 'fl'; return; } const left = (this.slots[i] ?? 0) - t, text = left > 0 ? `${Math.floor(left / 60)}:${String(Math.ceil(left % 60) % 60).padStart(2, '0')}` : 'MSL'; if (e.textContent !== text) e.textContent = text; e.className = left > 0 ? '' : 'ok'; });
    const near = this.live.filter(r => !r.lost), w = near.length ? `MISSILE!  ${lab('flare')}: flares, or turn hard` : this.flight().over > 0 ? 'Return to the battle area' : ''; u.warn.hidden = !w || (near.length > 0 && Math.floor(t * 6) % 3 === 0); if (w) u.warn.textContent = w; if (near.length && (this.alarm = (this.alarm ?? 0) - dt) <= 0) { this.alarm = .16; this.snd.tone(1500, .07, .10, 'square', 1100); }
    while (this.el.querySelectorAll('.in').length < near.length) { const e = document.createElement('div'); e.className = 'in'; this.el.append(e); } this.el.querySelectorAll('.in').forEach((e, i) => { const r = near[i], s = r ? this.screen(r.p, cam) : null; put(e, s); if (s) e.dataset.d = `${Math.round(r.p.distanceTo(pos))} m`; });
  }
  /** Tabela pilotów: zestrzelenia / straty. */
  board(ol, colors) {
    const P = [...(this.room()?.players ?? [])].sort((a, b) => b.k - a.k || a.d - b.d), me = this.net().id; ol.replaceChildren(...P.slice(0, 10).map(p => { const li = document.createElement('li'), i = document.createElement('i'), s = document.createElement('span'), e = document.createElement('span'); if (p.id === me) li.className = 'me'; li.style.setProperty('--c', colors[p.color][1]); s.textContent = p.name; e.textContent = `${p.k} / ${p.d}`; li.append(i, s, e); return li; })); const mine = P.find(p => p.id === me); return mine ? `${mine.k} ${mine.k === 1 ? 'kill' : 'kills'}` : 'Dogfight';
  }
  /** Radar: cała okolica z góry, północ u góry. */
  radar(c, colors, myColor) {
    const w = this.world, S = 380, k = S / w.span, X = v => S / 2 + v * k; c.clearRect(0, 0, S, S); c.save(); c.beginPath(); c.roundRect(0, 0, S, S, 26); c.clip(); c.drawImage(w.plan, 0, 0); c.strokeStyle = 'rgba(255,75,46,.8)'; c.lineWidth = 3; c.strokeRect(X(-EDGE), X(-EDGE), EDGE * 2 * k, EDGE * 2 * k); const mark = (p, v, col, r) => { c.save(); c.translate(clamp(X(p.x), 9, S - 9), clamp(X(p.z), 9, S - 9)); c.rotate(Math.atan2(v.x, -v.z)); c.beginPath(); c.moveTo(0, -r * 1.5); c.lineTo(r, r); c.lineTo(0, r * .45); c.lineTo(-r, r); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = '#14100e'; c.stroke(); c.restore(); };
    for (const o of this.foes()) mark(o.pose.pos, o.pose.vel, colors[o.color][1], o === this.target ? 13 : 9); for (const r of this.rockets.values()) { c.fillStyle = r.to === this.net().id ? '#ff3a1e' : '#fff'; c.beginPath(); c.arc(X(r.p.x), X(r.p.z), 5, 0, 7); c.fill(); } const f = this.flight(); mark(f.pos, f.vel, '#d8ff3e', 12); c.restore();
  }
}
