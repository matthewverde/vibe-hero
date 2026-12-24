import test from 'node:test';
import assert from 'node:assert/strict';
import { Mapping } from '../src/mapping.js';

const storage = (data = {}) => ({ getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } });
const PICO = 'Wii Guitar (Vendor: 2e8a Product: 0005)';

test('guitar buttons swap, are remembered and can be reset', () => {
  const store = storage(), m = new Mapping(store);
  assert.deepEqual(m.pad(PICO), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  m.setButton(PICO, 0, 1);
  const again = new Mapping(store);
  assert.deepEqual(again.pad(PICO), [1, 0, 2, 3, 4, 5, 6, 7, 8]);
  again.reset();
  assert.deepEqual(new Mapping(store).pad(PICO), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});

test('another controller is known once a button is chosen on it', () => {
  const m = new Mapping(storage());
  assert.equal(m.pad('Other'), null);
  m.setButton('Other', 2, 12);
  assert.deepEqual(m.pad('Other'), [-1, -1, 12, -1, -1, -1, -1, -1, -1]);
});

test('keys: a new key replaces the old ones, and nothing is left without a key', () => {
  const m = new Mapping(storage());
  m.setKey('KeyJ', 0);
  assert.deepEqual([m.keysFor(0), m.keys.KeyA], [['KeyJ'], undefined]);
  m.setKey('Escape', 7);                              // plus only had Esc, so it takes over minus's key
  assert.deepEqual([m.keysFor(7), m.keysFor(8)], [['Escape'], ['Minus']]);
  m.setKey('KeyS', 2);                                // red still has 2
  assert.deepEqual([m.keysFor(1), m.keysFor(2)], [['Digit2'], ['KeyS']]);
  assert.deepEqual(new Mapping(storage({ buttons: 'broken{' })).keysFor(8), ['Escape']);
});
