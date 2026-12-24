import test from 'node:test';
import assert from 'node:assert/strict';
import { Modifiers, MODIFIERS } from '../src/modifiers.js';
import { Engine } from '../src/engine.js';
import { LeadEngine } from '../src/lead.js';
import { Scores } from '../src/scores.js';
import { replay } from '../tools/replay.js';

const storage = (data = {}) => ({ data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } });
const with_ = id => { const m = new Modifiers(storage()); m.toggle(id); return m; };
const N = (time, mask, kind = 'strum', len = 0) => ({ time, mask, kind, len });
const play = (id, notes) => { const m = with_(id), e = new Engine(m.apply(notes), {}, m.rules); e.setFrets(0, 0); return e; };

test('modifiers stay on until removed, and opposites replace each other', () => {
  const store = storage(), m = new Modifiers(store);
  assert.deepEqual([m.names, m.label('Easy'), m.rules], ['', 'Easy', {}]);
  m.toggle('nostrum');
  assert.equal(new Modifiers(store).label('Easy'), 'Easy + No strumming');
  m.toggle('onlystrum'); assert.equal(m.names, 'Only strumming');
  m.toggle('onlystrum'); assert.equal(new Modifiers(store).names, '');
  for (const bad of ['{oops', '5', '["gone"]', 'null']) assert.equal(new Modifiers(storage({ modifiers: bad })).names, '');
  const notes = [N(1, 1)]; assert.equal(m.apply(notes), notes);   // nothing on: nothing changes
});

test('modifiers leave the song itself alone', () => {
  const notes = [N(1, 0), N(2, 6, 'hopo', 1)], copy = structuredClone(notes);
  for (const { id } of MODIFIERS) with_(id).apply(notes);
  assert.deepEqual(notes, copy);
});

test('no strumming: every note is played by the frets', () => {
  const e = play('nostrum', [N(1, 1), N(1.5, 4), N(2, 4), N(2.5, 3), N(3, 1), N(3.5, 0)]);
  e.setFrets(1, 1.01); e.setFrets(4, 1.5);
  e.setFrets(0, 1.8); e.setFrets(4, 1.98);                 // the same note again: lifted and pressed
  e.setFrets(1, 2.48); e.setFrets(3, 2.5); e.setFrets(1, 3); // a chord one finger at a time, then a pull-off
  e.setFrets(0, 3.3); e.setFrets(1, 3.5);                  // open notes are green
  assert.equal(e.hits, 6); assert.equal(e.errors.length, 6);
  assert.ok(Math.abs(e.errors[0] - 0.01) < 1e-9 && Math.abs(e.errors[2] + 0.02) < 1e-9);
});

test('no strumming: a miss needs no strum to recover, and the strum bar does nothing', () => {
  const e = play('nostrum', [N(1, 1), N(2, 2)]);
  e.strum(0.5); e.update(1.2); assert.equal(e.next, 1);
  e.strum(1.5); e.setFrets(2, 2); assert.equal(e.hits, 1); assert.equal(e.overstrums, 0);
});

test('no strumming: holding a fret does not play it twice', () => {
  const e = play('nostrum', [N(1, 1), N(1.5, 1)]);
  e.setFrets(1, 1); e.update(1.7);
  assert.deepEqual([e.hits, e.next], [1, 2]);
});

test('only strumming: frets never matter', () => {
  const e = play('onlystrum', [N(1, 1), N(1.5, 6, 'hopo'), N(2, 0, 'strum', 1), N(4, 8, 'tap')]);
  e.strum(1); e.setFrets(5, 1.2); e.update(1.45); assert.equal(e.hits, 1);   // changing frets plays nothing
  e.strum(1.5); e.strum(2); e.setFrets(31, 2.5); e.update(3.2);
  assert.equal(e.notes[2].held, 1); e.strum(4.02);
  assert.equal(e.hits, 4); assert.equal(e.overstrums, 0);
  e.strum(4.5); e.update(5); assert.equal(e.overstrums, 1);                  // extra strums still count against you
});

const lead = (id, notes, from) => { const m = with_(id), e = new LeadEngine(m.apply(notes), {}, from, m.rules); e.setFrets(0, 0); return e; };
test('you lead without strumming: pressing leads the song, lifting does not', () => {
  const e = lead('nostrum', [N(2, 16), N(3, 1), N(4, 1), N(5, 2)], 1.5);
  e.setFrets(16, 1.4); assert.equal(e.next, 0);            // still counting in
  e.setFrets(0, 1.45); e.strum(1.9); assert.equal(e.next, 0);
  e.setFrets(16, 2); assert.equal(e.next, 1);
  e.setFrets(0, 2.2); e.update(2.4); assert.equal(e.wrong, 0); assert.equal(e.next, 1);
  e.setFrets(1, 2.6); assert.equal(e.next, 2); assert.ok(Math.abs(e.last + 0.4) < 1e-9);
  e.setFrets(0, 3.05); e.setFrets(1, 3.1); assert.equal(e.next, 2);          // too far ahead
  e.update(4.05); e.setFrets(0, 4.2); assert.equal(e.next, 3);               // but it counts if it's still held as the note arrives
  e.setFrets(8, 5); e.update(5.1); assert.ok(e.done); assert.equal(e.wrong, 1);
});

test('you lead with only strumming: every strum is right', () => {
  const e = lead('onlystrum', [N(2, 16), N(3, 3)], 1.5);
  e.setFrets(4, 1.8); e.strum(2); e.setFrets(1, 2.5); e.strum(3.3);
  assert.ok(e.done); assert.equal(e.wrong, 0);
});

test('scores with modifiers are kept apart', () => {
  const s = new Scores(storage()), m = with_('onlystrum');
  s.add('A', 'Hard', 9, { score: 100 }); s.add('A', m.label('Easy'), 9, { score: 900 });
  assert.deepEqual(s.best('A'), { score: 100, difficulty: 'Hard' });
  assert.deepEqual(s.best('A', m.names), { score: 900, difficulty: 'Easy' });
  assert.equal(s.best('A', 'No strumming'), null);
});

test('replaying a run keeps its modifiers', () => {
  const info = { notes: [[1, 0, 'strum', 0]], frets: 0, rules: with_('onlystrum').rules };
  assert.equal(replay({ info, inputs: [{ song: 0.5, source: 'guitar', now: 1 }, { song: 1, source: 'guitar', now: 33 }], end: 2 }).hits, 1);
});
