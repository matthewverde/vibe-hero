// Phones zoom in on a quick double tap or a pinch, and some ignore the page's request not to.
// `playing` says whether to stop that everywhere but on buttons and menus.
export function noZoom(playing) {
  const stop = e => { if (e.cancelable && playing() && !e.target.closest?.('button, a, #menu')) e.preventDefault(); };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'dblclick']) addEventListener(type, stop, { passive: false, capture: true });
  addEventListener('gesturestart', e => e.preventDefault(), { passive: false }); // pinching, on iPhones
}

const STICKY = 0.12;     // of a fret's width that a finger must go past the border, so it can't flicker between two
export const laneAt = (x, from = null) => {   // x: 0 to 5 across the pads. from: the fret a sliding finger comes from
  const lane = Math.max(0, Math.min(4, Math.floor(x)));
  return from !== null && x > from - STICKY && x < from + 1 + STICKY ? from : lane;
};

// The five frets on a touchscreen. A finger can slide from one to the next.
export class Pads {
  // onTouch(mask of the frets held, the fret just pressed as a mask or 0, how many ms ago it happened, whether a finger slid there)
  constructor(element, onTouch) {
    this.fingers = new Map();
    this.onTouch = onTouch;
    element.replaceChildren(...['Green', 'Red', 'Yellow', 'Blue', 'Orange'].map(name => {
      const pad = document.createElement('i');
      pad.title = name;
      return pad;
    }));
    this.pads = [...element.children];
    const across = e => { const box = element.getBoundingClientRect(); return (e.clientX - box.left) / box.width * 5; };
    element.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (e.pointerType === 'mouse' && e.button) return;
      const lane = laneAt(across(e));
      this.fingers.set(e.pointerId, lane);
      this.#tell(1 << lane, e);
    });
    addEventListener('pointermove', e => {
      if (!this.fingers.has(e.pointerId)) return;
      const steps = e.getCoalescedEvents?.() ?? [];      // a quick slide can cross several frets between two pictures
      for (const step of steps.length ? steps : [e]) {
        const from = this.fingers.get(e.pointerId), lane = laneAt(across(step), from);
        if (lane === from) continue;
        this.fingers.set(e.pointerId, lane);
        this.#tell(1 << lane, step, true);
      }
    });
    // On the window, because a finger can lift anywhere.
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { if (this.fingers.delete(e.pointerId)) this.#tell(0, e); });
    element.addEventListener('contextmenu', e => e.preventDefault()); // a long press is a held note
  }

  get held() { let mask = 0; for (const lane of this.fingers.values()) mask |= 1 << lane; return mask; }
  clear() { this.fingers.clear(); this.#show(); }

  #show() { this.pads.forEach((p, i) => p.classList.toggle('down', !!(this.held >> i & 1))); }
  #tell(pressed, e, slid = false) {
    this.#show();
    this.onTouch(this.held, pressed, Math.max(0, Math.min(50, performance.now() - e.timeStamp)), slid);
  }
}
