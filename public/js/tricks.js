// Punkty za akrobacje, ciekawe miejsca i zdarzenia w wyścigu. Dokłada się do serii stylu z main.js (style, ST):
// każdy inny popis podnosi mnożnik, a kraksa kasuje serię. create(ctx) zwraca { update(dt, t), event(nazwa, dane) }.
import * as THREE from 'three';

/** Jednorazowe popisy. */
export const HIT = {
  barrel2: ['Podwójna beczka', 250], barrel3: ['Potrójna beczka', 500], slalom: ['Slalom', 300], leap: ['Odbicie od wody', 200], dolphin: ['Puszczanie kaczek', 700], late: ['W ostatniej chwili', 350], candle: ['Świeca', 200],
  arch: ['Pod łukiem', 200], bridge: ['Pod mostem', 150], over: ['Nad mostem', 250], tunnel: ['Przez tunel', 300], turbines: ['Między wiatrakami', 200], cable: ['Pod kolejką', 150], pillars: ['Między iglicami', 200], slab: ['Pod skałą', 200], hair: ['O włos', 200],
  shower: ['Prysznic', 400], train: ['Nad pociągiem', 400], birds: ['Spłoszone ptaki', 120], balloon: ['Obok balonu', 600],
  centre: ['Środek bramki', 100], gateRoll: ['Bramka z beczką', 300], gateMach: ['Naddźwiękowa bramka', 200], gateEdge: ['Bramka na żyletkę', 250], allGates: ['Komplet bramek', 2500],
  evade: ['Unik przed rakietą', 800], pass: ['Wyprzedzenie', 300], lap: ['Okrążenie', 300], clean: ['Czyste okrążenie', 1000], best: ['Najlepsze okrążenie', 500], record: ['Rekord trasy', 2000]
};
/** Popisy ciągłe: punkty na sekundę. */
export const FLOW = { back: ['Lot na plecach', 140], edge: ['Na żyletkę', 90], heavy: ['Potężne przeciążenie', 80], mach: ['Ponad dźwiękiem', 60], draft: ['W strumieniu', 70], wing: ['Skrzydło w skrzydło', 110], fire: ['Igranie z ogniem', 160] };
const STREAK = { 5: 250, 10: 600, 15: 1000, 20: 1500 }, PLACE = [0, 3000, 1800, 1000], CSS = `
#tricks{position:absolute;left:28px;top:274px;margin:0;padding:0;list-style:none;font:600 16px/1.3 Saira,sans-serif;white-space:nowrap}
#tricks li{animation:trick 1.9s ease-out forwards}#tricks b{color:var(--hot);font:800 20px/1 var(--head)!important;margin-right:7px}
@keyframes trick{0%{opacity:0;transform:translateX(-14px)}12%{opacity:1;transform:none}75%{opacity:1}100%{opacity:0}}
@media(max-width:900px),(max-height:640px){#tricks{left:16px;top:262px;font-size:14px}}@media(prefers-reduced-motion:reduce){#tricks li{animation-timing-function:step-end}}`;
const F = new THREE.Vector3(), Q = new THREE.Vector3();

