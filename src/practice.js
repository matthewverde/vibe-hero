// Practice: splits a song into parts to play over and over, and finds the one the player struggled with most.
// No graphics, audio or browser code, so it can be tested alone.
const LONGEST = 24, PIECE = 20, SHORTEST = 5, FEWEST = 4;   // seconds, and notes
const EARLY = 0.05;                    // a note slightly before the bar line belongs to that bar

export const within = (notes, { from, to }) => notes.filter(n => n.time >= from - EARLY && n.time < to - EARLY);
export const barsOf = ({ beats }) => beats.filter(b => b.measure).map(b => b.time);
export const clockTime = t => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`;

// Returns [{ name, from, to, notes: how many }]. Long parts are cut into pieces, very short ones join their neighbor.
export function partsOf(song, notes) {
  if (!notes.length) return [];
  const bars = barsOf(song), named = (song.sections ?? []).length > 1, end = Math.max(song.end ?? 0, notes.at(-1).time + 1);
  let starts = named ? song.sections.map(({ name, time }) => ({ name, from: time })) : bars.filter((_, i) => i % 8 === 0).map((from, i) => ({ name: `Part ${i + 1}`, from }));
  if (!starts.length) starts = [{ name: 'Part 1', from: 0 }];
  starts[0].from = Math.min(starts[0].from, notes[0].time);
  const parts = [];
  starts.forEach((s, i) => {
    const part = { ...s, to: starts[i + 1]?.from ?? end }, few = within(notes, part).length;
    if (!few || part.to <= part.from) return;
    const last = parts.at(-1);
    if (last && last.to === part.from && (part.to - part.from < SHORTEST || few < FEWEST)) last.to = part.to;
    else parts.push(part);
  });
  return parts.flatMap(p => {
    const length = p.to - p.from, count = length > LONGEST ? Math.ceil(length / PIECE) : 1, cuts = [p.from];
    for (let i = 1; i < count; i++) {
      const goal = p.from + length * i / count, bar = bars.reduce((a, b) => Math.abs(b - goal) < Math.abs(a - goal) ? b : a, Infinity);
      if (bar > cuts.at(-1) + SHORTEST && bar < p.to - SHORTEST) cuts.push(bar);
    }
    return cuts.map((from, i) => ({ name: cuts.length > 1 ? `${p.name} (${i + 1} of ${cuts.length})` : p.name, from, to: cuts[i + 1] ?? p.to }));
  }).map(p => ({ ...p, notes: within(notes, p).length })).filter(p => p.notes);
}

// The part with the largest share of missed notes, or null if hardly anything was missed.
// played: the engine's notes. Those not reached yet don't count. A few extra notes keep tiny parts from winning by one miss.
export function hardestPart(parts, played) {
  let worst = null;
  for (const p of parts) {
    const reached = within(played, p).filter(n => n.state !== 'waiting'), missed = reached.filter(n => n.state === 'missed').length;
    const share = missed / (reached.length + 6);
    if (missed >= 2 && share > (worst?.share ?? 0)) worst = { ...p, missed, reached: reached.length, share };
  }
  return worst;
}

// The few bars inside a part where most of it went wrong, or null if the misses are spread out or few.
export function trickyBars(song, part, played, size = 3) {
  const bars = barsOf(song).filter(t => t >= part.from - EARLY && t < part.to - EARLY), notes = within(played, part), all = notes.filter(n => n.state === 'missed').length;
  if (bars.length < size * 2 || all < 3) return null;
  let best = null;
  for (let i = 0; i + size <= bars.length; i++) {
    const bit = { from: bars[i], to: bars[i + size] ?? part.to }, inside = within(notes, bit), missed = inside.filter(n => n.state === 'missed').length;
    if (missed > (best?.missed ?? 0)) best = { ...bit, missed, notes: inside.length };
  }
  if (!best || best.missed < all / 2) return null;
  const first = barsOf(song).indexOf(best.from) + 1;
  return { ...best, name: `Bars ${first} to ${first + size - 1}` };
}

// How a player practices. Speeds are in percent.
export const SPEEDS = { least: 50, step: 10, full: 100 }, GOOD = 90;
export const faster = (speed, percent) => percent >= GOOD ? Math.min(SPEEDS.full, speed + SPEEDS.step) : speed;

// Remembers the hardest part of each song and difficulty in the browser.
const KEY = 'hardest', MOST = 300;
export class Hardest {
  constructor(storage) {
    this.storage = storage;
    try { this.all = Object.entries(JSON.parse(storage.getItem(KEY)) ?? {}); } catch { this.all = []; }
  }
  #key = (song, difficulty, count) => JSON.stringify([song, difficulty, count]);
  get(...song) { return this.all.find(([k]) => k === this.#key(...song))?.[1] ?? null; }
  // part: from hardestPart, or null to forget it.
  set(part, ...song) {
    const key = this.#key(...song);
    this.all = this.all.filter(([k]) => k !== key);
    if (part) this.all.push([key, { from: part.from, missed: part.missed, reached: part.reached }]);
    this.all = this.all.slice(-MOST);
    try { this.storage.setItem(KEY, JSON.stringify(Object.fromEntries(this.all))); } catch { /* storage is full or blocked */ }
  }
}

// Remembers the best result of each practiced part, at the fastest speed it was played.
const DONE = 'practiced', MOST_DONE = 500;
export class Progress {
  constructor(storage) {
    this.storage = storage;
    try { this.all = new Map(Object.entries(JSON.parse(storage.getItem(DONE)) ?? {})); } catch { this.all = new Map(); }
  }
  #key = (song, difficulty, part) => JSON.stringify([song, difficulty, +part.from.toFixed(2), +part.to.toFixed(2)]);
  get(...which) { return this.all.get(this.#key(...which)) ?? null; }   // { speed, percent }
  add({ speed, percent }, ...which) {
    const key = this.#key(...which), was = this.all.get(key);
    if (was && (was.speed > speed || (was.speed === speed && was.percent >= percent))) return;
    this.all.delete(key); this.all.set(key, { speed, percent });
    while (this.all.size > MOST_DONE) this.all.delete(this.all.keys().next().value);
    try { this.storage.setItem(DONE, JSON.stringify(Object.fromEntries(this.all))); } catch { /* storage is full or blocked */ }
  }
}
