// Tabela rekordów pod klawiszem Tab: najlepsze okrążenia i wyścigi o wybranej długości.
import { JETS } from './jet.js';

export const fmt = t => { if (!Number.isFinite(t)) return '–'; const c = Math.round(t * 100), m = Math.floor(c / 6000); return `${m}:${String(Math.floor(c / 100) % 60).padStart(2, '0')},${String(c % 100).padStart(2, '0')}`; };
const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };

export class RecordsTable {
  constructor(ctx) { this.ctx = ctx; this.data = { laps: [], races: {} }; this.laps = 2; this.el = mk('section'); this.el.id = 'rec'; this.el.hidden = true; this.el.setAttribute('aria-label', 'Rekordy trasy'); }
  set(m) { this.data = { laps: Array.isArray(m.laps) ? m.laps : [], races: m.races ?? {} }; if (!this.el.hidden) this.draw(); }
  show(on) { if (on === !this.el.hidden) return; this.el.hidden = !on; if (on) this.draw(); }
  column(title, rows, empty) {
    const box = mk('div'), t = mk('table'), b = mk('tbody'), mine = (document.getElementById('name')?.value.trim() || 'Pilot').toLowerCase(); box.append(mk('h3', title), t); t.append(b);
    if (!rows.length) { const r = mk('tr'); r.append(mk('td', empty, 'empty')); b.append(r); }
    rows.slice(0, 10).forEach((r, i) => { const tr = mk('tr'); if (String(r.name).toLowerCase() === mine) tr.className = 'me'; tr.append(mk('td', i + 1), mk('td', r.name), mk('td', JETS[r.jet]?.name ?? ''), mk('td', fmt(r.time))); b.append(tr); }); return box;
  }
  draw() {
    const n = this.laps, cols = mk('div', undefined, 'cols'); cols.append(this.column('Okrążenie', this.data.laps, 'Jeszcze nikt nie ukończył okrążenia.'), this.column(`Wyścig, ${n} ${n === 1 ? 'okrążenie' : n < 5 ? 'okrążenia' : 'okrążeń'}`, this.data.races[n] ?? [], 'Jeszcze nikt nie ukończył takiego wyścigu.'));
    this.el.replaceChildren(mk('h2', 'Rekordy trasy'), cols, mk('p', 'Liczy się jeden, najlepszy czas na pseudonim. Długość wyścigu ustawiasz przed startem.'));
  }
}
