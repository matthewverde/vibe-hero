// Optional twists on how songs are played, picked before a song starts. They stay on until they're
// turned off or the game is closed. No graphics, audio or browser code, so it can be tested alone.
//   change: what happens to each note.   rules: extra rules for the engine.   not: can't be on together.
export const MODIFIERS = [
  { id: 'nostrum', name: 'No strumming', about: 'Play every note on the frets alone. To repeat a note, lift and press again.', not: ['onlystrum'],
    // plain: views draw no hammer-on line, as every note would have one. Open notes can't be tapped twice, so they turn green.
    change: n => ({ ...n, mask: n.mask || 1, kind: 'tap', plain: true }), rules: { strums: false } },
  { id: 'onlystrum', name: 'Only strumming', about: 'Every note is an open strum. The frets do nothing.', not: ['nostrum'],
    change: n => ({ ...n, mask: 0, kind: 'strum' }), rules: { frets: false } },
];

export class Modifiers {
  constructor(storage) {
    this.storage = storage;
    let saved = null;
    try { saved = JSON.parse(storage.getItem('modifiers')); } catch { /* damaged or blocked: start with none */ }
    this.casual = Array.isArray(saved) && saved.includes('casual');   // no crowd, which otherwise reacts and may boo the player off
    this.on = new Set(MODIFIERS.map(m => m.id).filter(id => Array.isArray(saved) && saved.includes(id)));
  }

  get active() { return MODIFIERS.filter(m => this.on.has(m.id)); }
  get names() { return this.active.map(m => m.name).join(', '); }
  // Everything that's on. Scores don't mention casual play, because notes count the same there.
  get summary() { return [this.casual && 'Casual', this.names].filter(Boolean).join(', '); }
  get rules() { return Object.assign({}, ...this.active.map(m => m.rules)); }

  setCasual(on) { this.casual = on; this.#save(); }

  toggle(id) {
    if (!this.on.delete(id)) {
      for (const other of MODIFIERS.find(m => m.id === id).not) this.on.delete(other);
      this.on.add(id);
    }
    this.#save();
  }
  #save() {
    try { this.storage.setItem('modifiers', JSON.stringify([...this.casual ? ['casual'] : [], ...this.on])); } catch { /* still on until the page closes */ }
  }

  apply(notes) { return this.active.reduce((list, m) => list.map(m.change), notes); }
  // The difficulty as named in scores and recorded runs, so that these stay apart from normal ones.
  label(difficulty) { return this.names ? `${difficulty} + ${this.names}` : difficulty; }
}
