// Works out which part of an unfamiliar controller is being used. Browsers number buttons and
// axes differently for every controller, and some report the strum bar as an axis.
const NEAR = 0.14; // positions of a direction pad are 2/7 apart, so this can't mix two up

// A direction on an axis is saved as text such as "9:-1", next to plain button numbers.
export const isDirection = part => typeof part === 'string';
export function isHeld(pad, part) {
  if (!isDirection(part)) return !!pad.buttons[part]?.pressed;
  const [axis, value] = part.split(':').map(Number);
  return Math.abs(pad.axes?.[axis] - value) < NEAR;
}
export const partName = part => isDirection(part) ? `direction ${part.replace(':', ' at ')}` : `button ${part + 1}`;

// Finds a strum direction: an axis that leaves its resting place and then holds still.
export class DirectionFinder {
  constructor(rest) { this.rest = [...rest]; this.ready = []; this.moving = []; }
  add(axes, at) {
    for (let i = 0; i < axes.length; i++) {
      const value = axes[i];
      if (Math.abs(value - this.rest[i]) < 0.25) { this.ready[i] = true; this.moving[i] = null; continue; }
      if (!this.ready[i] || Math.abs(value - this.rest[i]) < 0.5) continue; // still held from the step before
      const m = this.moving[i];
      if (!m || Math.abs(m.value - value) > 0.02) this.moving[i] = { value, at };
      else if (at - m.at >= 30) return `${i}:${Math.round(value * 100) / 100}`;
    }
    return null;
  }
}

// Finds the whammy bar: the part that slides the furthest, then returns to where it started.
export class WhammyFinder {
  constructor(pad) { this.parts = WhammyFinder.#values(pad).map(rest => ({ rest, now: rest, far: rest, seen: new Set(), since: 0 })); }
  static #values(pad) { return [...pad.axes, ...pad.buttons.map(b => b.value ?? 0)]; }
  add(pad, at) {
    let best = null;
    WhammyFinder.#values(pad).forEach((value, i) => {
      const p = this.parts[i];
      if (!p) return;
      p.seen.add(Math.round(value * 50));
      if (Math.abs(value - p.now) > 0.02) { p.now = value; p.since = at; }
      if (Math.abs(value - p.rest) > Math.abs(p.far - p.rest)) p.far = value;
      const range = Math.abs(p.far - p.rest);
      // Buttons and strum bars jump between a few values, but a whammy bar passes through many.
      if (range < 0.4 || p.seen.size < 5) return;
      if (!best || range > Math.abs(best.p.far - best.p.rest)) best = { p, i };
    });
    if (!best || Math.abs(best.p.now - best.p.rest) > 0.15 || at - best.p.since < 400) return null;
    const { p, i } = best, axes = pad.axes.length;
    return { ...(i < axes ? { axis: i } : { button: i - axes }), rest: p.now, full: p.far };
  }
}

// 0 (resting) to 1. Nothing moves until the bar is clearly off its resting place.
export function whammyLevel(pad, { axis, button, rest, full }) {
  const value = axis === undefined ? pad.buttons[button]?.value : pad.axes?.[axis];
  if (value === undefined) return 0;
  const level = Math.min(1, Math.max(0, (value - rest) / (full - rest)));
  return level < 0.06 ? 0 : Math.round(level * 100) / 100;
}
