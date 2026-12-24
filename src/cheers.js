// The sound of the crowd: recordings of real ones that loop, as loud as the mood asks for, and
// people who shout over them. Where the recordings come from is in sounds/README.md.
import { ctx } from './audio.js';
import { loudness, applause, swell, Shouters } from './crowd.js';
import { SHOUTS, LOOPS, BEFORE } from './shouts.js';

const any = (a, b) => a + Math.random() * (b - a);

async function load(name) {
  const r = await fetch(`./sounds/${name}.mp3`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return ctx.decodeAudioData(await r.arrayBuffer());
}

// The echo of a hall.
function hall() {
  const b = new AudioBuffer({ numberOfChannels: 2, length: ctx.sampleRate * 1.3, sampleRate: ctx.sampleRate });
  for (const side of [0, 1]) {
    const d = b.getChannelData(side);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-5 * i / d.length);
  }
  return b;
}

let sounds = null;
export class Cheers {
  gains = {}; nodes = []; voices = new Set(); shouters = new Shouters();

  // Takes a moment the first time. A song can go on without its crowd's sound, so this never fails.
  static async ready() {
    return sounds ??= Promise.all([...Object.keys(LOOPS), 'shouts'].map(async name => [name, await load(name)]))
      .then(Object.fromEntries).catch(e => { console.warn('No crowd sounds:', e); sounds = null; return {}; });
  }

  static async start() {
    const crowd = new Cheers(), buffers = await Cheers.ready();
    // Leaves room for the song: together they would go past the loudest a speaker can play, and crackle.
    crowd.out = new GainNode(ctx, { gain: 0.8 });
    crowd.out.connect(new DynamicsCompressorNode(ctx, { threshold: -14, knee: 6, ratio: 10, attack: 0.003, release: 0.15 })).connect(new GainNode(ctx, { gain: 0.5 })).connect(ctx.destination);
    crowd.buffers = buffers;
    for (const name of ['talk', 'boo'].filter(n => buffers[n])) { const s = crowd.loop(name); crowd.gains[name] = s.volume; crowd.nodes.push(s); }
    crowd.shouts = buffers.shouts;
    if (crowd.shouts) { crowd.echo = new ConvolverNode(ctx, { buffer: hall() }); crowd.echo.connect(crowd.out); }
    return crowd;
  }

  // Starts one of the background sounds somewhere in the middle. Its `volume` starts at 0.
  loop(name) {
    // The recording runs on past both ends of its loop, because MP3 files start and end with a bit of silence.
    const s = new AudioBufferSourceNode(ctx, { buffer: this.buffers[name], loop: true, loopStart: BEFORE, loopEnd: BEFORE + LOOPS[name] }), g = new GainNode(ctx, { gain: 0 });
    s.connect(g).connect(this.out); s.start(0, any(BEFORE, BEFORE + LOOPS[name]));
    s.volume = g.gain;
    return s;
  }

  // Call often. Crowds take a moment to change their mind.
  follow(energy, seconds = 0.5) {
    const shout = this.shouters.next(ctx.currentTime, energy);
    if (shout) this.shout(shout);
    if (Math.abs(energy - this.energy) < 0.005) return;
    this.energy = energy;
    for (const [name, loud] of Object.entries(loudness(energy))) this.gains[name]?.setTargetAtTime(loud * 0.8, ctx.currentTime, seconds);
  }

  // Cheers for the part that's ending, if it was played well.
  applaud(energy, shouts = 1 + Math.round(2 * applause(energy))) {
    const much = applause(energy), t = ctx.currentTime;
    if (!much) return;
    const { seconds, ...sounds } = swell(much);
    this.roar = { from: t, seconds, much };
    for (const [name, curve] of Object.entries(sounds)) {
      if (!this.buffers[name] || !Math.max(...curve)) continue;
      const s = this.loop(name);
      s.volume.setValueCurveAtTime(curve.map(x => x * 0.85), t, seconds);
      s.stop(t + seconds); this.voices.add(s); s.onended = () => this.voices.delete(s);
    }
    for (let i = 0; i < shouts; i++) this.shout(this.shouters.pick(energy), seconds * any(0.25, 0.65));   // around the loudest moment
  }

  // How much they're cheering at this moment, 0 to 1.
  get cheering() {
    const { from = 0, seconds = 1, much = 0 } = this.roar ?? {}, x = (ctx.currentTime - from) / seconds;
    return x < 1 ? much * (0.5 - 0.5 * Math.cos(2 * Math.PI * x)) : 0;
  }

  // One person somewhere in the crowd: each time another voice, a bit higher or lower, nearer or further away.
  shout(what, wait = 0) {
    if (!this.shouts) return;
    const takes = SHOUTS[what], [from, length] = takes[Math.floor(Math.random() * takes.length)];
    const rate = any(0.9, 1.12), far = Math.random(), at = ctx.currentTime + wait;
    const s = new AudioBufferSourceNode(ctx, { buffer: this.shouts, playbackRate: rate }), g = new GainNode(ctx, { gain: 1.7 - 0.8 * far });
    const air = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000 - 4000 * far }), echo = new GainNode(ctx, { gain: 0.05 + 0.08 * far });
    let out = s.connect(air).connect(g);
    g.connect(echo).connect(this.echo);
    if (ctx.createStereoPanner) out = out.connect(new StereoPannerNode(ctx, { pan: any(-0.8, 0.8) }));
    out.connect(this.out);
    s.start(at, from, length);
    this.voices.add(s); s.onended = () => { this.voices.delete(s); out.disconnect(); echo.disconnect(); };
  }

  // After the show: one last reaction, which dies down.
  finish(energy) {
    this.follow(energy, 0.15);
    if (applause(energy)) this.applaud(energy, 6);
    else for (let i = 0; i < 6; i++) { const what = this.shouters.pick(energy); if (what) this.shout(what, 0.2 + i * 0.45 + any(0, 0.3)); }
    for (const name of ['talk', 'boo']) this.gains[name]?.setTargetAtTime(0, ctx.currentTime + 3, 1.2);
    for (const n of this.nodes) n.stop(ctx.currentTime + 9);
    this.nodes = [];
  }
  stop() {
    for (const n of [...this.nodes, ...this.voices]) n.stop();
    for (const g of Object.values(this.gains)) { g.cancelScheduledValues(0); g.setTargetAtTime(0, ctx.currentTime, 0.05); }
    this.nodes = [];
  }
}
