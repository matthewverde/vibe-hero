// Decides how often to draw. It starts at up to 120 frames a second and steps down if the device can't keep up.
// The band behind the notes is the heaviest part, so it's slowed down before the notes are.
// No browser code, so it can be tested alone. Times are in milliseconds.
//   fps: the most frames a second.   band: the same for the band.   sharp: use all the pixels of dense screens.
export const LEVELS = [
  { fps: 120, band: 60, sharp: true }, { fps: 60, band: 60, sharp: true }, { fps: 60, band: 30, sharp: true },
  { fps: 60, band: 30, sharp: false }, { fps: 30, band: 30, sharp: false },
];
const WINDOW = 1000, KEEPS_UP = 0.9, FAR_OFF = 0.6;    // the share of the wanted frames that were drawn
const WORTH_HALF = 0.7;                                // 50 uneven frames a second still look better than 30 even ones
const LONGEST_WAIT = 8;                                // finished songs before trying a higher level again

export class Pace {
  refresh = 1000 / 60;                                 // time between the screen's refreshes; only gets shorter, as being busy looks like a slow screen
  #gaps = []; #last = null; #from = null; #frames = 0; #bad = 0; #trying = false; #fell = false;

  constructor(storage) {
    this.storage = storage;
    let saved = null;
    try { saved = JSON.parse(storage.getItem('pace')); } catch { /* damaged or blocked: start at the top */ }
    this.level = LEVELS[saved?.level] ? saved.level : 0;
    this.wait = saved?.wait >= 1 ? saved.wait : 1;
    this.good = saved?.good >= 0 ? saved.good : 0;
  }
  #save() { try { this.storage.setItem('pace', JSON.stringify({ level: this.level, wait: this.wait, good: this.good })); } catch { /* until the page closes */ } }

  // Whole refreshes, or the movement would be uneven: 72 a second on a 144 Hz screen.
  every(fps) { return Math.max(1, Math.ceil(1000 / fps / this.refresh - 0.1)) * this.refresh; }
  get interval() { return this.every(LEVELS[this.level].fps); }
  get bandInterval() { return Math.max(this.interval, this.every(LEVELS[this.level].band)); }
  get sharp() { return LEVELS[this.level].sharp; }

  // At every refresh of the screen, drawn or not.
  refreshed(ms) {
    if (this.#last !== null) this.#gaps.push(ms - this.#last);
    this.#last = ms;
    if (this.#gaps.length < 40) return;
    const middle = this.#gaps.sort((a, b) => a - b)[20];
    this.refresh = Math.min(this.refresh, Math.max(1000 / 360, middle));
    this.#gaps = [];
  }

  // A song starts. Loading makes the first moments slow, so they don't count.
  start(ms, has) {
    this.#trying = this.#fell = false;
    if (this.level && this.good >= this.wait) { this.#move(-1, has); this.good = 0; this.#trying = true; this.#save(); }
    this.pause(ms + 1500);
  }
  // After a break, measuring starts again at this time.
  pause(ms) { this.#from = ms; this.#frames = 0; this.#bad = 0; }
  finish() { if (this.level && !this.#fell) { this.good++; this.#save(); } }
  // The player changed what's drawn.
  reset() { this.level = 0; this.wait = 1; this.good = 0; this.#save(); }

  // After each frame drawn during a song. has: { band, dense }, whether there's a band and a dense screen.
  // Returns 'changed', or 'poor' if even the lowest level is too much.
  drew(ms, has) {
    if (this.#from === null) this.pause(ms);
    if (ms < this.#from) return null;
    const took = ms - this.#from;
    if (took > WINDOW * 3) { this.pause(ms); return null; }   // the computer slept or the page was hidden
    this.#frames++;
    if (took < WINDOW) return null;
    const share = (this.#frames - 1) * this.interval / took;
    this.#from = ms; this.#frames = 1;
    const next = LEVELS[this.#next(1, has)];
    this.#bad = share >= (next && this.every(next.fps) > this.interval ? WORTH_HALF : KEEPS_UP) ? 0 : this.#bad + (share < FAR_OFF ? 2 : 1);
    if (this.#bad < 2) return null;
    if (!this.#move(1, has)) { if (this.#bad < 3) return null; this.pause(ms); return 'poor'; }
    this.wait = this.#trying ? Math.min(LONGEST_WAIT, this.wait * 2) : 1;
    this.#trying = false; this.#fell = true; this.good = 0; this.#save();
    this.pause(ms + 300);
    return 'changed';
  }

  #move(by, has) { const to = this.#next(by, has); if (to === null) return false; this.level = to; return true; }
  // The next level that makes a difference here, or null.
  #next(by, { band, dense }) {
    const look = level => { const l = LEVELS[level]; return [this.every(l.fps), band && Math.max(this.every(l.fps), this.every(l.band)), dense && l.sharp].join(); }, now = look(this.level);
    for (let level = this.level + by; LEVELS[level]; level += by) if (look(level) !== now) return level;
    return null;
  }
}
