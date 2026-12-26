import test from 'node:test';
import assert from 'node:assert/strict';
import { crackLines, dice, outline } from '../src/stone.js';

test('a tablet keeps its shape, and no two are alike', () => {
  const shape = name => JSON.stringify(outline(500, 52, dice(name)));
  assert.equal(shape('Play0'), shape('Play0'));
  assert.notEqual(shape('Play0'), shape('Practice1'));
});

test('the chipped edge stays close to the button, at any size', () => {
  for (const [w, h] of [[44, 44], [130, 44], [288, 60], [520, 52], [860, 90]]) for (let i = 0; i < 200; i++) {
    for (const [x, y] of outline(w, h, dice('tablet' + i))) {
      assert.ok(x >= 0 && x <= w && y >= 0 && y <= h, `${x}, ${y} is outside ${w} by ${h}`);
      assert.ok(Math.min(x, y, w - x, h - y) < 7, 'chips are shallow, so they stay off the words');
    }
  }
});

test('cracks stay off the words', () => {
  const words = [[20, 14, 150, 40], [380, 16, 500, 36]];
  let drawn = 0;
  for (let i = 0; i < 300; i++) for (const [line] of crackLines(520, 54, outline(520, 54, dice('a' + i)), dice('b' + i), words)) {
    drawn++;
    for (const [x, y] of line) assert.ok(!words.some(([a, b, c, d]) => x > a && x < c && y > b && y < d), `${x}, ${y} is on a word`);
  }
  assert.ok(drawn > 300);
});
