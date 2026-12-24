// Guitar and keyboard. mapping.js says which button and key does what:
// 0-4 frets, 5 strum up, 6 strum down, 7 minus, 8 plus.
import { isPico } from './mapping.js';
import { DirectionFinder, WhammyFinder, isHeld, whammyLevel } from './listen.js';

export class Input {
  constructor(mapping, onPress, onFrets, onChange, onWhammy, onNew, onTouch) {
    this.mapping = mapping;
    this.onPress = onPress; this.onFrets = onFrets; this.onChange = onChange; this.onWhammy = onWhammy; this.onNew = onNew; this.onTouch = onTouch;
    this.touches = 0;              // frets held on a touchscreen
    this.whammy = 0;               // 0 (resting) to 1
    this.pad = 0; this.lastKeys = 0;
    this.keys = 0; this.keyCodes = new Set();
    this.buttons = 0; this.connected = false; this.padId = null;
    this.newPad = null;            // a controller that isn't set up yet
    this.newHeld = false;
    this.waiting = null;           // while choosing a button: { done, held, ... }
    addEventListener('keydown', e => this.#key(e, true));
    addEventListener('keyup', e => this.#key(e, false));
    addEventListener('blur', () => { this.keyCodes.clear(); this.keys = 0; this.poll(); });
  }

  #key(e, down) {
    if (this.waiting && down) {
      if (/^(Shift|Control|Alt|Meta|Tab)/.test(e.code)) return;
      if (!this.waiting.keys && e.code !== 'Escape') return;   // lets Enter use the buttons on the page
      e.preventDefault();
      if (!e.repeat) this.#chosen(e.code === 'Escape' ? null : { key: e.code });
      return;
    }
    const action = this.mapping.keys[e.code];
    if (action === undefined || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
    if (/^(BUTTON|A)$/.test(e.target.tagName) && e.code === 'Enter') return; // let the button or link click
    e.preventDefault();
    if (e.repeat) return;
    down ? this.keyCodes.add(e.code) : this.keyCodes.delete(e.code);
    this.keys = 0;
    for (const c of this.keyCodes) this.keys |= 1 << this.mapping.keys[c];
    this.poll();
  }

  // Resolves with the next { key } or { pad, button } pressed, or null if cancelled.
  // strum also accepts a direction as the button. only: listen to just this controller, not to keys.
  // rest: where its axes sit when nothing is touched.
  choose({ strum = false, only = null, rest = null } = {}) {
    this.cancelChoice();
    const finders = strum ? all().filter(p => !only || p.id === only).map(p => [p.id, new DirectionFinder(rest ?? p.axes)]) : [];
    return new Promise(done => { this.waiting = { done, held: new Set(pressed()), keys: !only, only, finders }; });
  }
  // Resolves with { whammy } once the bar has been moved and let go, or null if cancelled.
  chooseWhammy(id) {
    this.cancelChoice();
    const pad = all().find(p => p.id === id);
    return new Promise(done => { this.waiting = { done, keys: false, only: id, whammy: pad && new WhammyFinder(pad) }; });
  }
  cancelChoice(result = null) { if (this.waiting) this.#chosen(result); }

  #listen() {
    const w = this.waiting, at = performance.now();
    if ('whammy' in w) {
      const pad = all().find(p => p.id === w.only), whammy = pad && w.whammy?.add(pad, at);
      if (whammy) this.#chosen({ whammy });
      return;
    }
    const now = pressed(), fresh = now.find(b => !w.held.has(b) && (!w.only || b.endsWith(' ' + w.only)));
    w.held = new Set(now);
    if (fresh) { const cut = fresh.indexOf(' '); return this.#chosen({ button: +fresh.slice(0, cut), pad: fresh.slice(cut + 1) }); }
    for (const [id, finder] of w.finders) {
      const pad = all().find(p => p.id === id), button = pad && finder.add(pad.axes, at);
      if (button) return this.#chosen({ button, pad: id });
    }
  }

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
    this.connected = !!pad; this.padId = pad?.id ?? null; this.current = pad;
    this.newPad = pad ? null : all()[0]?.id ?? null;
    return pad ? this.mapping.pad(pad.id).reduce((held, b, i) => isHeld(pad, b) ? held | 1 << i : held, 0) : 0;
  }

  #whammy() {
    const pad = this.current, chosen = pad && this.mapping.whammy(pad.id);
    if (chosen) return whammyLevel(pad, chosen);
    return !pad || !isPico(pad.id) || pad.axes?.[2] === undefined ? 0 : Math.round((pad.axes[2] + 1) * 50) / 100; // sent as -1 to 1
  }

  // Frets on a touchscreen: held now, the one just pressed (0 when one was lifted), how many ms ago, and whether a finger slid there.
  touch(held, pressed, ago, slid) {
    this.poll();
    if (this.waiting) return;
    this.onChange?.(slid ? 'slide' : 'touch', this.touches, held);
    this.touches = held;
    this.buttons = this.keys | this.pad | held;
    this.onTouch?.(this.buttons & 31, pressed, ago, slid);
  }

  // Call often: browsers only report controllers when asked.
  poll() {
    const held = this.#held();
    if (this.waiting) {
      this.#listen();
      return;
    }
    const newHeld = !!this.newPad && pressed().some(b => b.endsWith(' ' + this.newPad));
    if (newHeld && !this.newHeld) this.onNew?.(this.newPad);
    this.newHeld = newHeld;
    if (held !== this.pad) { this.onChange?.('guitar', this.pad, held); this.pad = held; }
    if (this.keys !== this.lastKeys) { this.onChange?.('keyboard', this.lastKeys, this.keys); this.lastKeys = this.keys; }
    const whammy = this.#whammy();
    if (whammy !== this.whammy) { this.whammy = whammy; this.onWhammy?.(whammy); }
    const now = this.keys | held | this.touches;
    const was = this.buttons;
    if (now === was) return;
    this.buttons = now;
    if ((now ^ was) & 31) this.onFrets(now & 31); // frets first, so fret+strum together works
    for (let i = 0; i < 9; i++) if (now & ~was & 1 << i) this.onPress(i);
  }
}

const all = () => [...navigator.getGamepads()].filter(Boolean);
// Every button held on any controller, as "number controller-name".
const pressed = () => all().flatMap(p => p.buttons.flatMap((b, i) => b.pressed ? [`${i} ${p.id}`] : []));
