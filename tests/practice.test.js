import test from 'node:test';
import assert from 'node:assert/strict';
import { partsOf, hardestPart, trickyBars, faster, within, clockTime, Hardest, Progress } from '../src/practice.js';
import { stretch } from '../src/stretch.js';
import { Engine } from '../src/engine.js';

const beats = Array.from({ length: 240 }, (_, i) => ({ time: i * 0.5, measure: i % 4 === 0 }));   // bars of 2 s, 120 s in all
const notes = Array.from({ length: 220 }, (_, i) => ({ time: 4 + i * 0.5, mask: 1, len: 0 }));
const song = { beats, end: 114, sections: [['Intro', 0], ['Verse', 12], ['Chorus', 60], ['Bridge', 80], ['End', 112]].map(([name, time]) => ({ name, time })) };

test('every note is in exactly one part, and no part is long or tiny', () => {
  for (const s of [song, { ...song, sections: [] }, { beats: [], end: 114 }]) {
    const parts = partsOf(s, notes);
    assert.equal(parts.reduce((n, p) => n + p.notes, 0), notes.length);
    parts.slice(1).forEach((p, i) => assert.equal(p.from, parts[i].to));
    if (s.beats.length) for (const p of parts) assert.ok(p.to - p.from >= 5 && p.to - p.from <= 25, `${p.name}: ${p.to - p.from}`);
  }
  assert.deepEqual(partsOf(song, notes).map(p => p.name), ['Intro', 'Verse (1 of 3)', 'Verse (2 of 3)', 'Verse (3 of 3)', 'Chorus', 'Bridge (1 of 2)', 'Bridge (2 of 2)']);
  assert.deepEqual(partsOf(song, []), []);
});

test('a note just before the bar line belongs to the part that starts there', () => {
  assert.equal(within([{ time: 11.98 }, { time: 19.98 }], { from: 12, to: 20 }).length, 1);
});

test('the hardest part has the largest share of misses among the notes that were reached', () => {
  const parts = partsOf(song, notes), play = miss => notes.map((n, i) => ({ ...n, state: miss(n, i) }));
  assert.equal(hardestPart(parts, play(n => n.time > 60 && n.time < 70 ? 'missed' : 'hit')).name, 'Chorus');
  assert.equal(hardestPart(parts, play(n => n.time >= 70 ? 'waiting' : n.time > 13 && n.time < 16 ? 'missed' : 'hit')).name, 'Verse (1 of 3)');
  assert.equal(hardestPart(parts, play(() => 'hit')), null);
  assert.equal(hardestPart(parts, play((n, i) => i === 5 ? 'missed' : 'hit')), null);
});

test('it is remembered per song and difficulty, and forgotten after a clean run', () => {
  const data = {}, storage = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  new Hardest(storage).set({ from: 12, missed: 5, reached: 9 }, 'A', 'Hard', 200);
  const h = new Hardest(storage);
  assert.equal(h.get('A', 'Hard', 200).from, 12); assert.equal(h.get('A', 'Easy', 200), null);
  h.set(null, 'A', 'Hard', 200); assert.equal(new Hardest(storage).get('A', 'Hard', 200), null);
  assert.equal(new Hardest({ getItem: () => 'broken{' }).get('A', 'Hard', 200), null);
});

test('times read like a clock', () => { assert.equal(clockTime(65.9), '1:05'); assert.equal(clockTime(-2), '0:00'); });

test('the tricky bars are the few where most misses happened', () => {
  const part = { from: 60, to: 80 }, play = miss => notes.map(n => ({ ...n, state: miss(n) ? 'missed' : 'hit' }));
  const bit = trickyBars(song, part, play(n => n.time >= 68 && n.time < 71));
  assert.ok(bit.from <= 68 && bit.to >= 71 && bit.to - bit.from === 6); assert.equal(bit.missed, 6); assert.equal(bit.name, `Bars ${bit.from / 2 + 1} to ${bit.from / 2 + 3}`);
  assert.equal(trickyBars(song, part, play(n => n.time % 2 === 0)), null);
  assert.equal(trickyBars(song, part, play(() => false)), null);
});

test('it speeds up only after a good try, and never past full speed', () => {
  assert.equal(faster(70, 95), 80); assert.equal(faster(70, 89), 70); assert.equal(faster(100, 100), 100);
});

test('progress keeps the best result at the fastest speed', () => {
  const data = {}, storage = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }, part = { from: 1, to: 9 }, p = new Progress(storage);
  p.add({ speed: 70, percent: 95 }, 'A', 'Hard', part); p.add({ speed: 100, percent: 60 }, 'A', 'Hard', part); p.add({ speed: 80, percent: 99 }, 'A', 'Hard', part); p.add({ speed: 100, percent: 50 }, 'A', 'Hard', part);
  assert.deepEqual(new Progress(storage).get('A', 'Hard', part), { speed: 100, percent: 60 });
});

test('slowed music keeps its pitch, its beat and its loudness', async () => {
  const rate = 44100, tone = Float32Array.from({ length: rate * 4 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 220 * i / rate));
  const click = new Float32Array(rate * 4); for (const at of [1, 2, 3]) for (let i = 0; i < 400; i++) click[at * rate + i] = Math.sin(i) * Math.exp(-i / 80);
  for (const speed of [0.5, 0.7, 0.9]) {
    const [a] = await stretch([tone], rate, speed), [b] = await stretch([click], rate, speed);
    assert.equal(a.length, Math.ceil(rate * 4 / speed));
    const middle = a.subarray(rate, rate * 3); let ups = 0, peak = 0;
    for (let i = 1; i < middle.length; i++) { if (middle[i - 1] < 0 && middle[i] >= 0) ups++; peak = Math.max(peak, Math.abs(middle[i])); }
    assert.ok(Math.abs(ups / 2 - 220) < 3, `${ups / 2} Hz at ${speed}`); assert.ok(peak > 0.45 && peak < 0.55, `loudness ${peak}`);
    for (const at of [1, 2, 3]) { let top = 0, where = 0; for (let i = Math.floor((at / speed - 0.2) * rate); i < (at / speed + 0.2) * rate; i++) if (Math.abs(b[i]) > top) { top = Math.abs(b[i]); where = i / rate; } assert.ok(Math.abs(where - at / speed) < 0.02, `click ${at} at ${where}, should be ${at / speed}`); }
  }
});

test('timing errors are measured in real time when slowed down', () => {
  const e = new Engine([{ time: 1, mask: 1, kind: 'strum', len: 0 }], {}, { speed: 0.5, window: 0.035 });
  e.setFrets(1, 0.5); e.strum(1.02); assert.equal(e.hits, 1); assert.ok(Math.abs(e.notes[0].error - 0.04) < 1e-9);
});
