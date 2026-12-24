import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChart, parseMidi, parseIni, superEasy } from '../src/chart.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('.chart: timing across tempo change, HOPOs, flags, opens, chords, sustain', () => {
  const s = parseChart(`\ufeff[Song]\r\n{\r\n  Name = "Test = Song"\r\n  Resolution = 192\r\n  Offset = 0.5\r\n}\r
[SyncTrack]\n{\n  0 = TS 3\n  0 = B 120000\n  384 = B 60000\n}
[ExpertSingle]\n{\n  0 = N 0 0\n  48 = N 1 0\n  96 = N 1 0\n  144 = N 2 0\n  144 = N 5 0\n  192 = N 0 0\n  192 = N 1 0
  240 = N 4 0\n  240 = N 6 0\n  384 = N 7 192\n  576 = N 3 0\n  576 = S 2 100\n}`);
  const n = s.tracks.Expert;
  assert.equal(s.meta.name, 'Test = Song');
  assert.deepEqual(n.map(x => x.mask), [1, 2, 2, 4, 3, 16, 0, 8]);
  assert.deepEqual(n.map(x => x.kind), ['strum', 'hopo', 'strum', 'strum', 'hopo', 'tap', 'strum', 'strum']);
  near(n[1].time, 0.125); near(n[6].time, 1); near(n[6].len, 1); near(n[7].time, 2);
  near(s.audioShift, 0.5);
  assert.deepEqual(s.beats.slice(0, 4).map(b => b.measure), [true, false, false, true]);
});

test('ini delay shifts audio the other way', () => {
  const ini = parseIni('[song]\r\nname = <color=#fff>Hi</color>\r\ndelay = 250\r\n');
  assert.equal(ini.name, 'Hi');
  near(parseChart('[ExpertSingle]\n{\n0 = N 0 0\n}', ini).audioShift, -0.25);
});

function midi(events, resolution = 480) {
  const track = evs => {
    const b = []; let last = 0;
    for (const [t, ...data] of evs) {
      let v = t - last; last = t;
      const vl = [v & 127]; while (v >>= 7) vl.unshift(v & 127 | 128);
      b.push(...vl, ...data);
    }
    b.push(0, 0xff, 0x2f, 0);
    return [77, 84, 114, 107, 0, 0, b.length >> 8, b.length & 255, ...b];
  };
  const str = s => [...s].map(c => c.charCodeAt(0));
  const bytes = [77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, 2, resolution >> 8, resolution & 255,
    ...track([[0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20], [960, 0xff, 0x51, 3, 0x0f, 0x42, 0x40]]),
    ...track([[0, 0xff, 3, 11, ...str('PART GUITAR')], ...events])];
  return new Uint8Array(bytes).buffer;
}

test('.mid: running status, velocity-0 offs, HOPO, forcing, tap and open SysEx, cutoff', () => {
  const s = parseMidi(midi([
    [0, 0x90, 96, 100], [60, 96, 0],               // green; running status + velocity 0
    [120, 97, 100], [180, 97, 0],                  // red: natural HOPO
    [240, 98, 100], [240, 102, 100], [300, 98, 0], [300, 102, 0],   // yellow, forced strum
    [480, 0x90, 96, 100], [480, 97, 100], [540, 96, 0], [540, 97, 0], // chord
    [600, 96, 100], [660, 96, 0],                  // green, was in the chord: strum
    [960, 0xf0, 8, 0x50, 0x53, 0, 0, 3, 1, 1, 0xf7], [960, 0x90, 96, 100],
    [1440, 96, 0], [1440, 0xf0, 8, 0x50, 0x53, 0, 0, 3, 1, 0, 0xf7], // open sustain
    [1920, 0x90, 104, 100], [1920, 100, 100], [1980, 100, 0], [1980, 104, 0], // tap orange
    [1920, 0x80, 1, 0],
  ].sort((a, b) => a[0] - b[0])));
  const n = s.tracks.Expert;
  assert.deepEqual(n.map(x => x.mask), [1, 2, 4, 3, 1, 0, 16]);
  assert.deepEqual(n.map(x => x.kind), ['strum', 'hopo', 'strum', 'strum', 'hopo', 'strum', 'tap']);
  near(n[1].len, 0); near(n[5].time, 1); near(n[5].len, 1); near(n[6].time, 3);
});

test('chords: hammer-on and pull-off when quick and different; strum when slow, repeated or forced', () => {
  const kinds = parseMidi(midi([
    [0, 0x90, 96, 100], [60, 96, 0],                                      // G
    [120, 96, 100], [120, 98, 100], [180, 96, 0], [180, 98, 0],           // GY: hammer-on
    [240, 96, 100], [240, 98, 100], [300, 96, 0], [300, 98, 0],           // GY again: strum
    [360, 96, 100], [420, 96, 0],                                         // G: pull-off
    [480, 97, 100], [480, 99, 100], [480, 102, 100], [540, 97, 0], [540, 99, 0], [540, 102, 0], // forced strum
    [960, 96, 100], [960, 98, 100], [1020, 96, 0], [1020, 98, 0],         // slow: strum
  ])).tracks.Expert.map(n => n.kind);
  assert.deepEqual(kinds, ['strum', 'hopo', 'strum', 'hopo', 'strum', 'strum']);
});

test('musical positions, time signatures and speeds are kept, for sheet music', () => {
  const s = parseChart(`[Song]\n{\nResolution = 100\n}\n[SyncTrack]\n{\n0 = TS 3\n0 = B 120000\n300 = TS 6 3\n300 = B 90000\n}\n[ExpertSingle]\n{\n50 = N 0 0\n300 = N 1 150\n}`);
  assert.deepEqual(s.tracks.Expert.map(n => [n.pos, n.hold]), [[0.5, 0], [3, 1.5]]);
  assert.deepEqual(s.signatures, [{ pos: 0, num: 3, den: 4 }, { pos: 3, num: 6, den: 8 }]);
  assert.deepEqual(s.tempos, [{ pos: 0, bpm: 120 }, { pos: 3, bpm: 90 }]);
});

test('Super Easy has only green and red, and moves when the tune does', () => {
  const easy = masks => superEasy(masks.map((mask, i) => ({ time: i, len: 1, mask, kind: 'hopo' })));
  const masks = list => easy(list).map(n => n.mask);
  assert.deepEqual(masks([1, 2, 1, 1]), [1, 2, 1, 1]);        // green and red stay
  assert.deepEqual(masks([1, 4, 4, 2]), [1, 2, 2, 2]);        // yellow after green is red, and repeats stay put
  assert.deepEqual(masks([2, 4, 1]), [2, 1, 1]);
  assert.deepEqual(masks([4, 2, 4]), [1, 2, 1]);
  assert.deepEqual(masks([4, 1]), [2, 1]);
  assert.deepEqual(masks([4, 8, 16, 3, 0, 0]), [2, 1, 2, 1, 2, 2]); // other frets, chords and open notes too
  assert.deepEqual(easy([4])[0], { time: 0, len: 1, mask: 2, kind: 'strum' });
  assert.deepEqual(superEasy([]), []);
});
