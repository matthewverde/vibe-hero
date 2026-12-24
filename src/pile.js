// The pile of missed notes in the falling blocks view. No drawing, so it can be tested alone.
export const ROWS = 5;
export const CLEARS = 10;                  // notes hit in a row that clear a line

export class Pile {
  constructor() { this.columns = [[], [], [], [], []]; this.seen = 0; this.run = 0; }

  get empty() { return this.columns.every(c => !c.length); }

  // Takes in the notes hit or missed since last time. Returns how many lines were cleared.
  update(engine) {
    let cleared = 0;
    for (; this.seen < engine.next; this.seen++) {
      const n = engine.notes[this.seen];
      if (n.state === 'missed') { this.run = 0; this.#drop(n); }
      else if (++this.run % CLEARS === 0 && !this.empty) { this.#clear(); cleared++; }
    }
    return cleared;
  }

  // An open note has no fret of its own, so it leaves nothing behind. When a column is
  // full, the bottom line is pushed out: the newest mistakes are the ones worth seeing.
  #drop(n) {
    const hit = this.columns.filter((_, i) => n.mask >> i & 1);
    if (hit.some(c => c.length >= ROWS)) this.#clear();
    for (const c of hit) c.push({ time: n.time });
  }

  #clear() { for (const c of this.columns) c.shift(); }
}
