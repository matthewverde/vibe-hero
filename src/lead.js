// The rules of "You lead": the song waits at each note until something is strummed, and jumps
// ahead when that happens early. A wrong note moves the song on too, but earns less: playing
// something matters more than playing nothing. What counts most is how close the player's sense of
// time is to the song's. No graphics, audio or browser code, so it can be tested alone.
//
// Times given to this engine keep running while the music waits, so a late note's time minus
// its place in the song is exactly how long the player took too long. After a note that was
// far off, on.hit tells the game to move the song to that note, and time continues from there.
import { Engine, WINDOW, PERFECT, TOGETHER } from './engine.js';

export const FLOW = WINDOW;                // seconds a note can be off without interrupting the music
export const FAR = 0.25;                   // seconds; further off than this is a clear mistake
export const EARLIEST = 0.75;              // seconds; strums further ahead of a note than this do nothing
const SETTLE = 0.08, SETTLE_EMPTY = 0.12;  // seconds before wrong frets, or none, count as a failed hammer-on or pull-off
const HALVES = 0.1;                        // seconds; each further one halves a note's timing points

const PASSING = 0.15;                       // the same for a finger sliding over a touchscreen

export const WRONG_SHARE = 0.5;            // of a note's points, when other frets were played

// From 1 for a note that's right on time towards 0 for one that's far off.
export const closeness = error => 0.5 ** (Math.max(0, Math.abs(error) - PERFECT) / HALVES);

const middle = list => {
  const v = [...list].sort((a, b) => a - b);
  return v.length ? (v[v.length - 1 >> 1] + v[v.length >> 1]) / 2 : null;
};

// The times of the ticks that count the player in: one bar of beats, or two if a bar has only one
// or two, ending just before the first note. They can be before the song's start (below 0).
export function countIn({ signatures, tempos }, first) {
  const latest = (list, pos) => list.findLast(x => x.pos <= pos + 1e-6) ?? list[0];
  const { pos: from, num, den } = latest(signatures, first.pos), grouped = den >= 8 && num > 3 && num % 3 === 0; // 6/8 has two beats
  const beat = (grouped ? 12 : 4) / den, inBar = grouped ? num / 3 : num, count = inBar < 3 ? inBar * 2 : inBar;
  // Goes back from the first note, one speed at a time.
  const timeAt = pos => {
    let time = first.time, at = first.pos;
    while (at > pos + 1e-9) {
      const speed = tempos.findLast(x => x.pos < at - 1e-9) ?? tempos[0], to = speed.pos < at - 1e-9 ? Math.max(pos, speed.pos) : pos;
      time -= (at - to) * 60 / speed.bpm; at = to;
    }
    return time;
  };
  const last = Math.ceil((first.pos - from) / beat - 1e-6) - 1;    // the last beat before the note
  return Array.from({ length: count }, (_, i) => timeAt(from + (last - count + 1 + i) * beat));
}

// Which note of the song sounds like these frets: the last time they came up before note
// `index`, otherwise the first time after it, otherwise the most similar frets.
export function soundOf(notes, index, frets) {
  for (let i = index - 1; i >= 0; i--) if (notes[i].mask === frets) return notes[i];
  for (let i = index + 1; i < notes.length; i++) if (notes[i].mask === frets) return notes[i];
  const lanes = mask => [0, 1, 2, 3, 4].filter(i => mask >> i & 1), mine = lanes(frets);
  const middleOf = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : -1;    // open is lower than green
  let best = null, least = Infinity;
  notes.forEach((n, i) => {
    if (i === index) return;
    const theirs = lanes(n.mask);
    const apart = Math.abs(middleOf(mine) - middleOf(theirs)) + 0.6 * Math.abs(mine.length - theirs.length) + Math.abs(i - index) / notes.length / 10;
    if (apart < least) { least = apart; best = n; }
  });
  return best;
}

