import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHART = '[Song]\n{\nResolution = 192\n}\n[ExpertSingle]\n{\n0 = N 0 0\n192 = N 1 0\n}';

function sng(files, extra = 0) {
  const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const names = Object.keys(files), size = names.reduce((n, f) => n + 17 + f.length, 8);
  let at = 26 + 16 + 8 + size + 8;
  const index = [u64(names.length)], data = [];
  for (const name of names) {
    const raw = Buffer.from(files[name], 'latin1');
    index.push(Buffer.from([name.length]), Buffer.from(name), u64(raw.length), u64(at));
    data.push(raw.map((x, i) => x ^ (i & 255))); at += raw.length;           // the mask is all zeros
  }
  return Buffer.concat([Buffer.from('SNGPKG'), Buffer.alloc(20), u64(8), u64(0), u64(size), ...index, u64(0), ...data, Buffer.alloc(extra)]);
}

function check(content) {
  const folder = mkdtempSync(join(tmpdir(), 'song-')), path = join(folder, "it's a test.sng");
  try {
    writeFileSync(path, content);
    return JSON.parse(execFileSync('node', ['tools/song_tools.mjs', 'check', path], { encoding: 'utf8' }));
  } finally { rmSync(folder, { recursive: true }); }
}

test('a normal song passes', () => {
  const r = check(sng({ 'notes.chart': CHART, 'song.ogg': 'OggS....' }));
  assert.deepEqual([r.playable, r.problems, r.difficulties.Expert.perfectRunHits], [true, [], 2]);
});

test('programs, strange files, paths and hidden data are reported', () => {
  const r = check(sng({ 'notes.chart': CHART, 'song.ogg': 'MZ......', '../run.bat': 'echo' }, 100000));
  const all = r.problems.join('\n');
  for (const text of ['song.ogg is a Windows program', "run.bat isn't a kind of file", 'has a path in its name', 'No audio found', "bytes don't belong"]) assert.ok(all.includes(text), text);
});
