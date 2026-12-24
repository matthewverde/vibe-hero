import test from 'node:test';
import assert from 'node:assert/strict';
import { writeMusic, layRows, beamGroups, firstValue } from '../src/notation.js';

const FOUR = [{ pos: 0, num: 4, den: 4 }];
// notes: [position, length held] in quarter notes. Written out like "1 .5 r1 r2": r = rest, ~ = held on, . = dotted, t = triplet
const music = (list, signatures = FOUR) => writeMusic({ notes: list.map(([pos, hold = 0]) => ({ pos, hold })), signatures });
const text = bars => bars.map(b => b.items.map(i => ({ rest: 'r', tie: '~', note: '' })[i.type] + (i.bars ? `${i.bars}bars` : i.whole ? 'bar' : i.size + (i.dot ? 'd' : '') + (i.triplet ? 't' : ''))).join(' ')).join(' | ');

test('notes get the value of the time until the next one', () => {
  assert.equal(text(music([[0], [1], [1.5], [2], [2.25], [2.5], [3]])), '1 0.5 0.5 0.25 0.25 0.5 1');
  assert.equal(text(music([[0], [0.75], [1], [4 / 3], [5 / 3], [2]])), '0.5d 0.25 0.5t 0.5t 0.5t 1 r1');
});

test('silence becomes rests, and silent bars are counted together', () => {
  assert.equal(text(music([[0], [3]])), '1 r1 r1 1');
  assert.equal(text(music([[0.5], [2.5]])), 'r0.5 0.5 r1 r0.5 0.5 r1');
  assert.equal(text(music([[0], [12]])), '1 r1 r2 | r2bars | 1 r1 r2');
  assert.equal(text(music([[16]])), 'r4bars | 1 r1 r2');
});

test('held notes are written longer, and tied across bars', () => {
  assert.equal(text(music([[0, 1.75], [2, 1.75]])), '2 2');
  assert.equal(text(music([[0, 3.8]])), '4');
  assert.equal(text(music([[3, 2.9], [6]])), 'r2 r1 1 | ~2 1 r1');
});

test('other time signatures, and changes between them', () => {
  assert.equal(text(music([[0], [3]], [{ pos: 0, num: 3, den: 4 }])), '1 r1 r1 | 1 r1 r1');
  const bars = music([[0], [4], [7]], [{ pos: 0, num: 4, den: 4 }, { pos: 4, num: 3, den: 4 }]);
  assert.deepEqual(bars.map(b => [b.num, b.changed]), [[4, false], [3, true], [3, false]]);
});

test('every bar adds up, and every note is written once, however odd the chart', () => {
  let seed = 5; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let round = 0; round < 60; round++) {
    const notes = []; let pos = 0;
    for (let i = 0; i < 150; i++) {
      const gap = [0.125, 0.25, 1 / 3, 1 / 6, 0.5, 0.75, 1, 1.5, 2 / 3, 3, 9, 1 / 12, 0.19][Math.floor(random() * 13)];
      notes.push([pos, random() < 0.3 ? gap * random() : 0]); pos += gap;
    }
    const bars = music(notes, [{ pos: 0, num: 4, den: 4 }, { pos: 40, num: 7, den: 8 }, { pos: 61, num: 6, den: 8 }]);
    assert.deepEqual(bars.flatMap(b => b.items.filter(i => i.type === 'note').map(i => i.index)), notes.map((_, i) => i));
    for (const width of [7, 16]) {
      const rows = layRows(bars, width);
      assert.deepEqual(rows.flatMap(r => r.items.filter(i => i.type === 'note').map(i => i.index)), notes.map((_, i) => i));
      for (const r of rows) {
        assert.ok(r.items.every((x, i) => !i || x.x > r.items[i - 1].x) && r.items.at(-1).x < width, 'in order and on the page');
        for (const x of r.lines) assert.ok(x <= width + 1e-6);
      }
    }
  }
  for (const [notes, count] of [[Array.from({ length: 32 }, (_, i) => [i / 4]), 192], [Array.from({ length: 24 }, (_, i) => [i / 3]), 192]])
    for (const b of music(notes)) assert.equal(b.items.reduce((n, i) => n + i.length, 0), count);
});

test('short notes in the same beat are joined', () => {
  const [row] = layRows(music([[0], [0.5], [1], [1.25], [1.5], [2], [3], [3.5]]), 40);
  assert.deepEqual(beamGroups(row.items).map(g => g.map(i => i.index)), [[0, 1], [2, 3, 4], [6, 7]]);
});

test('values for awkward lengths', () => {
  assert.equal(firstValue(48, 0).size, 1);
  assert.equal(firstValue(64, 0).triplet, true);
  assert.equal(firstValue(2, 0), null);
});
