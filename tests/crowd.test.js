import test from 'node:test';
import assert from 'node:assert/strict';
import { Crowd, MOODS, loudness, Shouters } from '../src/crowd.js';
import { existsSync } from 'node:fs';
import { SHOUTS } from '../src/shouts.js';
import { Modifiers } from '../src/modifiers.js';

// Plays n notes, hitting `share` of them evenly spread. Returns the crowd.
const play = (share, n, crowd = new Crowd()) => { for (let i = 0, x = 0; i < n; i++) { x += share; crowd.add(x >= 1 - 1e-9 ? 1 : 0); if (x >= 1 - 1e-9) x--; } return crowd; };

test('the crowd starts quiet, and stays quiet while the playing is just good enough', () => {
  assert.equal(new Crowd().mood.id, 'quiet');
  const c = new Crowd();
  for (let i = 0; i < 300; i++) { play(0.7, 10, c); assert.equal(c.mood.id, 'quiet'); }
  assert.deepEqual(loudness(0.5), { cheer: 0, nuts: 0, boo: 0 });
});

test('it reacts to how well the player does', () => {
  assert.equal(play(0.8, 200).mood.id, 'cheering');
  assert.equal(play(1, 60).mood.id, 'nuts');
  assert.equal(play(0.55, 200).mood.id, 'booing');
  assert.ok(!play(0.55, 2000).gone);                       // angry, but it lets the player go on
});

test('playing badly enough gets the player booed off, but not at once', () => {
  assert.ok(play(0.3, 100).gone);
  const c = new Crowd(); let misses = 0;
  while (!c.gone) { c.add(0); misses++; }
  assert.ok(misses >= 12 && misses <= 22, String(misses));
  assert.equal(c.energy, 0); c.add(1); assert.equal(c.energy, 0); // no way back
});

test('a crowd going nuts forgives more, and one miss does not end the party', () => {
  const c = play(1, 200); c.add(0); assert.notEqual(c.mood.id, 'quiet');
  let misses = 0; while (!c.gone) { c.add(0); misses++; }
  assert.ok(misses > 15);
});

test('one miss hardly matters, but each further one in a row costs more', () => {
  const c = play(1, 200), cost = [];
  for (let i = 0; i < 5; i++) { const before = c.recent; c.add(0); cost.push(before - c.recent); }
  assert.ok(cost[0] < 0.012); cost.slice(1).forEach((x, i) => assert.ok(x > cost[i]));
  // The same ten misses: spread out they're forgiven, in one go they're not.
  const apart = play(1, 200), together = play(1, 200); let low = 1;
  for (let i = 0; i < 10; i++) { apart.add(0); low = Math.min(low, apart.energy); play(1, 9, apart); together.add(0); }
  assert.ok(low > 0.87 && together.mood.id === 'booing', `${low} ${together.mood.id}`);
});

test('a chain of hammer-ons lost to one mistake is not held against the player as many', () => {
  const chain = play(1, 200), misses = play(1, 200);
  chain.add(0); misses.add(0);
  for (let i = 0; i < 9; i++) { chain.add(0, 1, true); misses.add(0); }
  assert.ok(chain.energy > misses.energy + 0.2);
});

test('in "You lead", keeping the crowd waiting makes it angry', () => {
  const wait = seconds => { const c = new Crowd(); for (let t = 0; t < seconds; t += 0.004) c.wait(t, 0.004); return c; };
  assert.equal(wait(0.9).energy, 0.5);
  assert.equal(wait(3.5).mood.id, 'booing');
  assert.ok(!wait(4.5).gone); assert.ok(wait(7).gone);
});

test('sounds grow with the mood and never clash', () => {
  assert.equal(loudness(0).boo, 1); assert.equal(loudness(1).nuts, 1); assert.equal(loudness(1).boo, 0);
  for (let e = 0; e <= 1; e += 0.01) { const l = loudness(e); assert.ok(!(l.boo && l.cheer)); }
  assert.equal(MOODS.length, 5);
});

test('Live Show lasts for the session and leaves scores and rules alone', () => {
  const data = {}, store = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }, m = new Modifiers(store);
  assert.equal(m.live, false);
  m.setLive(true); m.toggle('nostrum');
  const again = new Modifiers(store);
  assert.deepEqual([again.live, again.summary, again.label('Easy')], [true, 'Live Show, No strumming', 'Easy + No strumming']);
  again.setLive(false); assert.equal(new Modifiers(store).summary, 'No strumming');
});

// What is shouted in a minute at this energy: how often each.
const minute = energy => { const s = new Shouters(), out = {}; for (let t = 0; t < 60; t += 0.02) { const w = s.next(t, energy); if (w) out[w] = (out[w] ?? 0) + 1; } return out; };
const total = o => Object.values(o).reduce((a, b) => a + b, 0);

test('people shout what fits the mood, more often the stronger it is, and nothing when content', () => {
  assert.deepEqual(minute(0.5), {});
  assert.deepEqual(Object.keys(minute(0)).sort(), ['boo', 'out', 'suck']);
  assert.deepEqual(Object.keys(minute(1)).sort(), ['hell', 'rockon', 'yourock']);
  assert.ok(total(minute(0.02)) > total(minute(0.35)) * 1.5 && total(minute(1)) > total(minute(0.67)) * 1.5);
  assert.ok(total(minute(1)) < 30 && total(minute(0.7)) < 15);   // more was distracting
});

test('a change of mood is heard within a few seconds, and phrases do not repeat', () => {
  const s = new Shouters(); s.next(0, 1);
  let first = null, last = null; for (let t = 1; t < 60; t += 0.02) { const w = s.next(t, 0.1); if (!w) continue; first ??= t; assert.ok(w === 'boo' || w !== last); last = w; }
  assert.ok(first < 20);
});

test('every shout has several takes, and its sound files are there', () => {
  for (const s of ['boo', 'suck', 'out', 'hell', 'rockon', 'yourock']) {
    assert.ok(SHOUTS[s].length >= 4, s);
    for (const [from, length] of SHOUTS[s]) assert.ok(from >= 0 && length > 0.3 && length < 4);
  }
  for (const f of ['boo', 'cheer', 'nuts', 'shouts']) assert.ok(existsSync(new URL(`../sounds/${f}.mp3`, import.meta.url)));
});
