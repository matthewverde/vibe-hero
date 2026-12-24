import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamped } from '../stamp.mjs';

test('index.html is stamped with the current scripts (run: npm run stamp)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(stamped(html).replace(/\r\n/g, '\n'), html.replace(/\r\n/g, '\n'));
  assert.match(html, /main\.js\?v=/);
});
