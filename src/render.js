// Draws the note highway. Reads game state, never changes it.
import * as THREE from '../vendor/three.module.min.js';

export const COLORS = [0x35c759, 0xff4b45, 0xffd52e, 0x4a9bff, 0xff9626];
const OPEN = 0xb56bff, DEAD = 0x44464e;
const SPEED = 9, AHEAD = 2.8, BEHIND = 0.35;   // units per second, seconds, seconds
const laneX = i => (i - 2) * 1.1;
const lanesOf = n => n.mask ? [0, 1, 2, 3, 4].filter(i => n.mask >> i & 1) : [null];

export class Renderer {
  constructor(canvas, smooth = true) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: smooth });
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x101116);
    this.scene.fog = new THREE.Fog(0x101116, 16, 27);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
    this.camera.position.set(0, 5.2, 5.4);
    this.camera.lookAt(0, 0, -5.2);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 8, 5);
    this.scene.add(sun, new THREE.AmbientLight(0xffffff, 1.1));

    const box = new THREE.BoxGeometry(1, 1, 1);
    const flat = (color, opts = {}) => new THREE.MeshBasicMaterial({ color, ...opts });
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.scale.set(sx, sy, sz); this.scene.add(m);
      return m;
    };
    add(box, flat(0x1a1b22), 0, -0.1, -11, 5.8, 0.1, 30);
    for (const x of [-2.95, 2.95]) add(box, flat(0x8a8d99), x, 0, -11, 0.08, 0.14, 30);
    for (let i = 0; i < 5; i++) add(box, flat(0x33353f), laneX(i), -0.04, -11, 0.04, 0.02, 30);

    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 128;
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, '#fff'); fade.addColorStop(0.45, '#888'); fade.addColorStop(1, '#000');
    g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
    const soft = new THREE.CanvasTexture(c);

    this.targets = COLORS.map((color, i) => {
      add(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 40), flat(0x0b0c10), laneX(i), 0, 0);
      const ring = add(new THREE.TorusGeometry(0.46, 0.06, 12, 40), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 }), laneX(i), 0.05, 0);
      ring.rotation.x = Math.PI / 2;
      const cap = add(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 32), flat(color), laneX(i), 0.04, 0);
      const glow = add(new THREE.CircleGeometry(1.5, 40), flat(color, { map: soft, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), laneX(i), 0.3, 0);
      glow.rotation.x = -Math.PI / 2;
      return { ring, cap, glow, heat: 0 };
    });

    const gem = new THREE.CylinderGeometry(0.38, 0.46, 0.2, 32);
    const top = new THREE.CylinderGeometry(0.2, 0.2, 0.08, 24);
    const lit = color => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.4 });
    this.mats = Object.fromEntries([...COLORS, OPEN, DEAD].map(c => [c, lit(c)]));
    this.tails = Object.fromEntries([...COLORS, OPEN, DEAD].map(c => [c, flat(c)]));
    const dark = flat(0x15161b), white = flat(0xffffff);
    const pool = make => {
      const list = []; let used = 0;
      return { take: () => { const m = list[used] ?? (list.push(make()), this.scene.add(list[used]), list[used]); used++; m.visible = true; return m; },
               reset: () => { used = 0; }, hide: () => { for (let i = used; i < list.length; i++) list[i].visible = false; } };
    };
    this.pools = {
      gem: pool(() => { const m = new THREE.Mesh(gem); m.add(new THREE.Mesh(top)); m.children[0].position.y = 0.1; return m; }),
      bar: pool(() => new THREE.Mesh(box)),
      beat: pool(() => new THREE.Mesh(box)),
    };
    // Marker on each note: dark = strum, white = hammer-on or pull-off, none = tap.
    this.markers = { strum: dark, hopo: white, tap: null };
    this.beatMats = [flat(0x2c2e37), flat(0x5b5e6b)];
    // Neon arcs between notes: a bright core inside a soft purple glow.
    this.arcs = [
      new Arcs(this.scene, 0.026, flat(0xc98aff)),
      new Arcs(this.scene, 0.06, flat(0x7a1cff, { transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })),
      new Arcs(this.scene, 0.12, flat(0x5a10ff, { transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })),
    ];
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  get info() {
    const gl = this.gl.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown',
             width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, smoothEdges: gl.getContextAttributes().antialias };
  }

  resize() {
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.gl.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    // Keep the whole highway in view on narrow windows.
    this.camera.fov = Math.min(95, 50 * Math.max(1, 1.15 / this.camera.aspect));
    this.camera.updateProjectionMatrix();
  }

  flash(mask) {
    this.targets.forEach((t, i) => { if (!mask || mask >> i & 1) t.heat = 1; });
  }

  // An arc from the previous note, meaning this one needs no strum.
  #link(from, to, z) {
    let best = null;                                  // join the closest pair of frets
    for (const a of lanesOf(from)) for (const b of lanesOf(to)) {
      const x1 = laneX(a ?? 2), x2 = laneX(b ?? 2);
      if (!best || Math.abs(x1 - x2) < Math.abs(best[0] - best[1])) best = [x1, x2];
    }
    const z1 = z(from.time), z2 = z(to.time);
    if (z2 >= -0.05 || z2 < -20) return;              // played, or still lost in the fog
    const start = z1 > 0 ? z1 / (z1 - z2) : 0;        // begins at the rings once the first note is played
    for (const a of this.arcs) a.add(best[0], z1, best[1], z2, start);
  }

  draw(t, engine, beats, frets, dt) {
    const { gem, bar, beat } = this.pools, pools = Object.values(this.pools);
    for (const p of [...pools, ...this.arcs]) p.reset();
    if (engine) {
      const z = time => -(time - t) * SPEED;
      for (const b of visible(beats, t)) {
        const m = beat.take();
        m.material = this.beatMats[+b.measure];
        m.position.set(0, -0.035, z(b.time)); m.scale.set(5.8, 0.01, b.measure ? 0.07 : 0.04);
      }
      for (const n of engine.notes) {
        if (n.time > t + AHEAD) break;
        if (n.time + n.len < t - BEHIND) continue;
        const dead = n.state === 'missed' || (n.state === 'hit' && !n.sustaining);
        const lanes = lanesOf(n), skip = n.state === 'waiting' && engine.canSkipStrum(n);
        if (skip && n.index > 0) this.#link(engine.notes[n.index - 1], n, z);
        for (const i of lanes) {
          const color = dead ? DEAD : i === null ? OPEN : COLORS[i], x = i === null ? 0 : laneX(i);
          if (n.len && !(n.state === 'hit' && n.held >= n.len)) {
            const from = n.sustaining ? t : Math.max(n.time, t - BEHIND), to = Math.min(n.time + n.len, t + AHEAD);
            if (to > from) {
              const m = bar.take();
              m.material = this.tails[color];
              m.position.set(x, 0, (z(from) + z(to)) / 2); m.scale.set(n.sustaining ? 0.3 : 0.18, 0.04, (to - from) * SPEED);
            }
          }
          if (n.state === 'hit' || n.time < t - BEHIND) continue;
          if (i === null) {
            const m = bar.take();
            m.material = this.mats[color];
            m.position.set(0, 0.05, z(n.time)); m.scale.set(5.5, 0.14, 0.28);
          } else {
            const m = gem.take(), marker = n.kind === 'hopo' && !skip ? this.markers.strum : this.markers[n.kind];
            m.material = this.mats[color]; m.position.set(x, 0.1, z(n.time));
            m.children[0].visible = !!marker; if (marker) m.children[0].material = marker;
          }
        }
        if (n.sustaining) this.targets.forEach((g, i) => { if (!n.mask || n.mask >> i & 1) g.heat = Math.max(g.heat, 0.55); });
      }
    }
    for (const p of [...pools, ...this.arcs]) p.hide();
    this.targets.forEach((g, i) => {
      const down = frets >> i & 1;
      g.cap.visible = !!down;
      g.ring.material.emissiveIntensity = down ? 1 : 0.3;
      g.heat = Math.max(0, g.heat - dt * 5);
      g.glow.material.opacity = g.heat;
      g.glow.scale.setScalar(0.5 + (1 - g.heat) * 0.5);
    });
    this.gl.render(this.scene, this.camera);
  }
}

