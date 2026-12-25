import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace, LEVELS } from '../src/pace.js';

const memory = (data = {}) => ({ data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } });
const has = { band: true, dense: true };
// A device with a screen of hz, where drawing takes cost(pace) ms. Returns what drew() said, other than nothing.
function play(pace, hz, cost, seconds = 10, what = has, from = 0) {
  const gap = 1000 / hz, said = []; let due = 0, free = from;
  for (let k = 0; k < 60; k++) pace.refreshed(from - 1000 + k * gap);
  pace.start(from, what);
  for (let k = 0; k * gap < seconds * 1000; k++) {
    const ms = from + k * gap;
    if (ms < free) continue;
    pace.refreshed(ms);
    if (ms < due - pace.refresh * 0.4) continue;
    due = Math.max(due + pace.interval, ms + pace.interval / 2);
    free = ms + cost(pace);
    const s = pace.drew(ms, what); if (s) said.push(s);
  }
  return said;
}
const fps = p => Math.round(1000 / p.interval);

test('a fast device gets up to 120 frames a second, evenly spaced', () => {
  for (const [hz, wanted] of [[60, 60], [90, 90], [120, 120], [144, 72], [240, 120]]) {
    const p = new Pace(memory());
    assert.deepEqual(play(p, hz, () => 2), []); assert.equal(p.level, 0); assert.equal(fps(p), wanted, `${hz} Hz`);
  }
  const p = new Pace(memory()); play(p, 240, () => 1); assert.equal(Math.round(1000 / p.bandInterval), 60);
});

test('a slower one steps down only as far as needed', () => {
  const mid = new Pace(memory()); play(mid, 120, () => 12); assert.equal(fps(mid), 60); assert.equal(mid.level, 1);
  const p = new Pace(memory()); play(p, 60, p => p.bandInterval > 20 ? 10 : 25); assert.equal(p.level, 2); assert.equal(fps(p), 60);
  const near = new Pace(memory()); play(near, 240, () => 19, 20); assert.equal(near.level, 3); assert.equal(fps(near), 60);   // about 50: better than 30
  const slow = new Pace(memory()); assert.ok(!play(slow, 60, () => 25, 20).includes('poor')); assert.equal(fps(slow), 30);
});

test('if even 30 is too much it says so, within a few seconds', () => {
  const p = new Pace(memory()); assert.equal(play(p, 60, () => 60, 12).at(-1), 'poor'); assert.equal(p.level, LEVELS.length - 1);
});

test('one hitch or a break changes nothing', () => {
  const p = new Pace(memory()); let k = 0;
  assert.deepEqual(play(p, 60, () => ++k === 200 ? 400 : k === 350 ? 9000 : 3, 25), []); assert.equal(p.level, 0);
});

test('levels that make no difference are skipped', () => {
  const p = new Pace(memory()); play(p, 60, () => 25, 6, { band: false, dense: false }); assert.equal(p.level, 4);
});

test('it tries a higher level after finished songs, less often if that fails', () => {
  const s = memory(); let p = new Pace(s); const cost = p => p.interval < 15 ? 12 : 4;
  play(p, 120, cost); assert.equal(p.level, 1); p.finish(); assert.equal(p.good, 0);
  p = new Pace(s); assert.equal(p.level, 1);
  play(p, 120, cost); p.finish(); assert.equal(p.good, 1);
  assert.deepEqual(play(p, 120, cost), ['changed']); assert.equal(p.level, 1); assert.equal(p.wait, 2);
  play(p, 120, cost); p.finish(); play(p, 120, cost); p.finish(); play(p, 120, () => 2); assert.equal(p.level, 0);
  p.level = 3; p.reset(); assert.equal(new Pace(s).level, 0); assert.equal(new Pace(memory({ pace: '{oops' })).level, 0);
});
