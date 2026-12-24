// Timing test: a looping green, red, yellow song, and the maths for measuring delays.
// Times of strums are given in ms relative to the nearest note on the audio clock.
export const BEAT = 0.6;               // seconds; three beats per loop
const SKIP = 4, NEED = 16;             // strums ignored while settling in, then measured

export const tuneNotes = Array.from({ length: 1500 }, (_, i) => ({ time: i * BEAT, mask: 1 << i % 3, kind: 'strum', len: 0 }));
export const tuneBeats = tuneNotes.map((n, i) => ({ time: n.time, measure: i % 3 === 0 }));

export const median = list => {
  const v = [...list].sort((a, b) => a - b), m = v.length >> 1;
  return v.length ? (v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : 0;
};
// Typical distance from the median: how steady the strumming was.
export const spread = list => { const m = median(list); return median(list.map(x => Math.abs(x - m))); };

// One loop of the song. Every note starts with a sharp click so its start is easy to hear.
export async function tuneLoop(rate) {
  const c = new OfflineAudioContext(1, Math.round(BEAT * 3 * rate), rate);
  [57, 60, 64].forEach((midi, i) => {
    const at = i * BEAT, f = 440 * 2 ** ((midi - 69) / 12);
    for (const [type, freq, vol, decay] of [['square', 1800, 0.25, 0.006], ['sawtooth', f, 0.22, 0.07], ['triangle', f * 2, 0.2, 0.07]]) {
      const o = new OscillatorNode(c, { type, frequency: freq }), g = new GainNode(c, { gain: 0 });
      g.gain.setValueAtTime(vol, at); g.gain.setTargetAtTime(0, at, decay);
      o.connect(g).connect(c.destination); o.start(at); o.stop(at + 0.5);
    }
  });
  return c.startRendering();
}

export class Tuner {
  // look: ms the picture is held back. offset: ms the strum timing is held back.
  constructor(look, offset) {
    this.look = look; this.offset = offset;
    this.view = 'both';                // both | sound | picture
    this.strums = [];                  // recent strums in the live view
    this.result = null;
  }

  measure() { this.view = 'sound'; this.taken = []; this.result = null; }
  get progress() { return Math.max(0, this.taken.length - SKIP) / NEED; }
  nudge(ms) { this.look = Math.max(-300, Math.min(300, this.look + ms)); }

  strum(audioTime) {
    const error = (audioTime - Math.max(0, Math.round(audioTime / BEAT)) * BEAT) * 1000;
    if (this.view === 'both') { this.strums = [...this.strums.slice(-15), error]; return error; }
    this.taken.push(error);
    if (this.taken.length < SKIP + NEED) return error;
    const used = this.taken.slice(SKIP), part = { ms: median(used), spread: spread(used) };
    this.taken = [];
    if (this.view === 'sound') { this.sound = part; this.view = 'picture'; return error; }
    // If strums to the picture come later than strums to the sound, the picture is late.
    const gap = part.ms - this.sound.ms;
    this.result = { sound: this.sound, picture: part, gap, before: { look: this.look, offset: this.offset },
                    steady: this.sound.spread <= 25 && part.spread <= 25 };
    if (this.result.steady) {
      this.look = 0; this.nudge(Math.round(this.result.before.look - gap));
      this.offset = Math.round(this.sound.ms);
    }
    this.strums = []; this.view = 'both';
    return error;
  }
}
