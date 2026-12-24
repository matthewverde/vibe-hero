// Plays a song's audio tracks in sync and provides the game's clock.
export const ctx = new AudioContext({ latencyHint: 'interactive' });

export class Player {
  // stems: { name: AudioBuffer }. Chart time 0 is `shift` seconds into the audio.
  constructor(stems, shift, leadIn = 3, loop = false, loud = 0.8) {
    this.loud = loud; this.stems = stems; this.shift = shift; this.loop = loop;
    this.zero = ctx.currentTime + leadIn;  // context time of chart time 0
    this.guitarOn = true;
    this.#start(0);
  }

  #start(fadeIn) {
    const { stems, shift, loop } = this;
    this.gains = {}; this.nodes = []; this.hushed = false;
    for (const [name, buffer] of Object.entries(stems)) {
      const src = new AudioBufferSourceNode(ctx, { buffer, loop });
      const gain = new GainNode(ctx, { gain: fadeIn ? 0 : this.loud });
      if (fadeIn) { gain.gain.setValueAtTime(0, ctx.currentTime); gain.gain.linearRampToValueAtTime(this.#level(name), ctx.currentTime + fadeIn); }
      if (name === 'guitar' && Object.keys(stems).length > 1) { // for the whammy bar
        if (!this.wobble) { this.wobble = new DelayNode(ctx, { maxDelayTime: 0.05 }); this.wobble.connect(ctx.destination); }
        src.connect(gain).connect(this.wobble);
      } else src.connect(gain).connect(ctx.destination);
      const at = this.zero - shift;
      if (at >= ctx.currentTime) src.start(at);
      else src.start(0, ctx.currentTime - at);
      this.gains[name] = gain.gain; this.nodes.push(src);
    }
    this.smooth = null;
  }

  // Continues from another place in the song. What's heard skips the sound's delay, so that
  // the clock is right from this very moment. A short fade hides the cut.
  jump(time, guitarOn = true) {
    this.guitarOn = guitarOn;
    this.#noTicks();
    this.now();                            // brings the delay up to date
    for (const g of Object.values(this.gains)) { g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(0, ctx.currentTime, 0.003); }
    for (const n of this.nodes) n.stop(ctx.currentTime + 0.03);
    this.zero = ctx.currentTime - time - this.delay;
    this.smooth = null;
    this.#start(0.006);
  }

  // Ticks at these chart times, the first one higher. Moving to another place cancels them.
  tick(times) {
    this.ticks = times.map((time, i) => {
      const at = this.zero + time, o = new OscillatorNode(ctx, { type: 'triangle', frequency: i ? 1100 : 1650 }), g = new GainNode(ctx, { gain: 0 });
      g.gain.setValueAtTime(0.7, at); g.gain.setTargetAtTime(0, at + 0.012, 0.018);
      o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + 0.2);
      return o;
    });
  }
  #noTicks() { for (const o of this.ticks ?? []) o.stop(); this.ticks = null; }

  get hasGuitar() { return !!this.stems.guitar && Object.keys(this.stems).length > 1; }
  #level(name) { return name === 'guitar' && this.hasGuitar && !this.guitarOn ? 0 : this.loud; }

  // Plays a piece of the guitar track from elsewhere in the song, over whatever is playing.
  borrow(time, length) {
    this.giveBack();
    if (!this.hasGuitar) return;
    const at = ctx.currentTime, src = new AudioBufferSourceNode(ctx, { buffer: this.stems.guitar }), gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.8, at + 0.004);
    gain.gain.setTargetAtTime(0, at + length, 0.04);
    src.connect(gain).connect(this.wobble);
    src.start(at, Math.max(0, time + this.shift)); src.stop(at + length + 0.3);
    src.onended = () => gain.disconnect();
    this.borrowed = { src, gain };
  }
  giveBack() {
    if (!this.borrowed) return;
    const { src, gain } = this.borrowed, at = ctx.currentTime;
    this.borrowed = null;
    gain.gain.cancelScheduledValues(at); gain.gain.setTargetAtTime(0, at, 0.008); src.stop(at + 0.06);
  }

  // Silences the music while its clock keeps running, or brings it back.
  hush(on) {
    if (on === this.hushed) return;
    this.hushed = on;
    if (on) this.giveBack();
    this.volume(!on);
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

  volume(on, speed) { for (const [name, g] of Object.entries(this.gains)) this.#fade(g, on ? this.#level(name) : 0, speed); }
  #fade(gain, to, speed = 0.01) { gain.cancelScheduledValues(ctx.currentTime); gain.setTargetAtTime(to, ctx.currentTime, speed); }

  // What the browser says about its sound delay, and how far now() is from its own estimate.
  get clockInfo() {
    const s = ctx.getOutputTimestamp?.(), ms = x => +(x * 1000).toFixed(1);
    return { outputLatencyMs: ms(ctx.outputLatency || 0), baseLatencyMs: ms(ctx.baseLatency || 0), sampleRate: ctx.sampleRate,
      browserEstimateMinusGameMs: s?.performanceTime ? ms(s.contextTime + (performance.now() - s.performanceTime) / 1000 - this.zero - this.now()) : null };
  }

  // Silence the guitar on a miss, but only if it is a separate track.
  guitar(on) {
    this.guitarOn = on;
    if (this.hasGuitar) this.#fade(this.gains.guitar, on ? 0.8 : 0);
  }

  // Bends the guitar as the whammy bar moves (0-1), if it is a separate track. A slightly
  // changing delay shifts the pitch without letting the guitar drift out of time.
  bend(amount) {
    if (!this.wobble || amount === this.bent) return;
    this.bent = amount;
    this.wobble.delayTime.setTargetAtTime(amount * 0.009, ctx.currentTime, 0.04);
  }

  // Slows to a halt, like a record player that lost its power.
  powerDown(seconds = 1.1) {
    this.giveBack(); this.#noTicks();
    const at = ctx.currentTime;
    for (const n of this.nodes) { n.playbackRate.setValueAtTime(1, at); n.playbackRate.linearRampToValueAtTime(0.05, at + seconds); n.stop(at + seconds); }
    for (const g of Object.values(this.gains)) { g.cancelScheduledValues(at); g.setTargetAtTime(0, at + seconds * 0.6, 0.15); }
    this.nodes = [];
  }

  fadeOut(seconds = 0.6) {
    this.volume(false, seconds / 4);
    for (const n of this.nodes) n.stop(ctx.currentTime + seconds);
    this.nodes = [];
  }

  stop() { this.giveBack(); this.#noTicks(); for (const n of this.nodes) { n.stop(); n.disconnect(); } this.nodes = []; }
}