export class LeadEngine extends Engine {
  // from: strums before this time don't count, so that nobody skips the count-in by accident.
  constructor(notes, on = {}, from = -Infinity, rules = {}) {
    super(notes, on, rules);
    this.from = from;
    this.points = 0;                       // up to 1 for every scored note
    this.waited = 0; this.skipped = 0;     // seconds the music stood still, and was jumped over
    this.wrong = 0;                        // notes played with other frets
    this.slip = null;                      // a hammer-on or pull-off that may have failed: { at, sure }
    this.fixable = null;                   // a wrong note that the right frets can still correct: { n, until, points }
    this.last = null;                      // how far off the latest scored note was
  }

  get accuracy() { return this.errors.length ? this.points / this.errors.length : null; }
  get typicalError() { return middle(this.errors.map(Math.abs)); }
  // One long pause shouldn't hold the meter at one end for the next 30 notes.
  get recentError() { return middle(this.errors.slice(-30)); }
  get done() { return this.next >= this.notes.length; }

  // Whether the song has stopped to wait for the next note.
  waiting(t) { return !this.done && t > this.notes[this.next].time + FLOW; }

  get breakdown() {
    const out = { perfect: 0, slightlyEarly: 0, slightlyLate: 0, withoutStrum: 0, tooEarly: 0, farEarly: 0, tooLate: 0, farLate: 0 };
    for (const { state, error } of this.notes) {
      if (state !== 'hit') continue;
      const off = Math.abs(error), side = error < 0 ? 'Early' : 'Late';
      if (error === undefined) out.withoutStrum++;
      else out[off <= PERFECT ? 'perfect' : (off <= FLOW ? 'slightly' : off <= FAR ? 'too' : 'far') + side]++;
    }
    return out;
  }

  canSkipStrum(n) { return n.kind !== 'strum'; }

