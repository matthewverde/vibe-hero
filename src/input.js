// Guitar and keyboard. mapping.js says which button and key does what:
// 0-4 frets, 5 strum up, 6 strum down, 7 minus, 8 plus.
export class Input {
  constructor(mapping, onPress, onFrets, onChange, onWhammy) {
    this.mapping = mapping;
    this.onPress = onPress; this.onFrets = onFrets; this.onChange = onChange; this.onWhammy = onWhammy;
    this.whammy = 0;               // 0 (resting) to 1
    this.pad = 0; this.lastKeys = 0;
    this.keys = 0; this.keyCodes = new Set();
    this.buttons = 0; this.connected = false; this.padId = null;
    this.waiting = null;           // while choosing a button: { done, held }
    addEventListener('keydown', e => this.#key(e, true));
    addEventListener('keyup', e => this.#key(e, false));
    addEventListener('blur', () => { this.keyCodes.clear(); this.keys = 0; this.poll(); });
  }

  #key(e, down) {
    if (this.waiting && down) {
      if (/^(Shift|Control|Alt|Meta|Tab)/.test(e.code)) return;
      e.preventDefault();
      if (!e.repeat) this.#chosen(e.code === 'Escape' ? null : { key: e.code });
      return;
    }
    const action = this.mapping.keys[e.code];
    if (action === undefined || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
    if (e.target.tagName === 'BUTTON' && e.code === 'Enter') return; // let the button click
    e.preventDefault();
    if (e.repeat) return;
    down ? this.keyCodes.add(e.code) : this.keyCodes.delete(e.code);
    this.keys = 0;
    for (const c of this.keyCodes) this.keys |= 1 << this.mapping.keys[c];
    this.poll();
  }

  // Resolves with the next { key } or { pad, button } pressed, or null if cancelled.
  choose() {
    this.cancelChoice();
    return new Promise(done => { this.waiting = { done, held: new Set(pressed()) }; });
  }
  cancelChoice() { if (this.waiting) this.#chosen(null); }

  #chosen(what) {
    const { done } = this.waiting;
    this.waiting = null;
    this.keyCodes.clear(); this.keys = this.lastKeys = 0;
    done(what);
  }

  // Take whatever is held now as the starting point, so it doesn't count as a press.
  settle() { this.pad = this.buttons = this.#held(); }

  #held() {
    const pad = [...navigator.getGamepads()].find(p => p && this.mapping.pad(p.id));
    this.connected = !!pad; this.padId = pad?.id ?? null; this.axes = pad?.axes;
    return pad ? this.mapping.pad(pad.id).reduce((held, b, i) => pad.buttons[b]?.pressed ? held | 1 << i : held, 0) : 0;
  }

  // Call often: browsers only report controllers when asked.
  poll() {
    const held = this.#held();
    if (this.waiting) {
      const now = pressed(), fresh = now.find(b => !this.waiting.held.has(b));
      this.waiting.held = new Set(now);
      if (fresh) { const cut = fresh.indexOf(' '); this.#chosen({ button: +fresh.slice(0, cut), pad: fresh.slice(cut + 1) }); }
      return;
    }
    if (held !== this.pad) { this.onChange?.('guitar', this.pad, held); this.pad = held; }
    if (this.keys !== this.lastKeys) { this.onChange?.('keyboard', this.lastKeys, this.keys); this.lastKeys = this.keys; }
    const whammy = this.axes?.[2] === undefined ? 0 : Math.round((this.axes[2] + 1) * 50) / 100; // sent as -1 to 1
    if (whammy !== this.whammy) { this.whammy = whammy; this.onWhammy?.(whammy); }
    const now = this.keys | held;
    const was = this.buttons;
    if (now === was) return;
    this.buttons = now;
    if ((now ^ was) & 31) this.onFrets(now & 31); // frets first, so fret+strum together works
    for (let i = 0; i < 9; i++) if (now & ~was & 1 << i) this.onPress(i);
  }
}

// Every button held on any controller, as "number controller-name".
const pressed = () => [...navigator.getGamepads()].filter(Boolean).flatMap(p => p.buttons.flatMap((b, i) => b.pressed ? [`${i} ${p.id}`] : []));
