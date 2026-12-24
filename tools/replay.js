// Plays recorded input through the game rules again. Used by song_tools.mjs and shot.html.
import { Engine } from '../src/engine.js';

const STEP = 0.004; // seconds, how often the game itself updates the rules

// recording = what serve.py returns for /debug/recording
export function replay({ info, inputs, whammy = [], end }, { rules, shift = 0, until = end, on } = {}) {
  const { strums = true, frets = true } = info.rules ?? {};   // modifiers are part of the run
  const engine = new Engine(info.notes.map(([time, mask, kind, len]) => ({ time, mask, kind, len })), on, { strums, frets, ...rules });
  const held = { guitar: info.frets ?? 0, keyboard: 0 };
  let last = Math.min(-3, inputs[0]?.song ?? 0), buttons = held.guitar;
  engine.setFrets(buttons & 31, last);
  engine.whammy = engine.whammyMark = info.whammy ?? 0;
  const all = [...inputs, ...whammy.map(([song, position]) => ({ song, position }))].sort((a, b) => a.song - b.song);
  const runTo = t => { while (last + STEP < t) engine.update(last += STEP); last = Math.max(last, t); };
  let touched = 0;
  for (const x of all) {
    const t = x.song + shift;
    if (t > until) break;
    runTo(t);
    if (x.position !== undefined) { engine.setWhammy(x.position, last); continue; }
    if (x.source === 'touch' || x.source === 'slide') {
      const pressed = x.now & ~touched, slid = x.source === 'slide';
      touched = x.now;
      const held = touched | buttons & 31;
      if (slid) engine.slide(held, pressed || touched, last);
      else pressed ? engine.tap(held, pressed, last) : engine.lift(held, last);
      continue;
    }
    if (x.source === 'resume') { held.guitar = x.now; held.keyboard = 0; } else held[x.source] = x.now;
    const now = held.guitar | held.keyboard, pressed = x.source === 'resume' ? 0 : now & ~buttons;
    buttons = now;
    engine.setFrets(now & 31, last);
    for (const strum of [32, 64]) if (pressed & strum) engine.strum(last);
  }
  runTo(until);
  return engine;
}

// Plays every note exactly on time, to prove that a chart can be completed.
export function perfectRun(notes) {
  const engine = new Engine(notes);
  notes.forEach((n, i) => {
    const holding = t => notes.slice(Math.max(0, i - 8), i + 1).filter(x => x.len && x.time + x.len > t).reduce((m, x) => m | x.mask, 0);
    engine.setFrets(holding(n.time + 0.02) | n.mask, n.time);
    if (engine.next <= i) engine.strum(n.time);
    const until = notes[i + 1]?.time ?? n.time + n.len + 1;
    for (let t = n.time + 0.02; t < until - 0.01; t += 0.02) { engine.setFrets(holding(t), t); engine.update(t); }
  });
  return engine;
}
