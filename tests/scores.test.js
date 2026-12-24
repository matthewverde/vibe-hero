import test from 'node:test';
import assert from 'node:assert/strict';
import { Scores } from '../src/scores.js';

const storage = (data = {}) => ({ getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } });

test('keeps the best five per song and difficulty, and remembers them', () => {
  const store = storage(), s = new Scores(store), add = score => s.add('A', 'Expert', 10, { score });
  assert.deepEqual([300, 500, 100, 200, 400].map(add), [1, 1, 3, 3, 2]);
  assert.deepEqual([50, 100, 500, 0].map(add), [0, 0, 2, 0]);  // too low, tied with last, tied with best, nothing
  const again = new Scores(store);
  assert.deepEqual(again.list('A', 'Expert', 10).map(x => x.score), [500, 500, 400, 300, 200]);
  assert.deepEqual([again.list('A', 'Easy', 10), again.list('A', 'Expert', 11)], [[], []]);
});

test('works with damaged or blocked storage', () => {
  assert.deepEqual(new Scores(storage({ scores: '{oops' })).list('A', 'Easy', 1), []);
  const blocked = new Scores({ getItem() { throw new Error(); }, setItem() { throw new Error(); } });
  assert.equal(blocked.add('A', 'Easy', 1, { score: 5 }), 1);
  assert.equal(blocked.list('A', 'Easy', 1).length, 1);
});

test('best finds the highest score on any difficulty', () => {
  const s = new Scores(storage());
  s.add('A', 'Easy', 10, { score: 50 }); s.add('A', 'Expert', 30, { score: 90 }); s.add('A|B', 'Hard', 20, { score: 200 });
  assert.deepEqual(s.best('A'), { score: 90, difficulty: 'Expert' });
  assert.deepEqual(s.best('A|B'), { score: 200, difficulty: 'Hard' });
  assert.equal(s.best('B'), null);
});
