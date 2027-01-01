// Własne klawisze. Reszta gry zna tylko domyślne kody (np. KeyF = flary), a ten plik zamienia naciśnięty klawisz lub przycisk myszy
// na kod czynności, do której gracz go przypisał. Musi być wczytany przed innymi nasłuchami klawiatury.
import { ARENA } from './terrain.js';

const A = (id, name, code, def, where = {}) => ({ id, name, code, def: def ?? [code], ...where }), std = { mode: 'std' }, wt = { mode: 'wt' }, arena = { map: 'arena' }, canyon = { map: 'canyon' };
/** code = co dostaje gra, def = domyślne klawisze (główny i zapasowy), map/mode = gdzie czynność działa. */
const GROUPS = [
  ['Flying', [A('left', 'Roll left', 'KeyA', ['KeyA', 'ArrowLeft']), A('right', 'Roll right', 'KeyD', ['KeyD', 'ArrowRight']), A('pull', 'Nose up', 'KeyW', ['KeyW', 'ArrowUp'], std), A('push', 'Nose down', 'KeyS', ['KeyS', 'ArrowDown'], std), A('thrUp', 'Throttle up', 'KeyW', ['KeyW', 'ArrowUp'], wt), A('thrDown', 'Throttle down', 'KeyS', ['KeyS', 'ArrowDown'], wt), A('ab', 'Afterburner', 'ShiftLeft', ['ShiftLeft', 'ShiftRight']), A('brake', 'Air brake', 'Space', ['Space', 'KeyH']), A('yawL', 'Rudder left', 'KeyQ'), A('yawR', 'Rudder right', 'KeyE')]],
  ['Dogfight', [A('gun', 'Gun', 'KeyJ', ['Mouse0', 'KeyJ'], arena), A('msl', 'Missile', 'KeyK', ['Mouse2', 'KeyK'], arena), A('flare', 'Flares', 'KeyF', null, arena), A('target', 'Next target', 'KeyR', null, arena), A('smokeA', 'Colored smoke', 'KeyG', null, arena)]],
  ['Canyon race', [A('start', 'Start the race', 'Enter', ['Enter', 'NumpadEnter'], canyon), A('reset', 'Back to track', 'KeyR', null, canyon), A('smokeC', 'Colored smoke', 'KeyF', null, canyon)]],
  ['Camera', [A('cam', 'Change camera', 'KeyC', null, std), A('back', 'Look back (hold)', 'KeyV', null, std), A('camW', 'Change camera', 'KeyV', null, wt), A('look', 'Look around (hold)', 'KeyC', null, wt), A('zoom', 'Zoom (hold)', 'KeyZ', null, wt), A('cursor', 'Show the cursor', 'AltLeft', null, wt)]],
  ['Other', [A('chat', 'Chat', 'KeyT'), A('records', 'Records (hold)', 'Tab'), A('eject', 'Eject', 'KeyX'), A('sound', 'Sound on or off', 'KeyM'), ...[1, 2, 3, 4].map(i => A('r' + i, `Reaction ${i}`, 'Digit' + i))]],
];
const ALL = GROUPS.flatMap(g => g[1]), BY = new Map(ALL.map(a => [a.id, a])), CODES = new Set(ALL.flatMap(a => [a.code, ...a.def])), MAP = ARENA ? 'arena' : 'canyon', STORE = 'k900.binds';
/** Tych klawiszy nie oddajemy: przeglądarka robi z nimi swoje (Ctrl+W zamyka kartę, F5 odświeża stronę). */
const TAKEN = { Escape: 'Esc always opens the menu.', ControlLeft: 'Ctrl belongs to the browser: Ctrl+W would close the game.', ControlRight: 'Ctrl belongs to the browser: Ctrl+W would close the game.', MetaLeft: 'The Windows key belongs to the system.', MetaRight: 'The Windows key belongs to the system.', ContextMenu: 'That key belongs to the system.', F5: 'F5 reloads the page.', F11: 'F11 switches full screen.', F12: 'F12 belongs to the browser.' };
let own = {}, env = { mode: () => 'std', flying: () => false, changed() {} }, catching = null, layout = null; try { const q = JSON.parse(localStorage.getItem(STORE) ?? '{}'); for (const a of ALL) if (Array.isArray(q[a.id])) own[a.id] = [0, 1].map(i => typeof q[a.id][i] === 'string' ? q[a.id][i] : null); } catch { own = {}; }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(own)); } catch { /* prywatne okno */ } }, get = a => own[a.id] ?? [a.def[0] ?? null, a.def[1] ?? null];
const live = a => (!a.map || a.map === MAP) && (!a.mode || a.mode === env.mode()), clash = (a, b) => (!a.map || !b.map || a.map === b.map) && (!a.mode || !b.mode || a.mode === b.mode), logical = c => ALL.find(a => live(a) && get(a).includes(c))?.code;
navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; env.changed(); }, () => {});

