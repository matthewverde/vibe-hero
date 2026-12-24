// Constellation: each phrase of the song is a constellation whose shape is the melody. The
// stars stay still, and the frets sweep across them from left to right. Two phrases are on
// screen, so the next one can be read ahead: first the top one is played, then the bottom one.
import * as THREE from '../vendor/three.module.min.js';
import { Renderer, COLORS, OPEN, DEAD, flat, lanesOf } from './render.js';
import { planPhrases, phraseAt } from './phrases.js';

const HEIGHT = 13;                         // units from top to bottom of the screen
const MIDDLE = [-2.75, 2.95], ROW = 0.95;  // where the two phrases are, and the distance between frets
const LEAD = 0.6;                          // seconds the frets are shown before reaching a new phrase
const LINGER = 0.25;                       // seconds a finished phrase stays
const CLOSING = 0.5;                       // seconds a ring takes to close in on its star
const QUIET = new THREE.Color(0x4d5268), DRAWN = new THREE.Color(0xe8ecff), GONE = new THREE.Color(0x30323c);
const rowZ = (page, lane) => MIDDLE[page] + (2 - (lane ?? 2)) * ROW;

export class Constellation extends Renderer {
  build() {
    this.bandLight = 0.18;                            // the notes are all over the picture
    this.hud = 'top';
    this.scene.fog = null;
    for (const m of this.track) m.visible = false;
    this.half = 8;
    const random = (seed => () => (seed = seed * 16807 % 2147483647) / 2147483647)(11), dots = [];
    for (let i = 0; i < 260; i++) dots.push((random() - 0.5) * 34, -1, (random() - 0.5) * HEIGHT);
    const far = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
    this.scene.add(new THREE.Points(far, new THREE.PointsMaterial({ color: 0x747a96, size: 1.8, sizeAttenuation: false })));
    // Faint lines show which row belongs to which fret.
    this.rows = MIDDLE.flatMap((_, page) => COLORS.map((color, lane) =>
      this.add(this.box, flat(new THREE.Color(color).lerp(new THREE.Color(0x101116), 0.87)), 0, -0.5, rowZ(page, lane), 1, 0.02, 0.03)));
    const torus = new THREE.TorusGeometry(0.4, 0.035, 8, 40).rotateX(Math.PI / 2);
    this.pools.closing = this.makePool(() => new THREE.Mesh(torus));
    this.sweep = MIDDLE.map(() => this.add(this.box, flat(0x8a8d99, { transparent: true, opacity: 0.5 }), 0, -0.3, 0, 0.04, 0.02, ROW * 4));
    // The frets shown on a phrase just before they get there.
    this.early = COLORS.map(color => this.add(torus, flat(color, { transparent: true, opacity: 0.6 }), 0, 0.3, 0));
    this.comet = this.add(new THREE.CircleGeometry(0.8, 32).rotateX(-Math.PI / 2), this.glowMaterial(0xffffff), 0, -0.2, 0);
    this.comet.material.opacity = 0.7;
  }

  makeCamera() {
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    camera.up.set(0, 0, -1);
    camera.position.set(0, 20, 0);
    camera.lookAt(0, 0, 0);
    return camera;
  }

