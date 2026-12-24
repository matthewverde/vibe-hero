import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChart } from '../src/chart.js';
import { Engine } from '../src/engine.js';
import { perfectRun, replay } from '../tools/replay.js';

const N = (time, mask, kind = 'strum', len = 0) => ({ time, mask, kind, len });
const info = notes => ({ notes: notes.map(n => [n.time, n.mask, n.kind, n.len]) });

test('replay follows the recording, and changed rules change the result', () => {
  const notes = [N(1, 1), N(2, 2), N(3, 4)];
  const inputs = [[0.9, 0, 1], [1.01, 1, 65], [1.05, 65, 1], [1.5, 1, 2], [2.08, 2, 66], [2.1, 66, 2]]
    .map(([song, was, now]) => ({ song, source: 'guitar', was, now }));
  const recording = { info: info(notes), inputs, end: 4 };
  assert.deepEqual([replay(recording).hits, replay(recording).next], [1, 3]);         // the second strum is 80 ms late
  assert.equal(replay(recording, { rules: { window: 0.09 } }).hits, 2);
  assert.equal(replay(recording, { shift: -0.02 }).hits, 2);
  assert.equal(replay(recording, { until: 1.5 }).next, 1);
});

test('hammer-ons can be allowed without a streak', () => {
  const play = rules => { const e = new Engine([N(1, 1), N(1.2, 2, 'hopo')], {}, rules); e.setFrets(1, 0.5); e.update(1.1); e.setFrets(2, 1.2); return e.hits; };
  assert.deepEqual([play(), play({ hammerOnsNeedStreak: false })], [0, 1]);
});

test('a perfect run hits everything, including overlapping held notes', () => {
  assert.equal(perfectRun([N(1, 1, 'strum', 2), N(1.5, 4), N(2, 2, 'strum', 0.5), N(2.2, 0b10000, 'hopo'), N(4, 0)]).hits, 5);
});

test('section names come from the chart', () => {
  const song = parseChart('[Song]\n{\nResolution = 192\n}\n[Events]\n{\n384 = E "section Verse 1"\n768 = E "lyric oh"\n960 = E "[prc_guitar_solo]"\n}\n[ExpertSingle]\n{\n0 = N 0 0\n}');
  assert.deepEqual(song.sections, [{ time: 1, name: 'Verse 1' }, { time: 2.5, name: 'guitar solo' }]);
});
