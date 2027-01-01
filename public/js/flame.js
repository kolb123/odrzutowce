// Płomień dopalacza liczony promieniem przez osiowosymetryczny strumień gazów: diamenty Macha, błękitna warstwa
// ścinania przy dyszy, pomarańczowy ogon i turbulencja na końcu. Bez dopalacza zostaje sam żar turbiny i drżące powietrze.
import * as THREE from 'three';

export const WIDE = 2.1; // promień bryły płomienia w promieniach dyszy
const VERT = `varying vec3 vL; varying vec3 vC; varying vec3 vS; void main(){ vS = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); vL = position * vS; vC = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz * vS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FRAG = `varying vec3 vL, vC, vS; uniform float power, time; uniform sampler2D tNoise;
void main(){ float a = vS.x / ${WIDE.toFixed(2)}, len = vS.z; vec3 o = vC, d = normalize(vL - vC); // układ dyszy: z wzdłuż strumienia, w metrach
  float A = dot(d.xy, d.xy), B = dot(o.xy, d.xy), C = dot(o.xy, o.xy) - vS.x * vS.x, D = B * B - A * C; if (D < 0.) discard; D = sqrt(D); float t0 = (-B - D) / max(A, 1e-6), t1 = (-B + D) / max(A, 1e-6), z0 = -o.z / d.z, z1 = (len - o.z) / d.z; t0 = max(max(t0, min(z0, z1)), 0.); t1 = min(t1, max(z0, z1)); if (t1 <= t0) discard;
  const int N = 26; float st = (t1 - t0) / float(N), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 S = vec3(0.); float cell = 2.55; // długość komory uderzeniowej w promieniach dyszy
  for (int i = 0; i < N; i++) { vec3 p = o + d * (t0 + st * (float(i) + j)); float x = p.z / a, u = p.z / len, ang = atan(p.y, p.x);
    float n = texture2D(tNoise, vec2(ang * .318 + .5, x * .055 - time * 3.1)).r - .5, n2 = texture2D(tNoise, vec2(ang * .955, x * .16 - time * 5.3)).a - .5, wob = n * (.10 + u * 1.15) + n2 * (.03 + u * .35);
    float r = length(p.xy) / a + wob, c = x / cell, k = floor(c + .5), dx = (c - k) * cell, decay = exp(-k * .34), edge = (1.04 + .13 * abs(sin(3.1416 * c)) * decay) * mix(1., .60, smoothstep(.25, 1., u));
    float in_ = smoothstep(edge, edge * .72, r); // wnętrze strumienia
    // diament: jasny stożek za tarczą Macha i słabsze skośne fale przecinające się w osi
    float dia = smoothstep(0., .62, 1. - (abs(dx) / (dx > 0. ? .92 : .46) + r / .60)) * decay * step(.5, k) * smoothstep(1., .55, u), wave = exp(-abs(r - (.5 - abs(fract(c) - .5)) * 1.75) * 9.) * in_ * decay * .30;
    float first = exp(-x * 1.15) * smoothstep(1.02, .25, r), shear = exp(-pow((r - edge * .93) * 5.2, 2.)) * exp(-x * .20), core = exp(-r * r * 2.3) * pow(max(0., 1. - u), 1.35) * (.62 + 1.1 * (n + .5)), tail = in_ * smoothstep(.12, .5, u) * pow(max(0., 1. - u), 1.6) * (.35 + 1.5 * (n2 + .5));
    S += vec3(1., .64, .27) * dia * 11. + vec3(1., .50, .20) * wave * 2.6 + vec3(1., .60, .24) * first * 7. + vec3(.17, .30, 1.) * shear * 1.15 + vec3(.86, .40, .30) * core * .85 + vec3(1., .38, .08) * tail * 1.5; }
  float flick = .93 + .07 * sin(time * 113.) * sin(time * 71.); gl_FragColor = vec4(S * st / a * .34 * smoothstep(.02, 1., power) * flick, 1.); }`;

export const flameGeometry = () => new THREE.CylinderGeometry(1, 1, 1, 20, 1).rotateX(-Math.PI / 2).translate(0, 0, .5);
/** Wnętrze dyszy: pierścienie stabilizatorów płomienia, promieniste wsporniki i żar turbiny, gdy dopalacz jest wyłączony. n = [x, y, promień]. */
export const nozzleMaterial = (uniforms, n) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, nz: { value: new THREE.Vector3(...n) } }, side: THREE.DoubleSide, vertexShader: 'varying vec3 vO; void main(){ vO = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 vO; uniform vec3 nz; uniform float power, time; uniform sampler2D tNoise; void main(){ vec2 p = vec2(abs(vO.x) - abs(nz.x), vO.y - nz.y) / nz.z; float r = length(p), a = atan(p.y, p.x), n = texture2D(tNoise, vec2(a * .318, r * .5 - time * 1.9)).r;
    float ring = exp(-pow((r - .34) * 11., 2.)) + exp(-pow((r - .66) * 11., 2.)) * .85, spoke = pow(.5 + .5 * cos(a * 12.), 14.) * smoothstep(.18, .3, r) * smoothstep(.95, .7, r), hub = smoothstep(.20, .13, r);
    vec3 cold = (vec3(.62, .135, .022) * (.45 + ring * 1.5 + spoke * .5 + n * .5) + vec3(.55, .26, .07) * ring * n) * (1. - hub * .85) * smoothstep(1.15, .55, r), hot = vec3(4.6, 1.75, .42) * (.42 + ring * 1.1 + spoke * .35 + n * .7) + vec3(2.4, 2., 1.5) * ring * n; gl_FragColor = vec4(mix(cold, hot * (1. - hub * .55), smoothstep(.02, .9, power)), 0.); }` });
/** Tylko tylne ściany bryły: działa też wtedy, gdy kamera wleci w płomień. */
export const flameMaterial = uniforms => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide });
