// Draws the note highway. Reads game state, never changes it.
// The other views (see views.js) extend this one, so they all agree about when to play.
import * as THREE from '../vendor/three.module.min.js';

export const COLORS = [0x35c759, 0xff4b45, 0xffd52e, 0x4a9bff, 0xff9626];
export const OPEN = 0xb56bff, DEAD = 0x44464e;
// What's behind the notes. Distant things dissolve into it, or into plain darkness if there's nothing.
const behind = { bandPicture: { value: null }, bandSize: { value: new THREE.Vector2(1, 1) }, bandLight: { value: 0 } };
const dissolve = material => {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, behind);
    shader.fragmentShader = 'uniform sampler2D bandPicture; uniform vec2 bandSize; uniform float bandLight;\n' + shader.fragmentShader.replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        vec3 distant = bandLight > 0.0 ? linearToOutputTexel(vec4(texture2D(bandPicture, gl_FragCoord.xy / bandSize).rgb * bandLight, 1.0)).rgb : fogColor;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, distant, smoothstep(fogNear, fogFar, vFogDepth));
      #endif`);
  };
  return material;
};
export const flat = (color, opts = {}) => dissolve(new THREE.MeshBasicMaterial({ color, ...opts }));
export const glowing = color => dissolve(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.4 }));
const MUTE = new THREE.Color(0x9a9ca6);
export const laneX = i => (i - 2) * 1.1;
export const lanesOf = n => n.mask ? [0, 1, 2, 3, 4].filter(i => n.mask >> i & 1) : [null];

// Makes the graphics card move the points of everything drawn with a material. `place` is code
// that sets mvPosition and gl_Position, and `fade` is code that makes distant parts see-through.
export function reshape(material, uniforms, declare, place, fade) {
  const varying = declare.split('\n').filter(line => line.startsWith('varying')).join('\n');
  material.transparent = true;
  material.customProgramCacheKey = () => declare + place + fade; // or Three.js mixes them up
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = declare + '\n' + shader.vertexShader.replace('#include <project_vertex>', place);
    shader.fragmentShader = varying + '\n' + shader.fragmentShader.replace('#include <fog_fragment>', fade);
  };
}

export class Renderer {
  // What the other views change about the picture.
  speed = 9;                 // units per second
  ahead = 2.8;               // seconds of notes shown
  behind = 0.35;             // seconds a note stays after its time
  past = 0.35;               // the same for held notes' tails and beat lines
  fov = 50;
  tail = 0.18;               // width of a held note's tail
  joinChords = false;        // draw a chord as one piece
  hideMissed = false;        // the view draws missed notes itself
  fill = false;              // with touch frets below the picture: line the lanes up with them if possible
  bandLight = 0.65;          // how bright the band behind the notes is
  hud = '';                  // where the score goes: '' (left), 'middle' or 'top'

  // slices: how many pieces long shapes are cut into, so that they can bend.
  constructor(canvas, smooth = true, slices = 1) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: smooth, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene();
    this.scene.background = this.dark = new THREE.Color(0x101116);
    this.scene.fog = new THREE.Fog(0x101116, 16, 27);
    this.camera = this.makeCamera();
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 8, 5);
    this.scene.add(sun, new THREE.AmbientLight(0xffffff, 1.1));
    this.sun = sun;

    const box = this.box = new THREE.BoxGeometry(1, 1, 1, 1, 1, slices);
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.scale.set(sx, sy, sz); this.scene.add(m);
      return m;
    };
    this.add = add;
    this.track = [add(box, flat(0x1a1b22), 0, -0.1, -11, 5.8, 0.1, 30)];
    this.rail = flat(0x8a8d99);
    for (const x of [-2.95, 2.95]) this.track.push(add(box, this.rail, x, 0, -11, 0.08, 0.14, 30));
    for (let i = 0; i < 5; i++) this.track.push(add(box, flat(0x33353f), laneX(i), -0.04, -11, 0.04, 0.02, 30));

    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 128;
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, '#fff'); fade.addColorStop(0.45, '#888'); fade.addColorStop(1, '#000');
    g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
    this.soft = new THREE.CanvasTexture(c);

    this.targets = COLORS.map((color, i) => ({ ...this.makeTarget(color, laneX(i)), heat: 0 }));

    const gem = this.makeGem();
    const top = new THREE.CylinderGeometry(0.2, 0.2, 0.08, 24);
    this.mats = Object.fromEntries([...COLORS, OPEN, DEAD].map(c => [c, glowing(c)]));
    this.tails = Object.fromEntries([...COLORS, OPEN, DEAD].map(c => [c, flat(c)]));
    const dark = flat(0x15161b), white = flat(0xffffff);
    const ribbon = this.ribbon = flat(0xffffff, { vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
    const pool = this.makePool = make => {
      const list = []; let used = 0;
      return { take: () => { const m = list[used] ?? this.#added(list, make()); used++; m.visible = true; return m; },
               reset: () => { used = 0; }, hide: () => { for (let i = used; i < list.length; i++) list[i].visible = false; } };
    };
    this.pools = {
      gem: pool(() => { const m = new THREE.Mesh(gem); m.add(new THREE.Mesh(top)); m.children[0].position.y = 0.1; return m; }),
      bar: pool(() => new THREE.Mesh(box)),
      beat: pool(() => new THREE.Mesh(box)),
      link: pool(() => {
        const g = new THREE.PlaneGeometry(1, 1, 1, slices).rotateX(-Math.PI / 2);
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
        return new THREE.Mesh(g, ribbon);
      }),
    };
    // Marker on each note: dark = strum, white = hammer-on or pull-off, none = tap.
    this.markers = { strum: dark, hopo: white, tap: null };
    this.linkColors = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    this.join = flat(0xc3c5ce);
    this.beatMats = [flat(0x2c2e37), flat(0x5b5e6b)];
    this.build();
    this.resize();
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize);
  }

  #added(list, mesh) { mesh.traverse(m => { m.frustumCulled = false; }); list.push(mesh); this.scene.add(mesh); return mesh; }

  makeCamera() {
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
    camera.position.set(0, 5.2, 5.4);
    camera.lookAt(0, 0, -5.2);
    return camera;
  }

  makeGem() { return new THREE.CylinderGeometry(0.38, 0.46, 0.2, 32); }

  // Where a fret's notes are played: always visible, lit while the fret is held, and lit by hits.
  makeTarget(color, x) {
    const { add } = this;
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 40), flat(0x0b0c10), x, 0, 0);
    const ring = add(new THREE.TorusGeometry(0.46, 0.06, 12, 40), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 }), x, 0.05, 0);
    ring.rotation.x = Math.PI / 2;
    const cap = add(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 32), flat(color), x, 0.04, 0);
    const glow = add(new THREE.CircleGeometry(1.5, 40), this.glowMaterial(color), x, 0.3, 0);
    glow.rotation.x = -Math.PI / 2;
    return { ring, cap, glow };
  }
  glowMaterial(color) { return flat(color, { map: this.soft, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }); }

  // For the other views: extra scenery, a new song (or null for none), and each frame.
  build() {}
  load(song) {}
  animate(t, engine, dt) {}

  get info() {
    const gl = this.gl.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown',
             width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, smoothEdges: gl.getContextAttributes().antialias };
  }

  // The band that plays behind the notes (see band.js), or null.
  #band = null; #bandDrawn = null; #bandAge = 0;
  bandEvery = 0;             // seconds between its pictures, which can be fewer than those of the notes
  get band() { return this.#band; }
  set band(band) { if (band !== this.#band) this.#band?.dispose(); this.#band = band; }
  #drawBand(t, dt) {
    const on = !!this.band, light = this.bandLight * (this.band?.where === 'garage' ? 0.6 : 1);   // the garage is much brighter
    this.gl.getDrawingBufferSize(behind.bandSize.value);
    this.#bandAge += dt;
    if (!on) behind.bandPicture.value = null;
    else if (this.#bandDrawn !== this.band || this.#bandAge > this.bandEvery - 0.003) { behind.bandPicture.value = this.band.draw(this.gl, t, this.#bandAge, ...this.size); this.#bandAge = 0; }
    this.#bandDrawn = this.band;
    behind.bandLight.value = on ? light : 0;
    this.scene.background = behind.bandPicture.value ?? this.dark; this.scene.backgroundIntensity = on ? light : 1;
  }

  // Only the band, for the menus.
  drawBand(t, dt) {
    this.bare ??= new THREE.Scene();
    this.bare.background = this.band.draw(this.gl, t, dt, ...this.size);
    this.gl.render(this.bare, this.camera);
  }

  dispose() { this.band = null; removeEventListener('resize', this.onResize); this.gl.dispose(); this.gl.forceContextLoss(); }

  // The size on the page: smaller than the window when there are touch frets below it.
  get size() { const c = this.gl.domElement; return [c.clientWidth || innerWidth, c.clientHeight || innerHeight]; }

  // Less sharp is less work on dense screens, such as those of phones.
  sharp = true;
  #density() { this.gl.setPixelRatio(Math.min(devicePixelRatio, this.sharp ? 2 : 1)); }
  resize() {
    const [width, height] = this.size;
    this.#density();
    this.gl.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Keep the whole highway in view on narrow windows.
    this.camera.fov = Math.min(95, this.fov * Math.max(1, 1.15 / this.camera.aspect));
    if (this.fill && this.camera.aspect < 1) {          // five lanes exactly as wide as the screen, where the frets are
      const away = -this.camera.position.dot(this.camera.getWorldDirection(new THREE.Vector3()));
      this.camera.fov = Math.max(this.fov, 2 * Math.atan(2.5 * 1.1 / (away * this.camera.aspect)) * 180 / Math.PI);
    }
    this.camera.updateProjectionMatrix();
  }

  // For views seen from straight above: units shown above and below the frets, and at least how many across.
  fit(up, down, across) {
    const [width, height] = this.size;
    this.#density();
    this.gl.setSize(width, height, false);
    const c = this.camera, aspect = width / height, scale = Math.max(1, across / (aspect * (up + down)));
    c.top = up * scale; c.bottom = -down * scale;
    c.right = aspect * (c.top - c.bottom) / 2; c.left = -c.right;
    c.updateProjectionMatrix();
  }

  flash(mask) {
    this.targets.forEach((t, i) => { if (!mask || mask >> i & 1) t.heat = 1; });
  }

  // A thin colored line from the previous note, meaning this one needs no strum.
  // It fades from one note's color to the next, so it can't be mistaken for the highway's lines.
  #link(from, to, z) {
    const best = this.closest(from, to);
    let z1 = z(from.time), x1 = laneX(best[0] ?? 2);
    const z2 = z(to.time), x2 = laneX(best[1] ?? 2);
    if (z2 >= -0.05) return;
    const [c1, c2] = this.tint(...best);
    if (z1 > 0) {                                     // start at the rings once it's played
      const gone = z1 / (z1 - z2);
      x1 += (x2 - x1) * gone; c1.lerp(c2, gone); z1 = 0;
    }
    this.line(x1, z1, x2, z2, c1, c2, 0.08);
  }

  // The closest pair of frets between two notes.
  closest(from, to) {
    let best = null;
    for (const a of lanesOf(from)) for (const b of lanesOf(to)) {
      if (!best || Math.abs((a ?? 2) - (b ?? 2)) < Math.abs((best[0] ?? 2) - (best[1] ?? 2))) best = [a, b];
    }
    return best;
  }

  tint(...lanes) { return lanes.map((lane, i) => this.linkColors[i].set(lane === null ? OPEN : COLORS[lane]).lerp(MUTE, 0.25)); }

  line(x1, z1, x2, z2, c1, c2, width) {
    const m = this.pools.link.take(), dx = x2 - x1, dz = z2 - z1;
    m.position.set((x1 + x2) / 2, 0.02, (z1 + z2) / 2);
    m.scale.set(width, 1, Math.hypot(dx, dz));
    m.rotation.y = Math.atan2(dx, dz);
    const { position, color } = m.geometry.attributes;
    for (let i = 0; i < position.count; i++) { const c = this.linkColors[2].lerpColors(c1, c2, position.getZ(i) + 0.5); color.setXYZ(i, c.r, c.g, c.b); }
    color.needsUpdate = true;
  }

  draw(t, engine, beats, frets, dt) {
    const pools = Object.values(this.pools);
    for (const p of pools) p.reset();
    this.whammy = engine?.whammy ?? 0;
    this.animate(t, engine, dt);
    this.drawNotes(t, engine, beats, dt);
    for (const p of pools) p.hide();
    this.targets.forEach((g, i) => {
      const down = frets >> i & 1;
      g.cap.visible = !!down;
      g.ring.material.emissiveIntensity = down ? 1 : 0.3;
      g.heat = Math.max(0, g.heat - dt * 5);
      g.glow.material.opacity = g.heat;
      g.glow.scale.setScalar(0.5 + (1 - g.heat) * 0.5);
    });
    this.#drawBand(t, dt);
    this.gl.render(this.scene, this.camera);
  }

  drawNotes(t, engine, beats) {
    const { gem, bar, beat } = this.pools;
    const { speed: SPEED, ahead: AHEAD, behind: BEHIND, past: PAST } = this;
    if (engine) {
      const z = time => -(time - t) * SPEED;
      for (const b of visible(beats, t - PAST, t + AHEAD)) {
        const m = beat.take();
        m.material = this.beatMats[+b.measure];
        m.position.set(0, -0.035, z(b.time)); m.scale.set(5.8, 0.01, b.measure ? 0.07 : 0.04);
      }
      for (const n of engine.notes) {
        if (n.time > t + AHEAD) break;
        if (n.time + n.len < t - BEHIND) continue;
        const dead = n.state === 'missed' || (n.state === 'hit' && !n.sustaining);
        const lanes = lanesOf(n), skip = n.state === 'waiting' && engine.canSkipStrum(n);
        if (skip && !n.plain && n.index > 0) this.#link(engine.notes[n.index - 1], n, z);
        if (this.joinChords && lanes.length > 1 && n.state === 'waiting') {
          const m = bar.take();
          m.material = this.join;
          m.position.set((laneX(lanes[0]) + laneX(lanes.at(-1))) / 2, 0.05, z(n.time));
          m.scale.set(laneX(lanes.at(-1)) - laneX(lanes[0]), 0.02, 0.12);
        }
        for (const i of lanes) {
          const color = dead ? DEAD : i === null ? OPEN : COLORS[i], x = i === null ? 0 : laneX(i);
          if (n.len && !(n.state === 'hit' && n.held >= n.len)) {
            const from = n.sustaining ? t : Math.max(n.time, t - PAST), to = Math.min(n.time + n.len, t + AHEAD);
            if (to > from) {
              const m = bar.take();
              m.material = this.tails[color];
              m.position.set(x, 0, (z(from) + z(to)) / 2); m.scale.set(n.sustaining ? this.tail + 0.12 + 0.35 * engine.whammy : this.tail, 0.04, (to - from) * SPEED);
            }
          }
          if (n.state === 'hit' || n.time < t - BEHIND || (this.hideMissed && n.state === 'missed')) continue;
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
  }
}

function* visible(list, from, to) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = lo + hi >> 1; if (list[m].time < from) lo = m + 1; else hi = m; }
  for (; lo < list.length && list[lo].time < to; lo++) yield list[lo];
}
