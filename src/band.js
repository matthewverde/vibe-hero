// The band that plays behind the notes: four dinosaurs, on a stage with a crowd in a Live Show, in a
// garage, or in a forest behind the menus. Drawn small and stretched, like a Nintendo 64 game, which also keeps it cheap.
// It only decorates: nothing here knows about hits or scores.
import * as THREE from '../vendor/three.module.min.js';
import { Dino, Shape, makeGuitar, makeDrums, repaint, PAINT, SPOTS, skin } from './dinos.js';
import { makeWear, SKINS, GEAR } from './outfits.js';
import { planShots, Clock } from './shots.js';
import { Forest } from './forest.js';
import { V, mix, clamp, ease, noise, plain, picture, softDot, amp } from './scenery.js';

const LINES = 300;                   // height of the picture before it's stretched
const PLACES = { guitar: [-2.5, 0, 0.7], vocals: [0, 0, 1.5], drums: [0, 0.45, -1.7], bass: [2.4, 0, 0.6] };
const TURNS = { guitar: 0.2, vocals: 0, drums: 0, bass: -0.2 };
const RGB = [0xff2a2a, 0x22ff55, 0x2a55ff].map(c => new THREE.Color(c));
const sign = () => picture(64, 64, g => { g.fillStyle = '#f2f0e6'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#b8242c'; g.font = '900 21px system-ui'; g.textAlign = 'center'; g.fillText('VIBE', 32, 30); g.fillText('HERO', 32, 50); });

// --- Where they play ---

class Stage {
  open = true;                       // no walls in the camera's way
  back = -4.1;                       // how far behind them the camera can go
  constructor(scene) {
    scene.background = new THREE.Color(0x05050b); scene.fog = new THREE.FogExp2(0x0b0a18, 0.045);
    scene.add(new THREE.HemisphereLight(0xc4ccff, 0x4a3c5c, 1.1));
    const key = new THREE.DirectionalLight(0xfff0dd, 1.7); key.position.set(2, 6, 9); scene.add(key);
    const s = new Shape();
    for (let i = 0; i < 9; i++) s.box(-6.4 + i * 1.6, -0.06, -0.4, 1.57, 0.12, 9.4, i % 2 ? 0x2c2833 : 0x25222c);
    s.box(0, -0.75, 4.25, 14.4, 1.3, 0.1, 0x121218).box(0, 0.01, 4.2, 14.4, 0.06, 0.14, 0x6a6d7c).box(0, 0.2, -1.6, 3.3, 0.45, 2.7, 0x1b1a24).box(0, 0.4, -0.24, 3.3, 0.06, 0.04, 0x8a8d99);
    amp(s, -3.9, 0, -1.6); amp(s, -2.8, 0, -1.9); amp(s, 3.9, 0, -1.6); amp(s, 2.8, 0, -1.9);
    for (const x of [-1.5, 1.5]) { s.box(x, 0.13, 3.2, 0.7, 0.24, 0.42, 0x15151b).box(x, 0.2, 2.98, 0.6, 0.2, 0.03, 0x3a3a44); }   // the band's own speakers
    for (const x of [-6.6, 6.6]) for (let i = 0; i < 4; i++) s.box(x, 0.6 + i * 1.1, 3.2, 1.3, 1.05, 0.9, 0x121218).box(x, 0.6 + i * 1.1, 3.66, 1.1, 0.85, 0.01, 0x2a2a33);
    for (const z of [1.6, -3.3]) {                                     // the frames the lamps hang from
      for (const y of [5.6, 6]) s.box(0, y, z, 14.6, 0.07, 0.07, 0x5b5e6b);
      for (let i = 0; i < 18; i++) s.box(-7 + i * 0.82, 5.8, z, 0.58, 0.04, 0.04, 0x44464e, i % 2 ? 0.75 : -0.75);
    }
    scene.add(s.mesh());

    // A wall of big square lamps behind the band, which plays along.
    this.cells = new Uint8Array(24 * 10 * 4).fill(255);
    this.wall = new THREE.DataTexture(this.cells, 24, 10); this.wall.colorSpace = THREE.SRGBColorSpace; this.wall.needsUpdate = true;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.6), plain(0x747474, { map: this.wall, fog: false })); screen.position.set(0, 2.9, -4.6); scene.add(screen);

    // Beams of light, brightest at the lamp.
    this.beams = [];
    const cone = new THREE.CylinderGeometry(0.07, 0.95, 8, 10, 1, true).translate(0, -4, 0), shade = new Float32Array(cone.attributes.position.count * 3);
    for (let i = 0; i < cone.attributes.position.count; i++) shade.fill(cone.attributes.position.getY(i) > -1 ? 1 : 0, i * 3, i * 3 + 3);
    cone.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    for (let i = 0; i < 10; i++) {
      const back = i >= 5, m = new THREE.Mesh(cone, plain(0xffffff, { vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.position.set(((i % 5) - 2) * 2.7, 5.5, back ? -3.3 : 1.6); scene.add(m);
      const can = new Shape().drum(0, 0.05, 0, 0.16, 0.34, 0x202027, { sides: 6 }).mesh(); m.add(can);
      this.beams.push({ m, back, i: i % 5 });
    }
    this.lamps = RGB.map((c, i) => { const l = new THREE.PointLight(c, 13, 16, 1.6); l.position.set((i - 1) * 4, 4, -0.5); scene.add(l); return l; });

    const dot = softDot();
    this.smoke = Array.from({ length: 16 }, (_, i) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x8888aa, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.scale.set(mix(7, 11, noise(i)), mix(2.4, 4, noise(i + 9)), 1); scene.add(m);
      return { m, x: noise(i + 20) * 16, y: mix(0.2, 1.1, noise(i + 40)) + (i % 5 ? 0 : 2.6), z: mix(-3.6, 3.8, noise(i + 60)), speed: mix(0.12, 0.35, noise(i + 80)) * (i % 2 ? 1 : -1) };
    });
    // Hazy light at the far end of the hall, so the crowd stands out against it from the stage.
    this.haze = new THREE.Mesh(new THREE.PlaneGeometry(44, 11), plain(0xffffff, { map: picture(4, 64, g => { const f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, '#000'); f.addColorStop(0.5, '#3a3a48'); f.addColorStop(0.72, '#8a8aa0'); f.addColorStop(1, '#14141c'); g.fillStyle = f; g.fillRect(0, 0, 4, 64); }, true), side: THREE.DoubleSide, fog: false }));
    this.haze.position.set(0, 2.4, 16); scene.add(this.haze);
    this.#crowd(scene);
  }

  // Dark dinosaurs in the audience, seen from behind or against the light.
  #crowd(scene) {
    const DARK = 0x161622, body = s => s.loft([[-0.3, 0, 0.2, 0.17], [0.3, 0, 0.26, 0.2], [0.85, 0, 0.27, 0.19], [1.12, 0, 0.12, 0.12], [1.3, -0.02, 0.1, 0.1]], { top: DARK, sides: 6 });
    const kinds = [
      s => s.loft([[1.42, 0.16, 0.08, 0.09], [1.47, 0.04, 0.15, 0.15], [1.45, -0.12, 0.13, 0.12], [1.42, -0.36, 0.08, 0.07]], { top: DARK }),
      s => { s.loft([[1.4, 0.05, 0.13, 0.13], [1.4, -0.14, 0.12, 0.12], [1.34, -0.32, 0.05, 0.06]], { top: DARK }); for (let i = 0; i < 6; i++) { const a = i / 5 * Math.PI, b = (i + 1) / 5 * Math.PI; if (i < 5) s.tri([0, 1.42, 0.06], [Math.cos(a) * 0.32, 1.46 + Math.sin(a) * 0.32, 0.14], [Math.cos(b) * 0.32, 1.46 + Math.sin(b) * 0.32, 0.14], DARK); } for (const x of [-1, 1]) s.spike([x * 0.09, 1.5, -0.1], [x * 0.14, 1.72, -0.32], 0.03, DARK); },
      s => s.loft([[1.42, 0.1, 0.08, 0.1], [1.45, -0.06, 0.13, 0.13], [1.4, -0.3, 0.07, 0.06]], { top: DARK }).loft([[1.5, 0, 0.05, 0.05], [1.68, 0.22, 0.045, 0.05], [1.74, 0.42, 0.02, 0.03]], { top: DARK, sides: 5 }),
    ];
    const arm = new Shape().loft([[0, 0, 0.055, 0.055], [0.34, -0.03, 0.05, 0.05], [0.68, -0.1, 0.045, 0.045]], { top: DARK, sides: 4 });
    for (const k of [-1, 0, 1]) arm.spike([k * 0.025, 0.67, -0.1], [k * 0.06, 0.78, -0.13], 0.02, DARK, 3);
    const dark = new THREE.MeshLambertMaterial({ color: 0x8890b8, vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    this.fans = [];
    for (let row = 0; row < 9; row++) for (let i = 0; i < 24; i++) {
      const id = row * 24 + i, x = (i - 11.5) * 0.78 + (row % 2) * 0.39 + (noise(id) - 0.5) * 0.35;
      this.fans.push({ kind: Math.floor(noise(id + 300) * 3), x, z: 5.5 + row * 0.95 + (noise(id + 600) - 0.5) * 0.4, size: mix(0.88, 1.12, noise(id + 900)), eager: noise(id + 1200), off: noise(id + 1500) });
    }
    this.fans.sort((a, b) => a.kind - b.kind);
    this.people = kinds.map((make, k) => { const s = new Shape(); body(s); make(s); const m = new THREE.InstancedMesh(s.mesh().geometry, dark, this.fans.filter(f => f.kind === k).length); m.frustumCulled = false; scene.add(m); return m; });
    this.hands = new THREE.InstancedMesh(arm.mesh().geometry, dark, this.fans.length * 2); this.hands.frustumCulled = false; scene.add(this.hands);
    this.spot = new THREE.Object3D(); this.arms = new THREE.Object3D(); this.spot.add(this.arms);
  }

  // mood: how much the crowd likes it, 0 to 1. cheer: how much it's cheering right now.
  animate(time, now, mood, cheer, eye) {
    const bar = now.bar + (now.n + now.into) / 4, pulse = Math.exp(-3 * now.into);
    // Red, green and blue take turns, sliding into each other. Nothing flashes: that can harm people.
    const hue = i => { const p = ((time * 0.22 + i) % 3 + 3) % 3, a = Math.floor(p); return tone.copy(RGB[a]).lerp(RGB[(a + 1) % 3], ease((p - a) * 2 - 0.6)); };
    this.lamps.forEach((l, i) => { l.color.copy(hue(i)); l.position.x = (i - 1) * 4 + Math.sin(time * 0.5 + i * 2) * 1.5; l.position.z = i === 1 ? -3 : 1.4; l.intensity = 13 + 4 * pulse; });
    for (const { m, back, i } of this.beams) {
      m.material.color.copy(hue(i + (back ? 1.5 : 0)));
      m.material.opacity = 0.075 + 0.03 * pulse + 0.05 * cheer;
      m.rotation.set((back ? -0.42 : 0.3) + 0.22 * Math.sin(time * 0.7 + i * 1.3), 0, 0.5 * Math.sin(time * 0.55 + i * (back ? 1.1 : -0.9)) * (i % 2 ? 1 : -1));
    }
    // The wall: bars that jump to the beat, or rings that spread, in turns.
    for (let x = 0; x < 24; x++) for (let y = 0; y < 10; y++) {
      const c = hue(x / 12 + 0.4), at = (y * 24 + x) * 4, rings = Math.floor(now.bar / 4) % 2;
      const tall = 2 + 6 * noise(x + Math.floor(now.beat * 2) * 31) * (0.5 + 0.5 * pulse), d = Math.hypot(x - 11.5, (y - 4.5) * 1.5);
      const on = rings ? 0.16 + 0.6 * Math.max(0, Math.cos((d / 5 - now.beat / 2) * Math.PI)) ** 3 : clamp(tall - y) * 0.7 + 0.1;
      const old = this.level?.[y * 24 + x] ?? on, level = mix(old, on, 0.18); (this.level ??= new Float32Array(240))[y * 24 + x] = level;
      this.cells[at] = 255 * Math.sqrt(c.r) * level; this.cells[at + 1] = 255 * Math.sqrt(c.g) * level; this.cells[at + 2] = 255 * Math.sqrt(c.b) * level;
    }
    this.wall.needsUpdate = true;
    this.haze.material.color.copy(hue(0.9)).lerp(WHITE, 0.25).multiplyScalar(0.75);
    this.smoke.forEach(({ m, x, y, z, speed }, i) => {
      m.position.set(((x + time * speed) % 16 + 16) % 16 - 8, y + 0.15 * Math.sin(time * 0.3 + i), z);
      m.material.color.copy(hue(i * 0.7)).lerp(WHITE, 0.35); m.material.opacity = 0.055 + 0.02 * Math.sin(time * 0.4 + i * 2);
    });
    const used = [0, 0, 0];
    this.fans.forEach((f, i) => {
      const keen = clamp(mood * 1.5 - f.eager * 0.7), hop = Math.abs(Math.sin((now.beat + f.off * 0.12) * Math.PI)) * 0.13 * keen + cheer * 0.1 * Math.abs(Math.sin(time * 5 + f.off * 6));
      this.spot.position.set(f.x + 0.05 * Math.sin(now.beat * Math.PI / 2 + f.off * 6) * keen, -1.35 + hop, f.z); this.spot.scale.setScalar(Math.hypot(f.x - eye.x, f.z - eye.z) < 2.2 ? 0 : f.size);   // nobody stands right in front of the camera
      this.spot.rotation.set(0, (f.off - 0.5) * (0.5 + 1.6 * (1 - clamp(mood * 2)) * +(f.eager > 0.45)), 0);          // the bored ones look around
      this.spot.updateMatrix(); this.people[f.kind].setMatrixAt(used[f.kind]++, this.spot.matrix);
      for (const side of [0, 1]) {
        const up = Math.max(cheer * 1.2 - f.eager * 0.3, mood > 0.6 && f.eager < 0.22 && side === (i & 1) ? 0.85 : 0), a = this.arms;
        a.position.set((side ? 1 : -1) * 0.25, 0.92, 0); a.rotation.set(mix(2.9, 0.15 + 0.12 * Math.sin(now.beat * Math.PI + f.off * 5), clamp(up)), 0, (side ? -1 : 1) * 0.18);
        a.updateMatrix(); this.hands.setMatrixAt(i * 2 + side, joined.multiplyMatrices(this.spot.matrix, a.matrix));
      }
    });
    for (const m of [...this.people, this.hands]) m.instanceMatrix.needsUpdate = true;
  }
}
const tone = new THREE.Color(), WHITE = new THREE.Color(0xffffff), joined = new THREE.Matrix4();

class Garage {
  back = -3;
  constructor(scene) {
    scene.background = picture(4, 64, g => { const f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, '#3d5f9e'); f.addColorStop(0.45, '#f0a56a'); f.addColorStop(0.55, '#ffd9a0'); g.fillStyle = f; g.fillRect(0, 0, 4, 64); }, true);
    scene.fog = new THREE.Fog(0xe8b080, 14, 60);
    scene.add(new THREE.HemisphereLight(0xfff0dd, 0x6a5040, 1.25));
    const evening = new THREE.DirectionalLight(0xffc68a, 1.5); evening.position.set(5, 4, 9); scene.add(evening);
    for (const x of [-2, 2]) { const l = new THREE.PointLight(0xfff2d0, 9, 9, 1.5); l.position.set(x, 3, -0.4); scene.add(l); }
    const s = new Shape(), WALL = 0xb9a88c, BEAM = 0x8a6a48;
    s.box(0, -0.05, 0.3, 9.4, 0.1, 7.4, 0x8f8c86).box(0, 0.006, 0.4, 6.4, 0.012, 3.7, 0x8e2f3a).box(0, 0.012, 0.4, 5.9, 0.012, 3.2, 0xc9a35a).box(0, 0.018, 0.4, 5.5, 0.012, 2.8, 0x8e2f3a);
    s.box(0, 1.75, -3.4, 9.4, 3.5, 0.1, WALL).box(-4.7, 1.75, 0.3, 0.1, 3.5, 7.4, 0xad9c80).box(4.7, 1.75, 0.3, 0.1, 3.5, 7.4, 0xad9c80).box(0, 3.55, 0.3, 9.4, 0.1, 7.4, 0x9a8a72);
    for (let i = 0; i < 6; i++) s.box(0, 3.42, -2.9 + i * 1.25, 9.3, 0.16, 0.1, BEAM);
    for (let i = 0; i < 7; i++) s.box(-4.5 + i * 1.5, 1.75, -3.33, 0.09, 3.5, 0.06, BEAM);
    s.box(0, 3.28, 2.3, 7.8, 0.05, 2.2, 0xe6e2d8); for (const x of [-4.3, 4.3]) s.box(x, 1.7, 4, 0.85, 3.5, 0.12, 0xd8cdb8); s.box(0, 3.4, 4, 9.5, 0.35, 0.14, 0xd8cdb8);   // the open door
    for (const x of [-2, 2]) s.box(x, 3.28, -0.4, 0.2, 0.06, 1.3, 0xfffbe8);
    // Shelves, tools and other things that end up in a garage.
    for (const y of [1.45, 2.25]) { s.box(-3.1, y, -3.1, 2.5, 0.05, 0.5, 0x7a5a3a); [0xc98a4a, 0x4a8ac9, 0xb8b8b8, 0xd05050, 0xc9a05a, 0x5aa06a].forEach((c, i) => s.box(-4.1 + i * 0.42, y + 0.03 + mix(0.12, 0.22, noise(i + y)), -3.1, 0.34, mix(0.24, 0.44, noise(i + y)), 0.34, c)); }
    s.box(3, 2.05, -3.32, 2.5, 1.25, 0.04, 0xa98050); for (const [x, h, c] of [[2, 0.6, 0xd04040], [2.35, 0.75, 0x404048], [2.7, 0.5, 0xe0a030], [3.05, 0.7, 0x4060b0], [3.4, 0.55, 0x404048], [3.75, 0.7, 0x508050]]) s.box(x, 2.3 - h / 2 + 0.1, -3.27, 0.06, h, 0.04, 0xc0c0c8).box(x, 2.45, -3.27, 0.12, 0.2, 0.06, c);
    s.box(3.4, 0.9, -2.95, 2.2, 0.08, 0.7, 0x8a6238); for (const x of [2.4, 4.4]) s.box(x, 0.45, -2.95, 0.1, 0.9, 0.6, 0x6a4a2a);
    for (let i = 0; i < 3; i++) s.drum(-4.1, 0.13 + i * 0.24, 2.6, 0.36, 0.23, 0x222226, { sides: 10, ends: 0x4a4a50 });
    s.drum(4.2, 0.85, -1.5, 0.3, 1.6, 0xe8e6de, { sides: 10 }).drum(4.2, 1.95, -1.5, 0.05, 0.7, 0x9a9a9a, { sides: 5 });             // water heater
    s.box(-4.55, 1.9, 0.6, 0.02, 1, 0.75, 0x2a2a3a).box(-4.53, 2.05, 0.6, 0.02, 0.4, 0.5, 0xe0503a).box(4.55, 2, 1, 0.02, 0.9, 1.2, 0x2a6a5a).box(4.53, 2, 1, 0.02, 0.5, 0.8, 0xf0d060);
    amp(s, -3.3, 0, -2.1, 1); amp(s, 3.1, 0, -1.9, 1); s.box(-2.2, 0.3, -2.7, 0.7, 0.6, 0.5, 0xc09a60).box(-2.2, 0.75, -2.7, 0.55, 0.32, 0.45, 0xb08a50);
    // Outside: a driveway, lawns and the neighbors.
    s.box(0, -0.12, 16, 60, 0.1, 24.5, 0x5f8a45).box(0, -0.06, 10, 7.5, 0.08, 12, 0xa8a49a).box(0, -0.05, 18.5, 60, 0.08, 5, 0x55555c).box(0, 0, 18.5, 60, 0.02, 0.12, 0xd8c860);
    for (const [x, c, r] of [[-13, 0xd8c8a8, 0x8a4a3a], [0.5, 0xa8c0c8, 0x4a5060], [14, 0xe0b0a0, 0x6a4a3a]]) {
      s.box(x, 1.7, 27, 8, 3.6, 5, c).box(x - 1.8, 1, 24.45, 2.6, 2.1, 0.1, 0xf0ece0).box(x + 1.2, 0.9, 24.45, 0.9, 1.9, 0.1, 0x7a3a2a).box(x + 2.9, 1.8, 24.45, 1.1, 1, 0.1, 0xffe9a0);
      for (const z of [24.2, 29.8]) s.tri([x - 4.4, 3.4, z], [x + 4.4, 3.4, z], [x, 5.8, z], r); s.quad([x - 4.4, 3.4, 24.2], [x, 5.8, 24.2], [x, 5.8, 29.8], [x - 4.4, 3.4, 29.8], r).quad([x + 4.4, 3.4, 24.2], [x, 5.8, 24.2], [x, 5.8, 29.8], [x + 4.4, 3.4, 29.8], r);
    }
    for (const [x, z] of [[-7, 13], [7.5, 11.5], [-19, 21.5], [20, 22]]) s.drum(x, 0.8, z, 0.2, 1.8, 0x6a4a30, { sides: 5 }).spike([x, 1.3, z], [x, 4.4, z], 1.4, 0x3f7a3a, 6).spike([x, 2.6, z], [x, 5.2, z], 1, 0x4a8a42, 6);
    s.box(5.2, 0.55, 7.5, 0.1, 1.1, 0.1, 0x6a4a30).box(5.2, 1.15, 7.5, 0.28, 0.26, 0.5, 0x4a70c0);
    scene.add(s.mesh());
    this.bulbs = Array.from({ length: 16 }, (_, i) => { const x = -4.4 + i * 0.585, m = new THREE.Mesh(BULB, plain([0xff5a4a, 0xffd04a, 0x5ad06a, 0x5a9aff][i % 4], { fog: false })); m.position.set(x, 3.05 - 0.22 * Math.abs(Math.sin(i * Math.PI / 5)), -3.1); scene.add(m); return m; });
  }
  animate(time, now) { this.bulbs.forEach((b, i) => b.scale.setScalar(1 + 0.35 * Math.exp(-3 * now.into) * +((i + now.n) % 2 === 0))); }
}
const BULB = new THREE.OctahedronGeometry(0.055);

// --- The band ---

const PLACE = { stage: Stage, garage: Garage, forest: Forest };
const WAITING = { beats: Array.from({ length: 1200 }, (_, i) => ({ time: i * 0.7, measure: i % 4 === 0 })) };

export class Band {
  mood = 0.7; cheer = 0; time = 0;
  constructor(where) {
    this.where = where;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 130);
    const { open } = this.place = new PLACE[where](this.scene);
    const shadow = new THREE.MeshBasicMaterial({ alphaMap: softDot(), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false, fog: false });
    for (const who of Object.keys(PLACES)) {
      const d = this[who] = new Dino(who), [x, y, z] = PLACES[who];
      d.root.position.set(x * (open ? 1 : 0.9), open || !y ? y : 0.03, open ? z : z - 0.25); d.root.rotation.y = TURNS[who];
      this.scene.add(d.root);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.7).rotateX(-Math.PI / 2), shadow); m.position.set(0, 0.025, 0); m.renderOrder = 1; d.root.add(m);
    }
    this.guitar.axe = makeGuitar(false); this.guitar.axe.position.set(0.02, 0.22, 0.36); this.guitar.axe.rotation.set(-0.12, 0.05, 0.28); this.guitar.torso.add(this.guitar.axe);
    this.bass.axe = makeGuitar(true); this.bass.axe.position.set(-0.03, 0.06, 0.3); this.bass.axe.rotation.set(-0.12, 0.1, 0.38); this.bass.torso.add(this.bass.axe);
    const kit = makeDrums(sign()); this.cymbals = kit.cymbals; this.drums.root.add(kit.root);
    const stick = () => new Shape().drum(0, 0, 0.17, 0.021, 0.52, 0xf0dcb0, { axis: 'z', sides: 4 }).drum(0, 0, 0.44, 0.03, 0.06, 0xf0dcb0, { axis: 'z', sides: 4 }).mesh();
    this.sticks = [-1, 1].map(side => { const m = stick(); this.drums.root.add(m); return { side, m, tip: V(0, 0, 0) }; });
    this.mic = new Shape().drum(0, 0.68, 0.02, 0.015, 1.36, 0xb8bac4, { sides: 5 }).drum(0, 0.015, 0.02, 0.19, 0.03, 0x2a2a30, { sides: 8 }).loft([[1.36, 0.02, 0.015, 0.015], [1.4, -0.08, 0.018, 0.018]], { top: 0xb8bac4, sides: 4 }).loft([[1.4, -0.06, 0.025, 0.025], [1.43, -0.17, 0.035, 0.035], [1.44, -0.21, 0.02, 0.02]], { top: 0x3a3a44, sides: 6 }).mesh();
    this.mic.position.set(0.02, 0, 0.72); this.vocals.root.add(this.mic);
    this.gear = { guitar: this.guitar.axe, bass: this.bass.axe, drums: kit.root, vocals: this.mic };
    for (const g of Object.values(this.gear)) g.traverse(m => { m.userData.gear = true; });
  }

  // worn: { who: { hat, eyes, neck, skin, gear } }, see shop.js.
  dress(worn) {
    for (const who of Object.keys(PLACES)) {
      const mine = worn[who] ?? {};
      this[who].wear(mine, makeWear, SKINS);
      repaint(this.gear[who], new Map(mine.gear ? PAINT[who].map(c => [c, GEAR[mine.gear]]) : []));
    }
  }

  // voice(t): how loud the singing is, 0 to 1, or nothing if the song doesn't have it separately.
  load({ beats, sections = [] }, notes, end, voice = null) {
    this.clock = new Clock(beats); this.notes = notes; this.voice = voice; this.parts = sections.map(s => s.time);
    this.shots = planShots({ beats, sections }, end); this.next = 0;
    // The volcano is only in view from the front, so start there and come back often.
    if (this.where === 'forest') this.shots.forEach((s, i) => { if (!i || s.kind === 'side' || s.kind === 'crane') { s.kind = 'wide'; s.who = null; } });
  }
  // No music: they stand around until there is some.
  wait() { this.load(WAITING, [], 840); }
  focus = null; near = false;          // one of them, to look at only them. near: at the head
  shot(t) { if (this.focus) return { from: t, to: Infinity, kind: 'dress', who: this.focus, flip: false }; return this.shots.find(s => t < s.to); }

  // What everyone does at this moment of the song.
  pose(t) {
    const now = this.clock.at(t), { into, beat, length } = now, wave = f => Math.sin(beat * Math.PI * f), dip = (1 - Math.cos(into * 2 * Math.PI)) / 2;
    const playing = this.notes.length > 0 && t > this.notes[0].time - 4 * length, soon = this.parts.find(p => p > t) ?? Infinity, fill = playing && soon - t < 2 * length;
    for (const [i, who] of Object.keys(PLACES).entries()) {
      const d = this[who], big = who === 'drums' ? 0.35 : 1;
      d.hips.position.set(0.035 * wave(0.5) * big * (i % 2 ? 1 : -1), d.tall - 0.055 * dip * big, 0);
      d.hips.rotation.set(0, 0.07 * wave(0.5) * big, 0.03 * wave(0.5) * big);
      d.torso.rotation.set(0.05 + 0.05 * dip, 0, 0); d.neck.rotation.set(0.05, 0, 0); d.head.rotation.set(0.02 + 0.2 * dip, 0, 0); d.jaw.rotation.x = 0.05;
      d.tail.forEach((b, k) => b.rotation.set(0.12 - k * 0.1 + (d.look.seated ? 0.25 - k * 0.12 : 0), 0.22 * Math.sin(beat * Math.PI / 2 - k * 0.7 + i), 0));
    }

    const g = this.guitar, rex = this.#strum(t, length);
    g.neck.rotation.x = -0.05 + 0.3 * dip; g.head.rotation.set(-0.05 + 0.28 * dip, 0, 0.06 * wave(0.5)); g.jaw.rotation.x = 0.1 + 0.3 * rex.wild; g.torso.rotation.x = -0.06 - 0.16 * rex.wild + 0.05 * dip;
    g.root.updateMatrixWorld(true);
    g.hold(-1, at.set(-0.03, -0.085 * rex.stroke, 0.07), g.axe); g.hold(1, at.set(rex.fret, 0.0, 0.07), g.axe);

    const b = this.bass, half = beat * 2, pluck = playing ? Math.exp(-7 * (half % 1 + 1) % 1) : 0, root = 0.36 + 0.1 * Math.floor(4 * noise(now.bar * 3 + (now.n >> 1)));
    b.neck.rotation.set(0.02 + 0.12 * dip, 0.12 * wave(0.25), 0); b.torso.rotation.set(-0.05 + 0.03 * dip, 0.06 * wave(0.25), 0);
    this.bassHand = this.bassHand === undefined ? root : mix(this.bassHand, root, 0.2);
    b.root.updateMatrixWorld(true);
    b.hold(-1, at.set(-0.1, 0.05 - 0.05 * pluck, 0.09), b.axe); b.hold(1, at.set(this.bassHand, 0.01, 0.07), b.axe);

    const s = this.vocals, sung = this.voice ? clamp(this.voice(t) * 1.3) : playing && now.bar % 4 < 3 ? (0.35 + 0.65 * noise(Math.floor(half) + 7)) * Math.sin(Math.PI * clamp((half % 1 + 1) % 1 * 1.15)) : 0;
    this.mouth = mix(this.mouth ?? 0, sung, 0.45);
    const lean = Math.floor(now.bar / 2) % 2 ? 1 : -1, showy = Math.floor(now.bar / 4) % 2;
    s.hips.rotation.y += 0.12 * wave(0.25); s.torso.rotation.set(0.08 + 0.06 * this.mouth, 0, 0.05 * lean * wave(0.25)); s.head.rotation.set(-0.02 - 0.16 * this.mouth, 0, 0.09 * lean * dip); s.neck.rotation.x = 0.1; s.jaw.rotation.x = 0.04 + 0.62 * this.mouth;
    s.root.updateMatrixWorld(true);
    s.hold(-1, at.set(0, 1.2, -0.02), this.mic);
    s.hold(1, showy ? at.set(0.5 + 0.06 * wave(1), 0.75 + 0.12 * wave(0.5), 0.35) : at.set(0.42 + 0.05 * wave(0.5), 0.28 + 0.06 * dip, 0.42));

    this.#drum(t, now, playing, fill);
    for (const who of Object.keys(PLACES)) this[who].stand();
    return now;
  }

  // The guitarist plays the song's own notes: the hand crosses the strings on each one, down and up in turns.
  #strum(t, length) {
    const { notes } = this;
    if (notes[this.next - 1]?.time > t) this.next = 0;        // the song jumped back
    while (this.next < notes.length && notes[this.next].time <= t + 0.05) this.next++;
    const n = notes[this.next - 1], since = n ? t - n.time : 9, side = this.next % 2 ? 1 : -1, lane = n?.mask ? Math.log2(n.mask & -n.mask) : 0;
    this.fretHand = mix(this.fretHand ?? 0.3, 0.44 - lane * 0.055, 0.35);
    const rest = ease((since - 1.5) / 0.5), fast = notes[this.next + 2]?.time - (n?.time ?? 0) < length * 1.6 ? 1 : 0;
    this.wild = mix(this.wild ?? 0, fast, 0.02);
    return { stroke: mix(side * mix(-1, 1, ease((since + 0.05) / 0.1)), 0.4, rest), fret: this.fretHand, wild: this.wild };
  }

  // Bass drum on 1 and 3, snare on 2 and 4, hi-hat in between, and a roll into each new part.
  #drum(t, { beat, n, into, length, bar }, playing, fill) {
    const d = this.drums, quarter = beat * 4, sixteenth = Math.floor(quarter);
    const started = this.parts.findLast(p => p <= t) ?? -9, crash = t - started < length * 0.5 && t >= started && playing;
    const wrap = (x, m) => (x % m + m) % m, soon = ((this.parts.find(p => p > t) ?? Infinity) - t) / length;
    // Each hand: which drum, how far it is from one hit (0) to the next (1), and how high the stick goes.
    let right = [SPOTS.hat, 0.5, 0.35], left = [SPOTS.snare, 0.5, 0.35];
    if (playing && fill) {
      const order = [SPOTS.snare, SPOTS.left, SPOTS.right, SPOTS.floor];
      const roll = first => { const p = wrap(quarter - first, 2) / 2, hit = quarter - p * 2 + (p > 0.25 ? 2 : 0); return [order[Math.floor(wrap(Math.round(hit), 8) / 2)], p, 0.95]; };   // on its way to the next drum early
      right = roll(0); left = soon < 0.25 ? [SPOTS.crash, 1 - soon * 4, 0.7] : roll(1);
    } else if (playing) {
      right = [SPOTS.hat, wrap(beat * 2, 1), 0.65];
      left = crash ? [SPOTS.crash, into * 0.6, 0.8] : [SPOTS.snare, (n % 2 ? into : into + 1) / 2, 1.2];
    }
    d.root.updateMatrixWorld(true);
    this.sticks.forEach((stick, i) => {
      // The wrist does the work: the hand stays near the drum, and the stick snaps down and bounces back.
      const [spot, phase, high] = i ? left : right, up = phase < 0.7 ? Math.sin(phase / 0.7 * Math.PI / 2) : Math.cos((phase - 0.7) / 0.3 * Math.PI / 2);
      stick.spot ? stick.spot.lerp(at.fromArray(spot), 0.4) : stick.spot = V(...spot);
      stick.up = mix(stick.up ?? up * high, up * high, 0.8);
      const way = at.set(...GRIPS.get(spot)[i]).normalize(), away = w.copy(stick.away ??= way.clone()), tilt = stick.up - 0.24;
      stick.away.lerp(way, 0.4); away.copy(stick.away).normalize();
      const hand = v.copy(stick.spot).addScaledVector(away, 0.46 * Math.cos(0.24)); hand.y += 0.02 + 0.46 * Math.sin(0.24) + 0.05 * stick.up;
      stick.tip.copy(hand).addScaledVector(away, -0.46 * Math.cos(tilt)); stick.tip.y += 0.46 * Math.sin(tilt);
      d.hold(stick.side, hand, d.root);
      const arm = d.arms[stick.side]; arm.upper.updateMatrixWorld(true);                       // in the hand, even if that can't quite get there
      d.root.worldToLocal(arm.lower.localToWorld(stick.m.position.set(0, -arm.lengths[1], 0))); stick.m.lookAt(d.root.localToWorld(at.copy(stick.tip)));
    });
    const kick = playing && !(n % 2) ? Math.exp(-8 * into) : 0;
    d.legs[-1].foot.rotation.x = 0.28 * (1 - kick); d.legs[-1].foot.position.y = 0.06;
    d.head.rotation.x = 0.05 + 0.32 * (1 - Math.cos(into * 2 * Math.PI)) / 2; d.neck.rotation.y = 0.22 * Math.sin(bar * 1.7) + (fill ? 0.2 * Math.sin(quarter) : 0); d.jaw.rotation.x = crash || fill ? 0.35 : 0.08;
    const ring = (since, size) => size * Math.exp(-2.5 * since) * Math.sin(since * 22);
    this.cymbals.crash.rotation.set(ring(Math.max(0, t - started), 0.45), 0, 0.12); this.cymbals.hat.rotation.x = playing && !fill ? 0.04 * Math.sin(sixteenth) : 0; this.cymbals.ride.rotation.set(0.25, 0, -0.2);
  }

  // Points the camera. wide: the shape of the picture. Close-ups leave the middle to the road.
  aim(t) {
    const shot = this.shot(t), { kind, who, flip } = shot, cam = this.camera, side = flip ? -1 : 1, live = this.place.open, menu = this.where === 'forest';
    const from = Math.max(shot.from, this.clock.times[0] - 3), age = t - from, u = age / 8, tall = this.aspect < 1, back = this.place.back;
    const d = who && this[who], [x, y, z] = d ? d.root.position.toArray() : [0, 0, 0], head = d ? y + (d.tall + 0.95) * d.look.size : 0;
    let eye, look, fov = 38, sx = 0, sy = 0.12;
    const out = { guitar: -1, bass: 1 }[who] ?? -side;        // seen from the outside, or the singer is in the way
    const third = tall ? 0 : 0.56 * side;                     // to the left or right of the road
    switch (kind) {
      case 'close': eye = V(x + out * (1 + 0.35 * u), head + 0.05 - 0.15 * u, z + 3 - 0.35 * u); look = V(x, head - 0.2, z + 0.15); fov = 36; sx = third; break;
      case 'dress': if (this.near) { const far = who === 'guitar' ? 1.35 : 1.1; eye = V(x + out * 0.75 * far, head + 0.17, z + 1.9 * far); look = V(x, head + 0.06, z + 0.2); fov = 32; sy = 0; break; }
        eye = V(x + out * 0.7, y + (who === 'drums' ? 1.9 : 1.6), z + (who === 'drums' ? 3 : 3.5)); look = V(x, y + (who === 'drums' ? 1.15 : 1.12 * d.look.size), z); fov = 38; sy = 0; break;
      case 'hands': eye = V(x + out * (1.1 - 0.5 * u), y + (who === 'bass' ? 1.4 : 1.8), z + (who === 'guitar' ? 3.3 : 2.6)); look = V(x + 0.1, y + { guitar: 1.75, bass: 1.12, drums: 0.95 }[who], z + 0.45); fov = 36; sx = third; break;
      case 'low': eye = V(x + out * (0.9 + 0.3 * u), y + 0.28, z + 3.5 - 0.4 * u); look = V(x, y + 1.05 * d.look.size, z); fov = 44; sx = third; sy = 0; break;
      case 'shoulder': eye = who === 'drums' ? V(x + side * 0.75, y + 2.15, live ? -3.85 : -3.1) : V(x + side * (1.05 - 0.2 * u), head + 0.12, z - 2.1); look = V(x - side * 0.25, y + 1.35, z + 1.4); fov = 46; sx = tall ? 0 : -0.3 * side; break;
      case 'behind': eye = V(side * (3.2 - 5.2 * u), live ? 2.6 - 0.3 * u : 2.4, back + 0.15); look = V(side * (0.4 - 0.6 * u), live ? 1 : 1.2, 3.5); fov = 56; sy = 0.2; break;
      case 'side': eye = V(side * (live ? 5.6 : 4.1), 1.9 - 0.2 * u, 3.4 - 1.6 * u); look = V(-side * 0.6, 1.2, -0.3); fov = 46; sy = 0.18; break;
      case 'crane': eye = live ? V(side * (2.5 - 4 * u), 4.6 - 2 * u, 8.6 - 0.8 * u) : V(side * (3 - 3 * u), 2.7 - 1.2 * u, 8.2 - 1.3 * u); look = V(0, 0.95, 0); fov = 44; sy = 0.22; break;
      default: eye = live ? V(side * (3.4 - 4.2 * u), 0.62 + 0.5 * u, 9.3) : V(side * (2.2 - 3.2 * u), 1.45, 7.2 - 0.5 * u); look = V(0, 1.15, 0); fov = 42; sy = 0.2;
    }
    if (menu) {                                               // the menu is on the left, and the volcano far behind them
      sx = this.aspect > 1.2 ? 0.42 : 0;
      if (kind === 'wide') { eye = V(side * (1.6 - 2.4 * u), 0.7 + 0.3 * u, 9.4 - 0.6 * u); look = V(0, 2.1, 0); fov = 44; sy = 0; }
    }
    if (tall) {                                                // phones held upright: above the road, which is as wide as the screen
      const wide = kind === 'wide' || kind === 'crane' || kind === 'behind' || kind === 'side';
      fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(3.4, (wide ? 1.5 : 1.0) / this.aspect)) * 180 / Math.PI; sy = wide ? 0.6 : 0.56;
    } else if (this.aspect < 1.5) fov = Math.min(80, fov * 1.5 / this.aspect);
    cam.position.copy(eye); cam.fov = fov; cam.aspect = this.aspect; cam.lookAt(look); cam.updateProjectionMatrix();
    // Slides the picture without turning the camera, so that what matters isn't behind the road.
    cam.projectionMatrix.elements[8] = -sx; cam.projectionMatrix.elements[9] = -sy;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  draw(gl, t, dt, width, height) {
    this.aspect = width / height; this.time += dt;
    const lines = Math.round(this.aspect < 1 ? LINES * 1.5 : LINES), across = Math.round(lines * this.aspect);
    if (!this.target) this.target = new THREE.WebGLRenderTarget(across, lines, { type: THREE.HalfFloatType });
    else if (this.target.width !== across || this.target.height !== lines) this.target.setSize(across, lines);
    const now = this.pose(t); this.aim(t);
    this.place.animate(this.time, now, this.mood, this.cheer, this.camera.position);
    gl.setRenderTarget(this.target); gl.render(this.scene, this.camera); gl.setRenderTarget(null);
    return this.target.texture;
  }

  dispose() {
    this.target?.dispose();
    this.scene.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m && m !== skin) { m.map?.dispose(); m.alphaMap?.dispose(); m.dispose(); } });
    this.scene.background?.dispose?.();
  }
}
// Which way the right and left hand are from each drum, so that the sticks come in from the sides and can be seen.
const GRIPS = new Map([[SPOTS.hat, [[-0.4, 0, -0.9], [0.9, 0, -0.45]]], [SPOTS.snare, [[-0.9, 0, -0.45], [0.8, 0, -0.6]]], [SPOTS.left, [[-0.5, 0, -0.85], [0.7, 0, -0.7]]],
  [SPOTS.right, [[-0.7, 0, -0.7], [0.5, 0, -0.85]]], [SPOTS.floor, [[-0.3, 0, -0.95], [0.75, 0, 0.65]]], [SPOTS.crash, [[-0.9, 0, -0.45], [0, 0, -1]]]]);
const at = V(0, 0, 0), v = V(0, 0, 0), w = V(0, 0, 0);
