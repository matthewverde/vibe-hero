// Timing test: a looping green, red, yellow song, and the maths for measuring delays.
// Times of strums are given in ms relative to the nearest note on the audio clock.
export const BEAT = 0.6;               // seconds; three beats per loop
const SKIP = 4;                        // strums ignored while settling in
const LEAST = 10, MOST = 32;           // strums measured per step
const SURE = 4, USABLE = 8;            // ms: stop early when this certain; give up if worse than this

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

// Roughly how far the median could be from the true value, in ms (standard error).
export const uncertainty = list => 1.25 * 1.48 * spread(list) / Math.sqrt(list.length);

export class Tuner {
  // look: ms the picture is held back. offset: ms the strum timing is held back.
  constructor(look, offset, view = 'sound') {
    this.look = look; this.offset = offset;
    this.view = view;                  // sound, then picture, then done; or live
    this.strums = []; this.progress = 0;
    this.result = null;
  }

  nudge(ms) { this.look = Math.max(-300, Math.min(300, this.look + ms)); }

  // Returns the strum's error in ms, or null once measuring is finished.
  strum(audioTime) {
    if (this.view === 'done') return null;
    const error = (audioTime - Math.max(0, Math.round(audioTime / BEAT)) * BEAT) * 1000;
    this.strums.push(error);
    if (this.view === 'live') { this.strums = this.strums.slice(-16); return error; }

    const used = this.strums.slice(SKIP), n = used.length;
    if (!n) return error;
    const unsure = uncertainty(used);
    this.progress = Math.max(this.progress, Math.min(n / LEAST, Math.max((SURE / unsure) ** 2, n / MOST)));
    if (n < MOST && (n < LEAST || unsure > SURE)) return error;

    const part = { ms: median(used), spread: spread(used), unsure, strums: n };
    this.strums = []; this.progress = 0;
    if (this.view === 'sound' && unsure <= USABLE) { this.sound = part; this.view = 'picture'; return error; }
    this.view = 'done';
    this.result = { steady: unsure <= USABLE, sound: this.sound ?? part, picture: this.sound ? part : null };
    if (this.result.steady) {
      // If strums to the picture come later than strums to the sound, the picture is late.
      this.result.gap = part.ms - this.sound.ms;
      const before = this.look;
      this.look = 0; this.nudge(Math.round(before - this.result.gap));
      this.offset = Math.round(this.sound.ms);
    }
    return error;
  }
}