const NAMES = { Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', AltLeft: 'Alt', AltRight: 'Right Alt', NumpadEnter: 'Num Enter', CapsLock: 'Caps Lock', PageUp: 'Page Up', PageDown: 'Page Down' };
export const keyName = c => !c ? '' : NAMES[c] ?? (/^(Key|Digit)|^(Comma|Period|Slash|Semicolon|Quote|Bracket|Backslash|Backquote|Minus|Equal|Intl)/.test(c) && layout?.get(c)?.toUpperCase() || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '));
/** Nazwa klawisza czynności do napisów na ekranie; all = z zapasowym. */
export const lab = (id, all) => { const k = get(BY.get(id)).filter(Boolean).map(keyName); return all ? k : k[0] ?? '?'; };

// ---- zamiana zdarzeń ----------------------------------------------------
const held = new Map(), made = new WeakSet(), recode = (e, code) => Object.defineProperty(e, 'code', { value: code }), typing = t => /INPUT|SELECT|TEXTAREA/.test(t?.tagName) || t?.closest?.('#menu, #binds');
addEventListener('keydown', e => {
  if (made.has(e)) return; if (catching) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) caught(e.code); return; } if (e.code === 'Escape') { if (document.getElementById('binds')?.open) e.stopImmediatePropagation(); return; } if (typing(e.target)) return;
  const c = e.code; if (e.repeat) { recode(e, held.get(c) ?? 'None'); if (env.flying()) e.preventDefault(); return; } const to = e.ctrlKey || e.metaKey ? null : logical(c); if (to) { held.set(c, to); if (env.flying() && !/^(Key|Digit|Shift)/.test(c)) e.preventDefault(); recode(e, to); } else if (CODES.has(c) && !(ARENA && /Enter$/.test(c))) { recode(e, 'None'); if (c === 'Tab' && env.flying()) e.preventDefault(); }
}, true);
const release = c => { const to = held.get(c); held.delete(c); return to && ![...held.values()].includes(to) ? to : null; }; // drugi klawisz tej samej czynności może być jeszcze wciśnięty
addEventListener('keyup', e => { if (made.has(e)) return; const c = e.code; if (held.has(c)) recode(e, release(c) ?? 'None'); else if (!typing(e.target) && CODES.has(c)) recode(e, 'None'); }, true);
const fake = (type, code) => { const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true }); made.add(e); document.body.dispatchEvent(e); };
addEventListener('mousedown', e => { const c = 'Mouse' + e.button; if (catching) { e.preventDefault(); e.stopImmediatePropagation(); caught(c); return; } if (!env.flying() || e.target.id !== 'view') return; if (e.button === 1) e.preventDefault(); const to = logical(c); if (to) { held.set(c, to); fake('keydown', to); } }, true); // mousedown, bo pointerdown milczy, gdy inny przycisk jest już wciśnięty
addEventListener('mouseup', e => { const c = 'Mouse' + e.button; if (e.button > 2 && (env.flying() || document.getElementById('binds')?.open)) e.preventDefault(); if (held.has(c)) { const to = release(c); if (to) fake('keyup', to); } }, true);
// kliknięcie, które właśnie wybrało przycisk myszy, niczego już nie naciska
for (const t of ['click', 'auxclick', 'contextmenu']) addEventListener(t, e => { if (performance.now() - eaten < 400 && e.button === eatB) { e.preventDefault(); e.stopImmediatePropagation(); eaten = -1e9; } }, true); addEventListener('blur', () => held.clear()); let eaten = -1e9, eatB = 0;

