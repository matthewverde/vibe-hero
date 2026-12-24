// Plays a song's audio tracks in sync and provides the game's clock.
export const ctx = new AudioContext({ latencyHint: 'interactive' });

export class Player {
  // stems: { name: AudioBuffer }. Chart time 0 is `shift` seconds into the audio.
  constructor(stems, shift, leadIn = 3, loop = false) {
    this.stems = stems; this.shift = shift;
    this.gains = {}; this.nodes = [];
    this.zero = ctx.currentTime + leadIn;  // context time of chart time 0
    for (const [name, buffer] of Object.entries(stems)) {
      const src = new AudioBufferSourceNode(ctx, { buffer, loop });
      const gain = new GainNode(ctx, { gain: 0.8 });
      if (name === 'guitar' && Object.keys(stems).length > 1) { // for the whammy bar
        this.wobble = new DelayNode(ctx, { maxDelayTime: 0.05 });
        src.connect(gain).connect(this.wobble).connect(ctx.destination);
      } else src.connect(gain).connect(ctx.destination);
      const at = this.zero - shift;
      if (at >= ctx.currentTime) src.start(at);
      else src.start(0, ctx.currentTime - at);
      this.gains[name] = gain.gain; this.nodes.push(src);
    }
    this.smooth = null;
  }

  get duration() {
    return Math.max(0, ...Object.values(this.stems).map(b => b.duration)) - this.shift;
  }

  // Chart time being heard right now. The audio clock moves in steps, so it is
  // smoothed with the system clock and steered back towards the audio.
  now() {
    // The reported sound delay hops by several ms while playing, so follow it slowly.
    const delay = ctx.outputLatency || 0;
    this.delay = this.delay ? this.delay + (delay - this.delay) * 0.0005 : delay;
    const raw = ctx.currentTime - this.zero - this.delay;
    const t = performance.now() / 1000;
    if (ctx.state !== 'running' || this.smooth === null) this.smooth = raw;
    else {
      const guess = this.smooth + t - this.last;
      this.smooth = Math.abs(raw - guess) > 0.05 ? raw
        : Math.max(this.smooth, guess + (raw - guess) * 0.02);
    }
    this.last = t;
    return this.smooth;
  }

  volume(on) { for (const g of Object.values(this.gains)) g.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.01); }

  // What the browser says about its sound delay, and how far now() is from its own estimate.
  get clockInfo() {
    const s = ctx.getOutputTimestamp?.(), ms = x => +(x * 1000).toFixed(1);
    return { outputLatencyMs: ms(ctx.outputLatency || 0), baseLatencyMs: ms(ctx.baseLatency || 0), sampleRate: ctx.sampleRate,
      browserEstimateMinusGameMs: s?.performanceTime ? ms(s.contextTime + (performance.now() - s.performanceTime) / 1000 - this.zero - this.now()) : null };
  }

  // Silence the guitar on a miss, but only if it is a separate track.
  guitar(on) {
    if (this.gains.guitar && Object.keys(this.gains).length > 1)
      this.gains.guitar.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.01);
  }

  // Bends the guitar as the whammy bar moves (0-1), if it is a separate track. A slightly
  // changing delay shifts the pitch without letting the guitar drift out of time.
  bend(amount) {
    if (!this.wobble || amount === this.bent) return;
    this.bent = amount;
    this.wobble.delayTime.setTargetAtTime(amount * 0.009, ctx.currentTime, 0.04);
  }

  stop() { for (const n of this.nodes) { n.stop(); n.disconnect(); } this.nodes = []; }
}
