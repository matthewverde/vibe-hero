import test from 'node:test';
import assert from 'node:assert/strict';
import { LeadEngine, closeness, soundOf, countIn } from '../src/lead.js';

// Plays like the game does: when the song moves to a note, time continues from there.
function player(notes) {
  let real = 0, shift = 0;                 // song time = real time - shift
  const jumps = [], e = new LeadEngine(notes.map(n => ({ len: 0, kind: 'strum', ...n })), {
    hit: (n, t, how, moved) => { if (moved) { shift = real - n.time; jumps.push(n.index); } },
  });
  const wait = seconds => { for (const end = real + seconds; real < end - 1e-9;) { real = Math.min(end, real + 0.004); e.update(real - shift); } };
  return { e, jumps, wait, frets: m => e.setFrets(m, real - shift), strum: () => e.strum(real - shift), song: () => real - shift };
}
const near = (a, b, by = 0.006) => assert.ok(Math.abs(a - b) < by, `${a} is not near ${b}`);

test('the song waits for the right note, and the delay is measured', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 1.25, mask: 2 }, { time: 1.5, mask: 2 }]);
  p.wait(1); p.frets(1); p.strum();
  p.frets(2); p.wait(1.25); p.strum();     // a quarter second was right, so this is a second late
  near(p.e.last, 1); near(p.song(), 1.25); near(p.e.waited, 1);
  assert.deepEqual(p.jumps, [1]);
  p.wait(0.25); p.strum();                 // and the next one is timed from there
  near(p.e.last, 0);
  assert.ok(p.e.done);
});

test('the song waits as long as nothing is played', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 2, mask: 4 }]);
  p.wait(60); p.frets(1);
  assert.equal(p.e.next, 0); assert.ok(p.e.waiting(p.song()));
  p.strum();
  assert.equal(p.e.next, 1); assert.equal(p.e.errors.length, 0); // the first note isn't scored
});

test('a wrong note moves the song on, for half the points', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 2, mask: 4 }, { time: 3, mask: 4 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(1); p.strum(); p.wait(0.5);
  assert.equal(p.e.next, 2); assert.equal(p.e.wrong, 1); assert.equal(p.e.notes[1].played, 1);
  assert.equal(p.e.accuracy, 0.5);
  p.frets(4); p.wait(0.5); p.strum();
  assert.equal(p.e.accuracy, 0.75); assert.equal(p.e.notes[2].played, undefined);
});

test('a wrong note that is late or early moves the song to its place too', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 2, mask: 4 }, { time: 5, mask: 4 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(3); p.strum(); near(p.song(), 2);
  p.wait(2.5); p.strum(); near(p.song(), 5);
  assert.deepEqual(p.jumps, [1, 2]);
});

test('wrong frets sound like the last time they came up', () => {
  const notes = [1, 2, 1, 4, 8, 2, 3].map((mask, index) => ({ mask, index }));
  const from = (index, frets) => soundOf(notes, index, frets).index;
  assert.equal(from(4, 1), 2); assert.equal(from(4, 2), 1); // before
  assert.equal(from(4, 3), 6);                              // not yet, so the next time
  assert.equal(from(1, 16), 4); assert.equal(from(4, 0), 2); // never: the closest fret
  assert.equal(from(5, 6), 6);                              // a chord for a chord
  assert.equal(soundOf([{ mask: 1 }], 0, 2), null);
});

test('an early note moves the song ahead', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 4, mask: 1 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(2.3); p.strum();
  near(p.e.last, -0.7); near(p.e.skipped, 0.7); near(p.song(), 4);
});

test('strums more than 0.75 seconds early do nothing, right or wrong', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 4, mask: 1 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(2.2);
  p.strum(); p.frets(2); p.strum();
  assert.equal(p.e.next, 1); assert.equal(p.e.wrong, 0); assert.equal(p.e.errors.length, 0); near(p.song(), 3.2);
  p.frets(1); p.wait(0.1); p.strum();
  assert.ok(p.e.done); near(p.e.last, -0.7);
});

