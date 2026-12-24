// Where the band plays behind the menus: a clearing in a prehistoric forest at dusk, below an erupting volcano.
import * as THREE from '../vendor/three.module.min.js';
import { Shape } from './dinos.js';
import { V, mix, noise, plain, picture, softDot, amp } from './scenery.js';

const PEAK = V(5, 19, -56), FALL = 7;        // where the lava comes out, and how fast it falls
const BOMBS = 90, PUFFS = 26, EMBERS = 60;

export class Forest {
  back = -4.1; open = true;
  constructor(scene) {
    scene.fog = new THREE.Fog(0x4a2740, 16, 105);
    const sky = picture(4, 128, g => { const f = g.createLinearGradient(0, 0, 0, 128); for (const [at, c] of [[0, '#0d1030'], [0.22, '#2a1a4c'], [0.38, '#7a2c50'], [0.47, '#d9583a'], [0.5, '#ffb060'], [0.51, '#4a2740']]) f.addColorStop(at, c); g.fillStyle = f; g.fillRect(0, 0, 4, 128); }, true);
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(76, 16, 24), plain(0xffffff, { map: sky, side: THREE.BackSide, fog: false, depthWrite: false })));
    scene.add(new THREE.HemisphereLight(0xc0a8e0, 0x3a4a2a, 1.15));
    const key = new THREE.DirectionalLight(0xffd2a0, 1.7); key.position.set(3, 5, 9); scene.add(key);
    const glow = new THREE.DirectionalLight(0xff5a28, 1.6); glow.position.copy(PEAK); scene.add(glow);
    this.#ground(scene); this.#volcano(scene);

    this.fires = [-3.7, 3.7].map(x => {                                 // torches beside the band
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), plain(0xffa030, { fog: false })); flame.position.set(x, 1.85, 1.2); scene.add(flame);
      const light = new THREE.PointLight(0xff9040, 9, 9, 1.5); light.position.set(x, 2.1, 1.4); scene.add(light);
      return { flame, light };
    });
    const wing = new Shape().tri([0, 0, -0.35], [0, 0, 0.35], [2.1, 0.15, 0.1], 0x1c1226).mesh();
    this.fliers = Array.from({ length: 5 }, (_, i) => {                  // pterosaurs
      const g = new THREE.Group(), left = wing.clone(), right = wing.clone(); left.scale.x = -1;
      g.add(left, right, new Shape().spike([0, 0, -0.4], [0, 0.05, 1.3], 0.13, 0x1c1226).spike([0, 0.1, 0.5], [0, 0.45, -0.1], 0.08, 0x1c1226).mesh());
      scene.add(g); return { g, left, right, size: mix(0.8, 1.5, noise(i + 4)) };
    });
  }

  #ground(scene) {
    const s = new Shape(), GREENS = [0x3f6b34, 0x4a7a3a, 0x36602f, 0x557f3c], high = (x, z) => { const r = Math.hypot(x, z - 1); return r < 10 ? 0 : (r - 10) * 0.05 * noise(x * 3 + z * 7); };
    for (let i = -11; i < 11; i++) for (let k = -13; k < 8; k++) {
      const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => { const x = (i + a) * 5, z = (k + b) * 5; return [x, high(x, z) - 0.02, z]; });
      s.tri(p[0], p[1], p[2], GREENS[Math.floor(noise(i * 9 + k) * 4)]).tri(p[0], p[2], p[3], GREENS[Math.floor(noise(i * 5 + k * 3) * 4)]);
    }
    for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI, b = (i + 1) / 12 * 2 * Math.PI, r = j => mix(5, 5.8, noise(j % 12)); s.tri([0, 0.005, 0.6], [Math.cos(a) * r(i), 0.005, 0.6 + Math.sin(a) * r(i) * 0.7], [Math.cos(b) * r(i + 1), 0.005, 0.6 + Math.sin(b) * r(i + 1) * 0.7], i % 2 ? 0x7a5a3c : 0x735437); }
    s.drum(0, 0.21, -1.65, 1.95, 0.46, 0x6e6a72, { sides: 9, ends: 0x827e86, top: 1.8 });       // a flat rock for the drums
    amp(s, -3.6, 0, -1.5, 1); amp(s, 3.6, 0, -1.5, 1);
    for (const x of [-3.7, 3.7]) s.drum(x, 0.85, 1.2, 0.05, 1.7, 0x5a3c24, { sides: 5 }).drum(x, 1.68, 1.2, 0.07, 0.16, 0x3a2818, { sides: 6, top: 0.13 });
    for (let i = 0; i < 22; i++) { const a = noise(i + 50) * 2 * Math.PI, r = mix(6.5, 9, noise(i + 90)), x = Math.cos(a) * r, z = 1 + Math.sin(a) * r, w = mix(0.25, 0.8, noise(i + 10)); if (z < 7 && Math.abs(x) > 4.5) s.spike([x, -0.1, z], [x + 0.1, w, z], w, 0x6a6670, 6); }
    // Conifers and tree ferns, thick at the sides and thin towards the volcano.
    for (let i = 0; i < 150; i++) {
      const a = noise(i) * 2 * Math.PI, r = mix(10.5, 36, noise(i + 200) ** 1.4), x = Math.cos(a) * r, z = 1 + Math.sin(a) * r, h = mix(4.5, 9, noise(i + 400)), y = high(x, z) - 0.1;
      if (z < 0 && Math.abs(x - PEAK.x * -z / 56) < 4.5 + -z * 0.42) continue;
      if (i % 3) { s.drum(x, y + h * 0.25, z, 0.24, h * 0.5, 0x4a3424, { sides: 5, top: 0.15 }); for (let k = 0; k < 3; k++) s.spike([x, y + h * (0.24 + k * 0.2), z], [x, y + h * (0.62 + k * 0.19), z], h * (0.24 - k * 0.05), [0x24482c, 0x2c5634, 0x35633a][k], 6); }
      else this.#fern(s, x, y, z, h * 0.7, i);
    }
    for (let i = 0; i < 26; i++) { const a = noise(i + 700) * 2 * Math.PI, r = mix(7, 10, noise(i + 720)), x = Math.cos(a) * r, z = 1 + Math.sin(a) * r; if (z < 6 && (z > -4 || Math.abs(x) > 3)) this.#fern(s, x, 0, z, 0.25, i); }
    scene.add(s.mesh());
  }
  #fern(s, x, y, z, h, seed) {
    s.drum(x, y + h / 2, z, 0.17, h, 0x5a3e28, { sides: 5, top: 0.11 });
    const long = h < 1 ? 1 : 2.1;
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * 2 * Math.PI + seed, c = Math.cos(a), q = Math.sin(a), at = (r, up, w) => [x + c * r - q * w, y + h + up, z + q * r + c * w], col = k % 2 ? 0x4f8a3c : 0x3f7434;
      s.tri(at(0, 0, 0), at(long * 0.55, long * 0.3, -0.2), at(long * 0.55, long * 0.3, 0.2), col).tri(at(long * 0.55, long * 0.3, -0.2), at(long * 0.55, long * 0.3, 0.2), at(long, -long * 0.12, 0), col);
    }
  }

  #volcano(scene) {
    const rock = new Shape(), lava = new Shape(), { x: px, y: top, z: pz } = PEAK, SIDES = 14;
    const point = (k, f, out = 0) => { const a = k / SIDES * 2 * Math.PI, r = 3.2 + 25 * (1 - f) ** 1.7 + out, bump = f > 0.99 ? noise(k % SIDES) * 1.3 : (noise(k % SIDES + f * 40) - 0.5) * 2.4 * (1 - f); return [px + Math.cos(a) * (r + bump), f * top + (f > 0.99 ? bump * 0.6 : 0), pz + Math.sin(a) * (r + bump)]; };
    const levels = [0, 0.22, 0.45, 0.7, 1];
    for (let i = 0; i < 4; i++) for (let k = 0; k < SIDES; k++) rock.quad(point(k, levels[i]), point(k + 1, levels[i]), point(k + 1, levels[i + 1]), point(k, levels[i + 1]), [0x4a3440, 0x523a44, 0x443038][(k + i) % 3]);
    // Streams run down the side that faces the band (a quarter turn is towards it).
    for (const [k, low, wide] of [[3.35, 0.05, 0.36], [2.2, 0.4, 0.22], [4.5, 0.3, 0.26], [3.8, 0.55, 0.2]]) {
      const steps = 9; for (let i = 0; i < steps; i++) {
        const row = j => { const f = mix(1, low, j / steps), bend = k + 0.22 * Math.sin(j * 1.7 + k); const w = wide * (j === steps ? 0.2 : 1) * mix(0.8, 1.2, noise(j + k * 9)); return [bend - w, bend + w].map(q => this.#onSlope(q, f, px, top, pz, SIDES)); };
        const [a, b] = row(i), [c, d] = row(i + 1); lava.quad(a, b, d, c, [0xffd050, 0xff9a30, 0xff6a20, 0xf04818][Math.min(3, i >> 1)]);
      }
    }
    lava.drum(px, top - 0.5, pz, 3.1, 0.2, 0xffc040, { sides: 12 });
    scene.add(rock.mesh());
    this.lava = lava.mesh(plain(0xffffff, { vertexColors: true, fog: false, side: THREE.DoubleSide })); scene.add(this.lava);
    const dot = softDot();
    this.shine = new THREE.Sprite(plain2({ map: dot, color: 0xff6a28, opacity: 0.5, blending: THREE.AdditiveBlending })); this.shine.position.set(px, top + 2, pz - 1); scene.add(this.shine);
    this.puffs = Array.from({ length: PUFFS }, () => { const m = new THREE.Mesh(PUFF, new THREE.MeshLambertMaterial({ color: 0x6a5664, flatShading: true, transparent: true, fog: false })); scene.add(m); return m; });
    this.bombs = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), plain(0xffffff, { fog: false }), BOMBS); this.bombs.frustumCulled = false; scene.add(this.bombs);
    this.embers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.022), plain(0xffa040, { fog: false }), EMBERS); this.embers.frustumCulled = false; scene.add(this.embers);
    for (let i = 0; i < BOMBS; i++) this.bombs.setColorAt(i, new THREE.Color([0xffe070, 0xffa030, 0xff6a20][i % 3]));
  }
  // Just above the slope, at a place between two edges.
  #onSlope(q, f, px, top, pz, SIDES) { const a = q / SIDES * 2 * Math.PI, r = 3.2 + 25 * (1 - f) ** 1.7 + 1.5 * (1 - f) + 0.35; return [px + Math.cos(a) * r, f * top + 0.25, pz + Math.sin(a) * r]; }

  animate(time, now) {
    // It never stops, but swells and calms down slowly. No flashes: those can harm people.
    const force = 0.75 + 0.25 * Math.sin(time * 0.45), { x: px, y: top, z: pz } = PEAK;
    for (let i = 0; i < BOMBS; i++) {
      const life = mix(2.6, 4.4, noise(i)), turn = time / life + noise(i + 30), round = Math.floor(turn), t = (turn - round) * life, a = noise(i * 3 + round) * 2 * Math.PI, out = mix(0.5, 3.4, noise(i * 7 + round * 5)), up = mix(8, 14.5, noise(i * 11 + round * 3)) * force;
      spot.position.set(px + Math.cos(a) * out * t, top + up * t - FALL * t * t / 2, pz + Math.sin(a) * out * t + 0.3 * t);
      spot.rotation.set(t * 2, t * 3, 0); spot.scale.setScalar(mix(0.17, 0.42, noise(i + 60)) * (1 - 0.6 * t / life) * +(spot.position.y > 4)); spot.updateMatrix(); this.bombs.setMatrixAt(i, spot.matrix);
    }
    this.bombs.instanceMatrix.needsUpdate = true;
    this.puffs.forEach((m, i) => {
      const p = wrap(time * 0.045 + i / PUFFS), sway = noise(i + 5) - 0.5;
      m.position.set(px + 14 * p ** 1.6 + sway * 5 * p, top + 0.5 + 19 * p, pz - 2 + (noise(i + 15) - 0.5) * 5 * p); m.scale.setScalar(mix(1.4, 6.5, p ** 0.8) * mix(0.8, 1.2, noise(i + 25))); m.rotation.set(i, time * 0.1 + i, 0);
      m.material.opacity = Math.min(1, p * 8) * (1 - p) ** 0.7 * 0.9; m.material.emissive.setRGB(0.75 * (1 - p) ** 5, 0.2 * (1 - p) ** 5, 0.04 * (1 - p) ** 5);
    });
    this.shine.scale.setScalar(25 + 4 * force); this.shine.material.opacity = 0.3 + 0.2 * force; this.lava.material.color.setScalar(0.85 + 0.15 * Math.sin(time * 0.8));
    for (let i = 0; i < EMBERS; i++) {
      const p = wrap(time * mix(0.03, 0.07, noise(i)) + noise(i + 11));
      spot.position.set((noise(i + 21) - 0.5) * 18 + Math.sin(time * 0.6 + i) * 0.5 + p * 2, 6.5 * (1 - p), mix(-6, 7, noise(i + 31))); spot.scale.setScalar(Math.min(1, 6 * p, 6 * (1 - p))); spot.updateMatrix(); this.embers.setMatrixAt(i, spot.matrix);
    }
    this.embers.instanceMatrix.needsUpdate = true;
    this.fires.forEach(({ flame, light }, i) => { const f = 0.5 + 0.25 * Math.sin(time * 5 + i) + 0.25 * Math.sin(time * 8.3 + i * 2); flame.scale.set(0.9, 1.4 + 0.5 * f, 0.9); flame.rotation.y = time * 2; light.intensity = 8 + 2 * f; });
    this.fliers.forEach(({ g, left, right, size }, i) => {
      const a = time * 0.11 * mix(0.8, 1.2, noise(i)) + i * 1.3, r = 13 + i * 2, flap = 0.5 * Math.sin(time * 3.2 + i * 2) * (0.4 + 0.6 * (Math.sin(time * 0.5 + i) > 0));
      g.position.set(px + Math.cos(a) * r, 15 + i * 1.6 + Math.sin(time * 0.4 + i), -34 + Math.sin(a) * r * 0.6); g.rotation.y = -a; g.scale.setScalar(size); left.rotation.z = -flap; right.rotation.z = flap;
    });
  }
}
const wrap = x => x - Math.floor(x);
const spot = new THREE.Object3D(), PUFF = new THREE.IcosahedronGeometry(1, 0);
const plain2 = opts => new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, ...opts });
