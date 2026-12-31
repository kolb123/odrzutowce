// Chwila rozbicia widziana oczami pilota: błysk, wstrząs przyrządów, osmalone brzegi obrazu i pęknięta owiewka
// w widoku z kabiny. create(ctx) zwraca { update(dt, t), event(nazwa) }.
const CSS = `
#death{position:fixed;inset:0;pointer-events:none;z-index:2;overflow:hidden}#death>*{position:absolute;inset:0;opacity:0}
#death .fl{background:radial-gradient(circle at 50% 52%,rgba(255,250,232,1),rgba(255,176,82,.85) 34%,rgba(214,60,12,.45) 68%,rgba(60,8,0,.2))}
#death .ed{background:radial-gradient(ellipse at 50% 50%,transparent 38%,rgba(26,8,3,.62) 74%,rgba(6,3,2,.96) 100%)}
#death .em{background:radial-gradient(ellipse at 50% 50%,transparent 58%,rgba(255,86,16,.36) 88%,rgba(255,150,50,.6) 104%);mix-blend-mode:screen}
#death.on .fl{animation:dfl .55s ease-out}#death.on .ed{animation:ded 3.6s ease-out forwards}#death.on .em{animation:dem 2.4s ease-out}
#death svg{width:100%;height:100%}#death.on.cab svg{animation:dcr 3.2s ease-out forwards}
@keyframes dfl{0%{opacity:.95}100%{opacity:0}}@keyframes ded{0%{opacity:0}10%{opacity:1}70%{opacity:.8}100%{opacity:.45}}@keyframes dem{0%{opacity:.9}14%{opacity:.55}22%{opacity:.8}40%{opacity:.35}52%{opacity:.5}100%{opacity:0}}@keyframes dcr{0%{opacity:0}3%{opacity:.95}80%{opacity:.8}100%{opacity:0}}
#hud.hit #gauge,#hud.hit #pos,#hud.hit #board,#hud.hit #map{animation:dhud .7s steps(9)}#hud.gone #gauge,#hud.gone #map,#hud.gone #style{opacity:.25;transition:opacity .5s}
@keyframes dhud{0%{translate:0 0;opacity:1}12%{translate:9px -6px;opacity:.2}25%{translate:-11px 5px;opacity:.9}38%{translate:6px 8px;opacity:.15}52%{translate:-5px -7px;opacity:.8}70%{translate:3px 3px;opacity:.3}100%{translate:0 0;opacity:.6}}
@media(prefers-reduced-motion:reduce){#death.on .fl{animation:none}#hud.hit *{animation:none!important}}`;

export function create(ctx) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style); const el = document.createElement('div'); el.id = 'death'; el.innerHTML = '<div class="em"></div><div class="ed"></div><svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"></svg><div class="fl"></div>'; ctx.hud.before(el);
  const svg = el.querySelector('svg'), R = (a, b) => a + Math.random() * (b - a);
  function cracks() { // promienie od punktu uderzenia i łączące je łuki
    const cx = R(28, 72), cy = R(18, 40), n = 15, ray = []; let d = ''; for (let i = 0; i < n; i++) { let a = i / n * 6.283 + R(-.15, .15), x = cx, y = cy; const p = [[x, y]]; for (let k = 0; k < 9; k++) { const l = R(3, 9) * (1 + k * .25); a += R(-.16, .16); x += Math.cos(a) * l; y += Math.sin(a) * l * .7; p.push([x, y]); } ray.push(p); d += 'M' + p.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L'); }
    for (let i = 0; i < n; i++) for (const k of [1, 2, 4]) if (Math.random() < .72) { const a = ray[i][k], b = ray[(i + 1) % n][k]; d += `M${a.map(v => v.toFixed(1)).join(' ')}L${((a[0] + b[0]) / 2 + R(-.8, .8)).toFixed(1)} ${((a[1] + b[1]) / 2 + R(-.6, .6)).toFixed(1)}L${b.map(v => v.toFixed(1)).join(' ')}`; }
    svg.innerHTML = `<path d="${d}" fill="none" stroke="rgba(10,14,18,.55)" stroke-width="3" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" stroke="rgba(235,245,250,.85)" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`;
  }
  let on = false;
  return {
    event(n) { if (n !== 'crash' || !ctx.flying()) return; let cab = false; try { cab = localStorage.getItem('k900.view') === '1'; } catch { /* prywatne okno */ } if (cab) cracks(); el.className = ''; void el.offsetWidth; el.className = cab ? 'on cab' : 'on'; ctx.hud.classList.add('hit', 'gone'); setTimeout(() => ctx.hud.classList.remove('hit'), 720); on = true; ctx.snd?.tone?.(3150, 2.2, .028, 'sine', 3080, .12); }, // dzwonienie w uszach
    update() { if (on && !ctx.me.dead) { on = false; el.className = ''; ctx.hud.classList.remove('gone'); } }
  };
}
