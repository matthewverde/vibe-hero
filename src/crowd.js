// The crowd of a Live Show. It judges how well the player has been doing lately, not single notes.
// No graphics, audio or browser code, so it can be tested alone.
const MEMORY = 25;                  // notes that count most
const FAIL = 0.45, ENOUGH = 0.8;    // share of recent notes at which they boo you off, or are just content
const PATIENCE = 1, HURRY = 3;      // "You lead": seconds they wait quietly, then missed notes' worth of anger per second

export const MOODS = [              // up to this much energy
  { upTo: 0.12, id: 'furious', name: 'Furious' }, { upTo: 0.38, id: 'booing', name: 'Booing' }, { upTo: 0.65, id: 'quiet', name: 'Quiet' },
  { upTo: 0.87, id: 'cheering', name: 'Cheering' }, { upTo: Infinity, id: 'nuts', name: 'Going nuts' },
];

export class Crowd {
  recent = ENOUGH;                  // how well it's going: 1 = every recent note was right
  peak = 0.5;

  // value: 0 for a miss to 1 for a well played note. weight: how many notes it counts for.
  add(value, weight = 1) {
    if (this.gone) return;
    this.recent += (value - this.recent) * (1 - (1 - 1 / MEMORY) ** weight);
    this.peak = Math.max(this.peak, this.energy);
    if (this.recent <= FAIL) this.gone = true;
  }

  // The song has been waiting for `late` seconds, dt of them since the last call.
  wait(late, dt) { if (late > PATIENCE) this.add(0, Math.min(dt, late - PATIENCE) * HURRY); }

  // 0 = booed off, 0.5 = just well enough, 1 = perfect.
  get energy() {
    const { recent: r } = this;
    return Math.max(0, Math.min(1, r < ENOUGH ? 0.5 * (r - FAIL) / (ENOUGH - FAIL) : 0.5 + 0.5 * (r - ENOUGH) / (1 - ENOUGH)));
  }
  get mood() { return MOODS.find(m => this.energy < m.upTo); }
}

// How loud each sound is, 0 to 1. A crowd that's just content makes none.
const rise = (x, from, to) => Math.max(0, Math.min(1, (x - from) / (to - from)));
export const loudness = energy => ({ cheer: rise(energy, 0.62, 0.86), nuts: rise(energy, 0.84, 0.97), boo: rise(energy, 0.4, 0.08) });
