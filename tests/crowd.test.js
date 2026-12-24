import test from 'node:test';
import assert from 'node:assert/strict';
import { Crowd, MOODS, loudness, applause, swell, partEnds, Shouters } from '../src/crowd.js';
import { existsSync } from 'node:fs';
import { SHOUTS, LOOPS } from '../src/shouts.js';
import { Modifiers } from '../src/modifiers.js';

// Plays n notes, hitting `share` of them evenly spread. Returns the crowd.
const play = (share, n, crowd = new Crowd()) => { for (let i = 0, x = 0; i < n; i++) { x += share; crowd.add(x >= 1 - 1e-9 ? 1 : 0); if (x >= 1 - 1e-9) x--; } return crowd; };

test('the crowd starts restless, and stays so while the playing is just good enough', () => {
  assert.equal(new Crowd().mood.id, 'restless');
  const c = new Crowd();
  for (let i = 0; i < 300; i++) { play(0.7, 10, c); assert.equal(c.mood.id, 'restless'); }
  assert.ok(loudness(0.5).talk < 0.4 && loudness(0.5).boo === 0);
});

test('it reacts to how well the player does', () => {
  assert.equal(play(0.8, 200).mood.id, 'listening');
  assert.equal(play(1, 60).mood.id, 'hooked');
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

test('a hooked crowd forgives more, and one miss does not end the party', () => {
  const c = play(1, 200); c.add(0); assert.notEqual(c.mood.id, 'restless');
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

test('the better the playing, the quieter the crowd, and it cheers harder for each part', () => {
  assert.deepEqual(loudness(1), { talk: 0.15, boo: 0 }); assert.deepEqual(loudness(0), { talk: 1, boo: 1 });
  for (let e = 0.01; e <= 1; e += 0.01) {
    const now = loudness(e), worse = loudness(e - 0.01);
    assert.ok(now.talk <= worse.talk && now.boo <= worse.boo && applause(e) >= applause(e - 0.01));
  }
  assert.equal(applause(0.5), 0); assert.ok(applause(0.7) > 0.3 && applause(1) === 1);
  assert.equal(MOODS.length, 5);
});

test('cheering builds up and dies down over 5 to 11 seconds', () => {
  assert.equal(swell(1, () => 0).seconds, 5); assert.equal(swell(1, () => 1).seconds, 11);
  const { cheer, nuts } = swell(0.8);
  for (const c of [cheer, nuts]) {
    assert.ok(c[0] === 0 && c.at(-1) === 0 && Math.max(...c) === c[32]);
    for (let i = 1; i <= 32; i++) assert.ok(c[i] > c[i - 1] && c[i] - c[i - 1] < 0.06 && Math.abs(c[i] - c[64 - i]) < 1e-9);
  }
  assert.equal(Math.max(...swell(0.45).nuts), 0);          // only a really good part drives them wild
});

test('they cheer when a part of the song ends, but not for short or empty ones, or just before the end', () => {
  const notes = Array.from({ length: 121 }, (_, i) => ({ time: i / 2 })), at = (...t) => t.map(time => ({ time }));   // 60 seconds
  const beats = Array.from({ length: 121 }, (_, i) => ({ time: i / 2, measure: i % 4 === 0 }));
  assert.deepEqual(partEnds({ sections: at(0, 15, 18, 30, 57), beats }, notes), [15, 30]);
  assert.deepEqual(partEnds({ sections: at(0, 20, 40), beats }, notes.filter(n => n.time < 20 || n.time > 39)), [20]);
  assert.deepEqual(partEnds({ sections: [], beats }, notes), [16, 32, 48]);
  assert.deepEqual(partEnds({ sections: [], beats: [] }, []), []);
});

test('a Live Show is the default, and casual play lasts for the session and leaves scores and rules alone', () => {
  const data = {}, store = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }, m = new Modifiers(store);
  assert.equal(m.casual, false); assert.equal(m.summary, '');
  m.setCasual(true); m.toggle('nostrum');
  const again = new Modifiers(store);
  assert.deepEqual([again.casual, again.summary, again.label('Easy')], [true, 'Casual, No strumming', 'Easy + No strumming']);
  again.setCasual(false); assert.equal(new Modifiers(store).summary, 'No strumming');
});

// What is shouted in a minute at this energy: how often each.
const minute = energy => { const s = new Shouters(), out = {}; for (let t = 0; t < 60; t += 0.02) { const w = s.next(t, energy); if (w) out[w] = (out[w] ?? 0) + 1; } return out; };
const total = o => Object.values(o).reduce((a, b) => a + b, 0);

test('during the music only angry people shout, more often the angrier they are', () => {
  assert.deepEqual(minute(0.5), {}); assert.deepEqual(minute(1), {});
  assert.deepEqual(Object.keys(minute(0)).sort(), ['boo', 'out', 'suck']);
  const s = new Shouters(); for (let i = 0; i < 20; i++) assert.ok(['hell', 'rockon', 'yourock'].includes(s.pick(0.8)));
  assert.ok(total(minute(0.02)) > total(minute(0.35)) * 1.5);
  assert.ok(total(minute(0)) < 30);   // more was distracting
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
  for (const f of [...Object.keys(LOOPS), 'shouts']) assert.ok(existsSync(new URL(`../sounds/${f}.mp3`, import.meta.url)));
});
