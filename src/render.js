// Draws the note highway. Reads game state, never changes it.
import * as THREE from '../vendor/three.module.min.js';

export const COLORS = [0x35c759, 0xff4b45, 0xffd52e, 0x4a9bff, 0xff9626];
const OPEN = 0xb56bff, DEAD = 0x44464e;
const SPEED = 9, AHEAD = 2.8, BEHIND = 0.35;   // units per second, seconds, seconds
const MUTE = new THREE.Color(0x9a9ca6);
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
    const ribbon = flat(0xffffff, { vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
    const pool = make => {
      const list = []; let used = 0;
      return { take: () => { const m = list[used] ?? (list.push(make()), this.scene.add(list[used]), list[used]); used++; m.visible = true; return m; },
               reset: () => { used = 0; }, hide: () => { for (let i = used; i < list.length; i++) list[i].visible = false; } };
    };
    this.pools = {
      gem: pool(() => { const m = new THREE.Mesh(gem); m.add(new THREE.Mesh(top)); m.children[0].position.y = 0.1; return m; }),
      bar: pool(() => new THREE.Mesh(box)),
      beat: pool(() => new THREE.Mesh(box)),
      link: pool(() => {
        const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 3));
        return new THREE.Mesh(g, ribbon);
      }),
    };
    // Marker on each note: dark = strum, white = hammer-on or pull-off, none = tap.
    this.markers = { strum: dark, hopo: white, tap: null };
    this.linkColors = [new THREE.Color(), new THREE.Color()];
    this.beatMats = [flat(0x2c2e37), flat(0x5b5e6b)];
    this.resize();
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize);
  }

  get info() {
    const gl = this.gl.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown',
             width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, smoothEdges: gl.getContextAttributes().antialias };
  }

  dispose() { removeEventListener('resize', this.onResize); this.gl.dispose(); this.gl.forceContextLoss(); }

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

  // A thin colored line from the previous note, meaning this one needs no strum.
  // It fades from one note's color to the next, so it can't be mistaken for the highway's lines.
  #link(pool, from, to, z) {
    let best = null;                                  // join the closest pair of frets
    for (const a of lanesOf(from)) for (const b of lanesOf(to)) {
      if (!best || Math.abs((a ?? 2) - (b ?? 2)) < Math.abs((best[0] ?? 2) - (best[1] ?? 2))) best = [a, b];
    }
    let z1 = z(from.time), x1 = laneX(best[0] ?? 2);
    const z2 = z(to.time), x2 = laneX(best[1] ?? 2);
    if (z2 >= -0.05) return;
    const [c1, c2] = best.map((lane, i) => this.linkColors[i].set(lane === null ? OPEN : COLORS[lane]).lerp(MUTE, 0.25));
    if (z1 > 0) {                                     // start at the rings once it's played
      const gone = z1 / (z1 - z2);
      x1 += (x2 - x1) * gone; c1.lerp(c2, gone); z1 = 0;
    }
    const m = pool.take(), dx = x2 - x1, dz = z2 - z1;
    m.position.set((x1 + x2) / 2, 0.02, (z1 + z2) / 2);
    m.scale.set(0.08, 1, Math.hypot(dx, dz));
    m.rotation.y = Math.atan2(dx, dz);
    const { position, color } = m.geometry.attributes;
    for (let i = 0; i < 4; i++) { const c = position.getZ(i) > 0 ? c2 : c1; color.setXYZ(i, c.r, c.g, c.b); }
    color.needsUpdate = true;
  }

  draw(t, engine, beats, frets, dt) {
    const { gem, bar, beat, link } = this.pools, pools = Object.values(this.pools);
    for (const p of pools) p.reset();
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
        if (skip && n.index > 0) this.#link(link, engine.notes[n.index - 1], n, z);
        for (const i of lanes) {
          const color = dead ? DEAD : i === null ? OPEN : COLORS[i], x = i === null ? 0 : laneX(i);
          if (n.len && !(n.state === 'hit' && n.held >= n.len)) {
            const from = n.sustaining ? t : Math.max(n.time, t - BEHIND), to = Math.min(n.time + n.len, t + AHEAD);
            if (to > from) {
              const m = bar.take();
              m.material = this.tails[color];
              m.position.set(x, 0, (z(from) + z(to)) / 2); m.scale.set(n.sustaining ? 0.3 + 0.35 * engine.whammy : 0.18, 0.04, (to - from) * SPEED);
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
        if (n.sustaining) this.targets.forEach((g, i) => { if (!n.mask || n.mask >> i & 1) g.heat = Math.max(g.heat, engine.whammying ? 1 : 0.55); });
      }
    }
    for (const p of pools) p.hide();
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
