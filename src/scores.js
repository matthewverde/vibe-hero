// The best scores for each song and difficulty, remembered in this browser only.
const KEEP = 5;
// The note count keeps different versions of the same song apart.
const key = (song, difficulty, notes) => [song, difficulty, notes].join('|');

export class Scores {
  constructor(storage) {
    this.storage = storage;
    let saved = null;
    try { saved = JSON.parse(storage.getItem('scores')); } catch { /* damaged or blocked: start again */ }
    this.empty = !saved;
    this.all = saved ?? {};
  }

  // Best first: [{ score, percent, streak, date }]
  list(song, difficulty, notes) { return this.all[key(song, difficulty, notes)] ?? []; }

  // The highest score for a song on any difficulty: { score, difficulty }, or null.
  // modifiers: their names, as they follow the difficulty after a plus. Others don't count.
  best(song, modifiers = '') {
    let top = null;
    for (const [k, [first]] of Object.entries(this.all)) {
      const [, name, difficulty] = k.match(/^(.*)\|(.*)\|\d+$/s) ?? [];
      if (name !== song || !first || top?.score >= first.score) continue;
      const [level, extra = ''] = difficulty.split(' + ');
      if (extra === modifiers) top = { score: first.score, difficulty: level, ...(first.stars !== undefined && { stars: first.stars }) };
    }
    return top;
  }

  // Gives stars to scores from before there were any. starsOf: from a score to its stars.
  grade(song, difficulty, notes, starsOf) {
    const old = this.list(song, difficulty, notes).filter(s => s.stars === undefined);
    for (const s of old) s.stars = starsOf(s.score);
    if (old.length) this.#save();
  }
  #save() { try { this.storage.setItem('scores', JSON.stringify(this.all)); } catch { /* still kept until the page closes */ } }

  // Returns the place it earned (1 = best), or 0 if it isn't in the top five.
  add(song, difficulty, notes, entry) {
    if (!(entry.score > 0)) return 0;
    const list = [...this.list(song, difficulty, notes)];
    let place = list.findIndex(s => entry.score > s.score);  // a tie goes below the older score
    if (place < 0) place = list.length;
    if (place >= KEEP) return 0;
    list.splice(place, 0, entry);
    this.all[key(song, difficulty, notes)] = list.slice(0, KEEP);
    this.#save();
    return place + 1;
  }
}
