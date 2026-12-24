// The game rules. No graphics, audio or browser code, so it can be tested alone.
export const WINDOW = 0.07;         // seconds either side of a note
export const RULES = {
  window: WINDOW,
  strumLeniency: 0.05,              // strum may come slightly before the frets
  hammerOnsNeedStreak: true,        // after a mistake, the next note must be strummed
  strums: true, frets: true,        // false: that part of the guitar does nothing (see modifiers.js)
  speed: 1,                         // below 1 the song is slowed down, and errors are measured in real time
  whammyBonus: 0.25,                // extra share of a held note's points while the whammy bar is moving
};
const SUSTAIN_POINTS = 50;          // per second
const WHAMMY_MOVE = 0.2;            // how far the bar must move (0-1) to count, so tiny trembles don't
const WHAMMY_LASTS = 0.3;           // seconds each movement keeps counting

export const TOGETHER = 0.08;       // seconds between fingers that tap a chord on a touchscreen

const count = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };

export function matches(held, mask) {
  if (count(mask) !== 1) return held === mask;         // chords and open notes: exact
  return (held & mask) !== 0 && held < mask * 2;       // singles: lower frets may be held
}

export const PERFECT = 0.02;        // seconds; strums this close count as perfect
const RECENT = 30;                  // strums that count as recent
const average = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
const NEAR = 0.15;                  // a strum this close to a missed note was probably meant for it

// Remembers the most telling thing the player tried on a note that ends up missed.
const TRIES = ['unstrummed', 'frets', 'early', 'late'];
const tried = (n, what) => { if (TRIES.indexOf(what) >= TRIES.indexOf(n.tried)) n.tried = what; };

export class Engine {
  constructor(notes, on = {}, rules = {}) {
    this.rules = { ...RULES, ...rules };
    this.notes = notes.map((n, index) => ({ ...n, index, state: 'waiting', held: 0 })); // waiting | hit | missed
    this.on = on;
    this.next = 0;                  // first note not yet hit or missed
    this.frets = 0;
    this.score = 0; this.streak = 0; this.best = 0; this.hits = 0; this.overstrums = 0;
    this.whammy = 0;                // bar position, 0 (resting) to 1
    this.whammyMark = 0; this.whammyUntil = -Infinity; this.whammyPoints = 0;
    this.errors = [];               // how far off each strum meant for a note was, in seconds
    this.sustains = [];
    this.strumAt = null;            // a strum still waiting for the right frets
    this.freshFrets = false;        // frets changed since the last hit
    this.freeStrumUntil = -1;       // strumming a note already hit as a hammer-on is fine
    this.tapAt = [];                // when each fret was last tapped on a touchscreen
    this.strumWait = 0;             // how long the waiting strum may wait
    this.time = -Infinity;
  }

  // Seconds, negative = early. Hammer-ons without a strum don't count: they may be fretted early on purpose.
  get averageError() { return average(this.errors); }
  get recentError() { return average(this.errors.slice(-RECENT)); }

  // Percentages of those strums, which add up to 100. Counted by note, not by time, so
  // quiet parts of a song don't weigh more than busy ones.
  get timingShares() {
    const share = test => Math.round(100 * this.errors.filter(test).length / (this.errors.length || 1));
    const early = share(e => e < -PERFECT), late = share(e => e > PERFECT);
    return { early, onTime: Math.max(0, 100 - early - late), late };
  }

  // Every note hit or missed so far, each counted once.
  get breakdown() {
    const out = { perfect: 0, slightlyEarly: 0, slightlyLate: 0, withoutStrum: 0,
                  missedEarly: 0, missedLate: 0, missedFrets: 0, missedUnstrummed: 0, missedSkipped: 0 };
    const missed = { early: 'missedEarly', late: 'missedLate', frets: 'missedFrets', unstrummed: 'missedUnstrummed' };
    for (const n of this.notes) {
      if (n.state === 'missed') out[missed[n.tried] ?? 'missedSkipped']++;
      if (n.state !== 'hit') continue;
      if (n.error === undefined) out.withoutStrum++;
      else out[Math.abs(n.error) <= PERFECT ? 'perfect' : n.error < 0 ? 'slightlyEarly' : 'slightlyLate']++;
    }
    return out;
  }

