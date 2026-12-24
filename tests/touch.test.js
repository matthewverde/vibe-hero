import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine.js';
import { LeadEngine } from '../src/lead.js';
import { Modifiers } from '../src/modifiers.js';
import { laneAt } from '../src/touch.js';
import { replay } from '../tools/replay.js';

const N = (time, mask, kind = 'strum', len = 0) => ({ time, mask, kind, len });
// steps: [time, frets held after it, the fret a finger slid to if it did]. Presses and lifts are worked out, as the screen reports them.
function touch(e, steps, end = 9) {
  let held = 0;
  e.setFrets(0, 0);
  for (const [t, now, slid] of steps) {
    const pressed = now & ~held;
    e.update(t);
    if (slid) e.slide(now, slid, t);
    else pressed ? e.tap(now, pressed, t) : e.lift(now, t);
    held = now;
  }
  for (let t = e.time; t < end; t += 0.01) e.update(t);
  return [e.hits, e.overstrums];
}
const song = notes => new Engine(notes);

test('a tap is a fret and a strum in one, and repeats need a new tap', () => {
  const e = song([N(1, 1), N(1.3, 1), N(1.6, 8)]);
  assert.deepEqual(touch(e, [[1.01, 1], [1.2, 0], [1.29, 1], [1.5, 0], [1.6, 8], [1.7, 0]]), [3, 0]);
  assert.equal(e.best, 3); assert.equal(e.errors.length, 3);
  assert.deepEqual(touch(song([N(1, 1), N(1.3, 1)]), [[1, 1]]), [1, 0]);   // holding isn't tapping
});

test('the fingers of a chord land one after another and count once', () => {
  assert.deepEqual(touch(song([N(1, 3), N(2, 7)]), [[0.98, 1], [1.03, 3], [1.2, 0], [1.97, 4], [2, 5], [2.04, 7]]), [2, 0]);
  assert.deepEqual(touch(song([N(1, 3)]), [[0.99, 1], [1.2, 3]]), [0, 2]); // too far apart
});

test('a finger still lifting from the last note does not matter', () => {
  assert.deepEqual(touch(song([N(1, 2), N(1.15, 1), N(1.3, 2)]), [[1, 2], [1.15, 3], [1.18, 1], [1.3, 3], [1.35, 2]]), [3, 0]);
  assert.deepEqual(touch(song([N(1, 16), N(1.2, 3)]), [[1, 16], [1.19, 17], [1.22, 19], [1.3, 3]]), [2, 0]);
});

test('lifting never plays a note, and hammer-ons are tapped like the rest', () => {
  const e = song([N(1, 1), N(1.2, 2, 'hopo'), N(1.4, 1, 'hopo'), N(1.6, 1)]);
  assert.deepEqual(touch(e, [[1, 1], [1.2, 3], [1.39, 1], [1.4, 0], [1.41, 1], [1.5, 0], [1.6, 1]]), [4, 0]);
});

test('wrong and extra taps count against the player', () => {
  assert.deepEqual(touch(song([N(1, 1)]), [[1, 4], [1.05, 0]]), [0, 1]);
  assert.deepEqual(touch(song([N(1, 1), N(3, 1)]), [[1, 1], [1.5, 0], [2, 8], [2.1, 0], [3, 1]]), [2, 1]);
});

test('held notes last as long as the finger stays', () => {
  const e = song([N(1, 4, 'strum', 1), N(1.5, 1), N(4, 0, 'strum', 1)]);
  touch(e, [[1, 4], [1.5, 5], [1.7, 4], [2.5, 0], [4, 8], [4.6, 0]]);
  assert.deepEqual([e.hits, e.overstrums], [3, 0]);
  assert.equal(e.notes[0].held, 1);
  assert.ok(Math.abs(e.notes[2].held - 0.6) < 0.02);          // an open note: any fret holds it
});

test('modifiers work with taps', () => {
  for (const id of ['nostrum', 'onlystrum']) {
    const m = new Modifiers({ getItem: () => null, setItem() {} }); m.toggle(id);
    const e = new Engine(m.apply([N(1, 1), N(1.3, 4), N(1.6, 4), N(1.9, 1)]), {}, m.rules);
    assert.deepEqual(touch(e, [[1, 1], [1.1, 0], [1.3, 4], [1.5, 0], [1.6, 4], [1.9, 5], [1.95, 0]]), [4, 0], id);
  }
});

