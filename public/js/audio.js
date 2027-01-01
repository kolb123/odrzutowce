// Dźwięk syntezowany w locie: silnik, dopalacz, wiatr, przeloty rywali, katastrofy z echem kanionu, sygnały.
// Tor sygnału: własna maszyna (bed) i rywale -> out -> kompresor -> ogranicznik. Wybuch na chwilę przycisza tło.
// Huk bariery dźwięku, zapłon dopalacza i katastrofa odpalają się same z update(); jawne wywołanie sonic(), abOn()
// albo crash() w tej samej chwili nie odegra ich drugi raz (patrz once()).
const VOL = .55, MACH = 340, VOICES = 3, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Sound {
  constructor() { this.on = true; this.wasAb = 0; this.wasAlive = false; this.fast = false; this.last = {}; this.queue = []; this.tunnel = -9; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)();
    this.out = this.gain(this.on ? VOL : 0); this.bed = this.gain(1, this.out); this.rivals = this.gain(1, this.out);
    const cmp = c.createDynamicsCompressor(), half = this.gain(.5); cmp.threshold.value = -20; cmp.ratio.value = 5; cmp.attack.value = .004; cmp.release.value = .22;
    this.out.connect(cmp).connect(half).connect(this.limiter()).connect(c.destination); // połowa: krzywa ogranicznika obejmuje zakres -2..2
    // pogłos kanionu; przy skałach i w tunelu wpada w niego także silnik
    this.echo = c.createConvolver(); this.echo.buffer = this.canyon(); this.echo.connect(this.gain(1.3, this.out));
    this.send = this.gain(0, this.echo); this.bed.connect(this.send);
    this.tube = this.gain(0); this.bed.connect(this.tube); const dl = c.createDelay(.1), fb = this.gain(.52); dl.delayTime.value = .031; this.tube.connect(dl).connect(this.out); dl.connect(fb).connect(dl);
    // silnik: cztery pasma jednego szumu, trzaski dopalacza i dwa tony, które rosną z prędkością
    this.noise = this.makeNoise(3); const src = this.loop(this.noise);
    this.eng = this.band(src, 'lowpass', 420, .8); this.roar = this.band(src, 'lowpass', 150, .7); this.wind = this.band(src, 'bandpass', 1500, .5); this.crack = this.band(src, 'bandpass', 620, .9);
    this.pop = this.band(this.loop(this.makePops(2.3)), 'lowpass', 1800, .5);
    this.drone = this.tonal(['sawtooth', 'sawtooth'], 'lowpass', 340, .9); this.whine = this.tonal(['sawtooth', 'triangle'], 'bandpass', 2400, 3);
    // drgania płatowca przy dużym przeciążeniu: szybkie falowanie głośności
    const lfo = c.createOscillator(); lfo.frequency.value = 13; this.shake = this.gain(0); lfo.connect(this.shake).connect(this.bed.gain); lfo.start();
    this.fly = Array.from({ length: VOICES }, () => {
      const pan = c.createStereoPanner(), s = this.loop(this.noise), f = this.band(s, 'lowpass', 900, .6, pan), o = c.createOscillator(), w = this.gain(0, pan);
      o.type = 'triangle'; o.connect(w); o.start(); pan.connect(this.rivals); return { ...f, s, o, w, pan, d: null, p: 0 };
    });
    document.addEventListener('visibilitychange', () => this.level()); // karta w tle: gra stoi, więc silnik nie huczy dalej
  }

  // ---- klocki ----
  gain(v, to) { const g = this.c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  loop(buf) { const s = this.c.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration); return s; }
  band(src, type, fr, q, to = this.bed) { const f = this.c.createBiquadFilter(), g = this.gain(0, to); f.type = type; f.frequency.value = fr; f.Q.value = q; src.connect(f).connect(g); return { f, g }; }
  tonal(types, type, fr, q) { const f = this.c.createBiquadFilter(), g = this.gain(0, this.bed); f.type = type; f.frequency.value = fr; f.Q.value = q; f.connect(g); const o = types.map((t, i) => { const s = this.c.createOscillator(); s.type = t; s.detune.value = i * 11; s.connect(f); s.start(); return s; }); return { o, f, g }; }
  makeNoise(sec) { // szum z płynnie sklejoną pętlą
    const c = this.c, n = c.sampleRate * sec | 0, x = 4000, raw = new Float32Array(n + x); let p = 0;
    for (let i = 0; i < n + x; i++) { p = p * .82 + (Math.random() * 2 - 1) * .4; raw[i] = p + (Math.random() * 2 - 1) * .25; }
    const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); d.set(raw.subarray(0, n));
    for (let i = 0; i < x; i++) { const k = i / x; d[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); } return b;
  }
  makePops(sec) { // trzaski dopalacza: rzadkie, nieregularne impulsy
    const c = this.c, n = c.sampleRate * sec | 0, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let k = 0; k < sec * 46; k++) { const at = Math.random() * n | 0, a = (.3 + Math.random() ** 3 * 1.2) * (Math.random() < .5 ? -1 : 1), len = c.sampleRate * (.002 + Math.random() * .006); for (let i = 0; i < len * 4; i++) d[(at + i) % n] += a * Math.exp(-i / len) * (Math.random() * .7 + .3); }
    return b;
  }
  canyon() { // odbicia od ścian i gasnący ogon
    const c = this.c, n = c.sampleRate * 1.8 | 0, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let p = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; p += (Math.random() * 2 - 1 - p) * (.5 - .22 * t); d[i] = t < .05 ? 0 : p * Math.exp(-t * 3.2) * .5; } for (const [t, a] of [[.11, .9], [.19, .7], [.34, .55], [.55, .4], [.83, .25]]) { const o = (t + ch * .017) * c.sampleRate | 0; for (let i = 0; i < 500; i++) d[o + i] += a * Math.exp(-i / 90) * (Math.random() * 2 - 1); } }
    return b;
  }
  limiter() { // do 0,7 bez zmian, wyżej miękko dochodzi do 0,97 zamiast trzeszczeć
    const s = this.c.createWaveShaper(), n = 4097, v = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x) * 2; v[i] = Math.sign(x) * (a < .7 ? a : .7 + .27 * Math.tanh((a - .7) / .27)); }
    s.curve = v; return s;
  }
  /** Zmienia parametr najwyżej ok. 20 razy na sekundę i tylko przy słyszalnej różnicy. Wysyłanie tego co klatkę zabierało 20% czasu procesora i rosło z czasem gry. */
  set(p, v, t = .08) { if (!Number.isFinite(v)) return; const now = this.c.currentTime, q = (this.sent ??= new WeakMap()).get(p); if (q && (now - q.at < .045 || Math.abs(v - q.v) <= Math.abs(q.v) * .006 + 1e-5)) return; this.sent.set(p, { v, at: now }); p.setTargetAtTime(v, now, t); }
  pitch(t, fr, k) { for (const o of t.o) this.set(o.frequency, fr, k); }
  level() { if (this.c) this.set(this.out.gain, this.on && !document.hidden ? VOL : 0, .05); }
  mute() { this.on = !this.on; this.level(); return this.on; }
  /** Prawda najwyżej raz na `gap` sekund dla danego zdarzenia. */
  once(k, gap) { const t = this.c.currentTime; if (t - (this.last[k] ?? -99) < gap) return false; this.last[k] = t; return true; }
  /** Pojedynczy szum: obwiednia głośności i filtra. */
  burst({ type = 'lowpass', q = .7, from, to, sweep, vol, attack = .004, len, end = .0001, at = 0, echo = 0 }) {
    const c = this.c, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + (sweep ?? len));
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, vol), t + attack); g.gain.exponentialRampToValueAtTime(end, t + len); g.gain.linearRampToValueAtTime(0, t + len + .3);
    s.connect(f).connect(g).connect(this.out); if (echo) g.connect(this.gain(echo, this.echo)); s.start(t, Math.random() * 2); s.stop(t + len + .32);
  }

  // ---- co klatkę ----
  update(st, others) { // st: speed, ab, n, near, alive; opcjonalnie inside 0..1 (jak głęboko w tunelu)
    if (!this.c) return; const t = this.c.currentTime, v = st.speed / 340, a = st.alive ? 1 : 0, ab = st.alive ? st.ab : 0, load = Math.max(0, Math.abs(st.n) - 3);
    this.set(this.eng.g.gain, a * (.30 + v * .18)); this.set(this.eng.f.frequency, 260 + v * 420 + ab * 260);
    this.set(this.roar.g.gain, a * (.35 + ab * 1.25)); this.set(this.crack.g.gain, ab * .26); this.set(this.pop.g.gain, ab * .5);
    this.pitch(this.drone, 48 + v * 62 + ab * 14 - Math.min(8, load * .7), .18); this.set(this.drone.f.frequency, 220 + v * 240 + ab * 160); this.set(this.drone.g.gain, a * (.09 + v * .07 + ab * .05));
    this.pitch(this.whine, 700 + v * 1500 + ab * 180, .22); this.set(this.whine.f.frequency, 1100 + v * 1700); this.set(this.whine.g.gain, a * .022);
    this.set(this.wind.g.gain, a * (v * v * .34 + load * .026 + (st.near < 16 ? .22 : 0))); this.set(this.wind.f.frequency, 800 + v * 1300 + Math.abs(st.n) * 60);
    this.set(this.shake.gain, a * clamp((Math.abs(st.n) - 5) / 5, 0, 1) * .34, .12);
    // otoczenie: blisko skał słychać odbicia, w tunelu dochodzi krótki rezonans rury
    const wall = clamp((30 - st.near) / 24, 0, 1), tube = clamp(st.inside ?? 1 - Math.abs(t - this.tunnel) / .7, 0, 1);
    this.set(this.send.gain, a * Math.min(.34, wall * .16 + tube * .26), .15); this.set(this.tube.gain, a * tube * .55, .1);
    // zdarzenia, które widać w samym stanie maszyny
    if (ab && !this.wasAb) this.abOn(); this.wasAb = ab;
    if (st.speed < MACH - 18) this.fast = false; else if (a && st.speed > MACH && !this.fast) { this.fast = true; if (t - (this.last.sonic ?? -99) > 6) this.sonic(.7); }
    if (!a && this.wasAlive) this.crash(); this.wasAlive = !!a;
    while (this.queue.length && this.queue[0].t <= t) this.debris(this.queue.shift().vol);
    this.passes(others);
  }
  /** Najbliżsi rywale. Głos trzyma się swojej maszyny, więc nie przeskakuje, gdy zmieni się kolejność. */
  passes(others) {
    const left = others.slice(0, VOICES).filter(o => o.d < 1500), pick = new Map();
    for (const f of this.fly) { if (f.d === null || !left.length) continue; let b = 0, e = 1e9; left.forEach((o, i) => { const x = Math.abs(o.d - f.d) + Math.abs(o.pan - f.p) * 40; if (x < e) { e = x; b = i; } }); if (e < 120) pick.set(f, left.splice(b, 1)[0]); }
    for (const f of this.fly) if (!pick.has(f) && left.length) pick.set(f, left.shift());
    const loud = o => Math.min(1.7, 70 / (o.d + 18)), fit = Math.min(1, 1.7 / (Math.hypot(...[...pick.values()].map(loud)) || 1)); // kilka maszyn naraz nie zagłusza reszty
    for (const f of this.fly) {
      const o = pick.get(f); if (!o) { this.set(f.g.gain, 0); this.set(f.w.gain, 0); f.d = null; continue; }
      const near = loud(o) * fit, away = clamp(o.vr / 160, -1, 1), dop = clamp(340 / Math.max(40, 340 + o.vr * .8), .45, 2); // away: -1 nadlatuje, 1 odlatuje
      this.set(f.g.gain, near * (1 + o.ab * .8) * (1 + .3 * away), .05); this.set(f.f.frequency, (5200 - 1500 * away) / (1 + o.d / 150)); this.set(f.s.playbackRate, dop, .05);
      this.set(f.o.frequency, 1250 * dop, .05); this.set(f.w.gain, Math.min(.09, near * .06) * (1 - .45 * away), .05);
      this.set(f.pan.pan, o.pan, .05); f.d = o.d; f.p = o.pan;
    }
  }

  // ---- sygnały ----
  tone(fr, len, vol = .2, type = 'square', to = fr, at = 0, echo = 0) { if (!this.c) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(fr, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g).connect(this.out); if (echo) g.connect(this.gain(echo, this.echo)); o.start(t); o.stop(t + len + .02); }
  beep(go) { this.tone(go ? 1040 : 520, go ? .9 : .22, .2, 'triangle'); if (go) this.tone(1560, .7, .09, 'triangle'); }
  gate() { this.tone(880, .10, .13, 'sine'); this.tone(1320, .22, .14, 'sine', 1320, .07); }
  miss() { this.tone(240, .22, .15, 'triangle', 170); }
  lap() { [660, 880, 1100].forEach((f, i) => this.tone(f, .28, .15, 'triangle', f, i * .1)); }
  /** Meta: pełny akord zamiast trzech nut okrążenia. */
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i === 3 ? 1.1 : .3, .17, 'triangle', f, .32 + i * .12, .3)); this.tone(523, 1.1, .1, 'triangle', 523, .68); }

  // ---- zdarzenia w świecie ----
  whoosh(vol, v) {
    if (!this.c || !(vol > 0)) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), T = .34 * 300 / Math.max(120, v || 0); if (vol >= 1.5) this.tunnel = t; // tak gra oznacza tunel
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = .7; f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(1900, t + T * .45); f.frequency.exponentialRampToValueAtTime(260, t + T * 1.6);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1.5 * vol, t + T * .45); g.gain.exponentialRampToValueAtTime(.001, t + T * 1.7); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2); s.stop(t + T * 1.8);
  }
  /** Zapłon dopalacza: kopnięcie. */
  abOn() { if (!this.c || !this.once('ab', .3)) return; this.burst({ from: 900, to: 90, vol: 1.1, attack: .012, len: .42, echo: .25 }); this.tone(105, .34, .34, 'sine', 42); }
  /** Bariera dźwięku: podwójne uderzenie i grzmot, który wraca od ścian. */
  sonic(vol = 1) {
    if (!this.c || !(vol > .02) || !this.once('sonic', 1.5)) return; this.duck(vol * .7, .2);
    for (const [at, k] of [[0, 1], [.085, .8]]) { this.burst({ from: 2600, to: 120, vol: 2.4 * vol * k, attack: .002, len: .16, at, echo: .7 }); this.tone(120, .3, .7 * vol * k, 'sine', 36, at); }
    this.burst({ from: 300, to: 70, vol: 1.1 * vol, attack: .12, len: 1.5, end: .02, at: .1, echo: .3 });
  }
  /** Na chwilę przycisza silnik i rywali, żeby zdarzenie było słychać. */
  duck(k, hold) { const t = this.c.currentTime; for (const [g, m] of [[this.bed.gain, .75], [this.rivals.gain, .6]]) { g.cancelScheduledValues(t); g.setTargetAtTime(1 - m * Math.min(1, k), t, .015); g.setTargetAtTime(1, t + hold, .35); } }
  /** Wybuch: trzask, uderzenie basu, gasnący grzmot i echo. vol < 1 to rywal w oddali: ciszej i ciemniej. */
  boom(vol = 1) {
    if (!this.c || !(vol > .02)) return; const far = 1 - Math.min(1, vol); this.last.boom = this.c.currentTime; this.duck(vol, .45);
    if (far < .6) this.burst({ type: 'highpass', from: 1800, to: 700, vol: 1.1 * vol, attack: .002, len: .13, echo: .5 });
    this.burst({ from: 3200 - 2200 * far, to: 170, sweep: .9, vol: 2.6 * vol, attack: .005, len: 1.3, end: .02, echo: .8 });
    this.burst({ from: 420, to: 90, vol: 2.4 * vol, attack: .06, len: 2.6, end: .05, echo: .4 });
    this.tone(92, .95, 1.1 * vol, 'sine', 30);
  }
  /** Cała katastrofa: wybuch (jeśli właśnie nie zagrał), rozdzierany metal i kilka spadających szczątków. */
  crash(vol = 1) {
    if (!this.c || !(vol > .02) || !this.once('crash', .5)) return; const t = this.c.currentTime; if (t - (this.last.boom ?? -99) > .25) this.boom(vol);
    this.burst({ type: 'bandpass', q: 9, from: 2900, to: 620, vol: 3.4 * vol, attack: .03, len: .75, end: .01, at: .06, echo: .4 });
    this.burst({ type: 'bandpass', q: 13, from: 760, to: 1900, vol: 2.6 * vol, attack: .09, len: .55, end: .01, at: .3 });
    for (const [f, to, at] of [[1370, 610, .07], [2130, 1240, .2]]) this.tone(f, .5, .1 * vol, 'sawtooth', to, at);
    this.queue = [.42, .63, .8, 1.08, 1.4].map((d, i) => ({ t: t + d + Math.random() * .1, vol: vol * (.75 - i * .11) }));
  }
  /** Pojedyncze uderzenie szczątka: stuk i krótki metaliczny dzwon. */
  debris(vol = 1) {
    if (!this.c || !(vol > .02) || !this.once('debris', .035)) return; const f = 420 + Math.random() * 1100, len = .16 + Math.random() * .22;
    this.burst({ type: 'bandpass', q: 1.2, from: 1500, to: 380, vol: 1.3 * vol, attack: .002, len: .09, echo: .4 }); this.tone(f, len, .2 * vol, 'triangle', f * .97); this.tone(f * 2.76, len * .7, .1 * vol, 'sine', f * 2.7);
  }
}
