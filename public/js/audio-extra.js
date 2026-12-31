// Dodatkowe warstwy dźwięku na bazie klasy Sound: woda, świat pod powierzchnią, wycie w nurkowaniu, oddech pilota, katapulta.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class ExtraSound {
  constructor(snd) { this.s = snd; this.br = 0; this.uw = 0; }
  init() {
    const s = this.s, c = s.c; if (!c || this.ready || !s.bed || !s.band) return this.ready; this.ready = true;
    // silnik i wiatr przechodzą przez filtr, który pod wodą tłumi wysokie tony
    this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 20000; this.f.Q.value = .4; s.bed.disconnect(s.out); s.bed.connect(this.f).connect(s.out);
    const src = s.loop(s.noise), to = s.gain(1, s.out); this.hiss = s.band(src, 'bandpass', 2600, .6, to); this.slap = s.band(src, 'lowpass', 340, 1.1, to); this.deep = s.band(src, 'lowpass', 120, 2.2, to); this.scream = s.band(src, 'bandpass', 900, 7, to); this.rush = s.band(src, 'highpass', 3200, .5, to); this.breath = s.band(src, 'bandpass', 1300, 1.1, to); this.sub = s.band(src, 'lowpass', 58, 3, to);
    this.bub = s.band(s.loop(this.bubbles()), 'lowpass', 1500, .6, to); this.wob = c.createOscillator(); this.wob.frequency.value = 9; const w = s.gain(0); this.wobg = w; this.wob.connect(w).connect(this.slap.g.gain); this.wob.start();
    this.howl = c.createOscillator(); this.howl.type = 'triangle'; this.howlg = s.gain(0, to); this.howl.connect(this.howlg); this.howl.start(); return true;
  }
  bubbles() { const c = this.s.c, n = c.sampleRate * 2.7 | 0, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let k = 0; k < 70; k++) { const at = Math.random() * n | 0, f = 260 + Math.random() * 900, len = c.sampleRate * (.03 + Math.random() * .07) | 0; for (let i = 0; i < len; i++) { const t = i / c.sampleRate; d[(at + i) % n] += .35 * Math.sin(6.283 * (f + f * 5 * t) * t) * Math.sin(Math.PI * i / len) ** 2; } } return b; }
  /** st: speed, sub 0..1, skim 0..1, dive 0..1 (jak stromo w dół), n, ab, alive */
  update(st) {
    if (!this.init()) return; const s = this.s, v = st.speed / 340, a = st.alive ? 1 : 0, u = this.uw = st.sub; s.set(this.f.frequency, 20000 * (1 - u) ** 3 + 380, .06);
    s.set(this.hiss.g.gain, a * st.skim * (.30 + v * .75), .05); s.set(this.hiss.f.frequency, 1700 + v * 2300); s.set(this.slap.g.gain, a * st.skim * (.5 + v), .05); s.set(this.wobg.gain, a * st.skim * .4, .1); s.set(this.wob.frequency, 6 + v * 16);
    s.set(this.deep.g.gain, a * u * 1.5, .1); s.set(this.bub.g.gain, a * u * .8, .1); s.set(this.rush.g.gain, a * (1 - u) * clamp(v - .75, 0, .6) * .16, .1); s.set(this.sub.g.gain, a * (1 - u) * (st.ab * 1.7 + .25), .1);
    const d = a * (1 - u) * st.dive * clamp((st.speed - 180) / 170, 0, 1); s.set(this.scream.g.gain, d * 1.5, .12); s.set(this.scream.f.frequency, 620 + v * 900 + st.dive * 500, .1); s.set(this.howlg.gain, d * .085, .15); s.set(this.howl.frequency, 300 + v * 420 + st.dive * 260, .15);
    // przy dużym przeciążeniu słychać urywany oddech w masce
    const g = clamp((Math.abs(st.n) - 7.5) / 6, 0, 1), t = s.c.currentTime; if (a && g > .05 && t > this.br) { this.br = t + 1.05 - g * .35; const q = this.breath.g.gain; q.cancelScheduledValues(t); q.setTargetAtTime(.34 * g, t, .05); q.setTargetAtTime(0, t + .24, .06); q.setTargetAtTime(.20 * g, t + .52, .05); q.setTargetAtTime(0, t + .70, .07); }
  }
  splash(k = 1, out = false) { const s = this.s; if (!s.c || !s.burst) return; k = clamp(k, .15, 1.6); s.burst({ from: out ? 3600 : 5200, to: 380, vol: 1.7 * k, attack: .006, len: .9 + k * .5, end: .01, echo: .35 }); s.burst({ type: 'bandpass', q: .8, from: 1500, to: 520, vol: 1.2 * k, attack: .05, len: 1.5, end: .01, at: .10, echo: .25 }); if (!out) { s.burst({ from: 240, to: 48, vol: 2.4 * k, attack: .004, len: .6, end: .01 }); s.tone(84, .5, .7 * Math.min(1, k), 'sine', 34); } }
  pod() { const s = this.s; if (!s.c) return; [523, 784, 1047, 1568].forEach((f, i) => s.tone(f, .34, .12, 'sine', f, i * .055, .4)); }
  roll() { const s = this.s; if (!s.c || !s.burst) return; s.burst({ type: 'bandpass', q: 1.4, from: 420, to: 1700, sweep: .35, vol: .9, attack: .18, len: .75, end: .01 }); }
  eject() { const s = this.s; if (!s.c || !s.burst) return; s.burst({ type: 'highpass', from: 1600, to: 700, vol: 1.5, attack: .002, len: .12, echo: .5 }); s.burst({ from: 2600, to: 240, vol: 2.4, attack: .02, len: 1, end: .02, at: .05, echo: .5 }); s.tone(70, .5, .8, 'sine', 40, .03); }
  chute() { const s = this.s; if (!s.c || !s.burst) return; s.burst({ from: 1500, to: 180, vol: 2.1, attack: .008, len: .4, echo: .5 }); s.burst({ type: 'bandpass', q: .7, from: 700, to: 420, vol: .7, attack: .1, len: 1.4, end: .01, at: .2 }); }
}
