// Wątek liczący teren: mapę wysokości i siatkę ścian kanionu.
import { nearest, heightRows, ribbon } from './terrain.js';
let near;
onmessage = ({ data: { id, kind, a, b } }) => {
  if (kind === 'rows') { const out = heightRows(a, b, near ??= nearest()); postMessage({ id, out }, [out.buffer]); }
  else { const out = ribbon(a); postMessage({ id, out }, [out.pos.buffer, out.nr.buffer, out.cav.buffer]); }
};
