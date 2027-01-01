// Połączenie z serwerem: wspólny zegar, stan pokoju, pozycje innych.
export class Net {
  constructor(on) { this.on = on; this.id = 0; this.off = 0; this.best = 1e9; this.ok = false; this.rtt = 0; this.tries = 0; this.connect(); setInterval(() => this.ping(), 2000);
    addEventListener('pagehide', () => { this.gone = true; this.ws.close(); }); addEventListener('pageshow', e => { if (e.persisted) location.reload(); }); } // zamrożona karta nie może zostawić na liście gracza-ducha
  now() { return performance.now() / 1000 + this.off; }
  connect() {
    const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws' + (new URLSearchParams(location.search).get('map') === 'fields' ? '?map=fields' : ''));
    ws.onopen = () => { this.ok = true; this.tries = 0; this.best = 1e9; if (this.me) this.hello(this.me); for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 150); this.on.link?.(true); };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'pong') { const n = performance.now() / 1000, rtt = n - m.c; this.rtt = rtt; if (rtt < this.best * 1.05 || this.best === 1e9) { this.off = m.s + rtt / 2 - n; this.best = Math.min(rtt, this.best); } this.best *= 1.01; }
      else if (m.t === 'welcome') { this.id = m.id; this.off = m.now - performance.now() / 1000; } else this.on[m.t]?.(m);
    };
    ws.onclose = () => { if (this.gone) return; const was = this.ok; this.ok = false; if (was) this.on.link?.(false); setTimeout(() => this.connect(), Math.min(8000, 800 * ++this.tries)); };
  }
  send(o) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 60000) this.ws.send(JSON.stringify(o)); }
  ping() { this.send({ t: 'ping', c: performance.now() / 1000 }); }
  hello(me) { this.me = me; this.send({ t: 'hello', ...me }); }
}
