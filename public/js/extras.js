// Bramki i atrakcje świata. create(ctx) zwraca { update(dt, t), event(nazwa, dane) }.
// Każda część jest niezależna: błąd jednej nie wyłącza pozostałych. Nic tu nie ma kolizji.
import { Gates } from './extras-gates.js';
import { Falls } from './extras-falls.js';
import { Trains, Balloons, Birds } from './extras-life.js';
import { Fireworks } from './extras-fireworks.js';

export async function create(ctx) {
  const parts = [], group = new ctx.THREE.Group(); group.name = 'atrakcje'; group.userData.parts = parts; // podgląd do testów przez gra.scene
  for (const P of [Gates, Falls, Trains, Balloons, Birds, Fireworks]) try { const p = new P(ctx); group.add(p.group); parts.push(p); } catch (e) { console.error('Attraction', P.name, e); }
  // shadery przygotowane w tle, zanim obiekty pojawią się w kadrze
  await Promise.race([ctx.renderer.compileAsync?.(group, ctx.camera, ctx.scene), new Promise(r => setTimeout(r, 6000))]).catch(() => {});
  ctx.scene.add(group);
  const each = (m, ...a) => { for (const p of parts) if (!p.off) try { p[m]?.(...a); } catch (e) { p.off = true; p.group.visible = false; console.error('Attraction', p.constructor.name, e); } };
  return { parts, group, update: (dt, t) => each('update', dt, t), event: (n, d) => each('event', n, d) };
}
