import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, matches } from '../src/engine.js';

const N = (time, mask, kind = 'strum', len = 0) => ({ time, mask, kind, len });

test('fret matching', () => {
  assert.ok(matches(0b00101, 0b00100));   // single, lower fret also held
  assert.ok(!matches(0b01100, 0b00100));  // higher fret held
  assert.ok(!matches(0b00111, 0b00011));  // chords are exact
  assert.ok(matches(0, 0)); assert.ok(!matches(1, 0));
});

test('strum hit, timing window, and miss', () => {
  const e = new Engine([N(1, 1), N(2, 2)]);
  e.setFrets(1, 0.5); e.strum(1.06);
  assert.equal(e.hits, 1);
  e.setFrets(2, 1.5); e.strum(1.9); e.update(1.98); // too early: overstrum
  assert.equal(e.overstrums, 1);
  e.update(2.08);
  assert.equal(e.notes[1].state, 'missed');
});

test('strum just before fretting still counts', () => {
  const e = new Engine([N(1, 4)]);
  e.strum(0.99); e.setFrets(4, 1.02); e.update(1.5);
  assert.equal(e.hits, 1); assert.equal(e.overstrums, 0);
});

test('hammer-on needs a streak; tap does not; strumming one is not punished', () => {
  const e = new Engine([N(1, 1), N(1.1, 2, 'hopo'), N(3, 4, 'hopo'), N(4, 8, 'tap')]);
  e.setFrets(1, 0.9); e.strum(1); e.setFrets(2, 1.1);
  assert.equal(e.hits, 2);
  e.strum(1.12); e.update(1.5);
  assert.equal(e.overstrums, 0);
  e.strum(2); e.update(2.5);              // break the streak
  e.setFrets(4, 3); e.update(3.5);
  assert.equal(e.notes[2].state, 'missed');
  e.setFrets(8, 3.8);                     // held early, taken when the note arrives
  assert.equal(e.hits, 2);
  e.update(4.001);
  assert.equal(e.hits, 3);
});

test('holding one fret cannot play repeated notes without strumming', () => {
  const e = new Engine([N(1, 1), N(1.1, 1, 'hopo')]);
  e.setFrets(1, 0.9); e.strum(1); e.update(1.3);
  assert.equal(e.hits, 1);
});

test('sustain scores while held and stops on release', () => {
  const e = new Engine([N(1, 1, 'strum', 2)]);
  e.setFrets(1, 0.9); e.strum(1); e.update(1.5); e.update(2);
  assert.ok(Math.abs(e.score - 100) < 1e-6, String(e.score));
  e.setFrets(0, 2); e.update(3);
  assert.ok(Math.abs(e.score - 100) < 1e-6);
  assert.equal(e.notes[0].sustaining, false);
});

test('multiplier rises every 10 notes to 4x', () => {
  const e = new Engine(Array.from({ length: 40 }, (_, i) => N(i + 1, 1)));
  e.setFrets(1, 0.5);
  for (let i = 1; i <= 40; i++) e.strum(i);
  assert.equal(e.streak, 40); assert.equal(e.multiplier, 4);
});

test('notes and chords can be played while an earlier note is held', () => {
  const e = new Engine([N(1, 8, 'strum', 3), N(2, 1), N(3, 0b00101)]);
  e.setFrets(8, 0.9); e.strum(1);
  e.setFrets(0b01001, 1.9); e.strum(2);           // blue held, green below it
  e.setFrets(0b01101, 2.9); e.strum(3);           // blue held, green+yellow chord
  assert.equal(e.hits, 3); assert.equal(e.overstrums, 0);
  assert.ok(e.notes[0].sustaining);
  const wrong = new Engine([N(1, 1), N(2, 1)]);
  wrong.setFrets(1, 0.9); wrong.strum(1);
  wrong.setFrets(0b01001, 1.9); wrong.strum(2); wrong.update(2.2);  // nothing held: still wrong
  assert.equal(wrong.hits, 1);
});

test('fretting a hammer-on early leaves its whole window free to strum', () => {
  const e = new Engine([N(1, 1), N(1.5, 2, 'hopo')]);
  e.setFrets(1, 0.9); e.strum(1);
  e.setFrets(2, 1.44); e.strum(1.55); e.update(1.8);
  assert.equal(e.hits, 2); assert.equal(e.overstrums, 0);
});

test('average timing counts every strum meant for a note, including ones that missed', () => {
  const e = new Engine([N(1, 1), N(2, 1), N(3, 1), N(3.2, 2, 'hopo')]);
  assert.equal(e.averageError, null);
  e.setFrets(1, 0.5); e.strum(1.03); e.strum(1.9);    // 30 ms late, then 100 ms early: too early to hit
  e.update(2.5);
  assert.deepEqual([e.hits, e.errors.length], [1, 2]);
  assert.ok(Math.abs(e.averageError + 0.035) < 1e-9);
  e.setFrets(4, 2.6); e.strum(2.95); e.update(3.05);  // wrong frets: says nothing about timing
  assert.equal(e.errors.length, 2);
  e.setFrets(1, 3.05); e.strum(3.05); e.setFrets(2, 3.16);
  assert.deepEqual([e.hits, e.errors.length], [3, 3]);        // the hammer-on isn't counted
});

