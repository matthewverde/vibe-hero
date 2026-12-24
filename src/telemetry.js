// Sends what happens during a song to serve.py, for the MCP debugging tools.
// Only runs when the game is served from this computer: the public site sends nothing.
export const local = ['127.0.0.1', 'localhost'].includes(location.hostname);

export class Telemetry {
  constructor() { this.queue = []; this.frames = []; this.draws = []; this.on = false; this.offset = 0; }

  async start(info) {
    this.on = false;
    if (!local) return;
    try {
      // Match clocks with the server: keep the reading with the shortest round trip.
      let best = Infinity;
      for (let i = 0; i < 8; i++) {
        const a = performance.now();
        const { ms } = await (await fetch('debug/clock')).json();
        const b = performance.now();
        if (b - a < best) { best = b - a; this.offset = ms - (a + b) / 2; }
      }
      this.queue = [{ type: 'start', at: this.#at(), clockError: best / 2, ...info }];
      this.frames = []; this.draws = []; this.last = null; this.flushed = 0;
      this.on = true;
    } catch { /* an ordinary web server: no debugging */ }
  }

  #at(t = performance.now()) { return t + this.offset; }

  add(type, song, data) { if (this.on) this.queue.push({ type, at: this.#at(), song, ...data }); }

  // getState is only called when reporting, twice a second, to keep frames cheap.
  frame(ms, drawMs, song, getState) {
    if (!this.on) return;
    if (this.last !== null) { this.frames.push(+(ms - this.last).toFixed(2)); this.draws.push(+drawMs.toFixed(2)); }
    this.last = ms;
    if (ms - this.flushed > 500) { this.flushed = ms; this.flush(song, getState()); }
  }

  pause() { this.last = null; }

  flush(song, state) {
    if (!this.on) return;
    this.add('sync', song, { frames: this.frames, draws: this.draws, state });
    this.frames = []; this.draws = [];
    const body = JSON.stringify(this.queue);
    this.queue = [];
    fetch('debug/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => { this.on = false; });
  }
}
