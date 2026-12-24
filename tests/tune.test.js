import test from 'node:test';
import assert from 'node:assert/strict';
import { Tuner, BEAT, median } from '../src/tune.js';

// A player whose sound arrives `heard` ms late and whose screen adds `shown` ms,
// strumming with some wobble. Returns how many strums it took.
function play(tuner, heard, shown, wobble = 8) {
  let i = 0;
  for (; tuner.view !== 'done' && i < 200; i++) {
    const late = tuner.view === 'sound' ? heard : tuner.look + shown;
    tuner.strum((i + 5) * BEAT + (late + (i % 3 - 1) * wobble) / 1000);
  }
  return i;
}

test('measures the gap between sound and picture and proposes a fix', () => {
  const t = new Tuner(0, 0);
  play(t, 60, 15);
  assert.ok(Math.abs(t.result.gap + 45) < 1, String(t.result.gap));
  assert.deepEqual([t.look, t.offset], [45, 60]);
  const again = new Tuner(t.look, t.offset);
  play(again, 60, 15);                               // nothing left to fix
  assert.ok(Math.abs(again.result.gap) < 1);
  assert.equal(again.look, 45);
});

test('stops early for a steady player and takes longer for a wobbly one', () => {
  const quick = play(new Tuner(0, 0), 60, 15, 5), slow = play(new Tuner(0, 0), 60, 15, 12);
  assert.equal(quick, 28);                           // two steps of 4 + 10
  assert.ok(slow > quick && slow <= 72, String(slow));
});

test('unsteady strumming stops and proposes nothing', () => {
  const t = new Tuner(10, 5);
  play(t, 60, 15, 90);
  assert.equal(t.result.steady, false);
  assert.deepEqual([t.look, t.offset], [10, 5]);
});

test('live view never finishes by itself', () => {
  const t = new Tuner(0, 0, 'live');
  for (let i = 5; i < 100; i++) t.strum(i * BEAT);
  assert.equal(t.view, 'live'); assert.equal(t.strums.length, 16);
});

test('median', () => { assert.equal(median([5, 1, 3]), 3); assert.equal(median([4, 1, 3, 2]), 2.5); });
