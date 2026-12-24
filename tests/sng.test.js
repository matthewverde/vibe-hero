import test from 'node:test';
import assert from 'node:assert/strict';
import { openSng } from '../src/sng.js';

function pack(meta, files) {
  const mask = Buffer.from([...Array(16).keys()].map(i => i * 37 + 5 & 255));
  const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const str = s => { const t = Buffer.from(s), b = Buffer.alloc(4); b.writeInt32LE(t.length); return Buffer.concat([b, t]); };
  const m = Buffer.concat([u64(Object.keys(meta).length), ...Object.entries(meta).flat().map(str)]);
  const list = Object.entries(files).map(([n, d]) => [Buffer.from(n), Buffer.from(d)]);
  const indexSize = 8 + list.reduce((a, [n]) => a + 17 + n.length, 0);
  let at = 26 + 8 + m.length + 8 + indexSize + 8;
  const index = [u64(list.length)], data = [];
  for (const [n, d] of list) {
    index.push(Buffer.from([n.length]), n, u64(d.length), u64(at)); at += d.length;
    data.push(d.map((b, i) => b ^ mask[i % 16] ^ (i & 255)));
  }
  const body = Buffer.concat(data);
  return Buffer.concat([Buffer.from('SNGPKG'), Buffer.from([1, 0, 0, 0]), mask, u64(m.length), m, u64(indexSize), ...index, u64(body.length), body]);
}

test('.sng: metadata and unmasked file contents', async () => {
  const long = 'x'.repeat(700);
  const { ini, files } = await openSng(new Blob([pack({ Name: '<b>Söng</b>', delay: '5' }, { 'Notes.chart': 'hello', 'song.ogg': long })]));
  assert.deepEqual(ini, { name: 'Söng', delay: '5' });
  assert.equal(Buffer.from(await files.get('notes.chart').arrayBuffer()).toString(), 'hello');
  assert.equal(Buffer.from(await files.get('song.ogg').arrayBuffer()).toString(), long);
});

test('.sng: rejects other files and truncated ones', async () => {
  await assert.rejects(openSng(new Blob(['this is definitely not a song file'])), /Not a \.sng/);
  const whole = pack({ name: 'a' }, { 'notes.chart': 'hello' });
  await assert.rejects(openSng(new Blob([whole.subarray(0, 40)])), /damaged/);
  const { files } = await openSng(new Blob([whole.subarray(0, -2)]));
  await assert.rejects(files.get('notes.chart').arrayBuffer(), /damaged/);
});
