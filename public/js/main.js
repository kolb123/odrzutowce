// Kanion 900: pętla gry, kamera, HUD, wyścig.
import { initKeys, openBinds, lab } from './keys.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World, SUN, FOG, track as T, rng, noise, ARENA } from './world.js';
import { Fields, Meadow } from './fields.js';
import { Combat } from './arena.js';
import { SceneBlurPass, Streaks } from './post.js';
import { Clouds } from './clouds.js';
import { Course, place } from './obstacles.js';
import { JetFactory, Trail, COLORS, JETS } from './jet.js';
import { Fx, Wrecks } from './crash.js';
import { Blasts } from './blast.js';
import { Secrets } from './secret.js';
import { Sam } from './sam.js';
import { Cockpit } from './cockpit.js';
import { Water } from './water.js';
import { Ejection } from './eject.js';
import { ExtraSound } from './audio-extra.js';
import { Flight, CRUISE, AB_MAX } from './flight.js';
import { Net } from './net.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id), V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const store = { get(k, d) { try { return localStorage.getItem('k900.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('k900.' + k, v); } catch { /* prywatne okno */ } } };
const fmt = t => { if (t == null || !isFinite(t)) return '–'; const c = Math.floor(t * 100 + .5), m = Math.floor(c / 6000); return `${m}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
const CRASH = { arch: 'Hit a rock arch', pillars: 'Hit a rock spire', slab: 'Hit a fallen slab', tunnel: 'Crashed in the tunnel', bridge: 'Hit a bridge', turbines: 'Struck by a wind turbine', cable: 'Hit the cable car', start: 'Hit the start gate', water: 'Smashed into the water', sam: 'Shot down by a missile', shot: 'Shot down', house: 'Crashed into a building', tree: 'Crashed into the trees' };
const BOTS = ['Bot Spark', 'Bot Eaglet', 'Bot Eagle', 'Bot Kite', 'Bot Hawk', 'Bot Kestrel', 'Bot Falcon'];
const FORM_V = 150;   // prędkość dolotu w szyku podczas odliczania

// ---- grafika ----------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .82; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 1, 16000);
scene.fog = new THREE.FogExp2(new THREE.Color(...FOG), ARENA ? .00007 : .00013);
const sun = new THREE.DirectionalLight(new THREE.Color(1, .925, .82), 6.4); sun.castShadow = true; scene.add(sun, sun.target);
{ const c = sun.shadow.camera; c.left = c.bottom = -300; c.right = c.top = 300; c.near = 50; c.far = 1300; sun.shadow.bias = -.0005; sun.shadow.normalBias = .6; }
const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), composer = new EffectComposer(renderer, target);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .22, .6, 1.6);
const view = new SceneBlurPass(scene, cam); composer.addPass(view); composer.addPass(bloom); composer.addPass(new OutputPass());
const SCALE = [1, .85, .72, .62], res = { i: 0, lock: false, wait: 12, up: 0, base: 0, cl: 1 }; let quality = 2, detail = 1.3;
function setQuality(q) { quality = q; detail = [.55, .9, 1.4][q]; const s = [1024, 2048, 4096][q]; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } bloom.enabled = q > 0; view.samples = [0, 2, 4][q]; if (cockpit) cockpit.samples = [0, 2, 4][q]; view.steps = [7, 11, 18][q]; world?.setLite(q === 0); setClouds(); resize(); }
/** Chmury: automat bierze lekkie (ok. 1 ms na klatkę), a przy niskiej grafice albo braku klatek zostawia samo niebo. */
function setClouds() { view.clouds?.setLevel(set.clouds === 'auto' ? Math.min(quality, res.cl) : +set.clouds); }
/** Automat zmniejsza tylko obraz liczony w środku, a płótno na ekranie zostaje bez zmian: jego przestawienie w locie pokazywało na chwilę pustą klatkę. */
function resize() { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, [.7, 1, 1.5][quality]), to = `${w} ${h} ${d}`; if (to !== res.to) { res.to = to; renderer.setPixelRatio(d); renderer.setSize(w, h, false); } composer.setPixelRatio(d * SCALE[res.i]); composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', resize);
/** Laptopy mają często dwie karty, a przeglądarka wybiera tę słabszą, wbudowaną w procesor. */
const gpu = (() => { const gl = renderer.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); })(), weak = /Radeon(\(TM\))?( Vega \d+| \d{3}M)? Graphics|Intel(?!.*Arc)|SwiftShader|Basic Render|llvmpipe/i.test(gpu), autoQ = weak ? 0 : 2;
/** Grafika automatyczna: najpierw zmniejsza rozdzielczość obrazu, dopiero potem jakość. Gdy to nic nie daje (np. ekran 50 Hz), wraca do pełnej. */
function tune(f) {
  const now = performance.now() / 1000; if (f < 55 && !res.lock) { if (res.i < SCALE.length - 1) { res.base = res.i ? Math.min(res.base, f) : f; res.i++; res.up = now + res.wait; resize(); return; } if (f < res.base * 1.08) { res.i = 0; res.lock = true; resize(); } }
  else if (f > 58 && res.i && now > res.up) { res.i--; res.wait = Math.min(180, res.wait * 2); res.up = now + res.wait; resize(); return; }
  if (f < 48 && set.clouds === 'auto' && view.clouds?.level) { res.cl = 0; setClouds(); return; }
  if (f < 44 && quality > 0) setQuality(quality - 1);
}

// ---- stan ------------------------------------------------------------
const world = ARENA ? new Fields() : new World(), jets = new JetFactory(), snd = new Sound(), sfx = new ExtraSound(snd); let course, flight, me, parts, wrecks, blasts, sam, combat = null, cockpit, water, pilot, streaks, net, ready = false;
const others = new Map();                       // id -> zdalny pilot
let bots = [], room = null, flying = false;     // flying = gracz zamknął menu
const G = { mode: 'attract', total: 0, lap: 0, lapAt: 0, best: null, finished: null, gate: 0, dead: 0, ghost: 0, view: +store.get('view', 0), gridS: 0, gridU: 0, gridY: 0, raceSeed: 0, count: 0, streak: 0 };
const set = { name: store.get('name', ''), color: +store.get('color', Math.floor(Math.random() * 8)) % 8, jet: +store.get('jet', 0) % JETS.length, ctl: store.get('ctl', 'keys'), sens: clamp(+store.get('sens', 1) || 1, .2, 3), assist: store.get('assist', '1') === '1', invert: store.get('invert', '0') === '1', qual: store.get('qual', 'auto'), clouds: store.get('clouds', 'auto') };

/** Lot po linii toru: tryb pokazowy, szyk startowy, boty i dolot po mecie. */
const LP = [new V3(), new V3(), new V3()], LQ = [new V3(), new V3(), new V3()], lo = {};
function linePose(s, speed, du, dy, out, dt = 1 / 60) {
  const d = 42; for (let i = 0; i < 3; i++) { const q = s + (i - 1) * d; course.lineAt(q, lo); place(q, lo.u + du, lo.y + dy, LP[i]); const w = s + (i - 1) * 150; course.lineAt(w, lo); place(w, lo.u + du, lo.y + dy, LQ[i]); } // przechył z długiego odcinka: maszyna wchodzi w zakręt i trzyma pozycję, zamiast się kiwać
  out.pos.copy(LP[1]); out.vel.subVectors(LP[2], LP[0]).multiplyScalar(speed / (2 * d)); out.acc.addVectors(LQ[2], LQ[0]).addScaledVector(LQ[1], -2).multiplyScalar(speed * speed / (150 * 150));
  const up = LP[0].copy(out.acc); up.y += 9.81; out.n = clamp(up.length() / 9.81, 0, 9); if (up.y < 2) up.y = 2; const f = LP[1].copy(out.vel).normalize(); up.addScaledVector(f, -up.dot(f)).normalize();
  out.up.lerp(up, out.first ? 1 : 1 - Math.exp(-dt * 3.2)).normalize(); out.first = false; const r = LP[2].crossVectors(f, out.up).normalize(); M4.makeBasis(r, LP[0].crossVectors(r, f), f.negate()); out.q.setFromRotationMatrix(M4); return out;
}
const M4 = new THREE.Matrix4(), mkPose = () => ({ pos: new V3(), vel: new V3(), acc: new V3(), up: new V3(0, 1, 0), q: new THREE.Quaternion(), n: 1, first: true });

/** Bot jest funkcją czasu i ziarna wyścigu, więc u każdego gracza leci tak samo. */
class Bot {
  constructor(i, seed, slot) {
    const r = rng(seed * 31 + i * 977), g = grid(slot); this.i = i; this.id = 'b' + i; this.name = BOTS[i]; this.color = (i * 3 + 2 + seed) % 8; this.kind = (i + seed) % JETS.length; this.num = 90 + i; this.g = g; this.skill = .84 + ((i * 3 + seed) % 7) / 6 * .18 + r() * .03; this.ph = r() * 90; this.pose = mkPose(); this.S = [g.s]; let v = FORM_V, s = g.s; const o = {}, end = room.laps * T.L;
    for (let t = 0; t < 900 && s < end + 9000; t += .1) { T.at(s + 90, o); const boost = noise(t * .11 + this.ph, i * 7.3) > .16 ? 1.2 : 1, vt = (CRUISE - 4) * this.skill * boost * (1 - clamp((Math.abs(o.k) - .0012) * 190, 0, .18)); v += clamp((vt - v) * .8, -36, 40) * .1; s += v * .1; this.S.push(s); }
    let best = 1e9, last = 0; for (let l = 1; l <= room.laps; l++) { const j = this.S.findIndex(q => q >= l * T.L), k = (j - (this.S[j] - l * T.L) / (this.S[j] - this.S[j - 1])) * .1; if (l === room.laps) this.time = k; best = Math.min(best, k - last); last = k; } this.best = best;
    this.jet = jets.make(this.kind, this.color, this.num); scene.add(this.jet.group); this.tr = trails();
  }
  s(t) { if (t <= 0) return this.g.s + t * FORM_V; const k = Math.min(this.S.length - 2, t * 10), i = k | 0; return lerp(this.S[i], this.S[i + 1], k - i); }
  update(t, dt) { const s = this.total = this.s(t), v = Math.max(100, (this.s(t + .1) - this.s(t - .1)) / .2), m = clamp((s - this.g.s) / 900, 0, 1); this.speed = v; this.ab = v > CRUISE * 1.1 || (t > 0 && t < 4) ? 1 : 0; linePose(s, v, this.g.u * (1 - m) + noise(s / 700, this.ph) * 8 * m, this.g.y * (1 - m) + noise(s / 520 + 50, this.ph) * 5 * m, this.pose, dt); }
  dispose() { this.jet.dispose(); this.tr.forEach(q => q.dispose()); }
}
const grid = i => ({ s: -70 - Math.floor(i / 3) * 32, u: (i % 3 - 1) * 19, y: (Math.floor(i / 3) % 2) * 7 });
const trails = () => [new Trail(scene, 0xffffff), new Trail(scene, 0xffffff)];

class Remote {
  constructor(p) { this.id = p.id; this.pose = mkPose(); this.off = new V3(); this.jet = jets.make(p.jet ?? 0, p.color, p.num); this.jet.group.visible = false; scene.add(this.jet.group); this.tr = trails(); this.t = 0; this.total = 0; this.info(p); }
  info(p) { this.jet.setLook(p.color, p.num, p.jet ?? 0); Object.assign(this, { name: p.name, color: p.color, num: p.num, racing: p.racing, time: p.time, best: p.best }); }
  push(d) { if (!(d[14] & 2) && this.d) this.lastVel = new V3(d[3], d[4], d[5]); const old = this.at ? this.pose.pos.clone() : null; this.d = d; this.dead = !!(d[14] & 2); this.ab = d[14] & 1; this.smoke = d[14] & 4; this.ej = d[14] & 8; this.off.set(0, 0, 0); this.predict(net.now()); if (old && old.distanceTo(this.pose.pos) < 150) this.off.subVectors(old, this.pose.pos); this.at = true; }
  predict(now) { const d = this.d, t = clamp(now - d[15], 0, .7), p = this.pose; for (const [k, i] of [['x', 0], ['y', 1], ['z', 2]]) { p.vel[k] = d[3 + i] + d[6 + i] * t; p.pos[k] = d[i] + d[3 + i] * t + .5 * d[6 + i] * t * t + this.off[k]; } p.acc.set(d[6], d[7], d[8]); this.speed = p.vel.length(); this.total = d[13] + this.speed * t; p.n = Math.hypot(d[6], d[7] + 9.81, d[8]) / 9.81; }
  update(dt, now) { if (!this.d) return; this.off.multiplyScalar(Math.exp(-dt * 7)); this.predict(now); Q1.set(this.d[9], this.d[10], this.d[11], this.d[12]).normalize(); this.pose.q.slerp(Q1, 1 - Math.exp(-dt * 13)); this.jet.group.visible = !this.dead && now - this.d[15] < 5; }
  dispose() { this.jet.dispose(); this.tr.forEach(q => q.dispose()); }
}
const Q1 = new THREE.Quaternion();

// ---- sterowanie --------------------------------------------------------
const key = {}, mouse = { x: 0, y: 0, l: 0, r: 0 };
/** Sterowanie celownikiem: mysz obraca kierunek d w świecie, a samolot leci za nim. thr = przepustnica, fx/fy = rozglądanie się z C. */
const aim = { d: new V3(0, 0, -1), up: new V3(0, 1, 0), sd: new V3(0, 0, -1), su: new V3(0, 1, 0), r: new V3(), thr: 1, fx: 0, fy: 0, cursor: false, seen: -1, zoom: 0 }, aiming = () => set.ctl === 'aim';
const grab = () => { if (!aiming() || !flying || document.pointerLockElement) return; aim.cursor = false; try { $('view').requestPointerLock()?.catch?.(() => {}); } catch { /* bez blokady kursora też da się latać */ } };
function turnAim(dx, dy) {
  if (Math.abs(dx) + Math.abs(dy) > 700) return; const s = .0019 * set.sens * cam.fov / 74; dx *= s; dy *= s * (set.invert ? -1 : 1);
  if (key.KeyC) { aim.fx = clamp(aim.fx + dx * 1.6, -2.9, 2.9); aim.fy = clamp(aim.fy + dy * 1.6, -1.2, 1.2); return; }
  if (G.view === 1) { P2.setFromMatrixColumn(cam.matrixWorld, 1); aim.d.applyAxisAngle(P2, -dx).applyAxisAngle(aim.r.setFromMatrixColumn(cam.matrixWorld, 0), -dy); } else { aim.d.applyAxisAngle(aim.up, -dx); aim.d.applyAxisAngle(aim.r.crossVectors(aim.d, aim.up).normalize(), -dy); }
  aim.d.normalize(); aim.up.addScaledVector(aim.d, -aim.up.dot(aim.d)).normalize();
}
/** Obraz sam wraca do poziomu, także po pętli; w kabinie celownik nie ucieka poza szybę. */
function levelAim(dt) {
  const d = aim.d, l = Math.hypot(d.x, d.z); if (l > .12) { P2.set(0, 1, 0).addScaledVector(d, -d.y).normalize(); const e = Math.atan2(aim.r.crossVectors(aim.up, P2).dot(d), aim.up.dot(P2)); aim.up.applyAxisAngle(d, clamp(e * (1 - Math.exp(-dt * 4)), -1.9 * dt, 1.9 * dt) * clamp((l - .12) / .35, 0, 1)).normalize(); }
  if (G.view === 1) { P2.set(0, 0, -1).applyQuaternion(me.pose.q); const a = P2.angleTo(d); if (a > .46) { d.lerp(P2, 1 - .46 / a).normalize(); aim.up.addScaledVector(d, -aim.up.dot(d)).normalize(); } }
  if (!key.KeyC) { const k = Math.exp(-dt * 9); aim.fx *= k; aim.fy *= k; } aim.zoom += ((key.KeyZ ? 1 : 0) - aim.zoom) * (1 - Math.exp(-dt * 10)); aim.thr = clamp(aim.thr + ((key.KeyW ? 1 : 0) - (key.KeyS ? 1 : 0)) * dt * .9, 0, 1);
}
const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.target.closest?.('#menu');
addEventListener('keydown', e => {
  if (/^Alt/.test(e.code) && aiming() && flying) { e.preventDefault(); aim.cursor = true; document.exitPointerLock?.(); return; }
  if (e.code === 'Escape' && ready) { flying ? openMenu() : closeMenu(); return; } if (!flying || typing(e)) return; if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); if (e.repeat) return; key[e.code] = 1;
  if (G.dead > 0 && G.wreckT > .8 && /^(Enter|NumpadEnter|Space|KeyR)$/.test(e.code)) { G.dead = .001; return; } if (e.code === (aiming() ? 'KeyV' : 'KeyC')) { G.view = (G.view + 1) % 3; store.set('view', G.view); } if (e.code === 'KeyR' && G.mode === 'fly' && !G.dead && !ARENA) respawn(true); if (ARENA && e.code === 'KeyF' && G.mode === 'fly' && !G.dead) combat.flare(); if (e.code === (ARENA ? 'KeyG' : 'KeyF')) { G.smoke = !G.smoke; note(G.smoke ? 'Smoke on' : 'Smoke off', 1); } if (e.code === 'KeyX' && G.mode === 'fly' && !G.dead) eject(); if (e.code === 'KeyM') note(snd.mute() ? 'Sound on' : 'Sound off'); if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (e.target.id !== 'go') startRace(); }
});
addEventListener('keyup', e => { key[e.code] = 0; }); addEventListener('blur', () => { for (const k in key) key[k] = 0; mouse.l = mouse.r = 0; });
addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; if (aiming() && flying && !aim.cursor && !G.dead) turnAim(e.movementX, e.movementY); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && aiming() && flying && !aim.cursor && !/INPUT/.test(document.activeElement?.tagName)) openMenu(); }); // Esc oddaje kursor i od razu otwiera menu
$('view').addEventListener('pointerdown', e => { grab(); if (e.button === 0) mouse.l = 1; if (e.button === 2) mouse.r = 1; }); addEventListener('pointerup', e => { if (e.button === 0) mouse.l = 0; if (e.button === 2) mouse.r = 0; }); $('view').addEventListener('contextmenu', e => e.preventDefault());
/** Klawisz nie ma siły nacisku: krótkie naciśnięcie daje lekki ruch, dopiero przytrzymanie pełny. */
const held = { x: 0, y: 0, tx: 0, ty: 0 }, press = (k, v) => { const t = performance.now(); if (v !== held[k]) { held[k] = v; held['t' + k] = t; } return v * (k === 'y' ? ARENA ? .8 + .2 * clamp((t - held.ty) / 120, 0, 1) : .6 + .4 * clamp((t - held.ty) / 220, 0, 1) : .42 + .58 * clamp((t - held.tx) / 380, 0, 1)); };
function readInput(I) {
  let x = (key.KeyD || key.ArrowRight ? 1 : 0) - (key.KeyA || key.ArrowLeft ? 1 : 0), y = (key.KeyW || key.ArrowUp ? 1 : 0) - (key.KeyS || key.ArrowDown ? 1 : 0), ab = key.ShiftLeft || key.ShiftRight ? 1 : 0, br = key.Space ? 1 : 0, yaw = (key.KeyE ? 1 : 0) - (key.KeyQ ? 1 : 0); x = press('x', x); y = press('y', y); I.aim = null; I.thr = 1;
  if (aiming()) { if (aim.seen !== flight.resets) { aim.seen = flight.resets; aim.d.copy(flight.vel).normalize(); aim.up.copy(flight.up); aim.sd.copy(aim.d); aim.su.copy(aim.up); aim.thr = 1; } y = clamp((aim.d.y - flight.vel.y / flight.speed) * 4, -1, 1); I.aim = aim.d; I.thr = aim.thr; if (key.KeyW && aim.thr >= 1) ab = 1; } I.hold = ARENA || set.ctl !== 'mouse' || x !== 0; // przy myszy A/D też kręci beczki
  if (set.ctl === 'mouse' && !x && !y) { const a = innerWidth / innerHeight, dz = (v, d) => Math.sign(v) * Math.max(0, Math.abs(v) - d) / (1 - d), c = v => clamp(v, -1, 1), mx = c(dz(c(mouse.x * a * 1.1), .04)), my = c(dz(c(-mouse.y * 1.35), .04)); x = Math.sign(mx) * Math.abs(mx) ** 1.35; y = Math.sign(my) * Math.abs(my) ** 1.35; if (!ARENA) { ab ||= mouse.l; br ||= mouse.r; } }
  for (const p of navigator.getGamepads?.() ?? []) { if (!p?.connected || p.mapping !== 'standard') continue; const dz = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88, gx = dz(p.axes[0]), gy = -dz(p.axes[1]); if (gx || gy) { x = gx; y = gy; I.hold = true; I.aim = null; aim.seen = -1; } ab ||= p.buttons[7].value > .3 || p.buttons[0].pressed ? 1 : 0; br ||= p.buttons[6].value > .3 || p.buttons[1].pressed ? 1 : 0; if (combat) combat.pad = { gun: p.buttons[5].pressed, msl: p.buttons[4].pressed }; else yaw ||= (p.buttons[5].pressed ? 1 : 0) - (p.buttons[4].pressed ? 1 : 0); break; }
  if (set.invert && !I.aim) y = -y; I.x = x; I.y = y; I.ab = ab; I.brake = br; I.yaw = yaw;
}

// ---- wyścig ------------------------------------------------------------
function startRace() { if (!ARENA && room?.phase === 'free' && net.ok) net.send({ t: 'start' }); }
function onRoom(m) {
  const was = room?.phase; room = m; const ids = new Set(m.players.map(p => p.id));
  for (const [id, o] of others) if (!ids.has(id)) { o.dispose(); others.delete(id); }
  if (ready) for (const p of m.players) if (p.id !== net.id) { if (others.has(p.id)) others.get(p.id).info(p); else others.set(p.id, new Remote(p)); }
  const mine = m.players.find(p => p.id === net.id); if (mine && ready && me.num !== mine.num) { me.num = mine.num; me.jet.setLook(set.color, mine.num, set.jet); }
  if (ready) {
    if ((m.phase === 'count' || m.phase === 'race' || m.phase === 'results') && G.raceSeed !== m.seed && m.grid.length) { G.raceSeed = m.seed; bots.forEach(b => b.dispose()); bots = Array.from({ length: m.bots }, (_, i) => new Bot(i, m.seed, m.grid.length + i)); if (m.phase === 'count' && mine?.racing) toGrid(m.grid.indexOf(net.id)); }
    if (m.phase === 'results' && was !== 'results') showResults(); if (m.phase === 'results') showResults();
    if (m.phase === 'free') { $('results').hidden = true; if (was && was !== 'free') { bots.forEach(b => b.dispose()); bots = []; G.raceSeed = 0; G.finished = null; if (G.mode !== 'attract') toFree(); } }
  }
  $('laps').value = m.laps; $('bots').value = m.bots; const n = m.players.filter(p => !p.bot).length; $('online').textContent = net.ok ? `${ARENA ? 'Over the fields' : 'In the canyon'}: ${n} ${n === 1 ? 'pilot' : 'pilots'}${m.phase === 'free' ? '' : '. Race in progress.'}` : '';
}
function toGrid(i) { const g = grid(Math.max(0, i)); G.gridS = g.s; G.gridU = g.u; G.gridY = g.y; G.mode = 'form'; G.finished = null; G.best = null; G.dead = 0; G.lap = 0; G.count = 9; G.total = g.s; me.pose.first = true; flight.fuel = 60; me.jet.group.visible = true; me.tr.forEach(t => t.clear()); if (!flying) openMenuNote(); }
const openMenuNote = () => note('The race is starting. Press Fly to take the controls.');
function toFree() { if (ARENA) { G.mode = 'fly'; G.dead = 0; G.ghost = 2; combat.spawn(flight); me.jet.group.visible = true; me.tr.forEach(t => t.clear()); return; } const s = G.mode === 'fly' ? null : (me.line ?? G.total); G.mode = 'fly'; if (s !== null) { course.lineAt(s, lo); flight.reset(T.wrap(s), lo.u, lo.y, CRUISE); G.ghost = 2; } G.total = flight.pro.s; G.lap = 0; G.lapAt = 0; G.best = null; G.dead = 0; me.jet.group.visible = true; syncGate(); }
function syncGate() { const s = T.wrap(flight.pro.s); let i = course.gates.findIndex(g => g.s > s); G.gate = i < 0 ? 0 : i; }
const racing = () => room && (room.phase === 'count' || room.phase === 'race') && G.raceSeed && room.players.find(p => p.id === net.id)?.racing;
function respawn(manual) { if (ARENA) { toFree(); camInit = true; return; } const s0 = G.total; let s = course.safeS(flight.pro.s - (manual ? 0 : 20));
  if (!manual) { // trzy kraksy w jednym miejscu: start za przeszkodą
    const near = G.cr && Math.abs(T.wrap(flight.pro.s - G.cr.s + T.L / 2) - T.L / 2) < 400; G.cr = { s: near ? G.cr.s : flight.pro.s, n: near ? G.cr.n + 1 : 1 }; if (G.cr.n >= 3) { for (let k = 120; k < 1400; k += 40) { const w = T.wrap(flight.pro.s + k); if (Math.abs(course.safeS(w) - w) < 1) { s = w; break; } } G.cr = null; note('Tricky spot skipped', 1.6); } }
  let d = s - flight.pro.s; if (d > T.L / 2) d -= T.L; if (d < -T.L / 2) d += T.L; course.lineAt(s, lo); flight.reset(s, lo.u, lo.y, 215); G.total = s0 + d; if (racing()) G.total = Math.max(G.total, G.gridS); G.dead = 0; G.ghost = 2.2; me.jet.group.visible = true; me.tr.forEach(t => t.clear()); camInit = true; syncGate(); }
// --- punkty stylu: seria różnych popisów podbija mnożnik, przerwa w serii ją zapisuje ---
const ST = { pts: 0, mul: 1, t: 0, total: 0, last: '', set: new Set() };
function style(name, pts) { if (G.dead > 0 || !flying) return; ST.pts += pts; if (!ST.set.has(name)) { ST.set.add(name); ST.mul = Math.min(8, ST.set.size); } ST.t = 2.6; ST.last = name; }
function styleTick(dt) {
  if (G.mode === 'fly' && !G.dead) { const v = flight.speed / 270; if (flight.sub > .6) style('Plunge', 70 * dt); else if (flight.skim > .15) style('Water skim', 130 * dt * v); else if (flight.near < 9 && flight.speed > 170) style('Na centymetry', 110 * dt * v); if (flight.dive > .75 && flight.speed > 260) style('Dive', 90 * dt); }
  if (ST.t > 0 && (ST.t -= dt) <= 0) { const p = Math.round(ST.pts * ST.mul); ST.total += p; flight.fuel = Math.min(100, flight.fuel + Math.min(22, p / 90)); if (p > 900) note(`Style +${p}`, 1.2); ST.pts = 0; ST.mul = 1; ST.set.clear(); } }
function eject() { me.jet.group.position.copy(flight.pos); me.jet.group.quaternion.copy(flight.q); wrecks.spawn(me.jet, flight.pos, flight.q, flight.vel, { coast: true, vol: .7 }); pilot.start(flight.pos, flight.q, flight.vel); G.wreck = null; G.eject = pilot; G.dead = 8; G.wreckT = 0; G.shake = .8; me.jet.group.visible = false; ST.pts = 0; ST.t = 0; ST.set.clear(); cc.pos.copy(cam.position); cc.vel.copy(flight.vel).multiplyScalar(.45); cc.look.copy(flight.pos); sfx.eject(); note('Ejected!', 1.6); emit('eject', { pos: flight.pos.clone() }); }
function crash() { ST.pts = 0; ST.t = 0; ST.mul = 1; ST.set.clear();
  combat?.crashed(); emit('crash', { pos: flight.pos.clone(), vel: flight.vel.clone() }); const hit = flight.hitPt === 2 ? 'L' : flight.hitPt === 3 ? 'R' : null; me.jet.group.position.copy(flight.pos); me.jet.group.quaternion.copy(flight.q);
  if (flight.hitKind === 'water') { water.splash(flight.pos, flight.vel, 1.6, false); sfx.splash(1.6, false); }
  G.wreck = wrecks.spawn(me.jet, flight.pos, flight.q, flight.vel, { hit, normal: flight.hitN, own: true }); G.dead = hit ? 4.2 : 3.4; G.wreckT = 0; G.shake = 1.3; me.jet.group.visible = false; cc.pos.copy(cam.position); cc.vel.copy(flight.vel).multiplyScalar(.16); cc.look.copy(flight.pos);
  note(hit && flight.over < 4 ? `Wing torn off: ${(CRASH[flight.hitKind] ?? (ARENA ? 'hit the ground' : 'Hit the rocks')).toLowerCase()}` : flight.over > 4 && !/sam|shot/.test(flight.hitKind) ? ARENA ? 'You left the battle area' : 'You left the canyon' : (CRASH[flight.hitKind] ?? (ARENA ? 'Crashed into the ground' : 'Hit the rocks')) + (flight.hitBy ? ` by ${flight.hitBy}` : ''), 2.4); flight.hitBy = ''; flight.hitKind = flight.hitN = null; }
function progress(dt) {
  if (ARENA) { if (!me.ab) flight.fuel = Math.min(100, flight.fuel + dt * 7); return; }
  const s = flight.pro.s; let d = s - T.wrap(G.total); if (d > T.L / 2) d -= T.L; if (d < -T.L / 2) d += T.L; const prev = G.total; G.total += d; const now = net.now();
  // bramki
  const g = course.gates[G.gate], q = T.wrap(s - g.s + T.L / 2) - T.L / 2;
  if (flight.cave) syncGate(); else if (q >= 0 && q < 400) { const okGate = Math.abs(flight.pro.u - g.u) < g.half + 2 && flight.pos.y < g.top; emit('gate', { i: G.gate, ok: okGate, streak: okGate ? G.streak + 1 : 0 }); if (okGate) { flight.fuel = Math.min(100, flight.fuel + 18); G.streak++; snd.gate(); style('Gate', 100); note(G.streak > 2 ? `Gate, streak ${G.streak}` : 'Gate', .7); } else { G.streak = 0; snd.miss(); note('Gate missed', .7); } G.gate = (G.gate + 1) % course.gates.length; } else if (q >= 400) syncGate();
  // okrążenia
  const a = Math.floor(prev / T.L), b = Math.floor(G.total / T.L);
  if (b > a && b >= 0) { const inRace = racing() && room.startAt < now, cross = now - (G.total - b * T.L) / flight.speed, base = b === 0 ? null : G.lapAt; if (b > G.lap || !G.lapAt) {
    if (inRace && b === 0) G.lapAt = room.startAt; else { if (base) { const t = cross - base; if (!G.best || t < G.best) G.best = t; snd.lap(); emit('lap', { time: t, best: G.best }); note(`Lap ${fmt(t)}`, 2.2); } G.lapAt = cross; } G.lap = Math.max(b, G.lap);
    if (inRace && b >= room.laps && !G.finished) { G.finished = cross - room.startAt; net.send({ t: 'fin', time: G.finished, best: G.best }); emit('finish', { time: G.finished, best: G.best }); snd.finish?.(); G.mode = 'auto'; me.line = G.total; me.pose.first = true; me.pose.up.copy(flight.up); note(`Finish! ${fmt(G.finished)}`, 4); } } }
}

// ---- interfejs ----------------------------------------------------------
// Dodatkowe moduły (extras.js, social.js) dostają wspólny kontekst i zdarzenia: gate, crash, rcrash, lap, go, finish, mach
const ext = [], emit = (n, d = {}) => { for (const e of ext) try { e.event?.(n, d); } catch (x) { console.error(x); } };
async function loadExtras() {
  const ctx = { THREE, scene, camera: cam, renderer, world, course, T, place, SUN, snd, net, note, hud: $('hud'), quality: () => quality, flying: () => flying, room: () => room, G, ST, style, emit, get flight() { return flight; }, get sam() { return sam; },
    me: { get pos() { return me.pose.pos; }, get vel() { return me.pose.vel; }, get quat() { return me.pose.q; }, get speed() { return me.speed(); }, get ab() { return me.ab; }, get dead() { return G.dead > 0; }, get gate() { return G.gate; }, get color() { return COLORS[set.color][1]; } },
    others: () => [...others.values(), ...bots].filter(o => o.jet.group.visible).map(o => ({ id: o.id, name: o.name, color: COLORS[o.color][1], pos: o.pose.pos, vel: o.pose.vel })) };
  for (const f of ARENA ? ['./social.js', './death.js', './tricks.js'] : ['./extras.js', './social.js', './death.js', './tricks.js']) try { const e = await (await import(f)).create(ctx); if (e) ext.push(e); } catch (x) { console.error('Add-on', f, x); }
}
let noteT = 0; function note(t, sec = 1.8) { $('note').textContent = t; $('note').classList.add('on'); noteT = sec; }
$('colors').innerHTML = COLORS.map(([n, c], i) => `<button type="button" style="--c:${c}" aria-label="${n}" title="${n}" data-i="${i}"></button>`).join('');
const paint = () => document.querySelectorAll('#colors button').forEach((b, i) => b.setAttribute('aria-pressed', i === set.color)); paint();
$('colors').onclick = e => { const i = e.target.dataset.i; if (i === undefined) return; set.color = +i; store.set('color', i); paint(); me?.jet.setLook(set.color); hello(); };
$('name').value = set.name; $('ctl').value = set.ctl; $('assist').checked = set.assist; $('invert').checked = set.invert; $('qual').value = set.qual;
$('gpu').hidden = !weak; document.querySelectorAll('#maps button').forEach(b => { b.setAttribute('aria-pressed', (b.dataset.map === 'fields') === ARENA); b.onclick = () => { if ((b.dataset.map === 'fields') !== ARENA) location.search = b.dataset.map === 'fields' ? '?map=fields' : ''; }; }); if (ARENA) $('tagline').textContent = 'Dogfight over the green fields.'; const K = (names, text) => { const d = document.createElement('div'), t = document.createElement('dt'), s = document.createElement('dd'); s.textContent = text; for (const n of names) { const k = document.createElement('kbd'); k.textContent = n; t.append(k); } d.append(t, s); return d; }, showCtl = () => { const w = aiming(), L = (...ids) => ids.map(i => lab(i));
  $('sensrow').hidden = $('ctlhint').hidden = !aiming(); $('assist').closest('.chk').querySelector('small').textContent = aiming() ? 'the instructor will not dive into the ground' : 'holds your attitude, keeps you off the ground and walls'; $('invert').closest('.chk').querySelector('small').textContent = aiming() ? 'moving the mouse up lowers the nose' : 'W and moving the mouse up lower the nose';
  $('keys').replaceChildren(...(w ? [K(['Mouse'], 'point where to fly'), K(L('thrUp', 'thrDown'), 'throttle'), K(L('left', 'right'), 'roll')] : [K(L('left', 'right'), 'roll (hold for barrel rolls)'), K(L('pull', 'push'), 'nose up, nose down')]), K(L('ab'), 'afterburner'), K(L('brake'), 'air brake'), K(L('yawL', 'yawR'), 'rudder'),
    ...(ARENA ? [K(lab('gun', 1), 'gun'), K(lab('msl', 1), 'missile'), K(L('flare'), 'flares against missiles'), K(L('target'), 'next target'), K(L('smokeA'), 'colored smoke')] : [K(L('reset'), 'back to track'), K(L('smokeC'), 'colored smoke')]),
    ...(w ? [K(L('look'), 'hold to look around'), K(L('camW'), 'camera'), K(L('zoom'), 'hold to zoom'), K(L('cursor'), 'show the cursor')] : [K(L('cam'), 'camera'), K(L('back'), 'look back')]), K(L('eject'), 'eject'), K(L('chat'), 'chat'), K(L('r1', 'r2', 'r3', 'r4'), 'reactions'), K(L('records'), 'records'), K(L('sound'), 'sound'), K(['Esc'], 'menu')); $('go').querySelector('kbd').textContent = lab('start');
}; initKeys({ mode: () => aiming() ? 'wt' : 'std', flying: () => flying, changed: showCtl }); $('keysbtn').onclick = openBinds; $('clouds').value = set.clouds; $('clouds').onchange = e => { set.clouds = e.target.value; store.set('clouds', set.clouds); res.cl = 1; setClouds(); }; $('sens').value = set.sens; $('sens').oninput = e => { set.sens = +e.target.value; store.set('sens', set.sens); }; showCtl(); $('ctl').onchange = e => { set.ctl = e.target.value; store.set('ctl', set.ctl); aim.seen = -1; aim.cursor = false; showCtl(); }; $('assist').onchange = e => { set.assist = e.target.checked; store.set('assist', +set.assist); }; $('invert').onchange = e => { set.invert = e.target.checked; store.set('invert', +set.invert); };
$('qual').onchange = e => { set.qual = e.target.value; store.set('qual', set.qual); res.i = 0; res.cl = 1; res.lock = false; setQuality(set.qual === 'auto' ? autoQ : +set.qual); };
const hello = () => net?.hello({ name: $('name').value.trim() || 'Pilot', color: set.color, jet: set.jet });
function pickJet(i) { set.jet = (i + JETS.length) % JETS.length; store.set('jet', set.jet); showJet(); hello(); if (!me) return; me.jet.setKind(set.jet); jets.type(set.jet, false).then(() => { if (jets.types[set.jet]) flight.setJet(JETS[set.jet], jets.types[set.jet].meta); }, () => {}); }
function showJet() { const j = JETS[set.jet]; $('jname').textContent = j.name; $('jinfo').textContent = j.info; $('jstats').replaceChildren(...[['Speed', j.speed, .97, 1.04], ['Agility', j.turn, .93, 1.09], ['Acceleration', j.accel, .93, 1.12]].map(([n, v, a, b]) => { const r = document.createElement('div'), s = document.createElement('span'), i = document.createElement('i'); s.textContent = n; i.style.setProperty('--v', (.2 + .8 * (v - a) / (b - a)) * 100 + '%'); r.append(s, i); return r; })); }
$('jprev').onclick = () => pickJet(set.jet - 1); $('jnext').onclick = () => pickJet(set.jet + 1); showJet();
$('form').onsubmit = e => { e.preventDefault(); if (ready) closeMenu(); };
function closeMenu() { set.name = $('name').value.trim(); store.set('name', set.name); hello(); snd.start(); flying = true; $('menu').hidden = true; $('hud').hidden = false; document.activeElement?.blur(); if (G.mode === 'attract') toFree(); camInit = true; grab(); }
function openMenu() { flying = false; aim.cursor = false; document.exitPointerLock?.(); $('hud').hidden = true; for (const k in key) key[k] = 0; $('menu').hidden = false; $('flytext').textContent = 'Resume flight'; }
$('go').onclick = () => { startRace(); $('go').blur(); }; $('laps').onchange = $('bots').onchange = e => { net.send({ t: 'cfg', laps: +$('laps').value, bots: +$('bots').value }); e.target.blur(); };

function standings() {
  const L = [{ id: net.id, name: set.name || 'Pilot', color: set.color, total: G.total, time: G.finished, best: G.best, me: true, speed: flight.speed }], act = room && room.phase !== 'free' && G.raceSeed;
  for (const o of others.values()) if (!act || o.racing) L.push(o); if (act) { const t = net.now() - room.startAt; for (const b of bots) L.push({ id: b.id, name: b.name, color: b.color, total: b.total, time: b.time <= t ? b.time : null, best: b.best, speed: b.speed }); if (!room.players.find(p => p.id === net.id)?.racing) L.shift(); }
  return L.sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || b.total - a.total);
}
function row(tag, cells) { const r = document.createElement('tr'); for (const c of cells) { const d = document.createElement('td'); d.textContent = c; r.append(d); } if (tag) r.className = 'me'; return r; }
function showResults() { const L = [...room.players.filter(p => p.racing).map(p => ({ ...p, me: p.id === net.id })), ...bots].sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9)); $('results').hidden = false; $('note').classList.remove('on'); $('results').querySelector('tbody').replaceChildren(...L.map((p, i) => row(p.me, [i + 1, p.name, p.time == null ? 'Did not finish' : fmt(p.time), fmt(p.best)]))); }

const mapC = $('map').getContext('2d'); let mapBg;
function drawMap() {
  const S = 380, k = S / 12200, X = x => S / 2 + x * k, c = mapC; if (!mapBg) { mapBg = document.createElement('canvas'); mapBg.width = mapBg.height = S; const b = mapBg.getContext('2d'); const path = () => { b.beginPath(); for (let i = 0; i < T.n; i += 6) b.lineTo(X(T.X[i]), X(T.Z[i])); b.closePath(); }; b.lineJoin = 'round'; path(); b.strokeStyle = 'rgba(20,15,12,.72)'; b.lineWidth = 17; b.stroke(); path(); b.strokeStyle = 'rgba(255,250,240,.95)'; b.lineWidth = 5; b.stroke(); const o = T.at(0, {}); b.lineWidth = 7; b.strokeStyle = '#ff4b2e'; b.beginPath(); b.moveTo(X(o.x - o.rx * 390), X(o.z - o.rz * 390)); b.lineTo(X(o.x + o.rx * 390), X(o.z + o.rz * 390)); b.stroke(); }
  c.clearRect(0, 0, S, S); c.drawImage(mapBg, 0, 0); const dot = (p, col, r) => { c.beginPath(); c.arc(X(p.x), X(p.z), r, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = '#14100e'; c.stroke(); };
  for (const o of [...others.values(), ...bots]) if (o.jet.group.visible) dot(o.pose.pos, COLORS[o.color][1], 8); dot(me.pos(), '#d8ff3e', 11);
}
const P2 = new V3(); function screen(p) { P2.copy(p).project(cam); return P2.z > 1 ? null : [(P2.x * .5 + .5) * innerWidth, (-P2.y * .5 + .5) * innerHeight]; }
const put = (el, q) => { el.style.display = q ? '' : 'none'; if (q) el.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; };
let slowT = 0;
function hud(dt, now) {
  if (noteT > 0 && (noteT -= dt) <= 0) $('note').classList.remove('on'); if ($('hud').hidden) return; const fly = G.mode === 'fly' && !G.dead, race = room && room.phase !== 'free' && G.raceSeed, spd = me.speed();
  $('speed').textContent = G.dead > 0 ? 0 : Math.round(spd * 3.6); $('fuel').firstElementChild.style.transform = `scaleX(${flight.fuel / 100})`; $('fuel').className = flight.fuel < 15 ? 'low' : ''; $('abt').className = me.ab ? 'on' : ''; $('gee').textContent = `${flight.n.toFixed(1)} g`; $('gee').className = Math.abs(flight.n) > 7.5 ? 'hi' : ''; $('alt').textContent = flight.pos.y < -.5 ? `${Math.round(-flight.pos.y)} m underwater` : `${Math.round(Math.max(0, flight.pos.y))} m`; $('style').hidden = !(ST.t > 0 && ST.pts > 20); if (!$('style').hidden) { $('sname').textContent = ST.last; $('spts').textContent = Math.round(ST.pts); $('smul').textContent = ST.mul > 1 ? `×${ST.mul}` : ''; $('stime').style.transform = `scaleX(${ST.t / 2.6})`; } $('stotal').textContent = ST.total ? `Style ${ST.total}` : ''; $('mach').textContent = `Mach ${(spd / 343).toFixed(2)}`; $('mach').className = spd > 343 ? 'on' : '';
  const st = me.pose, a = P1.copy(st.pos).addScaledVector(st.vel, 1.2); put($('fpm'), fly && G.view !== 1 || fly ? screen(a) : null); $('stick').hidden = !(set.ctl !== 'keys' && fly && flying); $('stick').className = aiming() ? 'aim' : ''; const abt = aiming() && !me.ab ? `Throttle ${Math.round(aim.thr * 100)}%` : 'Afterburner'; if ($('abt').textContent !== abt) $('abt').textContent = abt; if (!$('stick').hidden) put($('stick'), aiming() ? screen(P1.copy(st.pos).addScaledVector(aim.d, 1500)) : [(mouse.x + 1) / 2 * innerWidth, (mouse.y + 1) / 2 * innerHeight]);
  const g = course.gates[G.gate], q = fly && g ? screen(P1.copy(g.c)) : null; put($('gate'), q); if (q) $('gate').lastElementChild.textContent = `${Math.round(Math.hypot(g.c.x - st.pos.x, g.c.z - st.pos.z))} m`;
  const tg = $('tags'), list = [...others.values(), ...bots].filter(o => o.jet.group.visible); while (tg.children.length < list.length) tg.append(document.createElement('span')); while (tg.children.length > list.length) tg.lastChild.remove();
  list.forEach((o, i) => { const e = tg.children[i], d = o.pose.pos.distanceTo(cam.position), p = d < (ARENA ? 3200 : 1800) && o !== combat?.target ? screen(P1.copy(o.pose.pos).setY(o.pose.pos.y + 4 + d * .018)) : null; put(e, p); if (p) { const t = `${o.name}  ${Math.round(d)} m`; if (e.textContent !== t) e.textContent = t; e.style.setProperty('--c', COLORS[o.color][1]); e.style.opacity = clamp(1.6 - d / 1200, .35, 1); } });
  let w = ''; if (fly && !ARENA) { if (flight.vel.x * T.TX[flight.pro.i] + flight.vel.z * T.TZ[flight.pro.i] < -40) w = 'Wrong way'; } if (!net.ok) w = 'No connection to the server'; if ($('warn').textContent !== w) $('warn').textContent = w;
  if (race && room.phase !== 'results') { const t = now - room.startAt; $('time').textContent = fmt(G.finished ?? Math.max(0, t)); } else if (race) $('time').textContent = G.finished ? fmt(G.finished) : 'Race over'; else if (!ARENA) $('time').textContent = G.lapAt && G.mode === 'fly' ? fmt(now - G.lapAt) : 'Free flight'; $('bestlap').textContent = G.best ? `Best lap ${fmt(G.best)}` : '';
  // odliczanie
  let c = ''; if (race) { const t = room.startAt - now; if (t > 0 && racing()) { c = t < 5 ? String(Math.ceil(t)) : ''; if (c && +c !== G.count) { G.count = +c; if (+c <= 3) snd.beep(false); } } else if (t > -1.2 && racing()) { c = 'START'; if (G.count !== 0) { G.count = 0; snd.beep(true); emit('go'); } } } if ($('count').textContent !== c) { $('count').textContent = c; $('count').className = c === 'START' ? 'go' : ''; }
  if ((slowT -= dt) > 0) return; slowT = .12; if (ARENA) { combat.radar(mapC, COLORS); $('time').textContent = combat.board($('board'), COLORS); $('lobby').hidden = false; $('lstate').textContent = `${lab('gun')}: gun. ${lab('msl')}: missile. ${lab('flare')}: flares. ${lab('target')}: next target.`; return; }
  { const v = flight.speed, hot = fly && flying && !flight.cave && flight.pos.y < 75 && v > cornerSpeed(flight.pro.s, v, 1.9) * 1.06, k = hot ? course.bend(flight.pro.s, 20, 60 + v * 1.9) : 0; $('turn').hidden = !hot; if (hot) { $('turn').textContent = k > 0 ? 'Hard right ›››' : '‹‹‹ Hard left'; $('turn').className = k > 0 ? 'r' : 'l'; } } drawMap(); const L = standings(), i = L.findIndex(p => p.me); $('pos').hidden = !race || i < 0; $('place').textContent = i + 1; $('of').textContent = `/ ${L.length}`; $('lap').textContent = `Lap ${clamp(G.lap + 1, 1, room?.laps ?? 1)} / ${room?.laps ?? 1}`;
  const lead = L[0]; $('board').replaceChildren(...L.slice(0, 10).map((p, n) => { const li = document.createElement('li'); if (p.me) li.className = 'me'; li.style.setProperty('--c', COLORS[p.color][1]); const b = document.createElement('b'), k = document.createElement('i'), s = document.createElement('span'), e = document.createElement('span'); b.textContent = race ? n + 1 : ''; s.textContent = p.name; e.textContent = !race ? '' : p.time != null ? fmt(p.time) : n && lead.time == null ? `+${(Math.max(0, lead.total - p.total) / Math.max(120, p.speed || 200)).toFixed(1)}` : ''; li.append(b, k, s, e); return li; }));
  $('lobby').hidden = room?.phase !== 'free'; $('lstate').textContent = others.size ? `Ready to start: ${others.size + 1}` : 'You are alone. The bots will keep you company.'; if (room?.phase === 'results') $('next').textContent = `Free flight in ${Math.max(0, Math.ceil(room.endAt - now))} s`; else if (race && !racing()) { if (noteT <= 0) note('Race in progress. You will join the next one.', 3); } else if (race && room.endAt && !G.finished) $('bestlap').textContent = `Finish closes in ${Math.max(0, Math.ceil(room.endAt - now))} s`;
}
const P1 = new V3();

// ---- kamera --------------------------------------------------------------
const cq = new THREE.Quaternion(), cc = { pos: new V3(), vel: new V3(), look: new V3() };
let camInit = true, wasView = -1, camFov = 62; const camTop = new V3(0, 1, 0); const cp = new V3(), cl = new V3(), cu = new V3(0, 1, 0), cf = new V3(), ct = new V3();
function camera(dt, t) {
  const wt = aiming() && G.mode === 'fly', back = key.KeyV && !aiming(), mode = flying ? G.view + (back ? 10 : 0) : 9; if (wt && flying) levelAim(dt); if (mode !== wasView) { wasView = mode; camCut = true; }
  const st = me.pose, v = me.speed(), f = cf.copy(st.vel).normalize(); let near = 1;
  if (!flying && (G.mode === 'attract' || G.mode === 'fly')) { // ujęcie do menu
    const a = t * .16 + 2.3, r = 21 + Math.sin(t * .23) * 4; ct.set(Math.cos(a) * r, 4.2 + Math.sin(t * .31) * 3, Math.sin(a) * r).applyAxisAngle(cu.set(0, 1, 0), Math.atan2(-f.x, -f.z)); cp.copy(st.pos).add(ct); const h = Math.max(world.height(cp.x, cp.z), 0) + 3; if (cp.y < h) cp.y = h; cam.position.copy(cp); cam.up.set(0, 1, 0); cl.crossVectors(ct, cam.up).normalize(); cam.lookAt(P1.copy(st.pos).addScaledVector(cl, innerWidth > 900 ? 6.5 : 0)); camFov = 50;
  } else if (G.dead > 0 && (G.wreck || G.eject)) { // ujęcie katastrofy: kamera wyhamowuje, unosi się i śledzi wrak
    const w = (G.eject ?? G.wreck).focus, d = cc.pos.distanceTo(w), K1 = 1; if (G.eject) { const k = 1 - Math.exp(-dt * (G.wreckT < .4 ? 1.5 : 4.5)); P1.copy(flight.vel).setY(0).normalize(); cc.pos.lerp(P1.set(w.x - P1.x * 13 + P1.z * 7, w.y + 2.5, w.z - P1.z * 13 - P1.x * 7), k); cc.vel.set(0, 0, 0); } else cc.vel.multiplyScalar(Math.exp(-dt * 2.1)); if (d > 62 * K1) cc.vel.addScaledVector(P1.subVectors(w, cc.pos).normalize(), dt * (d - 62 * K1) * 2.6); if (d < 36 * K1) cc.vel.addScaledVector(P1.subVectors(cc.pos, w).normalize(), dt * 95); cc.vel.y += dt * 6; cc.pos.addScaledVector(cc.vel, dt); const h = Math.max(world.height(cc.pos.x, cc.pos.z), 0) + 4; if (cc.pos.y < h) { cc.pos.y = h; cc.vel.y = Math.max(cc.vel.y, 3); } cc.look.lerp(w, 1 - Math.exp(-dt * 7)); cam.position.copy(cc.pos); cam.up.set(0, 1, 0); cam.lookAt(cc.look); camFov = lerp(camFov, 58, 1 - Math.exp(-dt * 2));
  } else if (G.view === 1 && !G.dead) { near = .25; const fl = G.mode === 'fly', free = wt ? key.KeyC ? { x: aim.fx / 2.1, y: aim.fy } : null : !ARENA && set.ctl !== 'mouse' && mouse.r ? { x: mouse.x, y: mouse.y } : null, up = P1.set(0, 1, 0).applyQuaternion(cq.copy(st.q).invert()); cockpit.look(dt, { ax: fl ? flight.ax : 0, ay: fl ? flight.ay : 0, n: st.n, ab: me.ab, brake: fl && flight.input.brake, roll: clamp(up.x, -1, 1), back, look: free }); cam.position.fromArray(me.jet.T.meta.eye).add(cl.copy(cockpit.pos)).applyQuaternion(st.q).add(st.pos); cam.quaternion.copy(st.q).multiply(cockpit.head); camFov = lerp(camFov, 74 + clamp((v - 180) / 170, 0, 1) * 6 + me.ab * 2, 1 - Math.exp(-dt * 4)); }
  else if (wt) { // kamera patrzy tam, gdzie celownik, a samolot leci przed nią
    const far = G.view === 2, lag = clamp((v - (G.vs = lerp(G.vs ?? v, v, 1 - Math.exp(-dt * 1.6)))) * .11, -2.5, 7), D = (far ? 29 : 17.5) + lag, H = far ? 7 : 4.3; if (camInit || camCut) { aim.sd.copy(aim.d); aim.su.copy(aim.up); camInit = false; camCut = true; } const k = 1 - Math.exp(-dt * 24); aim.sd.lerp(aim.d, k).normalize(); aim.su.lerp(aim.up, k).addScaledVector(aim.sd, -aim.su.dot(aim.sd)).normalize();
    cl.copy(aim.sd); cu.copy(aim.su); if (Math.abs(aim.fx) + Math.abs(aim.fy) > .002) { cl.applyAxisAngle(cu, -aim.fx); ct.crossVectors(cl, cu).normalize(); cl.applyAxisAngle(ct, -aim.fy); cu.applyAxisAngle(ct, -aim.fy); } cam.position.copy(st.pos).addScaledVector(cl, -D).addScaledVector(cu, H); cp.copy(cam.position).sub(st.pos); const h = Math.max(world.height(cam.position.x, cam.position.z), 0) + 1.4; if (cam.position.y < h) cam.position.y = h; camTop.copy(cu);
    cam.up.copy(cu); cam.lookAt(ct.copy(cam.position).addScaledVector(cl, 100)); camFov = lerp(camFov, (74 + clamp((v - 200) / 190, 0, 1) * 14 + me.ab * 4) * (1 - .6 * aim.zoom), 1 - Math.exp(-dt * (aim.zoom > .01 ? 14 : 3)));
  } else {
    const far = G.view === 2, lag = clamp((v - (G.vs = lerp(G.vs ?? v, v, 1 - Math.exp(-dt * 1.6)))) * .11, -2.5, 7), D = (far ? 27 : 15.5) + lag, dk = G.uwk = lerp(G.uwk ?? 0, flight.sub > .5 && flying ? 1 : 0, 1 - Math.exp(-dt * 7)), H = (far ? 6.5 : 3.7) * (1 - .62 * dk); if (camInit || camCut || camTop.dot(st.up) < -.9) camTop.copy(st.up); camTop.lerp(st.up, 1 - Math.exp(-dt * 11)).addScaledVector(f, -camTop.dot(f)).normalize(); ct.copy(st.pos).addScaledVector(f, back ? D : -D).addScaledVector(camTop, H); if (camInit) { cp.copy(ct).sub(st.pos); camInit = false; camCut = true; G.vs = v; } ct.sub(st.pos); cp.lerp(ct, 1 - Math.exp(-dt * 9)); if (cp.lengthSq() > 1) cp.setLength(Math.max(cp.length(), ct.length() * .95)); cam.position.copy(st.pos).add(cp); const gh = world.height(cam.position.x, cam.position.z), h = (dk > .5 ? gh : Math.max(gh, 0)) + 1.4; if (cam.position.y < h) cam.position.y = h; if (dk > .5 && gh < -2) cam.position.y = Math.min(cam.position.y, -.55);
    cam.up.copy(camTop); cl.copy(st.pos).addScaledVector(f, back ? -30 : 40).addScaledVector(camTop, 1.6); cam.lookAt(cl); camFov = lerp(camFov, 74 + clamp((v - 200) / 190, 0, 1) * 21 + me.ab * 5, 1 - Math.exp(-dt * 3));
  }
  G.shake = Math.max(0, (G.shake ?? 0) - dt * 1.6); const sh = G.shake * .5 + (flying && G.mode === 'fly' && !G.dead ? me.ab * .028 + clamp(1 - flight.near / 20, 0, 1) * .03 + flight.scrape * .16 : 0); if (flying && !G.dead) { const a = (G.view === 1 ? .18 : .4) * clamp((v - 170) / 230, 0, 1.2) * (.0016 + clamp(1 - (st.pos.y - 8) / 30, 0, 1) * .0022) + sh * .035; cam.rotateX(noise(t * 17, 3) * a * 1.6); cam.rotateY(noise(t * 14, 9) * a * 1.4); cam.rotateZ(noise(t * 11, 21) * a * 1.8); } else if (sh > .001) { cam.rotateX((Math.random() - .5) * sh * .09); cam.rotateY((Math.random() - .5) * sh * .09); }
  if (Math.abs(cam.fov - camFov) > .02 || cam.near !== near) { cam.fov = camFov; cam.near = near; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
}

// ---- pętla ----------------------------------------------------------------
let last = 0, sendT = 0, line = 0, fpsT = 0, fpsN = 0; const tip = new V3();
function trail(o, pose, dt, vis) { const k = vis ? clamp((Math.abs(pose.n) - 3.5) / 4.5, 0, 1) * .55 + (o.ab ? .10 : .03) : 0; o.tr.forEach((q, i) => q.update(dt, tip.copy(o.jet.tips[i]).applyQuaternion(pose.q).add(pose.pos), k, cam.position)); }
/** Stożek pary przy przekraczaniu bariery dźwięku. */
const cone = { t: 9, make() { const g = new THREE.CylinderGeometry(1.2, 9.5, 5.5, 48, 12, true).rotateX(-Math.PI / 2); this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { a: { value: 0 }, tNoise: world.uni.tNoise, time: world.uni.time }, vertexShader: 'varying vec2 v; varying float e; void main(){ v = uv; vec4 p = modelViewMatrix * vec4(position, 1.); e = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 v; varying float e; uniform float a, time; uniform sampler2D tNoise; void main(){ float n = texture2D(tNoise, vec2(v.x * 3., v.y * .5 + time * 1.7)).r; float k = smoothstep(0., .5, v.y) * smoothstep(1., .8, v.y); gl_FragColor = vec4(vec3(1.25), a * k * (.25 + n) * (1. - e * .6)); }' })); this.m.renderOrder = 5; scene.add(this.m); }, update(dt) { this.t += dt; const m = this.m; m.visible = this.t < 1.1 && !G.dead; if (!m.visible) return; m.position.copy(me.pose.pos); m.quaternion.copy(me.pose.q); const k = this.t / 1.1; m.scale.setScalar(.8 + k * .5); m.material.uniforms.a.value = Math.sin(Math.min(1, k * 1.15) * Math.PI) * .75; } };
/** Kolorowy dym jak na pokazach lotniczych, widoczny dla wszystkich. */
const smokes = new Map(); function smokeTrails(dt) { const L = [{ id: 'me', on: G.smoke && !G.dead && G.mode !== 'attract', pose: me.pose, jet: me.jet, color: set.color }, ...[...others.values()].map(o => ({ id: o.id, on: o.smoke && !o.dead, pose: o.pose, jet: o.jet, color: o.color }))]; for (const o of L) { let t = smokes.get(o.id); if (!t && !o.on) continue; if (!t || t.color !== o.color) { t?.t.dispose(); smokes.set(o.id, t = { color: o.color, t: new Trail(scene, COLORS[o.color][1], .95, 150, .028) }); } t.t.update(dt, P1.set(0, .1, 8.2).applyQuaternion(o.pose.q).add(o.pose.pos), o.on ? .72 : 0, cam.position); } for (const id of smokes.keys()) if (id !== 'me' && !others.has(id)) { smokes.get(id).t.dispose(); smokes.delete(id); } }
/** Prędkość, z jaką da się wylatać najbliższe zakręty (sek sekund do przodu). */
const cornerSpeed = (s, v, sec) => Math.sqrt(66 * flight.k.turn / Math.max(1e-5, Math.abs(course.bend(s, 20, 60 + v * sec))));
let camCut = false, lastS = 0;
/** Jak głęboko w tunelu jest maszyna: 0 na zewnątrz, 1 w środku. */
function inTunnel() { if (flight.cave) return 1; const q = T.wrap(G.total); let k = 0; for (const it of course.items) if (it.kind === 'tunnel') { const t = it.shapes[0]; if (q > t.a && q < t.b && me.pose.pos.y < t.top) k = Math.max(k, Math.min(1, (q - t.a) / 30, (t.b - q) / 30)); } return k; }
/** Szum przelatującej obok przeszkody lub bramki. */
function passing(v) { const q = G.total; if (flying && G.mode === 'fly' && !G.dead && q > lastS && q - lastS < 60) { const a = T.wrap(lastS), b = a + (q - lastS); for (const it of course.items) { const m = (it.a + it.b) / 2; if (m > a && m <= b) snd.whoosh(it.kind === 'tunnel' ? 1.6 : 1.1, v); } for (const g of course.gates) if (g.s > a && g.s <= b) snd.whoosh(.55, v); } lastS = q; }
function wake(p, v) { if (water.wet(p)) return; const h = Math.max(0, world.height(p.x, p.z)), gap = p.y - h; if (gap > 17) return; P1.copy(p).addScaledVector(v, -.045); P1.y = h + .4; parts.dust(P1, v, 1 - gap / 20); }
function tick(dt, ms = performance.now()) {
  const now = ms / 1000 + net.off, rt = room && G.raceSeed ? now - room.startAt : 0; course.update(now);
  if (G.mode === 'attract') { line += 190 * dt; linePose(line, 190, 0, 4, me.pose, dt); me.ab = 0; }
  else if (G.mode === 'form') { const s = G.gridS + Math.min(0, rt) * FORM_V; G.total = s; linePose(s, FORM_V, G.gridU, G.gridY, me.pose, dt); me.ab = 0; if (rt >= 0) { course.lineAt(G.gridS, lo); flight.reset(T.wrap(G.gridS), lo.u + G.gridU, lo.y + G.gridY, 200); G.mode = 'fly'; G.total = G.gridS; G.lap = 0; G.lapAt = 0; G.ghost = 1.2; G.streak = 0; syncGate(); camInit = true; } }
  else if (G.mode === 'auto') { me.line += 200 * dt; G.total = me.line; linePose(me.line, 200, 0, 6, me.pose, dt); me.ab = 0; }
  else if (G.dead > 0) { G.wreckT += dt; if ((G.dead -= dt) <= 0) { const ej = G.eject; G.wreck = null; respawn(!!ej); G.eject = null; pilot.stop(); } }
  else { // fizyka stałym krokiem
    if (flying && !G.ai) readInput(flight.input); else { const I = flight.input; I.hold = false; I.aim = null; I.thr = 1; aim.seen = -1; const look = flight.speed * 1.0; course.lineAt(flight.pro.s + look, lo); const p = place(flight.pro.s + look, lo.u, lo.y, P1).sub(flight.pos), a = Math.atan2(p.x * -flight.vel.z + p.z * flight.vel.x, p.x * flight.vel.x + p.z * flight.vel.z); I.x = clamp(Math.sign(a) * (Math.abs(a) * 6.4) ** .8, -1, 1); I.y = clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)) / .54 * 1.4, -1, 1); const vs = cornerSpeed(flight.pro.s, flight.speed, 2); I.ab = G.ai && Math.abs(a) < .07 && flight.fuel > 8 && flight.speed < vs * .92 ? 1 : 0; I.yaw = 0; I.brake = Math.abs(a) > .35 || flight.speed > vs * 1.03 ? 1 : 0; }
    let draft = 0; for (const o of [...others.values(), ...bots]) { if (!o.jet.group.visible) continue; P1.subVectors(o.pose.pos, flight.pos); const d = P1.length(); if (d > 14 && d < 190 && P1.dot(flight.vel) / (d * flight.speed) > .985) draft = 1; } G.draft = draft; G.ghost = Math.max(0, G.ghost - dt);
    let r = null, n = Math.max(1, Math.ceil(dt / .0085)); for (let i = 0; i < n && !r; i++) r = flight.step(dt / n, !set.assist && flying, draft, G.ghost > 0 || !flying); progress(dt);
    if (flight.near < 13) flight.fuel = Math.min(100, flight.fuel + dt * 7); if (draft) flight.fuel = Math.min(100, flight.fuel + dt * 4); if (flight.scrapeAt) { flight.wet ? parts.dust(flight.scrapeAt, flight.vel, .6) : parts.sparks(flight.scrapeAt, flight.vel); if (Math.random() < .3) snd.tone(120, .1, .06, 'sawtooth', 70); flight.scrapeAt = null; } wake(flight.pos, flight.vel);
    if (r && G.mode === 'fly') crash(); if (G.mode === 'fly') { const p = me.pose; p.pos.copy(flight.pos); p.vel.copy(flight.vel); p.acc.copy(flight.acc); p.q.copy(flight.q); p.up.copy(flight.up); p.n = flight.n; me.ab = flight.ab; }
  }
  for (const o of others.values()) o.update(dt, now); if (room && G.raceSeed) for (const b of bots) { b.update(rt, dt); b.jet.group.visible = true; const p = b.jet.group; p.position.copy(b.pose.pos); p.quaternion.copy(b.pose.q); }
  if (flight.veil) { flight.veil = false; if (G.mode === 'fly' && !G.dead) { // przelot przez zasłonę wodospadu
      G.wet = 1; G.shake = Math.max(G.shake ?? 0, .55); sfx.splash(1.1, !flight.cave); for (let i = 0; i < 16; i++) parts.spray(P1.copy(flight.pos).addScaledVector(flight.vel, .02 + i * .006), flight.vel, 1.6);
      if (flight.cave) { style('Secret tunnel', 600); note('Secret tunnel!', 2); flight.fuel = Math.min(100, flight.fuel + 40); emit('secret', { path: flight.path }); } } }
  if (G.mode === 'fly' && !G.dead) { if (flight.surf) { const e = flight.surf; flight.surf = null; water.splash(flight.pos, flight.vel, e.k, e.out); sfx.splash(e.k, e.out); G.shake = Math.max(G.shake ?? 0, e.k * .7); if (e.out) G.wet = Math.min(1, .55 + e.k * .5); else { style('Plunge', 120); G.wet = Math.max(G.wet ?? 0, .5); } } if (water.pick(flight.pos, dt, now)) { flight.fuel = Math.min(100, flight.fuel + 45); sfx.pod(); style('Fuel pod', 250); note('Fuel pod', 1); } }
  G.wet = Math.max(0, (G.wet ?? 0) - dt * .55); if (flight.skim > .3 && G.mode === 'fly' && !G.dead) G.wet = Math.max(G.wet, .42); if (G.wet > .3 && !flight.inW && G.mode === 'fly' && !G.dead) water.drip(flight.pos, flight.vel, G.wet);
  if (!G.dead) water.move('me', me.pose.pos, me.pose.vel, dt, me.ab, true); for (const o of [...others.values(), ...bots]) if (o.jet.group.visible) { const y = o.pose.pos.y, w0 = o.wy ?? y; water.move(o.id, o.pose.pos, o.pose.vel, dt, o.ab, o.pose.pos.distanceToSquared(cam.position) < 9e5); if ((w0 > 0) !== (y > 0) && Math.abs(w0 - y) < 40 && water.wet(o.pose.pos)) water.splash(o.pose.pos, o.pose.vel, .7, y > 0); o.wy = y; }
  water.update(dt); const pe = pilot.update(dt); if (pe === 'chute') { sfx.chute(); G.dead = Math.min(G.dead, 6.2); } else if (pe === 'land') G.dead = Math.min(G.dead, 1.6); styleTick(dt); smokeTrails(dt);
  camera(dt, performance.now() / 1000);
  const inside = G.view === 1 && flying && G.mode !== 'attract' && !(G.dead > 0), vis = true; me.jet.inside = inside; view.shutter = inside ? 1 / 160 : 1 / 110; cockpit.show(inside, me.pose.pos, me.pose.q, me.jet.T.meta.eye); me.jet.group.position.copy(me.pose.pos); me.jet.group.quaternion.copy(me.pose.q); if (!G.dead) me.jet.group.visible = inside || !(G.ghost > 0 && flying && Math.floor(performance.now() / 90) % 2) ; const t = now % 1000;
  me.jet.update(dt, t, { ab: me.ab, n: me.pose.n, yaw: G.mode === 'fly' ? flight.input.yaw : 0, brake: G.mode === 'fly' && flight.input.brake, dist: cam.position.distanceTo(me.pose.pos) }); trail(me, me.pose, dt, !G.dead && vis);
  for (const o of [...others.values(), ...bots]) { if (o.at) { o.jet.group.position.copy(o.pose.pos); o.jet.group.quaternion.copy(o.pose.q); if (o.dead && !o.wasDead) { if (!ARENA) emit('rcrash', { name: o.name, pos: o.pose.pos.clone() }); if (o.pose.pos.distanceTo(cam.position) < 2500) wrecks.spawn(o.jet, o.pose.pos, o.pose.q, o.lastVel ?? o.pose.vel, { normal: world.normal(o.pose.pos.x, o.pose.pos.z, new V3()), vol: clamp(220 / o.pose.pos.distanceTo(cam.position), 0, .8), coast: !!o.ej }); } o.wasDead = o.dead; } o.jet.update(dt, t, { ab: o.ab, n: o.pose.n, dist: cam.position.distanceTo(o.pose.pos) }); trail(o, o.pose, dt, o.jet.group.visible); }
  const slow = G.wreck ? lerp(.32, 1, clamp((G.wreckT - .55) / .9, 0, 1)) : 1; wrecks.update(dt, slow); parts.update(dt * (G.dead > 0 ? slow : 1)); blasts.update(dt * (G.dead > 0 ? slow : 1), cam);
  { const p = flight.pos, s = flight.pro.s; if (sam.update(dt, { pos: p, vel: flight.vel, active: flying && G.mode === 'fly' && !G.dead && !(G.ghost > 0), high: !flight.cave && (p.y > T.rim(s) + 30 || Math.abs(flight.pro.u) > T.width(s) + 170) }, cam)) { flight.hitKind = 'sam'; flight.hitPt = 0; flight.hitN = null; crash(); } if (sam.evaded) { sam.evaded = false; emit('evade'); } if (flight.rolls !== G.rolls) { if (G.rolls !== undefined && flying) sfx.roll(); G.rolls = flight.rolls; } } world.update(cam.position, t, detail);
  sun.target.position.copy(me.pose.pos).addScaledVector(P1.copy(me.pose.vel).normalize(), 130); const tx = 460 / sun.shadow.mapSize.x * 8; for (const k of ['x', 'y', 'z']) sun.target.position[k] = Math.round(sun.target.position[k] / tx) * tx; sun.position.copy(sun.target.position).addScaledVector(SUN, 600);
  const mach = flight.speed / 343; if (G.mode === 'fly' && !G.dead) { if (mach > 1.01 && !G.super) { G.super = true; emit('mach', { on: true }); style('Sound barrier', 300); note('Sound barrier!', 1.4); snd.sonic ? snd.sonic(1) : snd.boom(.45); G.shake = .5; cone.t = 0; } else if (mach < .97) G.super = false; } cone.update(dt);
  const s = me.speed(), u = view.mat.uniforms; u.red.value = lerp(u.red.value, flying && G.mode === 'fly' ? clamp((flight.n - 8.2) / 4, 0, .3) : 0, dt * 3); u.wet.value = G.wet ?? 0; u.uw.value = lerp(u.uw.value, cam.position.y < 0 ? 1 : 0, 1 - Math.exp(-dt * 14)); u.asp.value = cam.aspect; u.time.value = t % 600; view.time = now; view.hide = !!flight?.cave; view.dt = dt; view.shutter = flying ? 1 / 55 : 1 / 120;
  view.jets = [...(vis && !G.dead ? [me.jet.group] : [])]; for (const o of [...others.values(), ...bots].filter(o => o.jet.group.visible).sort((a, b) => a.pose.pos.distanceToSquared(cam.position) - b.pose.pos.distanceToSquared(cam.position))) view.jets.push(o.jet.group); if (camCut) { view.reset(); camCut = false; }
  streaks.update(cam, me.pose.vel, flying && !G.dead && cam.position.y > 0 ? clamp((s - 150) / 230, 0, 1) * .24 : 0, cam.aspect); passing(s);
  if ((sendT += dt) > .045 && G.mode !== 'attract') { sendT = 0; const p = me.pose, live = G.dead > 0 ? 0 : 1, r = (v, d) => +(v * (d < 0 ? live : 1)).toFixed(Math.abs(d)); net.send({ t: 's', d: [r(p.pos.x, 2), r(p.pos.y, 2), r(p.pos.z, 2), r(p.vel.x, -2), r(p.vel.y, -2), r(p.vel.z, -2), r(p.acc.x, -1), r(p.acc.y, -1), r(p.acc.z, -1), r(p.q.x, 4), r(p.q.y, 4), r(p.q.z, 4), r(p.q.w, 4), r(G.total, 1), (me.ab ? 1 : 0) | (G.dead > 0 ? 2 : 0) | (G.smoke ? 4 : 0) | (G.eject ? 8 : 0) | (combat?.firing ? 16 : 0), r(now, 3)] }); }
  const near = [...others.values(), ...bots].filter(o => o.jet.group.visible).map(o => { P1.subVectors(o.pose.pos, cam.position); const d = P1.length() || 1, vr = P1.dot(ct.subVectors(o.pose.vel, me.pose.vel)) / d; return { d, vr, ab: o.ab, pan: clamp(P1.dot(cl.set(1, 0, 0).applyQuaternion(cam.quaternion)) / d, -1, 1) }; }).sort((a, b) => a.d - b.d); snd.update({ speed: s, ab: me.ab, n: me.pose.n, near: flight.near, alive: !G.dead, inside: inTunnel() }, near); sfx.update({ speed: s, sub: G.mode === 'fly' && !G.dead ? Math.max(flight.sub, cam.position.y < 0 ? .8 : 0) : cam.position.y < 0 ? .8 : 0, skim: G.mode === 'fly' ? flight.skim : 0, dive: G.mode === 'fly' ? flight.dive : 0, n: me.pose.n, ab: me.ab, alive: !G.dead });
  for (const e of ext) try { e.update?.(dt, now); } catch (x) { console.error(x); }
  if (cockpit.enabled) { const g = course.gates[G.gate], race = room && room.phase !== 'free' && G.raceSeed, L = race ? standings() : null; let pull = false; if (G.mode === 'fly' && !flight.cave) for (const q of [.4, .7]) { P1.copy(me.pose.pos).addScaledVector(me.pose.vel, q); const h = Math.max(world.height(P1.x, P1.z), -1); if (P1.y < h + 1 && h < me.pose.pos.y + 8 && me.pose.vel.y < -14) pull = true; }
    cockpit.update(dt, { t: now % 1000, q: me.pose.q, pos: me.pose.pos, vel: me.pose.vel, acc: me.pose.acc, speed: s, n: me.pose.n, ax: flight.ax, ay: flight.ay, ab: me.ab, brake: flight.input.brake, fuel: flight.fuel, near: G.mode === 'fly' ? flight.near : 99, skim: flight.skim, pro: flight.pro, cave: flight.cave, hue: flight.path?.hue, gates: course.gates, gate: g && G.mode === 'fly' ? { i: G.gate, c: g.c, d: Math.hypot(g.c.x - me.pose.pos.x, g.c.z - me.pose.pos.z) } : null, rivals: [...others.values(), ...bots].filter(o => o.jet.group.visible).map(o => ({ name: o.name, color: COLORS[o.color][1], pos: o.pose.pos })), missiles: sam.live, missile: sam.live.filter(m => !m.lost).length, over: sam.out > .1, pull, lap: race ? fmt(Math.max(0, now - room.startAt)) : G.lapAt ? fmt(now - G.lapAt) : '', place: L ? `P${L.findIndex(p => p.me) + 1}/${L.length}` : '', color: COLORS[set.color][1], env: scene.environment, snd }, cam); }
  hud(dt, now);
}
function frame(ms) {
  requestAnimationFrame(frame); const raw = (ms - last) / 1000; last = ms; const dt = clamp(raw, .0005, .1);
  if (raw < .5) { fpsT += raw; fpsN++; } if (fpsT > 3) { G.fps = fpsN / fpsT; if (set.qual === 'auto' && flying && document.hasFocus()) tune(G.fps); fpsT = fpsN = 0; } // przed rysowaniem: zmiana jakości czyści obraz, więc ta sama klatka musi go od razu wypełnić
  tick(dt, ms); composer.render(dt);
}

// ---- start -------------------------------------------------------------------
const bar = (f, t) => { $('bar').style.width = f * 100 + '%'; if (t) $('flytext').textContent = t; };
async function boot() {
  await Promise.race([document.fonts.load('900 40px "Saira Condensed"'), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  setQuality(set.qual === 'auto' ? autoQ : +set.qual); await world.build(bar, quality === 0); scene.add(world.group); bar(.92, 'Placing obstacles'); await new Promise(r => setTimeout(r)); course = ARENA ? new Meadow(world) : new Course(world); scene.add(course.group); world.roofs(course.items.filter(i => i.kind === 'tunnel').map(i => ({ ...i.shapes[0] })));
  bar(.95, 'Painting the jets'); await new Promise(r => setTimeout(r)); jets.low = quality === 0; await jets.load(world, set.jet); scene.environment = world.environment(renderer); scene.environmentIntensity = .75; parts = new Fx(scene, world, quality === 0 ? 1100 : 3000); streaks = new Streaks(scene);
  const secrets = ARENA ? undefined : new Secrets(scene, world); flight = new Flight(world, course); flight.secrets = secrets; wrecks = new Wrecks(scene, world, course, jets, parts, snd); blasts = new Blasts(scene, world, parts, snd, wrecks, quality); parts.big = (p, v, k) => blasts.add(p, v, k, k < .6); view.clouds = new Clouds(renderer, scene, cam, { SUN, FOG, fogD: scene.fog.density, opt: ARENA ? {} : { base: 520, top: 1150, s0: 1500, s1: 420, far: 11000, ls: 20, big: 48 } }); sam = ARENA ? combat = new Combat({ scene, world, parts, snd, G, others, keys: key, mouse, cam, hud: $('hud'), net: () => net, room: () => room, flight: () => flight, me: () => me, flying: () => flying, note, style, down: (kind, by) => { flight.hitKind = kind; flight.hitBy = by; flight.hitPt = 0; flight.hitN = null; crash(); } }) : new Sam(scene, world, parts, snd, $('hud')); cockpit = new Cockpit(world, $('hud')); composer.insertPass(cockpit, 1); scene.add(cockpit.blocker()); setQuality(quality); cone.make(); water = new Water(scene, world, parts); pilot = new Ejection(scene, world, parts); flight.setJet(JETS[set.jet], jets.types[set.jet].meta); me = { jet: jets.make(set.jet, set.color, 1), num: 1, pose: mkPose(), tr: trails(), ab: 0, line: 0, speed: () => me.pose.vel.length(), pos: () => me.pose.pos }; scene.add(me.jet.group); line = T.L * .12;
  bar(.98, 'Warming up the engines'); await new Promise(r => setTimeout(r)); linePose(line, 190, 0, 4, me.pose); camera(.016, 0); if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 9000))]);
  net = new Net({ room: onRoom, snap: m => { for (const id in m.p) others.get(+id)?.push(m.p[id]); }, bye: m => { const o = others.get(m.id); if (o) { o.dispose(); others.delete(m.id); } }, full: () => note('The server is full', 9), link: ok => { if (!ok) { $('online').textContent = 'No connection to the server'; for (const o of others.values()) o.dispose(); others.clear(); } } });
  combat?.listen(net.on); ready = true; loadExtras(); hello(); $('fly').disabled = false; $('flytext').textContent = 'Fly'; last = performance.now(); requestAnimationFrame(frame);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.gra = { res, resize, tune, aim, lab, setClouds, combat, cockpit, sam, secrets, blasts, parts, water, pilot, eject, ST, sfx, wrecks, jets, pickJet, crash,  linePose, mkPose, V3, G, T, world, course, flight, me, others, net, set, renderer, cam, tick, composer, view, keys: key, get bots() { return bots; }, get room() { return room; }, setQuality, scene }; // podgląd do testów
}
boot().catch(e => { console.error(e); $('flytext').textContent = 'The game failed to load'; $('online').textContent = String(e?.message ?? e); });
