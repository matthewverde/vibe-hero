import test from 'node:test';
import assert from 'node:assert/strict';
import { planShots, Clock, MEMBERS, EVERYONE } from '../src/shots.js';
import { Band } from '../src/band.js';

const beats = Array.from({ length: 360 }, (_, i) => ({ time: i * 0.5, measure: i % 4 === 0 }));   // three minutes at 120 beats a minute
const sections = [0, 16, 48, 80, 112, 144].map(time => ({ time }));

test('the camera cuts on bars, every few seconds, and always has a shot', () => {
  const shots = planShots({ beats, sections }, 180);
  assert.equal(shots[0].from, -Infinity); assert.equal(shots.at(-1).to, Infinity);
  shots.slice(1).forEach((s, i) => { assert.equal(s.from, shots[i].to); assert.equal(s.from % 2, 0); });
  for (const s of shots.slice(1, -1)) assert.ok(s.to - s.from >= 3.5 && s.to - s.from <= 10, `${s.to - s.from} seconds`);
});

test('it shows everyone, alone and together, from the front and from behind', () => {
  const shots = planShots({ beats, sections }, 180);
  for (const who of MEMBERS) assert.ok(shots.some(s => s.who === who), who);
  for (const kind of [...EVERYONE, 'close', 'hands', 'shoulder']) assert.ok(shots.some(s => s.kind === kind), kind);
  shots.slice(1).forEach((s, i) => assert.ok(s.kind !== shots[i].kind && (!s.who || s.who !== shots[i].who), 'looks like a cut to the same thing'));
});

test('odd songs still get a plan', () => {
  for (const song of [{ beats: [] }, { beats: [{ time: 0, measure: true }] }, { beats: beats.map(b => ({ time: b.time * 8, measure: b.measure })) }]) assert.ok(planShots(song, 60).length);
});

test('the clock knows the beat and bar, also before the start and after the end', () => {
  const c = new Clock(beats);
  assert.deepEqual(c.at(3.25), { beat: 6.5, into: 0.5, length: 0.5, n: 2, bar: 1 });
  assert.equal(c.at(-0.5).n, 3); assert.equal(c.at(-0.5).bar, -1); assert.ok(c.at(500).beat > 900);
  assert.equal(new Clock([]).at(0.75).beat, 1.5);
});

// The places need a browser to draw their pictures; movement and camera don't.
const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => context }) };

test('everyone moves sensibly through a whole song, in every place', () => {
  const notes = Array.from({ length: 300 }, (_, i) => ({ time: 2 + i * 0.5, mask: i % 9 ? 1 << i % 5 : 0 }));
  for (const where of ['stage', 'garage', 'forest']) {
    const band = new Band(where); band.load({ beats, sections }, notes, 180); band.aspect = 1.6;
    for (let t = -4; t < 185; t += 0.37) {
      band.pose(t); band.aim(t); band.place.animate(t, band.clock.at(t), 0.8, 0.5, band.camera.position);
      band.scene.updateMatrixWorld(true);
      band.scene.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite), `something broke at ${t}`));
      const { x, y, z } = band.camera.position;
      assert.ok(y > 0.1 && (where !== 'garage' ? z > -4.5 : z > -3.3 && y < 3.4 && (z > 4 || Math.abs(x) < 4.6)), `camera in a wall at ${t}: ${[x, y, z]}`);
    }
    band.dispose();
  }
});

test('the drummer hits with the sticks, not the elbows', () => {
  const band = new Band('garage'); band.load({ beats, sections }, [{ time: 0, mask: 1 }], 180);
  const root = band.drums.root, place = o => root.worldToLocal(o.getWorldPosition(root.position.clone()));
  const travel = { tip: 0, elbow: 0 }, last = {}; let apart = 0;
  for (let i = 0; i < 60 * 16; i++) {
    const t = 2 + i / 60; band.pose(t); band.scene.updateMatrixWorld(true);
    for (const stick of band.sticks) {
      const arm = band.drums.arms[stick.side], now = { tip: root.worldToLocal(stick.m.localToWorld(stick.tip.clone().set(0, 0, 0.46))), elbow: place(arm.lower) };
      const wrist = root.worldToLocal(arm.lower.localToWorld(now.tip.clone().set(0, -arm.lengths[1], 0)));
      apart = Math.max(apart, wrist.distanceTo(stick.m.position));
      if (i) for (const k in travel) travel[k] += now[k].distanceTo(last[stick.side][k]);
      last[stick.side] = now;
    }
    const { n, into } = band.clock.at(t);
    if (n % 2 && into < 0.01 && t < 14.9) { const { x, y, z } = last[1].tip; assert.ok(Math.hypot(x - 0.24, z - 0.46) < 0.12 && Math.abs(y - 0.68) < 0.06, `misses the snare at ${t}: ${[x, y, z]}`); };
  }
  assert.ok(apart < 0.02, `the hand is ${apart} away from the stick`);
  assert.ok(travel.tip > 3 * travel.elbow, JSON.stringify(travel));
});
