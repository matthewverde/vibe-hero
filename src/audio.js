// Plays a song's audio tracks in sync and provides the game's clock.
export const ctx = new AudioContext({ latencyHint: 'interactive' });

export class Player {
  // stems: { name: AudioBuffer }. Chart time 0 is `shift` seconds into the audio.
  constructor(stems, shift, leadIn = 3) {
    this.stems = stems; this.shift = shift;
    this.gains = {}; this.nodes = [];
    this.zero = ctx.currentTime + leadIn;  // context time of chart time 0
    for (const [name, buffer] of Object.entries(stems)) {
      const src = new AudioBufferSourceNode(ctx, { buffer });
      const gain = new GainNode(ctx, { gain: 0.8 });
      src.connect(gain).connect(ctx.destination);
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
    const raw = ctx.currentTime - this.zero - (ctx.outputLatency || 0);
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

  // Silence the guitar on a miss, but only if it is a separate track.
  guitar(on) {
    if (this.gains.guitar && Object.keys(this.gains).length > 1)
      this.gains.guitar.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.01);
  }

  stop() { for (const n of this.nodes) { n.stop(); n.disconnect(); } this.nodes = []; }
}
