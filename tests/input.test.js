import test from 'node:test';
import assert from 'node:assert/strict';
import { Mapping } from '../src/mapping.js';
import { DirectionFinder, WhammyFinder, isHeld, whammyLevel } from '../src/listen.js';

let pads = [];
globalThis.addEventListener = () => {};
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const { Input } = await import('../src/input.js');

const storage = (data = {}) => ({ getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } });
const pad = (id, held = [], axes = [0, 0, -1]) => ({ id, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.includes(i), value: +held.includes(i) })) });
const PICO = 'Wii Guitar (Vendor: 2e8a Product: 0005)';
function setup(data) {
  const log = [], mapping = new Mapping(storage(data));
  return { log, mapping, input: new Input(mapping, b => log.push('press ' + b), f => log.push('frets ' + f), null, w => log.push('whammy ' + w), id => log.push('new ' + id)) };
}

test('the Pico works with no setup, and is never asked to be set up', () => {
  const { log, input } = setup();
  for (let b = 0; b < 9; b++) { pads = [pad(PICO, [b])]; input.poll(); pads = [pad(PICO)]; input.poll(); }
  assert.deepEqual(log, ['frets 1', 'press 0', 'frets 0', 'frets 2', 'press 1', 'frets 0', 'frets 4', 'press 2', 'frets 0', 'frets 8', 'press 3', 'frets 0', 'frets 16', 'press 4', 'frets 0', 'press 5', 'press 6', 'press 7', 'press 8']);
  log.length = 0;
  for (const x of [-1, 0, 1, -1]) { pads = [pad(PICO, [], [0, 0, x])]; input.poll(); }
  assert.deepEqual(log, ['whammy 0.5', 'whammy 1', 'whammy 0']);
  assert.equal(input.newPad, null);
});

test('the Pico keeps working next to an unknown controller, and with buttons saved by older versions', () => {
  const { log, input } = setup({ buttons: JSON.stringify({ pads: { [PICO]: [1, 0, 2, 3, 4, 5, 6, 7, 8] }, keys: {} }) });
  pads = [pad('Other', [3]), pad(PICO, [1], [0, 0, 1])]; input.poll();
  assert.deepEqual(log, ['whammy 1', 'frets 1', 'press 0']);
});

test('an unknown controller is announced once per press, and does nothing else', () => {
  const { log, input } = setup();
  pads = [pad('Other', [], [0, 0, 0.7])]; input.poll();
  pads = [pad('Other', [0], [0, 0, 0.7])]; input.poll(); input.poll();
  assert.deepEqual(log, ['new Other']);
});

test('a strum bar reported as a direction pad axis', () => {
  const rest = [0, 0, 0, 3.28571], up = new DirectionFinder(rest), at = v => [0, 0, 0, v];
  assert.equal(up.add(at(3.28571), 0), null);
  assert.equal(up.add(at(-1), 10), null);
  assert.equal(up.add(at(-1), 45), '3:-1');
  const down = new DirectionFinder(rest);             // up is still held when the next step starts
  assert.equal(down.add(at(-1), 50) ?? down.add(at(-1), 200) ?? down.add(at(3.28571), 210), null);
  assert.equal(down.add(at(0.14286), 220) ?? down.add(at(0.14286), 260), '3:0.14');
  const p = v => ({ axes: at(v), buttons: [] });
  assert.deepEqual([-1, 0.14286, 3.28571, -0.71429, 0.42857].map(v => [isHeld(p(v), '3:-1'), isHeld(p(v), '3:0.14')].map(Number).join('')), ['10', '01', '00', '00', '00']);
});

for (const [name, rest, full, value] of [['axis from -1 to 1', -1, 1, v => ({ axes: [0, v], buttons: [] })], ['axis resting in the middle', 0, 1, v => ({ axes: [0, v], buttons: [] })],
  ['reversed axis', 1, -1, v => ({ axes: [0, v], buttons: [] })], ['trigger', 0, 1, v => ({ axes: [0], buttons: [{ value: v }] })]])
  test('finds a whammy bar: ' + name, () => {
    const f = new WhammyFinder(value(rest)); let found = null, t = 0;
    for (const x of [0, .2, .5, .8, 1, 1, .7, .4, .1, 0]) { assert.equal(found, null); found = f.add(value(rest + (full - rest) * x), t += 20); }
    for (let i = 0; i < 40 && !found; i++) found = f.add(value(rest), t += 20);
    assert.deepEqual([0, .5, 1].map(x => whammyLevel(value(rest + (full - rest) * x), found)), [0, .5, 1]);
  });

test('frets and strums are not mistaken for a whammy bar, nor is one still held down', () => {
  const p = (axis, held, w = 0) => ({ axes: [axis, w], buttons: [{ value: held }] }), f = new WhammyFinder(p(3.29, 0));
  let t = 0;
  for (const [a, h] of [[-1, 1], [3.29, 0], [0.14, 1], [3.29, 0]]) for (let i = 0; i < 40; i++) assert.equal(f.add(p(a, h), t += 20), null);
  for (const w of [.2, .4, .6, .8, 1]) f.add(p(3.29, 0, w), t += 20);
  for (let i = 0; i < 60; i++) assert.equal(f.add(p(3.29, 0, 1), t += 20), null);
});