const lead = (notes, steps, end = 9) => { const e = new LeadEngine(notes, {}, 0.5); touch(e, steps, end); return e; };
test('you lead: taps move the song on, chords get time, lifting plays nothing', () => {
  const e = lead([N(1, 4), N(1.5, 1, 'hopo'), N(2, 3), N(3, 16)], [[1, 4], [1.1, 0], [2.5, 1], [2.6, 0], [2.7, 2], [2.75, 3], [2.9, 0]], 3.5);
  assert.deepEqual([e.next, e.wrong], [3, 0]);
  const f = lead([N(1, 4), N(1.5, 3), N(2, 1)], [[1, 4], [1.1, 0], [1.5, 1], [1.55, 0]], 1.8);
  assert.deepEqual([f.next, f.wrong], [2, 1]);                 // half a chord is a wrong note
  const g = lead([N(1, 4), N(1.5, 1), N(3, 1)], [[1, 4], [1.5, 12], [1.7, 0], [2, 1]], 2.1);
  assert.deepEqual([g.next, g.wrong, g.notes[1].played], [2, 1, 8]); // and then too early for the next
});

test('taps can be replayed from a recording', () => {
  const info = { notes: [[1, 3, 'strum', 0], [2, 4, 'strum', 0]], frets: 0 };
  const at = (song, now) => ({ song, source: 'touch', now });
  const e = replay({ info, inputs: [at(0.99, 1), at(1.02, 3), at(1.2, 1), at(1.3, 0), at(2, 4)], end: 3 });
  assert.deepEqual([e.hits, e.overstrums], [2, 0]);
});

test('sliding a finger plays hammer-ons and pull-offs', () => {
  const run = [N(1, 1), N(1.15, 2, 'hopo'), N(1.3, 4, 'hopo'), N(1.45, 2, 'hopo'), N(1.6, 1, 'hopo')];
  assert.deepEqual(touch(song(run), [[1, 1], [1.15, 2, 2], [1.29, 4, 4], [1.46, 2, 2], [1.62, 1, 1]]), [5, 0]);
  assert.deepEqual(touch(song(run.slice(0, 2)), [[1, 1], [1.05, 2, 2]]), [2, 0]);          // there early: plays as it arrives
  assert.deepEqual(touch(song([N(1, 1), N(1.2, 4, 'hopo')]), [[1, 1], [1.17, 2, 2], [1.2, 4, 4]]), [2, 0]); // crossing a fret
  assert.deepEqual(touch(song([N(1, 2), N(1.1, 8), N(1.2, 1, 'hopo')]), [[1, 2], [1.1, 10], [1.2, 9, 1]]), [3, 0]); // another finger still down
});

test('sliding is not a strum, and costs nothing by itself', () => {
  assert.deepEqual(touch(song([N(1, 1), N(1.3, 2)]), [[1, 1], [1.3, 2, 2]]), [1, 0]);
  assert.deepEqual(touch(song([N(1, 1), N(3, 1)]), [[1, 1], [1.5, 2, 2], [1.7, 4, 4], [2, 0], [3, 1]]), [2, 0]);
});

test('you lead: slides play hammer-ons, and crossing a fret is not a wrong note', () => {
  const notes = [N(1, 1), N(1.3, 4, 'hopo'), N(1.6, 1, 'hopo'), N(2, 2)];
  const e = lead(notes, [[1, 1], [1.25, 2, 2], [1.36, 4, 4], [1.5, 2, 2], [1.6, 1, 1]], 1.9);
  assert.deepEqual([e.next, e.wrong], [3, 0]);
  const f = lead(notes, [[1, 1], [1.3, 2, 2]], 1.55);
  assert.deepEqual([f.next, f.wrong], [2, 1]);                 // staying on the wrong fret still moves on
});

test('a sliding finger has to go clearly past the border', () => {
  assert.deepEqual([0.5, 4.99, 5.2, -1].map(x => laneAt(x)), [0, 4, 4, 0]);
  assert.deepEqual([1.05, 1.2, 3.5].map(x => laneAt(x, 0)), [0, 1, 3]);
  assert.deepEqual([0.95, 0.8].map(x => laneAt(x, 1)), [1, 0]);
});

test('slides can be replayed from a recording', () => {
  const info = { notes: [[1, 1, 'strum', 0], [1.2, 2, 'hopo', 0]], frets: 0 };
  const e = replay({ info, inputs: [{ song: 1, source: 'touch', now: 1 }, { song: 1.2, source: 'slide', now: 2 }], end: 3 });
  assert.deepEqual([e.hits, e.overstrums], [2, 0]);
});
