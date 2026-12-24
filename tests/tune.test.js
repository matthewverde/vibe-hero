import test from 'node:test';
import assert from 'node:assert/strict';
import { Tuner, BEAT, median } from '../src/tune.js';

// A player whose sound arrives `heard` ms late and whose screen adds `shown` ms,
// strumming with a little natural wobble.
function play(tuner, heard, shown, wobble = 8) {
  tuner.measure();
  for (let i = 0; tuner.view !== 'both' && i < 99; i++) {
    const late = tuner.view === 'sound' ? heard : tuner.look + shown;
    tuner.strum((i + 5) * BEAT + (late + (i % 3 - 1) * wobble) / 1000);
  }
}

test('measures the gap between sound and picture and removes it', () => {
  const t = new Tuner(0, 0);
  play(t, 60, 15);
  assert.ok(Math.abs(t.result.gap + 45) < 1, String(t.result.gap));
  assert.equal(t.look, 45); assert.equal(t.offset, 60);
  play(t, 60, 15);                                   // measuring again finds nothing left
  assert.ok(Math.abs(t.result.gap) < 1);
  assert.equal(t.look, 45);
});

test('unsteady strumming changes nothing', () => {
  const t = new Tuner(10, 5);
  play(t, 60, 15, 90);
  assert.equal(t.result.steady, false);
  assert.deepEqual([t.look, t.offset], [10, 5]);
});

test('median', () => { assert.equal(median([5, 1, 3]), 3); assert.equal(median([4, 1, 3, 2]), 2.5); });
