// Makes the sound of a crowd from scratch: many voices, clapping and whistling. Calculated here
// rather than with the browser's audio nodes, which took many seconds for this many tiny sounds.
export const RATE = 24000, LOOP = 8;        // seconds
const LEVEL = { cheer: 0.05, nuts: 0.1, boo: 0.1 }; // average loudness; songs are around 0.15
const any = (a, b) => a + Math.random() * (b - a);

// Lets only sound near a frequency through. The higher q, the narrower.
function band(frequency, q) {
  const w = 2 * Math.PI * frequency / RATE, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha, b = alpha / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = b * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
// The value of evenly spaced points at x, from 0 to 1.
const along = (points, x) => { const at = Math.min(x, 0.9999) * (points.length - 1), i = at | 0; return points[i] + (points[i + 1] - points[i]) * (at - i); };
const swell = (x, rise) => Math.min(1, x / rise, (1 - x) / 0.4);

// Everything is added to `out`, which is a loop: what runs over the end continues at the start.
// One person: a buzz, shaped by the mouth into a vowel. curve: how the pitch moves.
function voice(out, length, pitch, curve, [a, b, c], loud) {
  const n = length * RATE | 0, from = any(0, out.length) | 0;
  const mouths = [a, b, c].map(([f, q]) => band(f * any(0.92, 1.1), q));
  let phase = Math.random();
  for (let i = 0; i < n; i++) {
    const x = i / n;
    phase += pitch * along(curve, x) / RATE; phase -= phase | 0;
    const buzz = 2 * phase - 1;
    out[(from + i) % out.length] += loud * swell(x, 0.15) * (mouths[0](buzz) * a[2] + mouths[1](buzz) * b[2] + mouths[2](buzz) * c[2]);
  }
}
function clap(out, loud) {
  const n = 0.05 * RATE | 0, from = any(0, out.length) | 0, f = band(any(900, 2400), 1.5);
  for (let i = 0; i < n; i++) out[(from + i) % out.length] += loud * f(any(-1, 1)) * Math.exp(-6 * i / n);
}
function whistle(out, loud) {
  const n = any(0.35, 0.8) * RATE | 0, from = any(0, out.length) | 0, high = any(2100, 3100);
  let phase = 0;
  for (let i = 0; i < n; i++) { phase += high * along([0.7, 1, 0.8], i / n) / RATE; out[(from + i) % out.length] += loud * swell(i / n, 0.1) * Math.sin(2 * Math.PI * phase); }
}
// The many people too far away to tell apart.
function murmur(out, frequency, q, loud) {
  const f = band(frequency, q), over = RATE / 2;       // the end fades into the start
  for (let i = 0; i < out.length + over; i++) {
    const x = loud * f(any(-1, 1)), fade = Math.PI / 2 * (i < over ? i / over : i >= out.length ? 1 - (i - out.length) / over : 1);
    out[i % out.length] += x * Math.sin(fade);
  }
}

const OO = [[320, 6, 1], [780, 8, 0.35], [2300, 8, 0.03]], AH = [[780, 5, 1], [1250, 7, 0.6], [2700, 8, 0.2]], OH = [[480, 5, 1], [900, 7, 0.6], [2500, 8, 0.1]];
const times = (n, f) => { for (let i = 0; i < n; i++) f(); };
const MAKE = {
  boo(out) {
    times(70, () => voice(out, any(1.2, 2.6), any(95, 210), [1.12, 1.05, 0.86], OO, any(0.4, 1)));
    murmur(out, 350, 0.7, 0.25);
  },
  cheer(out) {
    times(45, () => voice(out, any(0.7, 1.9), any(170, 420), [0.85, 1.15, 0.95], Math.random() < 0.6 ? AH : OH, any(0.3, 0.8)));
    times(420, () => clap(out, any(0.3, 1.3)));
    murmur(out, 1300, 0.5, 0.12);
  },
  nuts(out) {
    times(90, () => voice(out, any(0.6, 2.2), any(220, 640), [0.8, 1.25, 1.1], AH, any(0.4, 1)));
    times(700, () => clap(out, any(0.4, 1.4)));
    times(9, () => whistle(out, any(0.15, 0.35)));
    murmur(out, 1600, 0.5, 0.3);
  },
};
export const ROARS = Object.keys(MAKE);

export function roar(name) {
  const out = new Float32Array(RATE * LOOP);
  MAKE[name](out);
  let sum = 0;
  for (const x of out) sum += x * x;
  const by = LEVEL[name] / Math.sqrt(sum / out.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * by * 1.5) / 1.5;
  return out;
}