function* visible(list, t) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = lo + hi >> 1; if (list[m].time < t - BEHIND) lo = m + 1; else hi = m; }
  for (; lo < list.length && list[lo].time < t + AHEAD; lo++) yield list[lo];
}

// Many arched tubes in one mesh, rebuilt each frame, so they cost a single draw.
class Arcs {
  static STEPS = 16; static SIDES = 6; static MOST = 48;

  constructor(scene, radius, material) {
    const { STEPS, SIDES, MOST } = Arcs, ring = SIDES * (STEPS + 1), index = [];
    this.radius = radius;
    this.points = new THREE.BufferAttribute(new Float32Array(MOST * ring * 3), 3).setUsage(THREE.DynamicDrawUsage);
    for (let n = 0; n < MOST; n++) for (let i = 0; i < STEPS; i++) for (let k = 0; k < SIDES; k++) {
      const a = n * ring + i * SIDES + k, b = n * ring + i * SIDES + (k + 1) % SIDES;
      index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
    this.geometry = new THREE.BufferGeometry().setAttribute('position', this.points).setIndex(index);
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.count = 0;
  }

  reset() { this.count = 0; }

  // From (x1, z1) to (x2, z2), skipping the part before `start` (0-1).
  add(x1, z1, x2, z2, start) {
    const { STEPS, SIDES, MOST } = Arcs;
    if (this.count >= MOST) return;
    const dx = x2 - x1, dz = z2 - z1, length = Math.hypot(dx, dz) || 1;
    const height = Math.min(0.6, 0.2 + length * 0.09), across = -dz / length, along = dx / length;
    let p = this.count++ * SIDES * (STEPS + 1) * 3;
    for (let i = 0; i <= STEPS; i++) {
      const u = start + (1 - start) * i / STEPS;
      const slope = height * 4 * (1 - 2 * u) / length, tilt = 1 / Math.hypot(1, slope); // keeps the tube round
      const x = x1 + dx * u, y = 0.12 + height * 4 * u * (1 - u), z = z1 + dz * u;
      for (let k = 0; k < SIDES; k++) {
        const a = k / SIDES * 2 * Math.PI, side = Math.cos(a) * this.radius, up = Math.sin(a) * this.radius;
        this.points.array[p++] = x + across * side - dx / length * slope * tilt * up;
        this.points.array[p++] = y + up * tilt;
        this.points.array[p++] = z + along * side - dz / length * slope * tilt * up;
      }
    }
  }

  hide() {
    this.geometry.setDrawRange(0, this.count * Arcs.STEPS * Arcs.SIDES * 6);
    this.points.needsUpdate = true;
  }
}