// ---- okno ustawień --------------------------------------------------------
const el = (tag, p = {}, ...kids) => { const e = Object.assign(document.createElement(tag), p); e.append(...kids); return e; };
let box, list, msg; const say = (t, bad) => { msg.textContent = t; msg.className = bad ? 'bad' : ''; }, HINT = 'Click a key, then press the new one. Mouse buttons work too. Esc cancels, Delete clears.';
function caught(c) {
  const { a, i } = catching; if (/^Mouse/.test(c)) { eaten = performance.now(); eatB = +c[5]; } if (c === 'Escape') { catching = null; draw(); say(HINT); return; } if (c === 'Delete' || c === 'Backspace') { catching = null; put(a, i, null); say(`${a.name}: key cleared.`); return; }
  if (TAKEN[c] || !c) { say(TAKEN[c] ?? 'This key cannot be used.', true); return; } if (/^Alt/.test(c) && a.id !== 'cursor') { say('Alt only works for showing the cursor.', true); return; } catching = null; const was = get(a)[i]; if (was === c) { draw(); say(HINT); return; }
  const lost = []; for (const b of ALL) { if (b !== a && !clash(a, b)) continue; const k = [...get(b)], j = k.indexOf(c); if (j < 0) continue; const free = was && !(/^Alt/.test(was) && b.id !== 'cursor') ? was : null; k[j] = b === a ? null : free; own[b.id] = k; if (b !== a) lost.push(`${b.name} ${free ? `is now ${keyName(free)}` : 'has no key there now'}`); }
  put(a, i, c); say(`${a.name}: ${keyName(c)}.${lost.length ? ' ' + lost.join(', ') + '.' : ''}`);
}
function put(a, i, c) { const k = [...get(a)]; k[i] = c; own[a.id] = k; save(); held.clear(); draw(a.id, i); env.changed(); }
function draw(id, slot) {
  const m = env.mode(); list.replaceChildren(...GROUPS.map(([title, rows]) => el('section', {}, el('h3', { textContent: title }), ...rows.filter(a => !a.mode || a.mode === m).map(a => { const k = get(a), r = el('div', { className: k[0] || k[1] ? 'bind' : 'bind none' }, el('span', { textContent: a.name })); k.forEach((c, i) => { const on = catching?.a === a && catching.i === i, b = el('button', { type: 'button', className: on ? 'on' : c ? '' : 'free', textContent: on ? 'Press…' : keyName(c) || '+' }); b.setAttribute('aria-label', `${a.name}, ${i ? 'second' : 'first'} key: ${keyName(c) || 'none'}`); b.onclick = () => { catching = { a, i }; draw(a.id, i); say(`Press the new key for: ${a.name}.`); }; r.append(b); if (a.id === id && i === slot) queueMicrotask(() => b.focus()); }); return r; }))));
}
export function openBinds() {
  if (!box) { list = el('div', { className: 'list' }); msg = el('p'); msg.setAttribute('role', 'status'); const reset = el('button', { type: 'button', textContent: 'Reset to default' }), done = el('button', { type: 'button', className: 'done', textContent: 'Done' }); box = el('dialog', { id: 'binds' }, el('h2', { textContent: 'Key bindings' }), msg, list, el('footer', {}, reset, done)); box.setAttribute('aria-label', 'Key bindings'); reset.onclick = () => { own = {}; save(); catching = null; draw(); env.changed(); say('All keys are back to default.'); }; done.onclick = () => box.close(); box.addEventListener('close', () => { catching = null; }); document.body.append(box); }
  catching = null; draw(); say(HINT); box.showModal();
}
export function initKeys(e) { Object.assign(env, e); }
