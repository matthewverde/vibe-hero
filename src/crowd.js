// The crowd of a Live Show. It judges how well the player has been doing lately, not single notes.
// No graphics, audio or browser code, so it can be tested alone.
const MEMORY = 25;                  // notes that count most
const FAIL = 0.4, ENOUGH = 0.8;     // share of recent notes at which they boo you off, or are just content
const FIRST = 0.25, WORSE = 0.2, WORST = 1.2;  // how much a lone miss counts, each further one on top, and the most one can
const FORGET = 0.75;                 // how much of the trouble so far is left after each note played well
const PATIENCE = 1, HURRY = 3;      // "You lead": seconds they wait quietly, then missed notes' worth of anger per second

export const MOODS = [              // up to this much energy
  { upTo: 0.12, id: 'furious', name: 'Furious' }, { upTo: 0.38, id: 'booing', name: 'Booing' }, { upTo: 0.65, id: 'restless', name: 'Restless' },
  { upTo: 0.87, id: 'listening', name: 'Listening' }, { upTo: Infinity, id: 'hooked', name: 'Hooked' },
];

export class Crowd {
  recent = ENOUGH;                  // how well it's going: 1 = every recent note was right
  trouble = 0;                      // recent misses that haven't been made up for
  peak = 0.5;

  // value: 0 for a miss to 1 for a well played note. weight: how many notes it counts for.
  // A lone miss hardly matters, but misses close together count more and more.
  // chain: only lost because of the miss before it, so it doesn't make the next ones worse.
  add(value, weight = 1, chain = false) {
    const bad = 1 - value, miss = chain ? FIRST : Math.min(WORST, FIRST + WORSE * this.trouble);
    this.#feel(value, weight * (value + bad * miss));
    if (!chain) this.trouble = (this.trouble + bad * weight) * FORGET ** value;
  }
  #feel(value, weight) {
    if (this.gone) return;
    this.recent += (value - this.recent) * (1 - (1 - 1 / MEMORY) ** weight);
    this.peak = Math.max(this.peak, this.energy);
    if (this.recent <= FAIL) this.gone = true;
  }

  // The song has been waiting for `late` seconds, dt of them since the last call.
  wait(late, dt) { if (late > PATIENCE) this.#feel(0, Math.min(dt, late - PATIENCE) * HURRY); }

  // 0 = booed off, 0.5 = just well enough, 1 = perfect.
  get energy() {
    const { recent: r } = this;
    return Math.max(0, Math.min(1, r < ENOUGH ? 0.5 * (r - FAIL) / (ENOUGH - FAIL) : 0.5 + 0.5 * (r - ENOUGH) / (1 - ENOUGH)));
  }
  get mood() { return MOODS.find(m => this.energy < m.upTo); }
}

// How loud each sound is during the music, 0 to 1. The better the playing, the quieter the crowd, because
// it's listening, with only a faint murmur left: silence felt empty. The worse, the more people talk to each other instead, and those still listening boo.
const rise = (x, from, to) => Math.max(0, Math.min(1, (x - from) / (to - from)));
export const loudness = energy => ({ talk: 0.15 + 0.85 * rise(energy, 0.75, 0.1) ** 1.5, boo: rise(energy, 0.4, 0.08) });

// They save their cheers for the end of each part of the song. How hard they cheer then, 0 to 1.
export const applause = energy => energy < 0.62 ? 0 : 0.6 + 0.4 * rise(energy, 0.62, 0.95);

// Cheering builds up and dies down like a bell curve, over 5 to 11 seconds. much: from applause.
// Returns its seconds and, evenly spread over them, how loud each sound is. The wildest join in last and stop first.
export const EARLY = 2;             // seconds before the end of a part that it starts to build up
export function swell(much, random = Math.random) {
  const bell = Array.from({ length: 65 }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / 64));
  return { seconds: 5 + 6 * random(), cheer: bell.map(x => x * much), nuts: bell.map(x => x ** 2 * Math.max(0, 2 * much - 1)) };
}

// When parts of the song end, in seconds. Songs without named parts get one every eight bars.
// Parts that are short or have few notes don't count, nor does the last, as the song's end has its own applause.
export function partEnds({ sections = [], beats }, notes) {
  const starts = sections.length > 1 ? sections.map(s => s.time) : beats.filter(b => b.measure).map(b => b.time).filter((_, i) => i % 8 === 0);
  const out = [], last = notes.at(-1)?.time ?? 0;
  let from = notes[0]?.time ?? 0;
  for (const t of starts) {
    if (t - from < 8 || last - t < 5 || notes.filter(n => n.time >= from && n.time < t).length < 6) continue;
    out.push(t); from = t;
  }
  return out;
}

// Who shouts what, and when. The numbers say how often each is picked.
const ANGRY = { boo: 5, suck: 3, out: 3 }, HAPPY = { hell: 3, rockon: 3, yourock: 3 };
export class Shouters {
  constructor(random = Math.random) { this.random = random; this.side = null; this.at = 0; this.last = null; }

  // During the music only angry people shout, more often the angrier they are. Returns what to shout now, or null.
  next(t, energy) {
    const side = energy < 0.38 ? ANGRY : null, much = rise(energy, 0.38, 0.05);
    const pause = () => (11.4 - 7.8 * much) * (0.5 + this.random());  // more often was distracting
    if (side !== this.side) { this.side = side; this.at = Math.max(this.at, t + 0.5 + this.random() * 2); }
    if (!side || t < this.at) return null;
    this.at = t + pause();
    return this.pick(energy);
  }

  // Only a boo may come twice in a row.
  pick(energy) {
    const from = energy < 0.38 ? ANGRY : energy >= 0.62 ? HAPPY : null;
    if (!from) return null;
    const list = Object.entries(from).filter(([what]) => what === 'boo' || what !== this.last);
    let x = this.random() * list.reduce((sum, [, n]) => sum + n, 0);
    return this.last = (list.find(([, n]) => (x -= n) < 0) ?? list[0])[0];
  }
}
