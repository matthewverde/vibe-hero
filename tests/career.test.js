import test from 'node:test';
import assert from 'node:assert/strict';
import { bestScore, starsFor, starsSoFar, LIMITS, drawn } from '../src/stars.js';
import { Career, ACHIEVEMENTS, pay } from '../src/career.js';
import { ITEMS, SLOTS, findItem } from '../src/shop.js';
import { Engine } from '../src/engine.js';

const memory = (data = {}) => ({ data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } });
const run = more => ({ kind: 'song', song: 'A', difficulty: 'Hard', stars: 3, hits: 80, notes: 100, perfect: 20, streak: 20, live: true, energy: 0.5, lowest: 0.5, mood: 'restless', ...more });

test('the best score is what the engine gives for playing everything', () => {
  const notes = Array.from({ length: 60 }, (_, i) => ({ time: 1 + i * 0.5, mask: i % 3 ? 1 : 6, kind: 'strum', len: i % 5 ? 0 : 0.3 })), e = new Engine(notes);
  for (const n of notes) { e.setFrets(n.mask, n.time); e.strum(n.time); for (let t = n.time; t < n.time + 0.45; t += 0.01) e.update(t); }
  assert.equal(e.hits, 60); assert.ok(Math.abs(e.score - bestScore(notes)) < 1, `${e.score} ${bestScore(notes)}`);
  assert.equal(starsFor(e.score, bestScore(notes)), 5);
});

test('stars go up with the score, also between stars', () => {
  assert.equal(starsFor(0, 100), 0); assert.equal(starsFor(5, 0), 0);
  LIMITS.forEach((l, i) => { assert.equal(starsFor(l * 1000, 1000), i + 1); assert.ok(Math.abs(starsSoFar(l * 1000, 1000) - (i + 1)) < 1e-9); });
  for (let s = 1, was = 0; s <= 100; s++) { const x = starsSoFar(s, 100); assert.ok(x >= was && x <= 5 && Math.floor(x + 1e-9) === starsFor(s, 100)); was = x; }
  assert.equal(drawn(2), '★★☆☆☆');
});

test('playing pays amber, and achievements are given once', () => {
  const s = memory(), c = new Career(s);
  const first = c.add(run());
  assert.equal(first.amber, pay(run())); assert.deepEqual(first.unlocked.map(a => a.id), ['first']);
  assert.equal(c.amber, first.amber + 25); assert.equal(c.add(run()).unlocked.length, 0);
  assert.equal(new Career(s).amber, c.amber);
  assert.ok(pay(run({ difficulty: 'Expert' })) > pay(run()) && pay(run({ modified: true })) < pay(run()));
});

test('every achievement can be earned, and none come for nothing', () => {
  const c = new Career(memory()), tour = ['A', 'B'];
  c.data.amber = 1000; c.add({ kind: 'visit' }); assert.deepEqual(c.data.done, {});
  for (const who of ['guitar', 'vocals', 'drums', 'bass']) { c.buy('hat', 'party'); c.wear(who, 'hat', 'party'); }
  c.add({ kind: 'dressed' }); c.add({ kind: 'booed' }); c.add({ kind: 'lead' }); c.add({ kind: 'made' }); c.add({ kind: 'practice', speed: 100, percent: 95, slower: true });
  for (let i = 0; i < 10; i++) { c.add({ kind: 'practice', speed: 70, percent: 10 }); c.add(run({ song: String.fromCharCode(65 + i), hits: 1000, live: i > 0, modified: i === 2 }), tour); }
  c.add(run({ stars: 5, full: true, difficulty: 'Expert', streak: 600, perfect: 90, energy: 0.95, lowest: 0.2, mood: 'hooked' }), tour);
  assert.deepEqual(ACHIEVEMENTS.filter(a => !c.data.done[a.id]).map(a => a.id), []);
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
});

test('things can only be bought with enough amber, and worn once bought', () => {
  const c = new Career(memory()); c.data.amber = 100;
  assert.equal(c.buy('hat', 'crown'), false); assert.equal(c.buy('hat', 'nothing'), false);
  c.wear('bass', 'hat', 'party'); assert.deepEqual(c.worn, {});
  assert.equal(c.buy('hat', 'party'), true); assert.equal(c.amber, 60); assert.equal(c.buy('hat', 'party'), false); assert.equal(c.amber, 60);
  c.wear('bass', 'hat', 'party'); assert.equal(c.worn.bass.hat, 'party'); c.wear('bass', 'hat', null); assert.equal(c.worn.bass.hat, null);
});

test('earlier scores give a start, once, and damaged data starts again', () => {
  const s = memory(), old = { 'a|Hard|1': [{ score: 1 }], 'b|Hard|1': [{ score: 1 }], 'c|Hard|1': [] };
  assert.equal(new Career(s, old).amber, 50); assert.equal(new Career(s, old).amber, 50); assert.equal(new Career(s, old).backPay, 0);
  assert.equal(new Career(memory({ career: '{oops' })).amber, 0);
});

test('every item has its own name in its slot, and a price', () => {
  assert.equal(new Set(ITEMS.map(i => i.slot + i.id)).size, ITEMS.length);
  for (const i of ITEMS) { assert.ok(SLOTS[i.slot] && i.price > 0 && i.name); assert.equal(findItem(i.slot, i.id), i); }
});