test('chords can be hammered on and pulled off, and canSkipStrum tells the truth', () => {
  const e = new Engine([N(1, 1), N(1.15, 0b101, 'hopo'), N(1.3, 1, 'hopo'), N(2, 2), N(2.15, 0b110, 'hopo'), N(2.3, 2, 'hopo')]);
  e.setFrets(1, 0.9); e.strum(1); e.setFrets(0b101, 1.15); e.setFrets(1, 1.3);
  assert.equal(e.hits, 3);
  assert.ok(e.canSkipStrum(e.notes[4]));          // fine as long as the note before it is hit
  e.setFrets(2, 1.9); e.update(2.1);              // but it is not strummed: streak lost
  assert.ok(!e.canSkipStrum(e.notes[4]));
  e.setFrets(0b110, 2.15); assert.equal(e.hits, 3);
  e.strum(2.16); assert.equal(e.hits, 4);
  assert.ok(e.canSkipStrum(e.notes[5]));          // back on after one strum
  e.setFrets(2, 2.3); assert.equal(e.hits, 5);
});

test('breakdown puts every note in one group', () => {
  const times = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const e = new Engine([...times.map(t => N(t, 1)), N(9.2, 2, 'hopo'), N(10, 4), N(10.2, 2, 'hopo')]);
  const strum = (t, frets) => { e.setFrets(frets, t - 0.01); e.strum(t); e.update(t + 0.06); };
  strum(1.01, 1); strum(1.95, 1); strum(3.05, 1);     // perfect, slightly early, slightly late
  strum(3.9, 1); strum(5.1, 1); strum(6.02, 4);       // too early, too late, wrong frets
  strum(6.95, 4); strum(7.05, 1);                     // wrong, then right in time: a hit
  e.setFrets(0, 7.5); e.update(8.5);                  // 8 is not played
  strum(9, 1); e.setFrets(2, 9.2);                    // hammer-on
  e.setFrets(0, 9.5); e.update(10.15); e.setFrets(2, 10.2); e.update(11); // 10 not played, so the next needed a strum
  assert.deepEqual(e.breakdown, { perfect: 2, slightlyEarly: 1, slightlyLate: 2, withoutStrum: 1,
    missedEarly: 1, missedLate: 1, missedFrets: 1, missedUnstrummed: 1, missedSkipped: 2 });
});

test('moving the whammy bar on a held note earns 25% more; holding it still or using it elsewhere earns nothing', () => {
  const play = position => {
    const e = new Engine([N(1, 1, 'strum', 2)]);
    e.setFrets(1, 0.5);
    for (let t = 0.504; t < 1; t += 0.004) e.setWhammy(position(t), t);
    e.strum(1);
    for (let t = 1.004; t < 3.1; t += 0.004) e.setWhammy(position(t), t);
    return e;
  };
  const still = play(() => 0), wiggle = play(t => Math.round(4.5 + 4.5 * Math.sin(t * 25)) / 9);
  assert.equal(Math.round(still.score), 150);                  // 50 for the note, 100 for holding it
  assert.ok(Math.abs(wiggle.score - 175) < 0.5, String(wiggle.score));
  assert.ok(Math.abs(wiggle.whammyPoints - 25) < 0.5);
  assert.equal(Math.round(play(() => 1).score), 150);          // pressed the whole time
  assert.equal(Math.round(play(t => Math.round(t * 50) % 2 / 9).score), 150); // trembling
  assert.equal(Math.round(play(t => t < 0.6 ? 1 : 1).whammyPoints), 0);
});

test('recent timing covers the last 30 strums; shares cover the whole song and count notes, not time', () => {
  const at = i => i < 40 ? i + 1 : 1000 + i;          // 40 notes, a very long gap, then 20 more
  const e = new Engine(Array.from({ length: 60 }, (_, i) => N(at(i), 1)));
  e.setFrets(1, 0);
  for (let i = 0; i < 60; i++) e.strum(at(i) + (i < 30 ? -0.04 : i < 45 ? 0 : 0.04));
  assert.equal(e.hits, 60);
  assert.ok(Math.abs(e.recentError - 0.02) < 1e-9);   // 15 on time and 15 late
  assert.ok(Math.abs(e.averageError + 0.01) < 1e-9);
  assert.deepEqual(e.timingShares, { early: 50, onTime: 25, late: 25 });
  assert.deepEqual(new Engine([]).timingShares, { early: 0, onTime: 100, late: 0 });
});
