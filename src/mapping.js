// Which guitar button and keyboard key does what. Remembered in this browser.
// Action numbers match BUTTONS in the Pico firmware (guitar.py).
export const ACTIONS = ['Green fret', 'Red fret', 'Yellow fret', 'Blue fret', 'Orange fret', 'Strum up', 'Strum down', 'Minus', 'Plus (pause)'];
const KEYS = { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyG: 4,
  Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4,
  ArrowUp: 5, ArrowDown: 6, Enter: 6, Escape: 8, Minus: 7 };
const PICO = ACTIONS.map((_, i) => i);

export class Mapping {
  constructor(storage) {
    this.storage = storage;
    let saved = null;
    try { saved = JSON.parse(storage.getItem('buttons')); } catch { /* damaged or blocked: use the defaults */ }
    this.pads = saved?.pads ?? {};
    this.keys = saved?.keys ?? { ...KEYS };
  }

  // Button number for each action (-1 = none), or null if this controller isn't known.
  // Other controllers become known once a button is chosen on them.
  pad(id) { return this.pads[id] ?? (/2e8a/i.test(id) ? PICO : null); }

  // If the button already did something else, the two swap.
  setButton(id, action, button) {
    const map = [...this.pad(id) ?? ACTIONS.map(() => -1)], other = map.indexOf(button);
    if (other >= 0) map[other] = map[action];
    map[action] = button;
    this.pads[id] = map;
    this.#save();
  }

  setKey(code, action) {
    const old = this.keysFor(action), other = this.keys[code];
    if (other === action) return;
    for (const k of old) delete this.keys[k];
    if (other !== undefined && !this.keysFor(other).some(k => k !== code)) for (const k of old) this.keys[k] = other;
    this.keys[code] = action;
    this.#save();
  }

  keysFor(action) { return Object.keys(this.keys).filter(k => this.keys[k] === action); }

  reset() { this.pads = {}; this.keys = { ...KEYS }; this.#save(); }

  #save() {
    try { this.storage.setItem('buttons', JSON.stringify({ pads: this.pads, keys: this.keys })); } catch { /* lasts until the page closes */ }
  }
}

export const keyName = code => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Minus: '-' })[code] ?? code.replace(/^(Key|Digit)/, '');
