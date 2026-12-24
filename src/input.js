// Guitar and keyboard. Button numbers match BUTTONS in the Pico firmware (guitar.py):
// 0-4 frets, 5 strum up, 6 strum down, 7 minus, 8 plus.
const KEYS = { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyG: 4,
  Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4,
  ArrowUp: 5, ArrowDown: 6, Enter: 6, Escape: 8, Minus: 7 };

export class Input {
  constructor(onPress, onFrets, onChange, onWhammy) {
    this.onPress = onPress; this.onFrets = onFrets; this.onChange = onChange; this.onWhammy = onWhammy;
    this.whammy = 0;               // 0 (resting) to 1
    this.pad = 0; this.lastKeys = 0;
    this.keys = 0; this.keyCodes = new Set();
    this.buttons = 0; this.connected = false;
    addEventListener('keydown', e => this.#key(e, true));
    addEventListener('keyup', e => this.#key(e, false));
    addEventListener('blur', () => { this.keyCodes.clear(); this.keys = 0; this.poll(); });
  }

  #key(e, down) {
    if (!(e.code in KEYS) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
    if (e.target.tagName === 'BUTTON' && e.code === 'Enter') return; // let the button click
    e.preventDefault();
    if (e.repeat) return;
    down ? this.keyCodes.add(e.code) : this.keyCodes.delete(e.code);
    this.keys = 0;
    for (const c of this.keyCodes) this.keys |= 1 << KEYS[c];
    this.poll();
  }

  // Call often: browsers only report controllers when asked.
  poll() {
    const pad = [...navigator.getGamepads()].find(p => p && /2e8a/i.test(p.id)); // the Pico
    this.connected = !!pad;
    let held = 0;
    if (pad) for (let i = 0; i < 9; i++) if (pad.buttons[i]?.pressed) held |= 1 << i;
    if (held !== this.pad) { this.onChange?.('guitar', this.pad, held); this.pad = held; }
    if (this.keys !== this.lastKeys) { this.onChange?.('keyboard', this.lastKeys, this.keys); this.lastKeys = this.keys; }
    const whammy = pad?.axes[2] === undefined ? 0 : Math.round((pad.axes[2] + 1) * 50) / 100; // sent as -1 to 1
    if (whammy !== this.whammy) { this.whammy = whammy; this.onWhammy?.(whammy); }
    const now = this.keys | held;
    const was = this.buttons;
    if (now === was) return;
    this.buttons = now;
    if ((now ^ was) & 31) this.onFrets(now & 31); // frets first, so fret+strum together works
    for (let i = 0; i < 9; i++) if (now & ~was & 1 << i) this.onPress(i);
  }
}
