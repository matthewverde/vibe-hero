import test from 'node:test';
import assert from 'node:assert/strict';
import { BLURBS, shuffled } from '../src/blurbs.js';

test('every menu text can be read in under 10 seconds', () => {
  for (const { title, text } of BLURBS) {
    assert.ok(`${title} ${text}`.split(/\s+/).length <= 25, text);   // 25 words take 7.5 s at a relaxed 200 a minute
    assert.ok(text.length <= 130, text);
  }
  assert.equal(new Set(BLURBS.map(b => b.text)).size, BLURBS.length);
});

test('shuffling keeps everything and changes the order', () => {
  const a = shuffled(BLURBS), b = shuffled(BLURBS);
  assert.deepEqual(new Set(a), new Set(BLURBS));
  assert.notDeepEqual(a, b);
});
