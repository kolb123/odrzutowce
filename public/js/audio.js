// Dźwięk syntezowany w locie: silnik, dopalacz, wiatr, przeloty rywali, sygnały.
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.c) { this.c.resume(); return; } const c = this.c = new (window.AudioContext || window.webkitAudioContext)();
    this.out = c.createGain(); this.out.gain.value = this.on ? .55 : 0; const cmp = c.createDynamicsCompressor(); this.out.connect(cmp).connect(c.destination);
    const n = c.sampleRate * 3, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let p = 0; for (let i = 0; i < n; i++) { p = p * .82 + (Math.random() * 2 - 1) * .4; d[i] = p + (Math.random() * 2 - 1) * .25; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); }
    this.eng = this.band('lowpass', 420, .8); this.roar = this.band('lowpass', 150, .7); this.wind = this.band('bandpass', 1500, .5); this.crack = this.band('bandpass', 620, .9);
    this.whine = c.createOscillator(); this.whine.type = 'sawtooth'; this.wg = c.createGain(); this.wg.gain.value = 0; const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2600; wf.Q.value = 3; this.whine.connect(wf).connect(this.wg).connect(this.out); this.whine.start();
    this.fly = Array.from({ length: 4 }, () => { const f = this.band('lowpass', 900, .6); f.pan = c.createStereoPanner(); f.g.disconnect(); f.g.connect(f.pan).connect(this.out); return f; });
  }
  band(type, fr, q) { const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = fr; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { s, f, g }; }
  set(p, v, t = .08) { p.setTargetAtTime(v, this.c.currentTime, t); }
  mute() { this.on = !this.on; if (this.c) this.set(this.out.gain, this.on ? .55 : 0); return this.on; }
  update(st, others) { // st: speed, ab, n, near, alive, inside
    if (!this.c) return; const v = st.speed / 340, a = st.alive ? 1 : 0; this.set(this.eng.g.gain, a * (.34 + v * .2)); this.set(this.eng.f.frequency, 260 + v * 420 + st.ab * 260); this.set(this.roar.g.gain, a * (.35 + st.ab * 1.5)); this.set(this.crack.g.gain, a * st.ab * .30);
    this.set(this.wind.g.gain, a * (v * v * .34 + Math.max(0, Math.abs(st.n) - 3) * .022 + (st.near < 16 ? .22 : 0))); this.set(this.wind.f.frequency, 800 + v * 1300 + Math.abs(st.n) * 60); this.set(this.whine.frequency, 1500 + v * 1500); this.set(this.wg.gain, a * .012);
    for (let i = 0; i < 4; i++) { const o = others[i], f = this.fly[i]; if (!o || o.d > 1500) { this.set(f.g.gain, 0); continue; } this.set(f.g.gain, Math.min(1.5, 55 / (o.d + 25)) * (1 + o.ab * .9), .05); this.set(f.f.frequency, 5200 / (1 + o.d / 130)); this.set(f.s.playbackRate, Math.max(.45, Math.min(2, 340 / (340 + o.vr * .8))), .05); this.set(f.pan.pan, o.pan, .05); }
  }
  tone(fr, len, vol = .2, type = 'square', to = fr, at = 0) { if (!this.c) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(fr, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + .02); }
  beep(go) { this.tone(go ? 1040 : 520, go ? .9 : .22, .16, 'triangle'); }
  gate() { this.tone(880, .10, .10, 'sine'); this.tone(1320, .22, .11, 'sine', 1320, .07); }
  miss() { this.tone(240, .22, .10, 'triangle', 170); }
  whoosh(vol, v) { if (!this.c) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), k = 300 / Math.max(120, v), T = .34 * k; s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = .7; f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(1900, t + T * .45); f.frequency.exponentialRampToValueAtTime(260, t + T * 1.6); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1.5 * vol, t + T * .45); g.gain.exponentialRampToValueAtTime(.001, t + T * 1.7); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2); s.stop(t + T * 1.8); }
  lap() { [660, 880, 1100].forEach((f, i) => this.tone(f, .28, .12, 'triangle', f, i * .1)); }
  boom(vol = 1) { if (!this.c) return; const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(60, t + 1.6); g.gain.setValueAtTime(2.4 * vol, t); g.gain.exponentialRampToValueAtTime(.001, t + 2); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + 2.1); }
}
