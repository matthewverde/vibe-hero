// Slows music down without lowering its pitch. It copies short overlapping slices further apart, and shifts each one
// slightly so that its waves line up with the slice before (known as WSOLA). No browser code, so it can be tested alone.
const SLICE = 0.045, SHIFT = 0.008, COARSE = 4;      // seconds, seconds, and how many samples are compared as one

// tracks: arrays of samples that belong together. They're all cut in the same places, so they stay in step.
// speed: 0.5 is half as fast. pause: called now and then, to let the browser do other things.
export async function stretch(tracks, rate, speed, pause = async () => {}) {
  const half = Math.round(SLICE * rate / 2 / COARSE) * COARSE, reach = Math.round(SHIFT * rate / COARSE), length = Math.max(0, ...tracks.map(t => t.length));
  const total = Math.ceil(length / speed), out = tracks.map(() => new Float32Array(total)), steps = Math.ceil(total / half) + 1;
  const mix = new Float32Array(Math.ceil(length / COARSE)), span = half / COARSE;
  for (const t of tracks) for (let i = 0; i < t.length; i++) mix[i / COARSE | 0] += t[i];
  const fade = Float32Array.from({ length: half }, (_, i) => 0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / half));

  let was = 0;                                      // where the last slice began, in coarse samples
  for (let k = 0; k < steps; k++) {
    const goal = Math.round(((k + 1) * half * speed - half) / COARSE);   // the middle of the slice stays on the beat
    let from = goal;
    if (k) {
      const follow = was + span;                     // what would have come next
      let best = -Infinity;
      for (let d = -reach; d <= reach; d++) {
        const at = goal + d;
        let same = 0, power = 1e-9;
        for (let i = 0; i < span; i++) { const y = mix[at + i] || 0; same += y * (mix[follow + i] || 0); power += y * y; }
        const score = same / Math.sqrt(power);
        if (score > best) { best = score; from = at; }
      }
    }
    was = from;
    const read = from * COARSE, write = k * half;         // it fades in over the first half and out over the second
    tracks.forEach((t, n) => {
      const o = out[n];
      for (let i = 0; i < half; i++) {
        if (write + i < total) o[write + i] += (t[read + i] || 0) * (k ? fade[i] : 1);
        if (write + half + i < total) o[write + half + i] += (t[read + half + i] || 0) * (1 - fade[i]);
      }
    });
    if (k % 150 === 149) await pause();
  }
  return out;
}
