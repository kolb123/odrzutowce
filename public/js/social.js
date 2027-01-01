// Czat, szybkie reakcje, rekordy i komunikaty z trasy. create(ctx) zwraca { update(dt, t), event(nazwa, dane) }.
// Tekst od innych graczy trafia na stronę wyłącznie przez textContent.
import { lab } from './keys.js';
import * as THREE from 'three';
import { COLORS } from './jet.js';
import { RecordsTable, fmt } from './social-records.js';
import { Order } from './social-order.js';

const REACT = [['👍', 'Nice'], ['😂', 'Haha'], ['😱', 'Oh no'], ['🔥', 'Fire']], LEN = 120, KEEP = 7, LOG = 40;
const CSS = `
#feed{position:absolute;left:20px;bottom:264px;width:min(312px,42vw);margin:0;padding:0;list-style:none;display:flex;flex-direction:column;justify-content:flex-end;gap:3px;font-size:15px;line-height:1.35;user-select:text}
#feed li{width:fit-content;max-width:100%;padding:3px 10px 4px 9px;border-left:4px solid var(--c,rgba(255,245,225,.4));border-radius:4px;background:rgba(20,15,12,.62);overflow-wrap:anywhere;transition:opacity .5s}
#feed li.old{opacity:0}#feed.open li{opacity:1}#feed li:not(.keep){display:none}#feed.open{max-height:min(40vh,300px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(255,245,225,.4) transparent;pointer-events:auto;justify-content:flex-start}#feed.open li{display:block}
#feed b{font:600 15px/1.35 Saira,sans-serif!important;margin-right:6px}#feed li.info{font-size:14px;color:rgba(255,250,240,.86)}
#say{position:absolute;left:20px;bottom:218px;width:min(312px,42vw);pointer-events:auto;text-shadow:none}#say input{outline:0;width:100%;height:38px;padding:0 54px 0 12px;border:1px solid var(--hot);border-radius:6px;background:rgba(20,15,12,.92);color:var(--ink);font:500 16px Saira,sans-serif;user-select:text;-webkit-user-select:text}#say output{position:absolute;right:10px;top:10px;font-size:13px;opacity:.7}
#bub span{position:absolute;left:0;top:0;font-size:38px;line-height:1;filter:drop-shadow(0 2px 5px rgba(0,0,0,.6))}
#rec{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:3;width:min(860px,calc(100% - 32px));max-height:calc(100% - 24px);overflow:auto;padding:20px 26px;border-radius:10px;background:rgba(20,15,12,.93);text-shadow:none}
#rec .cols{display:grid;grid-template-columns:1fr 1fr;gap:26px}#rec h3{margin:0 0 4px;font:800 24px/1.1 var(--head)}#rec td,#rec th{padding:5px 8px 5px 0}#rec td:first-child{width:26px}#rec td.empty{color:rgba(255,250,240,.65)}#rec td:nth-child(3){font-size:14px;color:rgba(255,250,240,.7);text-align:left}#rec td:nth-child(2){overflow-wrap:anywhere}#rec p{margin:12px 0 0;font-size:14px;color:rgba(255,250,240,.75)}
@media(max-width:900px),(max-height:640px){#feed{left:12px;bottom:190px;font-size:14px}#say{left:12px;bottom:146px}#rec{padding:14px 16px}#rec .cols{gap:16px}#rec td:nth-child(3){display:none}}
@media(max-width:620px){#rec .cols{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){#feed li{transition:none}}`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const colorOf = i => COLORS[i]?.[1] ?? '#e9e8e2', V = new THREE.Vector3();