export function create(ctx) {
  const { G, ST, T, course, me, net } = ctx, fl = () => ctx.flight, el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
  document.head.append(el('style', { textContent: CSS })); const list = el('ol', { id: 'tricks' }); ctx.hud.append(list);
  const used = new Map(), held = {}, seen = new Map(), s = { barrels: 0, barrelAt: -9, wasBarrel: false, turns: [], side: 0, leaps: [], low: null, cand: 0, near: 99, gates: 0, crashes: 0, last: 0, races: 0 };
  const parts = () => ctx.scene.getObjectByName('atrakcje')?.userData.parts ?? [], part = n => parts().find(p => p.constructor.name === n && !p.off);
  const ok = () => ctx.flying() && !G.dead && (G.mode === 'fly' || G.mode === 'auto');

  /** Jednorazowy popis; powtarzany w tej samej serii daje coraz mniej. */
  function hit(k, mul = 1) { const [name, pts] = HIT[k]; add(name, pts * mul); }
  function add(name, pts) {
    if (!ok()) return; if (ST.t <= 0) used.clear(); const n = used.get(name) ?? 0; used.set(name, n + 1); const p = Math.round(pts * .6 ** n / 10) * 10; if (p < 10) return;
    ctx.style(name, p); const li = el('li', {}, el('b', { textContent: '+' + p }), name); list.append(li); while (list.children.length > 3) list.firstChild.remove(); setTimeout(() => li.remove(), 1900);
  }
  /** Popis ciągły: liczy się dopiero po chwili utrzymania. */
  function flow(k, on, dt, wait = .35) { held[k] = on ? (held[k] ?? 0) + dt : 0; if (held[k] > wait) ctx.style(FLOW[k][0], FLOW[k][1] * dt); }
  const once = (k, t, gap) => { if (t - (seen.get(k) ?? -999) < gap) return false; seen.set(k, t); return true; };

  function acrobatics(f, dt, t) {
    F.copy(f.vel).divideScalar(f.speed); const roll = f.vb ? 1 : 0;
    if (roll && (!s.wasBarrel || f.vt < s.vt)) { s.barrels = t - s.barrelAt < 2.4 ? s.barrels + 1 : 1; s.barrelAt = t; if (s.barrels === 2) hit('barrel2'); if (s.barrels >= 3) hit('barrel3'); } s.wasBarrel = !!roll; s.vt = f.vt;
    flow('back', !roll && f.up.y < -.5, dt); flow('edge', !roll && Math.abs(f.up.y) < .3 && f.n < 13, dt); flow('heavy', f.n > 12.5, dt, .5); flow('mach', f.speed > 343, dt, 1);
    const side = f.ax > .6 ? 1 : f.ax < -.6 ? -1 : 0; if (side && side !== s.side) { s.side = side; s.turns = s.turns.filter(q => t - q < 5); s.turns.push(t); if (s.turns.length >= 4) { s.turns.length = 0; hit('slalom'); } }
    s.wet = f.skim > .22 ? (s.wet ?? 0) + dt : s.wet; if (f.skim > .22) s.wetAt = t; if (s.wet > .3 && f.vel.y > 13 && t - s.wetAt < 1.2) { s.wet = 0; hit('leap'); s.leaps = s.leaps.filter(q => t - q < 14); s.leaps.push(t); if (s.leaps.length >= 3) { s.leaps.length = 0; hit('dolphin'); } } if (t - (s.wetAt ?? t) > 1.2) s.wet = 0;
    // wyprowadzenie z nurkowania tuż nad ziemią
    const gap = f.pos.y - Math.max(0, ctx.world.height(f.pos.x, f.pos.z)); if (F.y < -.34 && gap > 25) s.low = { t, min: gap }; else if (s.low) { s.low.min = Math.min(s.low.min, gap); if (t - s.low.t > 2.5 || f.inW) s.low = null; else if (F.y > .06) { if (s.low.min < 15) hit('late'); s.low = null; } }
    s.cand = F.y > .66 ? s.cand + dt : 0; if (s.cand > .6 && once('candle', t, 6)) hit('candle');
  }

  function places(f, t) {
    const a = T.wrap(s.last), d = f.pro.s - a, step = d < -T.L / 2 ? d + T.L : d; s.near = Math.min(s.near + .25, f.near); s.last = f.pro.s; if (step <= 0 || step > 60) return;
    for (const it of course.items) { const m = T.wrap((it.a + it.b) / 2), q = T.wrap(m - a); if (q <= 0 || q > step || !HIT[it.kind.replace(/2$/, '')] || !once(it, t, 12)) continue; const k = it.kind.replace(/2$/, ''); if (k === 'bridge') hit(f.pos.y > 86 ? 'over' : 'bridge'); else if (k !== 'cable' || f.pos.y < 74) hit(k); if (s.near < 10) hit('hair'); s.near = 99; }
  }

  function sights(f, t) {
    for (const w of part('Falls')?.sites ?? []) if (w.foot && Math.hypot(w.foot.x - f.pos.x, w.foot.z - f.pos.z) < 26 && f.pos.y < w.top && once(w, t, 15)) hit('shower');
    const tr = part('Trains'); if (tr) for (let i = 0; i < tr.loco.count; i++) { const m = tr.loco.instanceMatrix.array, o = i * 16; if (Math.abs(m[o + 5]) > .5 && Math.hypot(m[o + 12] - f.pos.x, m[o + 13] - f.pos.y, m[o + 14] - f.pos.z) < 60 && f.pos.y > m[o + 13] && once('train' + i, t, 20)) hit('train'); }
    for (const b of part('Birds')?.flocks ?? []) if (b.goal === 1 && b.c.distanceTo(f.pos) < 85 && once(b, t, 25)) hit('birds');
    const bl = part('Balloons'); if (bl && f.pos.y > 120) bl.list.forEach((b, i) => { const a = t * b.w + b.ph; Q.set(b.x + Math.sin(a) * 45, b.y, b.z + Math.cos(a * .8) * 45); if (Q.distanceTo(f.pos) < 55 && once('b' + i, t, 20)) hit('balloon'); });
  }

  function gate(d, f, t) {
    if (!d.ok) { s.gates = 0; return; } const g = course.gates[d.i]; if (Math.abs(f.pro.u - g.u) < 4.5) hit('centre'); if (f.vb) hit('gateRoll'); else if (Math.abs(f.up.y) < .4) hit('gateEdge'); if (f.speed > 343) hit('gateMach');
    if (STREAK[d.streak]) add(`Seria ${d.streak} bramek`, STREAK[d.streak]); if (++s.gates === course.gates.length) { s.gates = 0; hit('allGates'); }
  }

  function finish(t) {
    const run = ++s.races; setTimeout(() => { // miejsce znamy, gdy serwer potwierdzi czas
      const room = ctx.room(); if (run !== s.races || !room) return; const row = [...document.querySelectorAll('#board li')].findIndex(l => l.classList.contains('me')) + 1; if (row) add(row <= 3 ? `${row}. miejsce` : 'Meta', PLACE[row] ?? 500);
    }, 600);
    setTimeout(() => { if (run !== s.races) return; const sum = Math.round(ST.total + ST.pts * ST.mul); let old = 0; try { old = +localStorage.getItem('k900.styl') || 0; if (sum > old) localStorage.setItem('k900.styl', sum); } catch { /* prywatne okno */ } ctx.note(sum > old ? `Rekord stylu! ${sum.toLocaleString('pl')} pkt` : `Styl ${sum.toLocaleString('pl')} pkt`, 3); }, 6200);
  }

  return {
    hit, state: s,
    update(dt, t) { const f = fl(); if (!f || !ok() || G.mode !== 'fly') { s.last = f?.pro.s ?? 0; s.wasBarrel = false; return; } acrobatics(f, dt, t); places(f, t); sights(f, t); flow('fire', ctx.sam?.live.some(m => !m.lost), dt, .2); flow('draft', !!G.draft, dt, .6); if (!G.draft) { let w = 1e9; for (const o of ctx.others()) w = Math.min(w, o.pos.distanceTo(f.pos)); flow('wing', w < 30, dt, .5); } else held.wing = 0; },
    event(n, d) {
      const f = fl(), t = net.now(); if (n === 'gate') gate(d, f, t); else if (n === 'pass') hit('pass'); else if (n === 'evade') { if (once('evade', t, 2)) hit('evade'); } else if (n === 'crash' || n === 'eject') { s.crashes++; s.gates = 0; s.turns.length = s.leaps.length = 0; s.low = null; used.clear(); }
      else if (n === 'lap') { hit('lap'); if (!s.crashes) hit('clean'); if (d.time <= d.best + 1e-6 && s.laps) hit('best'); s.laps = (s.laps ?? 0) + 1; s.crashes = 0; } else if (n === 'record') hit('record'); else if (n === 'finish') finish(t);
      else if (n === 'go') { ST.total = 0; ST.pts = 0; ST.t = 0; ST.mul = 1; ST.set.clear(); used.clear(); s.races++; s.crashes = s.gates = s.laps = 0; } // punkty liczą się od nowa w każdym wyścigu
    }
  };
}
