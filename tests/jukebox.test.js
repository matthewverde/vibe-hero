import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.AudioContext ??= class { state = 'running'; };
const { Jukebox } = await import('../src/jukebox.js');

const song = (name, broken) => ({ name, artist: 'x', loadChart: async () => { if (broken) throw new Error('broken'); return { tracks: { Easy: [1], Expert: [1, 2] }, audioShift: 0 }; }, loadStems: async () => ({}) });
const make = list => { const log = []; return { log, box: new Jukebox(() => list, () => { const p = { t: 0, duration: 10, now: () => p.t, fadeOut: () => log.push('fade') }; return p; }) }; };
const settle = () => new Promise(r => setTimeout(r));

test('it plays every song before repeating one, and never the same twice in a row', async () => {
  const { box } = make(['a', 'b', 'c', 'd'].map(n => song(n))), order = [];
  await box.start();
  for (let i = 0; i < 12; i++) { order.push(box.playing.pick.name); box.playing.player.t = 11.5; box.update(); await settle(); }
  assert.equal(new Set(order.slice(0, 4)).size, 4);
  order.slice(1).forEach((n, i) => assert.notEqual(n, order[i]));
});

test('broken songs are skipped, and having only those is fine', async () => {
  const { box } = make([song('bad', true), song('good')]);
  await box.start(); assert.equal(box.playing.pick.name, 'good'); assert.equal(box.playing.notes.length, 2);
  const none = make([song('bad', true)]).box; await none.start(); assert.equal(none.playing, null);
});

test('stopping fades it out, also while a song is still loading', async () => {
  const { box, log } = make([song('a')]);
  const loading = box.start(); box.stop(); await loading; assert.equal(box.playing, null);
  await box.start(); box.stop(); assert.deepEqual(log, ['fade']); assert.equal(box.playing, null);
});
