// Plans the band's camera: which shot is on when, like a concert film. Cuts land on bars.
// No graphics code, so it can be tested alone.
export const MEMBERS = ['guitar', 'vocals', 'drums', 'bass'];
const SHORTEST = 3.5, LONGEST = 8;    // seconds a shot lasts

// Every kind of shot comes round before any is repeated. `who` is for shots of one musician.
const DECK = [
  { kind: 'wide' }, { kind: 'close', who: 'guitar' }, { kind: 'close', who: 'vocals' }, { kind: 'behind' }, { kind: 'close', who: 'drums' },
  { kind: 'low', who: 'bass' }, { kind: 'crane' }, { kind: 'hands', who: 'guitar' }, { kind: 'shoulder', who: 'vocals' }, { kind: 'close', who: 'bass' },
  { kind: 'side' }, { kind: 'hands', who: 'drums' }, { kind: 'low', who: 'guitar' }, { kind: 'shoulder', who: 'drums' }, { kind: 'low', who: 'vocals' }, { kind: 'hands', who: 'bass' },
];
export const EVERYONE = ['wide', 'crane', 'behind', 'side'];   // these show the whole band

const seeded = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

// Returns [{ from, to, kind, who, flip }]. flip: mirrored, so that a shot rarely looks the same twice.
export function planShots({ beats, sections = [] }, end) {
  const random = seeded(1 + Math.floor(end * 1000) % 2147483646), bars = beats.filter(b => b.measure).map(b => b.time);
  const starts = sections.map(s => s.time), out = [];
  let deck = [], from = -Infinity, first = true;
  const next = opening => {
    if (!deck.length) {
      deck = [...DECK];
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    }
    const last = out.at(-1), whole = s => EVERYONE.includes(s.kind);
    const fits = s => !last || (s.kind !== last.kind && (s.who ?? 0) !== (last.who ?? 1) && !(whole(s) && whole(last)));
    // A new part of the song opens with the whole band, if it isn't on already.
    let i = opening ? deck.findIndex(s => whole(s) && fits(s)) : -1;
    if (i < 0) i = deck.findIndex(fits);
    return deck.splice(Math.max(0, i), 1)[0];
  };
  const add = (to, opening) => { out.push({ from, to, who: null, ...next(opening), flip: random() < 0.5 }); from = to; };
  let opening = true;
  for (let i = 0; i < bars.length; i++) {
    const t = bars[i], since = first ? t - Math.min(0, bars[0]) + 3 : t - from;      // songs start with about 3 quiet seconds
    if (t >= end) break;
    const part = starts.some(s => Math.abs(s - t) < 0.1), after = (bars[i + 1] ?? end) - t;
    if (since < SHORTEST || !(part || since + after > LONGEST || random() < 0.35)) continue;
    add(t, opening); first = false; opening = part;
  }
  add(Infinity, opening);
  return out;
}

// Where in a beat and bar the music is at any time: { beat: beats since the start, n: which in its bar, bar, into: 0-1 }.
export class Clock {
  constructor(beats) {
    this.times = beats.map(b => b.time);
    let n = 0, bar = -1;
    this.places = beats.map((b, i) => { if (b.measure || !i) { n = 0; bar++; } else n++; return { n, bar }; });
    if (this.times.length < 2) { this.times = [0, 0.5]; this.places = [{ n: 0, bar: 0 }, { n: 1, bar: 0 }]; }
  }
  at(t) {
    const { times } = this, last = times.length - 1;
    let lo = 0, hi = last;
    while (lo < hi) { const m = lo + hi + 1 >> 1; if (times[m] <= t) lo = m; else hi = m - 1; }
    const i = Math.min(lo, last - 1), length = times[i + 1] - times[i], beat = i + (t - times[i]) / length;   // goes on evenly at both ends
    const whole = Math.floor(beat), inside = whole >= 0 && whole <= last;
    return { beat, into: beat - whole, length, ...(inside ? this.places[whole] : { n: (whole % 4 + 4) % 4, bar: Math.floor(whole / 4) }) };
  }
}
