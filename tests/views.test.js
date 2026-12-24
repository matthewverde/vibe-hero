import test from 'node:test';
import assert from 'node:assert/strict';
import { Pile, ROWS, CLEARS } from '../src/pile.js';
import { planRoad, shapeRoad } from '../src/road.js';
import { planPhrases, phraseAt } from '../src/phrases.js';
import { VIEWS, findView } from '../src/views.js';

const pileOf = results => {
  const notes = results.map(([state, mask = 1], i) => ({ state, mask, time: i })), pile = new Pile();
  return { pile, engine: { notes, next: notes.length } };
};
const hits = n => Array.from({ length: n }, () => ['hit']);

test('the classic highway is the default view', () => {
  for (const id of [null, undefined, 'gone']) assert.equal(findView(id).id, 'highway');
  assert.equal(new Set(VIEWS.map(v => v.id)).size, VIEWS.length);
});

test('missed notes pile up in the columns of their frets', () => {
  const { pile, engine } = pileOf([['missed', 0b101], ['hit'], ['missed', 1], ['missed', 0]]);
  pile.update(engine);
  assert.deepEqual(pile.columns.map(c => c.length), [2, 0, 1, 0, 0]);
});

test('hits in a row clear the bottom line, and a miss starts the count again', () => {
  const { pile, engine } = pileOf([['missed'], ['missed'], ...hits(CLEARS - 1), ['missed'], ...hits(CLEARS)]);
  engine.next = 2 + CLEARS;
  assert.equal(pile.update(engine), 0);
  assert.equal(pile.columns[0].length, 3);
  engine.next = engine.notes.length;
  assert.equal(pile.update(engine), 1);
  assert.deepEqual(pile.columns[0].map(b => b.time), [1, 2 + CLEARS - 1]);
});

test('the pile never grows past its top, and keeps the newest misses', () => {
  const { pile, engine } = pileOf(Array.from({ length: 50 }, () => ['missed', 0b11]));
  pile.update(engine);
  assert.equal(pile.columns[0].length, ROWS);
  assert.equal(pile.columns[0].at(-1).time, 49);
});

// A long song that changes as abruptly as possible, at different speeds.
const song = bar => {
  const beats = Array.from({ length: 400 }, (_, i) => ({ time: i * bar / 4, measure: i % 4 === 0 })), notes = [];
  for (let b = 0; b < 100; b++) for (let i = 0, n = [1, 16, 0, 8][b * 7 % 4]; i < n; i++) notes.push({ time: (b + i / n) * bar, mask: b % 3 ? 1 : 16 });
  return { beats, notes, sections: [] };
};

test('the road never bends near the frets, and no hill hides notes', () => {
  for (const bar of [0.9, 2, 5]) {
    const plan = planRoad(song(bar));
    let highest = 0, widest = 0;
    for (let t = -3; t < bar * 100 + 3; t += 0.05) {
      const shape = shapeRoad(plan, t, 9);
      for (const p of shape.slice(0, 7)) assert.ok(Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) < 1e-9);
      for (const x of [-2.9, 0, 2.9]) {
        let before = -Infinity;
        shape.forEach((p, i) => {
          const sight = (p.y - p.z * x - 5.2) / (i * 0.6 + 5.4);
          assert.ok(sight > before, `hidden at bar ${bar}, t ${t.toFixed(2)}, x ${x}, point ${i}`);
          assert.ok(sight < 0.14, 'above the top of the screen');
          before = sight; highest = Math.max(highest, Math.abs(p.y)); widest = Math.max(widest, Math.abs(p.x));
        });
      }
    }
    assert.ok(highest > 1, `height ${highest}`);
    assert.ok(widest > 1 && widest < 12, `width ${widest}`);
  }
});

test('the road is flat without a song, and copes with very short ones', () => {
  assert.ok(shapeRoad(null, 5, 9).every(p => !p.x && !p.y && !p.z));
  assert.equal(planRoad({ beats: [{ time: 0, measure: true }], notes: [{ time: 0, mask: 1 }] }), null);
  const tiny = planRoad({ beats: [{ time: 0, measure: true }, { time: 0.01, measure: true }], notes: [{ time: 0, mask: 1 }] });
  assert.ok(shapeRoad(tiny, 0, 9).every(p => Number.isFinite(p.x + p.y + p.z)));
});

test('phrases follow each other without gaps, and are never too short or long to read', () => {
  for (const beat of [0.2, 0.476, 0.6, 1.3, 2.5]) {
    const beats = Array.from({ length: 200 }, (_, i) => ({ time: 1 + i * beat, measure: i % 4 === 0 })), phrases = planPhrases(beats);
    assert.equal(phrases[0].start, 1);
    assert.ok(phrases.at(-1).end >= beats.at(-1).time);
    phrases.slice(0, -1).forEach((p, i) => {
      assert.equal(p.end, phrases[i + 1].start);
      assert.ok(p.end - p.start >= 1.79 && p.end - p.start < 4 + beat, `${p.end - p.start} s at ${beat}`);
      assert.equal(phraseAt(phrases, p.start), i);         // a note on the first beat belongs to the new phrase
      assert.equal(phraseAt(phrases, p.end - 0.02), i);
    });
  }
  assert.equal(phraseAt(planPhrases([]), 5), 0);
});
