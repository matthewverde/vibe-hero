// Plays the crowd's sounds, as loud as its mood asks for.
import { ctx } from './audio.js';
import { loudness } from './crowd.js';
import { roar, ROARS, RATE, LOOP } from './roar.js';

let sounds = null;
export class Cheers {
  // Takes a moment the first time.
  static async ready() { 
    if (sounds) return sounds;
    const made = [];
    for (const name of ROARS) {
      await new Promise(r => setTimeout(r));             // lets the page breathe in between
      const buffer = new AudioBuffer({ length: RATE * LOOP, sampleRate: RATE });
      buffer.copyToChannel(roar(name), 0);
      made.push([name, buffer]);
    }
    return sounds = made;
  }

  static async start() {
    const crowd = new Cheers();
    crowd.gains = {}; crowd.nodes = [];
    for (const [name, buffer] of await Cheers.ready()) {
      const s = new AudioBufferSourceNode(ctx, { buffer, loop: true }), g = new GainNode(ctx, { gain: 0 });
      s.connect(g).connect(ctx.destination); s.start(0, Math.random() * LOOP);
      crowd.gains[name] = g.gain; crowd.nodes.push(s);
    }
    return crowd;
  }

  // Crowds take a moment to change their mind.
  follow(energy, seconds = 0.5) {
    if (Math.abs(energy - this.energy) < 0.005) return;
    this.energy = energy;
    for (const [name, loud] of Object.entries(loudness(energy))) this.gains[name].setTargetAtTime(loud, ctx.currentTime, seconds);
  }

  // After the show: one last reaction, which dies down.
  finish(energy) {
    this.follow(energy, 0.15);
    for (const g of Object.values(this.gains)) g.setTargetAtTime(0, ctx.currentTime + 3, 1.2);
    for (const n of this.nodes) n.stop(ctx.currentTime + 9);
    this.nodes = [];
  }
  stop() { for (const n of this.nodes) n.stop(); for (const g of Object.values(this.gains)) { g.cancelScheduledValues(0); g.setTargetAtTime(0, ctx.currentTime, 0.05); } this.nodes = []; }
}