  get multiplier() { return Math.min(4, 1 + Math.floor(this.streak / 10)); }

  setFrets(mask, t) {
    this.update(t);
    if (!this.rules.frets) mask = 0;
    if (mask === this.frets) return;
    this.frets = mask;
    this.freshFrets = true;
    if (this.strumAt !== null && this.#tryHit(t)) { this.strumAt = null; return; }
    const n = this.notes[this.next];
    if (n && Math.abs(n.time - t) <= this.rules.window) this.#tryLegato(n, t, !this.rules.strums);
  }

  // Only moving the bar counts, not keeping it pressed.
  setWhammy(position, t) {
    this.update(t);
    this.whammy = position;
    if (Math.abs(position - this.whammyMark) < WHAMMY_MOVE) return;
    this.whammyMark = position;
    this.whammyUntil = t + WHAMMY_LASTS;
  }

  // Whether the bar is being used on a held note right now.
  get whammying() { return this.sustains.length > 0 && this.time <= this.whammyUntil; }

  strum(t) {
    this.update(t);
    if (!this.rules.strums) return;
    if (this.strumAt !== null) this.#overstrum(t);       // the previous strum never matched
    if (this.#tryHit(t)) return;
    if (t <= this.freeStrumUntil) { this.freeStrumUntil = -1; return; }
    this.strumAt = t; this.strumFrets = this.frets; this.strumWait = this.rules.strumLeniency;
  }

  // On a touchscreen one tap is a fret and a strum in one. held: all frets held now. pressed: the one just tapped.
  tap(held, pressed, t) {
    const fresh = this.freshTaps(held, pressed, t), hits = this.hits;
    this.setFrets(held, t);                              // completes a chord, or plays a hammer-on
    if (this.hits > hits) return;
    if (!this.rules.frets) return this.strum(t);
    // A finger still lifting from the last note doesn't count, and any fret plays an open note.
    for (const frets of [held, fresh, 0]) {
      this.frets = frets;
      const hit = this.#tryHit(t);
      this.frets = held;
      if (!hit) continue;
      this.strumAt = null;
      if (frets === 0) for (const s of this.sustains) if (!s.mask) s.tapped = pressed;
      return;
    }
    if (!this.rules.strums || this.strumAt !== null) return; // still waiting for the rest of a chord
    this.strumAt = t; this.strumFrets = fresh; this.strumWait = TOGETHER;
  }

  // Sliding a finger to another fret is a hammer-on or pull-off: it doesn't strum. reached: the fret it slid to.
  slide(held, reached, t) {
    const { hits } = this;
    this.setFrets(held, t);
    const n = this.notes[this.next];
    if (this.hits > hits || !this.rules.frets || !n || Math.abs(n.time - t) > this.rules.window) return;
    this.frets = reached;                                // another finger still lifting doesn't matter
    this.#tryLegato(n, t, !this.rules.strums);
    this.frets = held;
  }

  // Lifting a finger from a touchscreen never plays anything.
  lift(held, t) {
    this.update(t);
    this.frets = this.rules.frets ? held : 0;
    this.freshFrets = false;
  }

  // The frets tapped just now, as one chord.
  freshTaps(held, pressed, t) {
    let fresh = 0;
    for (let i = 0; i < 5; i++) {
      if (pressed >> i & 1) this.tapAt[i] = t;
      if (held >> i & 1 && t - (this.tapAt[i] ?? -Infinity) <= TOGETHER) fresh |= 1 << i;
    }
    return fresh;
  }

  update(t) {
    const dt = Math.max(0, Math.min(t - this.time, 1));
    if (this.strumAt !== null && t > this.strumAt + this.strumWait) this.#overstrum(t);
    let n;
    while ((n = this.notes[this.next]) && n.time < t - this.rules.window) this.#miss(n, t);
    // Frets already in place for a hammer-on: take it as the note arrives.
    if (n && this.freshFrets && n.time <= t) this.#tryLegato(n, t);
    this.sustain(t);
    if (dt || this.time === -Infinity) this.time = t;
  }

  // Follows held notes: whether they're still held, and their points.
  sustain(t) {
    this.sustains = this.sustains.filter(s => {
      const ok = s.mask ? (this.frets & s.mask) === s.mask : s.tapped ? (this.frets & s.tapped) !== 0 : this.frets === 0;
      if (!ok) { s.sustaining = false; return false; }
      const from = Math.max(s.held, 0), to = Math.min(s.len, Math.max(0, t - s.time));
      if (to > from) {
        const points = (to - from) * SUSTAIN_POINTS * this.multiplier;
        const extra = t <= this.whammyUntil ? points * this.rules.whammyBonus : 0;
        this.score += points + extra; this.whammyPoints += extra; s.held = to;
      }
      return s.sustaining = s.held < s.len;
    });
  }

  // Frets still holding an earlier long note don't count against a new note.
  fits(mask, frets = this.frets) {
    let holding = 0;
    for (const s of this.sustains) holding |= s.mask;
    return matches(frets, mask) || (holding !== 0 && matches(frets & ~(holding & ~mask), mask));
  }

  // Whether a note can be played without strumming. For notes further ahead, this
  // assumes the ones before them get hit.
  canSkipStrum(n) {
    return n.kind === 'tap' || (n.kind === 'hopo' && (!this.rules.hammerOnsNeedStreak || n.index > this.next || this.streak > 0));
  }

  // timed: without strums, moving the frets is what shows the player's timing.
  #tryLegato(n, t, timed = false) {
    if (!this.fits(n.mask)) return;
    if (!this.canSkipStrum(n)) { if (n.kind === 'hopo') tried(n, 'unstrummed'); return; }
    this.#hit(n, t, 'legato', timed);
    this.freeStrumUntil = Math.max(t, n.time) + this.rules.window; // the note's whole window, even if fretted early
  }

  #tryHit(t) {
    for (let i = this.next; i < this.notes.length && this.notes[i].time <= t + this.rules.window; i++) {
      if (!this.fits(this.notes[i].mask)) continue;
      while (this.next < i) this.#miss(this.notes[this.next], t);
      this.#hit(this.notes[i], t, 'strum');
      return true;
    }
    return false;
  }