test('small slips are scored without interrupting the music', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 2, mask: 1 }, { time: 3, mask: 1 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(1.05); p.strum(); p.wait(0.91); p.strum();
  assert.deepEqual(p.jumps, []);
  near(p.e.errors[0], 0.05); near(p.e.errors[1], -0.04);
  assert.deepEqual([p.e.breakdown.slightlyLate, p.e.breakdown.slightlyEarly], [1, 1]);
});

test('hammer-ons need no strum, and are not played by getting ready', () => {
  const notes = [{ time: 1, mask: 1 }, { time: 2, mask: 2, kind: 'hopo' }, { time: 2.5, mask: 4, kind: 'hopo' }, { time: 3.5, mask: 4 }];
  const p = player(notes);
  p.wait(1); p.frets(1); p.strum(); p.frets(2); p.wait(0.5);
  assert.equal(p.e.next, 1);
  p.wait(0.52); assert.equal(p.e.next, 2); assert.equal(p.e.errors.length, 0); // was ready, so not scored
  p.wait(0.7); p.frets(4);
  assert.equal(p.e.next, 3); near(p.e.last, 0.22, 0.02);
  p.strum();                               // strumming a hammer-on anyway doesn't play the next note
  assert.equal(p.e.next, 3); assert.equal(p.e.wrong, 0);
});

test('a strum just before the right frets is corrected', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 2, mask: 6, len: 1 }, { time: 4, mask: 1 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(1); p.strum();
  assert.equal(p.e.wrong, 1);
  p.wait(0.03); p.frets(2); p.frets(6);
  assert.equal(p.e.wrong, 0); assert.equal(p.e.accuracy, 1); assert.equal(p.e.next, 2);
  assert.ok(p.e.notes[1].sustaining); assert.equal(p.e.notes[1].played, undefined);
});

test('changing frets later does not correct a wrong note', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 2, mask: 2 }, { time: 4, mask: 1 }]);
  p.wait(1); p.frets(1); p.strum(); p.wait(1); p.strum(); p.wait(0.1); p.frets(2);
  assert.equal(p.e.wrong, 1);
});

test('timing points fall off steadily', () => {
  assert.equal(closeness(0.02), 1); assert.equal(closeness(-0.12), 0.5);
  assert.ok(closeness(1) < 0.01);
});

test('the count-in is one bar on the beat, ending before the first note', () => {
  const four = { signatures: [{ pos: 0, num: 4, den: 4 }], tempos: [{ pos: 0, bpm: 120 }] }, ticks = (song, pos, time) => countIn(song, { pos, time }).map(x => +x.toFixed(3));
  assert.deepEqual(ticks(four, 0, 0), [-2, -1.5, -1, -0.5]);
  assert.deepEqual(ticks(four, 8, 4), [2, 2.5, 3, 3.5]);
  assert.deepEqual(ticks(four, 0.5, 0.25), [-1.5, -1, -0.5, 0]);       // off the beat: the ticks stay on it
  assert.deepEqual(ticks({ ...four, tempos: [{ pos: 0, bpm: 60 }, { pos: 2, bpm: 120 }] }, 4, 3), [0, 1, 2, 2.5]); // follows speed changes
  assert.deepEqual(ticks({ ...four, signatures: [{ pos: 0, num: 6, den: 8 }] }, 0, 0), [-3, -2.25, -1.5, -0.75]);
  assert.equal(ticks({ ...four, signatures: [{ pos: 0, num: 3, den: 4 }] }, 3, 1.5).length, 3);
});

test('strums during the count-in do nothing', () => {
  const e = new LeadEngine([{ time: 2, mask: 1, len: 0, kind: 'strum' }], {}, 1.75);
  e.setFrets(1, 0.5); e.strum(0.5); assert.equal(e.next, 0);
  e.strum(1.9); assert.equal(e.next, 1);
});

