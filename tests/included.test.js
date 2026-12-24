import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
globalThis.AudioContext ??= class { destination = {}; };   // the browser's, which library.js needs to exist
const { includedSongs } = await import('../src/included.js');

const folder = new URL('../songs/', import.meta.url), list = JSON.parse(readFileSync(new URL('list.json', folder)));
const fromDisk = async url => { const f = new URL('../' + decodeURIComponent(url), import.meta.url); return { ok: existsSync(f), status: 404, arrayBuffer: async () => new Uint8Array(readFileSync(f)).buffer }; };

test('every included song opens, lasts 1.5 to 2.5 minutes, and gets harder by level', async () => {
  assert.equal(readdirSync(folder).filter(f => f.endsWith('.sng')).length, list.length);
  assert.equal(new Set(list.map(s => s.name)).size, list.length);
  for (const song of includedSongs(list, fromDisk)) {
    const { tracks, end } = await song.loadChart(), n = ['Easy', 'Medium', 'Hard', 'Expert'].map(d => tracks[d].length);
    assert.ok(n[0] > 30 && n.every((x, i) => !i || x >= n[i - 1]), `${song.name}: ${n}`);
    assert.ok(end > 75 && end < 156, `${song.name}: ${end}`);
    assert.ok(song.artist.includes('AI'), song.name);        // players should know
  }
  for (const s of list) assert.ok(statSync(new URL(s.file, folder)).size < 5e6, s.file);
});

test('a song is downloaded once, only when picked, and again if that failed', async () => {
  let calls = 0, works = false;
  const [song] = includedSongs(list.slice(0, 1), async url => { calls++; return works ? fromDisk(url) : { ok: false, status: 500 }; });
  assert.equal(calls, 0);
  await assert.rejects(song.loadChart(), /500/);
  works = true;
  await song.loadChart(); await song.loadChart();
  assert.equal(calls, 2);
});