  #hit(n, t, how, timed = how === 'strum') {
    this.next++;
    n.state = 'hit';
    this.hits++;
    this.best = Math.max(this.best, ++this.streak);
    this.score += 50 * Math.max(1, count(n.mask)) * this.multiplier;
    this.freshFrets = false;
    this.freeStrumUntil = -1;
    if (timed) { n.error = (t - n.time) / this.rules.speed; this.errors.push(n.error); }
    if (n.len) { n.sustaining = true; this.sustains.push(n); }
    this.on.hit?.(n, t, how);
  }

  #miss(n, t) {
    this.next++;
    n.state = 'missed';
    this.streak = 0;
    this.on.miss?.(n, t);
  }

  // Works out which note a failed strum was probably meant for, and what went wrong.
  // Returns how far off it was if the frets were right, otherwise null.
  #blame(at) {
    let right = null, wrong = null, i = this.next;
    while (i > 0 && this.notes[i - 1].time > at - NEAR) i--;
    for (; i < this.notes.length && this.notes[i].time < at + NEAR; i++) {
      const n = this.notes[i], closer = best => !best || Math.abs(at - n.time) < Math.abs(at - best.time);
      if (n.state === 'hit') continue;
      if (this.fits(n.mask, this.strumFrets)) { if (closer(right)) right = n; }
      else if (Math.abs(at - n.time) <= this.rules.window && closer(wrong)) wrong = n;
    }
    if (wrong) tried(wrong, 'frets');
    if (!right) return null;
    tried(right, at < right.time ? 'early' : 'late');
    return at - right.time;
  }

  #overstrum(t) {
    const error = this.#blame(this.strumAt);
    this.strumAt = null;
    this.streak = 0;
    this.overstrums++;
    if (error !== null) this.errors.push(error / this.rules.speed);
    for (const s of this.sustains) s.sustaining = false;
    this.sustains = [];
    this.on.overstrum?.(t);
  }
}