  makeGem() {
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.32 : 0.52, a = Math.PI / 2 + i * Math.PI / 5;
      star[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a));
    }
    return new THREE.ShapeGeometry(star).rotateX(-Math.PI / 2);
  }

  makeTarget(color) {
    const ring = this.add(new THREE.TorusGeometry(0.4, 0.05, 10, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 }), 0, 0.3, 0);
    const cap = this.add(new THREE.CircleGeometry(0.36, 32).rotateX(-Math.PI / 2), flat(color, { transparent: true, opacity: 0.55 }), 0, -0.1, 0);
    const glow = this.add(new THREE.CircleGeometry(1.5, 40).rotateX(-Math.PI / 2), this.glowMaterial(color), 0, 0.35, 0);
    return { ring, cap, glow };
  }

  resize() {
    this.fit(HEIGHT / 2, HEIGHT / 2, 9);
    this.half = Math.min(9.3, this.camera.right - 1.6);
    for (const row of this.rows) row.scale.x = this.half * 2 + 1.2;
  }

  drawNotes(t, engine, beats) {
    if (!this.phrases || beats !== this.beats) { this.beats = beats; this.phrases = beats?.length ? planPhrases(beats) : [{ start: 0, end: 2 }]; }
    const { phrases, half, pools } = this, now = engine ? phraseAt(phrases, t) : 0;
    const x = (k, time) => half * (2 * (time - phrases[k].start) / (phrases[k].end - phrases[k].start) - 1);
    const here = engine ? x(now, t) : -half - 0.8, page = now % 2;

    this.targets.forEach((g, lane) => { for (const m of [g.ring, g.cap, g.glow]) { m.position.x = here; m.position.z = rowZ(page, lane); } });
    const next = now + 1 < phrases.length && phrases[now + 1].start - t < LEAD ? now + 1 : null;
    this.early.forEach((m, lane) => { m.visible = !!engine && next !== null; if (m.visible) m.position.set(x(next, t), 0.3, rowZ(1 - page, lane)); });
    this.sweep.forEach((m, p) => {
      m.visible = p === page || (!!engine && next !== null);
      m.position.set(p === page ? here : x(next ?? now, t), -0.3, MIDDLE[p]);
    });
    this.comet.visible = false;
    if (!engine) return;

    // A finished phrase stays for a moment, then the one after next takes its place.
    const lingering = now > 0 && t < phrases[now].start + LINGER;
    const shown = [now, lingering ? now - 1 : now + 1].filter(k => k < phrases.length);
    for (const k of shown) for (const b of beats) {
      if (b.time > phrases[k].end - 0.01) break;
      if (b.time < phrases[k].start - 0.01) continue;
      const m = pools.beat.take();
      m.material = this.beatMats[+b.measure];
      m.position.set(x(k, b.time), -0.4, MIDDLE[k % 2]); m.scale.set(0.03, 0.02, ROW * 4);
    }

    const from = Math.min(...shown.map(k => phrases[k].start)) - 0.005, until = Math.max(...shown.map(k => phrases[k].end));
    let before = null, rings = 0, last = null, coming = null;
    for (const n of engine.notes) {
      if (n.time >= until - 0.005) break;
      if (n.time + n.len < from) continue;
      const k = phraseAt(phrases, n.time), lanes = lanesOf(n);
      const skip = n.state === 'waiting' && engine.canSkipStrum(n), lost = n.state === 'missed' || (n.state === 'hit' && !n.sustaining);
      // New stars appear one after another, each with its held note.
      const X = shown.includes(k) ? x(k, n.time) : 0, later = k > now && now > 0;
      const appeared = later ? Math.max(0, Math.min(1, (t - phrases[now].start - LINGER - 0.25 * (X + half) / (2 * half)) / 0.2)) : 1;
      if (appeared === 1 && n.len && !(n.state === 'hit' && n.held >= n.len)) this.#tail(n, lanes, lost, t, shown, x);
      if (n.sustaining) this.targets.forEach((g, i) => { if (!n.mask || n.mask >> i & 1) g.heat = Math.max(g.heat, engine.whammying ? 1 : 0.55); });
      if (!shown.includes(k)) { before = null; continue; }

      // Crowded phrases get smaller stars, so they don't overlap.
      const p = k % 2, z = lane => rowZ(p, lane);
      if (appeared) {
        const gap = Math.min(before?.k === k ? X - before.X : 9, (engine.notes[n.index + 1]?.time - n.time || 9) * 2 * half / (phrases[k].end - phrases[k].start));
        const size = appeared * Math.max(0.55, Math.min(1, gap / 0.95)) * (n.state === 'hit' ? 0.75 : 1);
        if (before?.k === k && n.time - before.n.time < 1.5) this.#line(before, n, X, z, skip && !n.plain, appeared);
        for (const i of lanes) {
          const color = n.state === 'missed' ? DEAD : i === null ? OPEN : COLORS[i];
          if (i === null) {
            const m = pools.bar.take();
            m.material = this.mats[color];
            m.position.set(X, 0.05, MIDDLE[p]); m.scale.set(0.2 * size, 0.1, ROW * 4.4);
          } else {
            const m = pools.gem.take(), marker = n.state !== 'waiting' ? null : n.kind === 'hopo' && !skip ? this.markers.strum : this.markers[n.kind];
            m.material = this.mats[color]; m.position.set(X, 0.1, z(i)); m.scale.setScalar(size);
            m.children[0].visible = !!marker; if (marker) m.children[0].material = marker;
          }
        }
        if (lanes.length > 1) {
          const m = pools.bar.take(), a = z(lanes[0]), b = z(lanes.at(-1));
          m.material = n.state === 'missed' ? this.tails[DEAD] : this.join;
          m.position.set(X, 0, (a + b) / 2); m.scale.set(0.07, 0.02, (a - b) * appeared);
        }
        // Rings close in on the next two notes.
        if (n.state === 'waiting' && n.time > t && n.time - t < CLOSING && rings < 2) {
          rings++;
          for (const i of lanes) if (i !== null) {
            const m = pools.closing.take();
            m.material = this.tails[COLORS[i]];
            m.position.set(X, 0.2, z(i)); m.scale.setScalar(1 + 1.8 * (n.time - t) / CLOSING);
          }
        }
      }
      before = { n, k, X };
      if (k === now) { const spot = { X, z: z(lanes[0] === null ? null : (lanes[0] + lanes.at(-1)) / 2) }; if (n.time <= t) last = spot; else coming ??= spot; }
    }
    if (last || coming) {                  // the comet follows the melody at the speed of the frets
      const a = last ?? coming, b = coming ?? last, along = b.X > a.X ? (here - a.X) / (b.X - a.X) : 0;
      this.comet.visible = true;
      this.comet.position.set(here, -0.2, a.z + (b.z - a.z) * along);
    }
  }

  // Joins a star to the one before: colored if it needs no strum, bright once both are played.
  #line(before, n, X, z, skip, appeared) {
    const [a, b] = this.closest(before.n, n), [c1, c2] = this.linkColors;
    if (n.state === 'hit' && before.n.state === 'hit') { c1.copy(DRAWN); c2.copy(DRAWN); }
    else if (n.state === 'missed') { c1.copy(GONE); c2.copy(GONE); }
    else if (skip) this.tint(a, b);
    else { c1.copy(QUIET); c2.copy(QUIET); }
    this.line(before.X, z(a), before.X + (X - before.X) * appeared, z(a) + (z(b) - z(a)) * appeared, c1, c2, skip ? 0.09 : 0.05);
  }

  // A held note can continue into the next phrase.
  #tail(n, lanes, lost, t, shown, x) {
    for (const k of shown) {
      const { start, end } = this.phrases[k], a = Math.max(n.sustaining ? t : n.time, start), b = Math.min(n.time + n.len, end);
      if (b <= a) continue;
      for (const i of lanes) {
        const m = this.pools.bar.take(), color = lost ? DEAD : i === null ? OPEN : COLORS[i];
        m.material = this.tails[color];
        m.position.set((x(k, a) + x(k, b)) / 2, -0.05, rowZ(k % 2, i));
        m.scale.set(x(k, b) - x(k, a), 0.04, n.sustaining ? 0.3 + 0.3 * this.whammy : 0.16);
      }
    }
  }
}
