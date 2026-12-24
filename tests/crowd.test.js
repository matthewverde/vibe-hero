import test from 'node:test';
import assert from 'node:assert/strict';
import { Crowd, MOODS, loudness } from '../src/crowd.js';
import { roar, ROARS, RATE, LOOP } from '../src/roar.js';
import { Modifiers } from '../src/modifiers.js';

// Plays n notes, hitting `share` of them evenly spread. Returns the crowd.
const play = (share, n, crowd = new Crowd()) => { for (let i = 0, x = 0; i < n; i++) { x += share; crowd.add(x >= 1 - 1e-9 ? 1 : 0); if (x >= 1 - 1e-9) x--; } return crowd; };

test('the crowd starts quiet, and stays quiet while the playing is just good enough', () => {
  assert.equal(new Crowd().mood.id, 'quiet');
  const c = new Crowd();
  for (let i = 0; i < 300; i++) { play(0.8, 5, c); assert.equal(c.mood.id, 'quiet'); }
  assert.deepEqual(loudness(0.5), { cheer: 0, nuts: 0, boo: 0 });
});

test('it reacts to how well the player does', () => {
  assert.equal(play(0.92, 200).mood.id, 'cheering');
  assert.equal(play(1, 60).mood.id, 'nuts');
  assert.equal(play(0.65, 200).mood.id, 'booing');
  assert.ok(!play(0.65, 2000).gone);                       // angry, but it lets the player go on
});

test('playing badly enough gets the player booed off, but not at once', () => {
  assert.ok(play(0.3, 100).gone);
  const c = new Crowd(); let misses = 0;
  while (!c.gone) { c.add(0); misses++; }
  assert.ok(misses >= 10 && misses <= 20, String(misses));
  assert.equal(c.energy, 0); c.add(1); assert.equal(c.energy, 0); // no way back
});

test('a crowd going nuts forgives more, and one miss does not end the party', () => {
  const c = play(1, 200); c.add(0); assert.notEqual(c.mood.id, 'quiet');
  let misses = 0; while (!c.gone) { c.add(0); misses++; }
  assert.ok(misses > 15);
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

test('the sounds are quick to make, even, not too loud, and loop without a click', () => {
  const began = performance.now(), made = ROARS.map(roar), took = performance.now() - began;
  assert.ok(took < 5000, `${took} ms`);
  for (const d of made) {
    assert.equal(d.length, RATE * LOOP);
    const loud = (from, to) => Math.sqrt(d.subarray(from, to).reduce((s, x) => s + x * x, 0) / (to - from)), all = loud(0, d.length);
    assert.ok(all > 0.03 && all < 0.12 && d.every(x => Math.abs(x) < 0.7));
    for (let s = 0; s < LOOP; s++) assert.ok(loud(s * RATE, (s + 1) * RATE) > all * 0.4);
    let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    assert.ok(Math.abs(d[0] - d.at(-1)) <= step);
  }
});
