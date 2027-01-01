// Rzeka: wstęga płynąca wzdłuż kanionu. Wzór fal liczony jest we współrzędnych nurtu (w poprzek, z prądem), więc woda
// naprawdę płynie w dół rzeki, w zwężeniach robią się bystrza, a przy brzegach widać dno, refleksy i piankę.
import * as THREE from 'three';
import { HALF, SIZE, track as T } from './terrain.js';

export const riverU = s => 24 * Math.sin(s / 173) + 9 * Math.sin(s / 61), riverW = s => 21 + 7 * Math.sin(s / 410); // tak samo jak w heightAt()
const slope = s => 24 / 173 * Math.cos(s / 173) + 9 / 61 * Math.cos(s / 61), COLS = 8, STEP = 8, PARTS = 28;

export function riverMaterial(world, SKY) {
  const mat = new THREE.ShaderMaterial({ transparent: true, fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader: `attribute vec4 aR; attribute vec2 aD; varying vec4 vR; varying vec2 vD;\n#include <fog_pars_vertex>\nvoid main(){ vR = aR; vD = aD; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `uniform sampler2D tMap, tNoise, tGrad, tSky; uniform highp sampler2DArray tAlb; uniform float time; varying vec4 vR; varying vec2 vD; // vR: droga z prądem, odległość od nurtu [m], bystrze 0..1, połowa szerokości; vD: kierunek prądu\n#include <fog_pars_fragment>\n${SKY}
    vec4 M(vec2 p){ return texture2D(tMap, (p + ${HALF}.) / ${SIZE}.); } vec2 G(vec2 p){ return texture2D(tGrad, p).rg - .502; } vec2 F2(vec2 p){ return texture2D(tGrad, p).ba - .502; }
    void main(){ vec3 wp = cameraPosition + vRel, v = normalize(vRel); float dist = length(vRel); vec4 m = M(wp.xz); float depth = -m.b; if (depth < -3.5) discard;
      vec2 p = wp.xz, fd = normalize(vD); float s = vR.x, l = vR.y, rap = vR.z, near = exp(-dist / 200.); bool under = cameraPosition.y < 0.;
      // fale: warstwy niesione z różną prędkością; gładkie plamy i zmarszczone pasma przeplatają się jak na prawdziwej rzece
      float calm = texture2D(tNoise, vec2(l * .013, (s - time * 4.) * .0046)).r;
      vec2 q = G(vec2(l * .031, (s - time * 3.5) * .016)) * .55 + G(vec2(l * .060, (s - time * 7.) * .041)) * .75;
      if (near > .03) q += (F2(vec2(l * .115, (s - time * 9.) * .078)) * .44 + F2(p * .083 + time * vec2(.031, .022)) * .28) * near;
      if (rap > .02) q += (G(vec2(l * .075, (s - time * 13.) * .052)) * 1.5 + F2(vec2(l * .14, (s - time * 13.) * .11)) * .55) * rap;
      q *= mix(.34, .86, smoothstep(.34, .62, calm)) * (1. + rap * .6) * mix(1., .30, smoothstep(40., 900., dist)); vec2 w = vec2(-fd.y, fd.x) * q.x + fd * q.y; // z nurtu do świata
      vec3 n = normalize(vec3(-w.x, 1., -w.y));
      if (under) { vec3 nd = normalize(vec3(-w.x * 1.6, 1., -w.y * 1.6)), tr = refract(v, -nd, 1.33); float ls = smoothstep(m.r - 5., m.r + 6., 2.); vec3 deep = vec3(.030, .066, .052) * (1. + .8 * ls), c = deep; if (dot(tr, tr) > .01) { tr.y = max(tr.y, .02); c = mix(deep, sky(normalize(tr)) * vec3(.70, .95, .86) * mix(.55, 1.05, ls) + vec3(1., .9, .7) * pow(clamp(dot(normalize(tr), SUN), 0., 1.), 90.) * 7. * ls, smoothstep(.48, .72, v.y)); }
        c += vec3(.35, .5, .45) * pow(texture2D(tNoise, p * .09 + time * .02).g, 9.) * .5; gl_FragColor = vec4(aerial(c), 1.); return; }
      vec3 r = reflect(v, n), rs = reflect(v, normalize(vec3(-w.x * .30, 1., -w.y * .30))); rs.y = max(abs(rs.y), .004); r.y = abs(r.y) + .004; r = normalize(r);
      float lit = smoothstep(m.r - 5., m.r + 6., wp.y + 1.), F = .02 + .98 * pow(1. - clamp(dot(-v, n), 0., 1.), 5.);
      vec3 ref = sky(r); float t = 9., best = -1.; vec3 hb = wp; float kb = 0.; // odbicie ścian: najwyższy horyzont na drodze promienia
      
      #ifdef LITE
        #define HOPS 5
        #define HOP 2.1
      #else
        #define HOPS 12
        #define HOP 1.40
      #endif
      for (int i = 0; i < HOPS; i++) { vec3 h = wp + rs * t; vec4 k = M(h.xz); float o = (k.b - h.y) / t; if (o > best) { best = o; hb = h; kb = k.r; } t *= HOP; }
      if (best > -.09) { float e = smoothstep(kb - 8., kb + 8., hb.y + 3.); vec3 c = pow(textureLod(tAlb, vec3((hb.x + hb.z) / 61., hb.y / 43., 0.), 5.).rgb, vec3(2.2)); c = mix(c, vec3(dot(c, vec3(.33))) * vec3(1.14, .98, .82), .3) * 1.9; ref = mix(ref, c * mix(vec3(.30, .30, .34), vec3(1.45, 1.36, 1.25), e), smoothstep(-.09, .05, best)); }
      // toń: przy brzegu jasny turkus i widoczne dno, na środku głęboka zieleń
      float d = max(depth, 0.); vec3 body = mix(vec3(.095, .150, .105), vec3(.018, .062, .050), 1. - exp(-d * .32)) * mix(.36, 1.45, lit); float a = 1. - exp(-(d + .12) * .62);
      if (near > .05 && d < 5.) { float ca = min(texture2D(tNoise, p * .043 + time * vec2(.017, .011)).g, texture2D(tNoise, p.yx * .051 - time * vec2(.013, .019)).g); body += vec3(.55, .62, .42) * smoothstep(.70, .96, ca) * exp(-d * .7) * lit * near; } // refleksy na dnie
      vec3 col = mix(body, ref, F);
      // iskry słońca: im drobniejsze fale na piksel, tym szersza i słabsza plama, więc woda nie migocze
      vec3 nx = dFdx(n), ny = dFdy(n); float ex = 1. / (1. / 700. + (dot(nx, nx) + dot(ny, ny)) * 2.2); col += vec3(1., .9, .74) * pow(clamp(dot(r, SUN), 0., 1.), ex) * 10. * pow(ex / 700., .72) * lit;
      // piana: brzeg, smugi na granicy nurtu i bystrza
      float n1 = texture2D(tNoise, vec2(l * .047, (s - time * 6.) * .0075)).r, n2 = texture2D(tNoise, vec2(l * .17, (s - time * 6.) * .034)).a, n3 = texture2D(tNoise, p * .21).a;
      float edge = smoothstep(.62, .05, abs(d - .42 - .26 * sin(time * .9 + s * .06 + n1 * 7.))) * smoothstep(.38, .62, n3 * .6 + n2 * .5), seam = smoothstep(.45, .75, abs(l) / vR.w) * smoothstep(1.05, .85, abs(l) / vR.w), str = smoothstep(.50, .80, n1 * .84 + n2 * .22) * (.12 + .88 * seam) * .42;
      float wh = 0.; if (rap > .02) { float a1 = texture2D(tNoise, vec2(l * .050, (s - time * 13.) * .014)).r, a2 = texture2D(tNoise, vec2(l * .11, (s - time * 11.) * .034)).b; wh = rap * smoothstep(.50, .86, a1 * .78 + a2 * .30) * smoothstep(1.02, .6, abs(l) / vR.w) * .85; }
      float foam = clamp(edge * .75 + str + wh, 0., 1.) * mix(1., .55, smoothstep(300., 1400., dist)); col = mix(col, vec3(.80, .82, .79) * mix(.34, 1.18, lit), foam * .86);
      gl_FragColor = vec4(max(col, 0.), max(max(a, F), foam) * smoothstep(-.9, .25, depth));
      #include <fog_fragment>\n}` });
  Object.assign(mat.uniforms, world.uni);
  world.hot(mat); return mat;
}
export function makeRiver(world, SKY) {
  const mat = riverMaterial(world, SKY), group = new THREE.Group(), rows = Math.ceil((T.L + 90) / STEP), per = Math.ceil(rows / PARTS), o = {}; // na linii startu koryto się urywa, więc końce wstęgi zachodzą na siebie
  for (let k = 0; k < PARTS; k++) {
    const n = Math.min(per, rows - k * per), P = [], R = [], D = [], I = []; if (n < 1) break;
    for (let i = 0; i <= n; i++) { const s = -45 + (k * per + i) * STEP, rw = riverW(s), hw = rw + 17, c = riverU(s), e = slope(s), rap = THREE.MathUtils.smoothstep(-Math.sin(s / 410), .30, .88); T.at(s, o); const x = o.tx + o.rx * e, z = o.tz + o.rz * e; for (let j = 0; j <= COLS; j++) { const l = (j / COLS * 2 - 1) * hw; P.push(o.x + o.rx * (c + l), 0, o.z + o.rz * (c + l)); R.push(s, l, rap, rw); D.push(x, z); if (i < n && j < COLS) { const a = i * (COLS + 1) + j; I.push(a, a + 1, a + COLS + 1, a + 1, a + COLS + 2, a + COLS + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 4)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 2)); g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.renderOrder = 1; m.matrixAutoUpdate = false; group.add(m);
  }
  return group;
}
