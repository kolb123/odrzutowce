// Kto kogo wyprzedził. Liczone u gracza z pozycji na torze, więc obejmuje też boty. Komunikaty są rzadkie i dotyczą
// tylko własnych pojedynków oraz zmiany lidera.
const HOLD = 1, GAP = 14, PAUSE = 2.4, WARM = 7;   // s utrzymania, m przewagi, s między komunikatami, s ciszy po starcie

export class Order {
  constructor(ctx, say) { this.ctx = ctx; this.T = ctx.T; this.say = say; this.reset(); }
  reset() { this.p = new Map(); this.ahead = new Map(); this.lead = null; this.next = null; this.at = -99; }
  event(n) { if (n === 'go') this.reset(); }

  /** Droga od startu; okrążenia doliczane przez śledzenie zmian położenia. */
  total(id, pos, t, fresh) {
    const L = this.T.L; let q = this.p.get(id); if (!q) { if (!fresh) return null; const o = this.T.project(pos.x, pos.z, -1, {}); q = { o, s: o.s, total: o.s > L / 2 ? o.s - L : o.s, t }; this.p.set(id, q); return q.total; }
    this.T.project(pos.x, pos.z, t - q.t > .6 ? -1 : q.o.i, q.o); let d = q.o.s - q.s; if (d > L / 2) d -= L; if (d < -L / 2) d += L; q.total += d; q.s = q.o.s; q.t = t; return q.total;
  }

  update(t, room) {
    const { net, me } = this.ctx, mine = room.players.find(p => p.id === net.id); if (room.phase !== 'race' || !mine?.racing || mine.time != null) { if (this.p.size) this.reset(); return; }
    const age = t - room.startAt, end = room.laps * this.T.L, my = this.total('me', me.pos, t, age < 15); if (my === null || my >= end) return;
    const list = []; for (const o of this.ctx.others()) { const p = room.players.find(q => q.id === o.id); if (p && !p.racing) continue; const v = this.total(o.id, o.pos, t, age < 15); if (v !== null && v < end) list.push({ id: o.id, name: o.name, v }); }
    let msg = null; const all = [{ id: 'me', v: my }, ...list].sort((a, b) => b.v - a.v), top = all[0];
    if (all.length > 1 && top.id !== this.lead && top.v - all[1].v > GAP) { if (this.next?.id !== top.id) this.next = { id: top.id, t }; else if (t - this.next.t > HOLD) { const first = this.lead === null; this.lead = top.id; if (!first) msg = top.id === 'me' ? 'Obejmujesz prowadzenie' : `${top.name} obejmuje prowadzenie`; } } else this.next = null;
    for (const o of list) { const d = my - o.v, a = this.ahead.get(o.id) ?? { on: d > 0, t: null }; this.ahead.set(o.id, a); if (Math.abs(d) < GAP || (d > 0) === a.on) { a.t = null; continue; } a.t ??= t; if (t - a.t < HOLD) continue; a.on = d > 0; a.t = null; if (a.on && !me.dead && age > WARM) this.ctx.emit?.('pass', { name: o.name }); if (!msg && !me.dead) msg = a.on ? `Wyprzedzasz: ${o.name}` : `${o.name} Cię wyprzedza`; }
    if (msg && age > WARM && t - this.at > PAUSE) { this.at = t; this.say(msg); }
  }
}
