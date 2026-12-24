// The five frets on a touchscreen. Each finger belongs to the fret it landed on until it lifts.
// Phones zoom in on a quick double tap or a pinch, and some ignore the page's request not to.
// `playing` says whether to stop that everywhere but on buttons and menus.
export function noZoom(playing) {
  const stop = e => { if (e.cancelable && playing() && !e.target.closest?.('button, a, #menu')) e.preventDefault(); };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'dblclick']) addEventListener(type, stop, { passive: false, capture: true });
  addEventListener('gesturestart', e => e.preventDefault(), { passive: false }); // pinching, on iPhones
}

export class Pads {
  // onTouch(mask of the frets held, the fret just pressed as a mask or 0, how many ms ago it happened)
  constructor(element, onTouch) {
    this.fingers = new Map();
    this.onTouch = onTouch;
    element.replaceChildren(...['Green', 'Red', 'Yellow', 'Blue', 'Orange'].map(name => {
      const pad = document.createElement('i');
      pad.title = name;
      return pad;
    }));
    this.pads = [...element.children];
    element.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (e.pointerType === 'mouse' && e.button) return;
      const box = element.getBoundingClientRect(), lane = Math.max(0, Math.min(4, Math.floor((e.clientX - box.left) / box.width * 5)));
      this.fingers.set(e.pointerId, lane);
      this.#tell(1 << lane, e);
    });
    // On the window, because a finger can lift anywhere.
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { if (this.fingers.delete(e.pointerId)) this.#tell(0, e); });
    element.addEventListener('contextmenu', e => e.preventDefault()); // a long press is a held note
  }

  get held() { let mask = 0; for (const lane of this.fingers.values()) mask |= 1 << lane; return mask; }
  clear() { this.fingers.clear(); this.#show(); }

  #show() { this.pads.forEach((p, i) => p.classList.toggle('down', !!(this.held >> i & 1))); }
  #tell(pressed, e) {
    this.#show();
    this.onTouch(this.held, pressed, Math.max(0, Math.min(50, performance.now() - e.timeStamp)));
  }
}