export function create(ctx) {
  const { net, hud, me } = ctx, style = el('style'); style.textContent = CSS; document.head.append(style);
  const feed = el('ol', { id: 'feed' }), input = el('input', { type: 'text', maxLength: LEN, autocomplete: 'off', spellcheck: false, placeholder: 'Message everyone' }), left = el('output'), say = el('form', { id: 'say', hidden: true }, input, left), bub = el('div', { id: 'bub' }); feed.setAttribute('role', 'log'); feed.setAttribute('aria-label', 'Chat and messages'); input.setAttribute('aria-label', 'Chat message');
  const table = new RecordsTable(ctx); hud.append(feed, say, bub, table.el);
  const order = new Order(ctx, text => info(text)), bubbles = new Map(), quiet = new Map(); let known = null, since = 0, clock = 0, sent = '', hinted = false;

  // ---- linie czatu ----
  function line(li, sec) {
    li.classList.add('keep'); feed.append(li); setTimeout(() => li.classList.add('old'), sec * 1000); setTimeout(() => li.classList.remove('keep'), sec * 1000 + 600);
    while (feed.children.length > LOG) feed.firstChild.remove(); const live = feed.querySelectorAll('.keep'); for (let i = 0; i < live.length - KEEP; i++) live[i].classList.remove('keep'); feed.scrollTop = feed.scrollHeight;
  }
  function info(text, color, sec = 5) { const li = el('li', { className: 'info', textContent: text }); if (color) li.style.setProperty('--c', color); line(li, sec); }
  function message(m, text, sec) { const li = el('li', {}, el('b', { textContent: m.name }), document.createTextNode(text)); li.style.setProperty('--c', colorOf(m.color)); line(li, sec); }
  /** Prawda najwyżej raz na `sec` dla danego klucza. */
  const once = (k, sec) => { const t = performance.now() / 1000; if (t - (quiet.get(k) ?? -99) < sec) return false; quiet.set(k, t); return true; };

  // ---- pisanie ----
  const count = () => { left.value = input.value.length > LEN - 30 ? LEN - input.value.length : ''; };
  function open() { say.hidden = false; feed.classList.add('open'); feed.scrollTop = feed.scrollHeight; count(); input.focus(); }
  function close() { say.hidden = true; feed.classList.remove('open'); feed.scrollTop = 0; input.blur(); }
  function submit() { const text = input.value.trim(); if (!text) return close(); if (!net.ok) return info('No connection. Your message is still in the box.', '#ff4b2e'); sent = text; net.send({ t: 'chat', text }); input.value = ''; close(); }
  const own = new Set(); // klawisze wciśnięte już w polu: trzymany klawisz lotu nie wpisuje „wwww”
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.repeat && !own.has(e.code)) return e.preventDefault(); own.add(e.code); if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); submit(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); } });
  input.addEventListener('keyup', e => own.delete(e.code)); // puszczenie klawisza dociera do gry, więc nic się nie zacina
  input.addEventListener('blur', () => { own.clear(); if (!say.hidden) close(); }); input.addEventListener('input', count); say.addEventListener('submit', e => e.preventDefault());

  addEventListener('keydown', e => { // przechwytywanie: przed klawiszami lotu
    if (!ctx.flying() || e.ctrlKey || e.altKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.target.closest?.('#menu')) return;
    if (e.code === 'KeyT') { if (!e.repeat) open(); } else if (e.code === 'Tab') { table.show(true); } else if (/^Digit[1-4]$/.test(e.code)) { if (!e.repeat) net.send({ t: 'react', k: +e.code[5] - 1 }); } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  addEventListener('keyup', e => { if (e.code === 'Tab') table.show(false); }, true); addEventListener('blur', () => table.show(false));

  // ---- wiadomości z serwera ----
  net.on.chat = m => { message(m, m.text, 11); if (m.id !== net.id) ctx.snd?.tone?.(980, .07, .05, 'sine'); };
  net.on.slow = () => { info('Too fast. Wait a moment and send it again.', '#ff4b2e'); if (!input.value) input.value = sent; };
  net.on.react = m => { const r = REACT[m.k]; if (!r) return; message(m, `${r[0]} ${r[1]}`, 4); bubbles.get(m.id)?.e.remove(); const e = el('span', { textContent: r[0] }); e.style.display = 'none'; bub.append(e); bubbles.set(m.id, { e, till: performance.now() + 3200 }); };
  net.on.rec = m => table.set(m);
  net.on.best = m => {
    const what = m.kind === 'lap' ? 'lap' : `race (${m.kind} ${m.kind === '1' ? 'lap' : 'laps'})`, mine = m.id === net.id; if (m.place > 3 && !mine) return;
    info(m.place === 1 ? `Record ${what}: ${m.name} ${fmt(m.time)}` : `${m.name}: #${m.place} ${what} time, ${fmt(m.time)}`, '#d8ff3e', 9);
    if (m.place === 1 && mine) ctx.emit?.('record', m); if (m.place === 1) setTimeout(() => ctx.note(mine ? 'New track record!' : `Track record: ${m.name}`, 3), 2400); // po napisie z czasem okrążenia
  };
  net.send({ t: 'rec' }); // tabela mogła przyjść, zanim ten moduł się wczytał

  // ---- kto wszedł i wyszedł ----
  function people(room) {
    const now = new Map(room.players.map(p => [p.id, p])); if (!known || !now.has(net.id)) { known = new Map([...now.keys()].map(id => [id, { said: true }])); return; }
    for (const [id, p] of now) { if (id === net.id) continue; const k = known.get(id) ?? { at: clock }; known.set(id, k); if (!k.said && clock - k.at > 1.2) { k.said = true; info(`${p.name} joined`, colorOf(p.color)); } k.name = p.name; k.color = p.color; } // chwila zwłoki: najpierw przychodzi domyślny pseudonim
    for (const [id, k] of known) if (!now.has(id)) { known.delete(id); if (k.said && k.name) info(`${k.name} left the canyon`, colorOf(k.color)); }
  }

  return {
    order, table,
    event(n, d) { if (n === 'rcrash' && d.name && once('crash ' + d.name, 8) && once('crash', 1.5)) info(`${d.name} crashed`, '#ff4b2e'); if (n === 'lap' && d.time) net.send({ t: 'lap', time: d.time }); order.event(n); },
    update(dt, t) {
      clock += dt; const room = ctx.room(); if (!room) return; if (!net.ok) known = null;
      if ((since += dt) > .2) { since = 0; if (net.ok) people(room); order.update(t, room); table.laps = room.laps; if (!hinted && ctx.flying()) { hinted = true; info(`${lab('chat')}: chat   ${['r1', 'r2', 'r3', 'r4'].map(i => lab(i)).join(' ')}: reactions   ${lab('records')}: records`, null, 9); } }
      if (bubbles.size) { const now = performance.now(), list = ctx.others(), cam = ctx.camera; for (const [id, b] of bubbles) {
        if (now > b.till) { b.e.remove(); bubbles.delete(id); continue; } const p = id === net.id ? (me.dead ? null : me.pos) : list.find(o => o.id === id)?.pos; let on = false;
        if (p) { const d = V.copy(p).distanceTo(cam.position); V.y += 4 + d * .018; V.project(cam); on = V.z < 1 && d > 9 && d < 2500; if (on) b.e.style.transform = `translate(${((V.x * .5 + .5) * innerWidth - 19).toFixed(1)}px,${((-V.y * .5 + .5) * innerHeight - 48).toFixed(1)}px) scale(${Math.min(1, .35 + (now - b.till + 3200) / 260).toFixed(2)})`; } b.e.style.display = on ? '' : 'none';
      } }
    }
  };
}