  setFrets(mask, t) {
    this.update(t);
    if (!this.rules.frets) mask = 0;
    if (mask === this.frets) return;
    const pressed = mask & ~this.frets;
    this.frets = mask;
    this.freshFrets = true;
    if (this.fixable && this.fits(this.fixable.n.mask)) return this.#fix();
    const n = this.notes[this.next];
    // Preparing the frets for a hammer-on well ahead of time shouldn't play it. But without strums,
    // pressing a fret is the only way to play, so then it may lead the song just like a strum.
    const leads = n && !this.rules.strums && pressed && t >= this.from && n.time - t <= EARLIEST;
    if (n && this.fits(n.mask) && this.canSkipStrum(n) && (leads || t >= n.time - FLOW)) return this.#play(n, t, 'legato');
    // Only lifting fingers is a failed pull-off, but before a hammer-on they're just on their way.
    const tried = n && this.canSkipStrum(n) && !this.fits(n.mask) && (pressed || this.#isPullOff(n));
    this.slip = tried ? { at: t, sure: t + (mask ? SETTLE : SETTLE_EMPTY) } : null;
  }

  // Tap notes may be pressed anew, so lifting off before one is fine.
  #isPullOff(n) { return n.kind !== 'tap' && n.index > 0 && n.mask < this.notes[n.index - 1].mask; }

  strum(t) {
    this.update(t);
    if (!this.rules.strums) return;
    const n = this.notes[this.next];
    if (!n || t < this.from || n.time - t > EARLIEST) return;
    const extra = t <= this.freeStrumUntil; // probably meant for the hammer-on that was just played
    if (this.fits(n.mask) && (!extra || n.time - t <= FLOW)) return this.#play(n, t, 'strum');
    if (extra) { this.freeStrumUntil = -1; return; }
    this.#play(n, t, 'wrong');
  }

  // A tap on a touchscreen: see engine.js.
  tap(held, pressed, t) {
    const fresh = this.freshTaps(held, pressed, t), { next, fixable } = this;
    this.setFrets(held, t);
    if (this.next > next || (fixable && !this.fixable)) return;
    if (!this.rules.frets) return this.strum(t);
    this.slip = null;                                    // this tap is judged here instead
    const n = this.notes[this.next];
    if (!n || t < this.from || n.time - t > EARLIEST) return;
    if (!n.mask) n.tapped = pressed;
    if (!n.mask || this.fits(n.mask) || this.fits(n.mask, fresh)) return this.#play(n, t, 'strum');
    // Part of a chord: the other fingers may be about to land.
    if ((fresh & ~n.mask) === 0) { this.slip = { at: t, sure: t + TOGETHER }; return; }
    this.frets = fresh;                                  // sounds like what was tapped, not what was still held
    this.#play(n, t, 'wrong');
    this.frets = held;
  }

  slide(held, reached, t) {
    const { next } = this;
    this.setFrets(held, t);
    const n = this.notes[this.next];
    if (this.next > next || !n || !this.rules.frets) return;
    if (held !== reached && this.canSkipStrum(n) && this.fits(n.mask, reached) && t >= n.time - FLOW) {
      this.#play(n, t, 'legato');
    } else if (this.slip) this.slip.sure = t + PASSING;  // it may only be crossing this fret
  }

  update(t) {
    if (this.fixable && t > this.fixable.until) this.fixable = null;
    const n = this.notes[this.next];
    // Frets already in place for a hammer-on: play it as it arrives. That says nothing about timing.
    if (n && this.freshFrets && n.time <= t && this.canSkipStrum(n) && this.fits(n.mask)) this.#play(n, t, 'ready');
    // Wrong frets that stay: the hammer-on or pull-off failed, but a bad note still moves the song on.
    // Frets that were wrong well ahead of time get until the note, and a moment more, to change.
    else if (n && this.slip) {
      const at = this.slip.at < n.time - FLOW ? n.time : this.slip.at;
      if (t >= this.slip.sure && t >= at + SETTLE) this.#play(n, at, 'slip', t);
    }
    const next = this.notes[this.next];
    this.sustain(next ? Math.min(t, next.time + FLOW) : t);
    this.time = t;
  }

  // t: when it was played. now: when that became clear, for a failed hammer-on.
  #play(n, t, how, now = t) {
    const error = t - n.time, wrong = how === 'wrong' || how === 'slip', moved = Math.abs(error) > FLOW;
    this.next++; this.hits++;
    n.state = 'hit';
    this.freshFrets = false; this.freeStrumUntil = -1; this.fixable = null; this.slip = null;
    let points = 0;
    if (how !== 'ready' && n.index > 0) {  // the first note has nothing before it to be timed from
      n.error = this.last = error;
      this.errors.push(error);
      points = closeness(error);
      this.points += wrong ? points * WRONG_SHARE : points;
      this.streak = Math.abs(error) <= FLOW ? this.streak + 1 : 0;
      this.best = Math.max(this.best, this.streak);
    }
    if (moved) { if (error > 0) this.waited += error; else this.skipped -= error; }
    if (how !== 'strum' && how !== 'wrong') this.freeStrumUntil = (moved ? n.time : Math.max(now, n.time)) + FLOW;
    if (wrong) {
      this.wrong++;
      n.played = this.frets;
      // A failed hammer-on has had its time to settle, and the next frets may be meant for the next note.
      if (how === 'wrong') this.fixable = { n, until: (moved ? n.time : t) + this.rules.strumLeniency, points };
    } else if (n.len) { n.sustaining = true; this.sustains.push(n); }
    this.on.hit?.(n, t, wrong ? 'wrong' : how, moved);
  }

  // The strum came slightly before the frets: it was the right note after all.
  #fix() {
    const { n, points } = this.fixable;
    this.fixable = null; this.freshFrets = false; this.slip = null;
    this.wrong--; delete n.played;
    this.points += points * (1 - WRONG_SHARE);
    if (n.len) { n.sustaining = true; this.sustains.push(n); }
    this.on.fix?.(n);
  }
}