// Green is strummed, then the second note needs no strum.
const slur = (from, to, kind = 'hopo') => {
  const p = player([{ time: 1, mask: from }, { time: 1.25, mask: to, kind }, { time: 3, mask: 1 }]);
  p.wait(1); p.frets(from); p.strum();
  return p;
};

test('a failed hammer-on moves the song on, timed from when it was tried', () => {
  const p = slur(1, 2);
  p.wait(0.28); p.frets(8); p.wait(0.05); assert.equal(p.e.next, 1);
  p.wait(0.05); assert.equal(p.e.next, 2); assert.equal(p.e.wrong, 1);
  near(p.e.last, 0.03); assert.equal(p.e.notes[1].played, 8);
  p.strum(); assert.equal(p.e.next, 2);                    // strumming it anyway isn't another note
});

test('a failed pull-off moves the song on', () => {
  const p = slur(4, 2);
  p.wait(0.25); p.frets(0); p.wait(0.15);
  assert.equal(p.e.next, 2); assert.equal(p.e.wrong, 1); assert.equal(p.e.notes[1].played, 0);
});

test('wrong frets taken early count when the note arrives', () => {
  const p = slur(1, 2);
  p.wait(0.1); p.frets(8); p.wait(0.15); assert.equal(p.e.next, 1);
  p.wait(0.1); assert.equal(p.e.next, 2); assert.equal(p.e.wrong, 1);
});

test('a very late failed hammer-on moves the song to its place', () => {
  const p = slur(1, 2);
  p.wait(1.25); p.frets(8); p.wait(0.09);
  near(p.e.last, 1); near(p.song(), 1.25, 0.02); assert.deepEqual(p.jumps, [1]);
});

test('fingers on their way are not a failed hammer-on', () => {
  let p = slur(1, 2);
  p.wait(0.25); p.frets(0); p.wait(2); assert.equal(p.e.next, 1);  // lifted, but nothing tried yet
  p.frets(2); assert.equal(p.e.next, 2); assert.equal(p.e.wrong, 0);
  p = slur(1, 12);
  p.wait(0.25); p.frets(4); p.wait(0.06); p.frets(12);             // a chord, one finger at a time
  assert.equal(p.e.next, 2); assert.equal(p.e.wrong, 0);
  p = slur(1, 2);
  p.wait(5); assert.equal(p.e.next, 1);                            // nothing played at all
});

test('in a fast run, frets for the next note never correct a failed one', () => {
  const p = player([{ time: 1, mask: 1 }, { time: 1.12, mask: 8, kind: 'hopo' }, { time: 1.24, mask: 16, kind: 'hopo' }, { time: 3, mask: 1 }]);
  p.wait(1); p.frets(1); p.strum();
  p.wait(0.12); p.frets(16); p.wait(0.11); assert.equal(p.e.next, 2);
  p.wait(0.01); p.frets(8); p.wait(0.1);
  assert.equal(p.e.next, 3); assert.equal(p.e.wrong, 2);
});

test('however carelessly a run of hammer-ons is played, trying every note is enough to get through', () => {
  let seed = 9; const random = n => (seed = seed * 16807 % 2147483647) % n;
  for (let round = 0; round < 200; round++) {
    const gap = 0.1 + random(20) / 100;
    const p = player(Array.from({ length: 12 }, (_, i) => ({ time: 1 + i * gap, mask: 1 << random(5), kind: i ? 'hopo' : 'strum' })));
    p.wait(1); p.frets(p.e.notes[0].mask); p.strum();
    let tries = 0;
    for (; !p.e.done && tries < 24; tries++) {
      let next; do next = 1 << random(5); while (next === p.e.frets);
      p.frets(next); p.wait(gap + 0.1);
    }
    assert.ok(p.e.done, `stuck at ${p.e.next} in round ${round}`);
  }
});
