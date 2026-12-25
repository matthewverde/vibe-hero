// What the band's things from the shop look like (see shop.js). Low on polygons, like everything about the band.
import { Shape } from './dinos.js';

// Hats are made for a head with a radius of 1, standing on y = 0, and scaled to fit.
const ring = (s, y, r, h, col, sides = 10) => s.drum(0, y, 0, r, h, col, { sides });
const ball = (s, [x, y, z], r, col) => s.loft([[y, z - r, r * 0.4, r * 0.4], [y, z - r * 0.5, r * 0.88, r * 0.88], [y, z + r * 0.5, r * 0.88, r * 0.88], [y, z + r, r * 0.4, r * 0.4]], { top: col, x });
const HATS = {
  party(s) { for (let i = 0; i < 4; i++) s.drum(0, 0.3 + i * 0.55, 0, 0.8 - i * 0.2, 0.55, [0xff4f8b, 0xffd23e, 0x35c7e8, 0xff4f8b][i], { sides: 8, top: 0.6 - i * 0.2 }); ball(s, [0, 2.3, 0], 0.25, 0xffffff); },
  santa(s) { ring(s, 0.1, 1.08, 0.42, 0xf6f4ee); s.drum(0, 0.75, 0, 0.98, 0.9, 0xd42a2f, { sides: 10, top: 0.66 }); s.spike([0, 1.15, 0], [0.75, 1.9, -0.5], 0.66, 0xc02428, 8); ball(s, [0.82, 1.85, -0.55], 0.27, 0xffffff); },
  beanie(s) { ring(s, 0.1, 1.06, 0.4, 0x2b4a8f); s.drum(0, 0.6, 0, 1, 0.65, 0x3a63bd, { sides: 10, top: 0.78 }).drum(0, 1.07, 0, 0.78, 0.3, 0x3a63bd, { sides: 10, top: 0.3 }); ball(s, [0, 1.42, 0], 0.27, 0xffd23e); },
  cowboy(s) {
    s.drum(0, 0.62, 0, 0.92, 1.05, 0x8a5a32, { sides: 8, top: 0.72, ends: 0x6e4526 }); ring(s, 0.24, 0.96, 0.2, 0x3a2416, 8);
    for (let i = 0; i < 12; i++) { const p = j => { const a = j / 12 * 2 * Math.PI, x = Math.cos(a) * 1.85, z = Math.sin(a) * 2; return [x, 0.05 + 0.42 * (x / 1.85) ** 2 - 0.12 * (z / 2) ** 2, z]; }; s.tri([0, 0.12, 0], p(i), p(i + 1), i % 2 ? 0x8a5a32 : 0x7d5029); }
  },
  headphones(s) { const p = a => [Math.cos(a) * 1.18, Math.sin(a) * 1.12 - 0.35]; for (let i = 0; i < 8; i++) { const [x, y] = p(i / 8 * Math.PI), [u, v] = p((i + 1) / 8 * Math.PI); s.box((x + u) / 2, (y + v) / 2, 0, Math.hypot(u - x, v - y) * 1.1, 0.16, 0.34, 0x24242c, Math.atan2(v - y, u - x)); } for (const x of [-1, 1]) s.box(x * 1.2, -0.6, 0, 0.34, 0.85, 0.75, 0xe03a3a).box(x * 1.4, -0.6, 0, 0.08, 0.5, 0.42, 0xf2f2f2); },
  top(s) { ring(s, 0.06, 1.55, 0.12, 0x17171d, 12); s.drum(0, 0.95, 0, 0.92, 1.7, 0x1d1d25, { sides: 12, top: 1.02 }); ring(s, 0.32, 0.97, 0.32, 0xb8242c, 12); },
  mohawk(s) { for (let i = 0; i < 7; i++) { const a = -0.75 + i * 0.33; s.spike([0, 0.05 - a * a * 0.35, -a * 1.15], [0, 1.5 - Math.abs(a - 0.2) * 0.45, -a * 1.75], 0.34, i % 2 ? 0x39ff7a : 0x16c95a, 4); } },
  viking(s) { s.drum(0, 0.35, 0, 1.06, 0.7, 0x9aa0ac, { sides: 10, top: 0.86 }).drum(0, 0.88, 0, 0.86, 0.36, 0x9aa0ac, { sides: 10, top: 0.2 }); ring(s, 0.08, 1.12, 0.24, 0xc79a3c); for (const x of [-1, 1]) { s.drum(x * 1.05, 0.5, 0, 0.3, 0.3, 0xc79a3c, { sides: 6 }); s.spike([x * 1, 0.5, 0], [x * 1.75, 0.8, 0], 0.27, 0xf3ead0, 5).spike([x * 1.5, 0.62, 0], [x * 1.95, 1.75, 0], 0.2, 0xf3ead0, 5); } },
  crown(s) { ring(s, 0.2, 1.05, 0.42, 0xffc832, 10); for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * Math.PI, x = Math.cos(a), z = Math.sin(a); s.spike([x * 0.95, 0.36, z * 0.95], [x * 1.12, 1.15, z * 1.12], 0.33, 0xffd860, 4); s.box(x * 1.03, 0.2, z * 1.03, 0.2, 0.2, 0.2, i % 2 ? 0xe0304a : 0x2f7fe0); } },
};

// Glasses: a flat shape beside each eye, looking a bit forward. Points go around the middle, within a radius of 1.
const around = (n, r) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI + Math.PI / 2; return [Math.cos(a) * r(i), Math.sin(a) * r(i)]; });
const LENSES = {
  round: [around(10, () => 0.95), 0x111118, 0x3a3a46], cinema: [[[-1.1, 0.7], [-1.1, -0.7], [1.1, -0.7], [1.1, 0.7]], null, 0xf4f4f4],
  star: [around(10, i => i % 2 ? 0.55 : 1.35), 0xff4fa0, 0xffd23e], heart: [[[0, 0.45], [-0.5, 0.95], [-1.05, 0.6], [-0.95, 0], [0, -1.05], [0.95, 0], [1.05, 0.6], [0.5, 0.95]], 0xd41f45, 0xff7a95],
};
function glasses(s, id, { y, z, across, size }) {
  const [points, lens, frame] = LENSES[id];
  for (const x of [-1, 1]) {
    const at = ([u, v], grow, out) => [x * (across + out + 0.012) + x * -u * size * grow * 0.55, y + v * size * grow, z + 0.02 + u * size * grow * 0.83 + out * 0.6];
    for (const [grow, out, col] of [[1.18, 0.012, frame], [0.9, 0.022, lens ?? (x < 0 ? 0xe0303a : 0x2f8fe8)]]) points.forEach((p, i) => s.tri(at([0, 0], grow, out), at(p, grow, out), at(points[(i + 1) % points.length], grow, out), col));
    s.box(x * across, y + size * 0.3, z - size * 1.6, 0.012, 0.018, size * 2, frame);
  }
  s.box(0, y + size * 0.75, z + 0.03, across * 2, 0.02, 0.02, frame);
}

// Around a neck with a radius of 1, whose middle is at y = 0.
const NECKS = {
  bow(s) { for (const x of [-1, 1]) s.tri([0, 0, 1.12], [x * 0.95, 0.5, 1.2], [x * 0.95, -0.5, 1.2], 0xd42a4a); s.box(0, 0, 1.16, 0.28, 0.3, 0.14, 0x9c1c34); ring(s, 0, 1.03, 0.12, 0x9c1c34); },
  scarf(s) { ring(s, 0, 1.2, 0.5, 0xe8703a); ring(s, 0.02, 1.23, 0.16, 0xf6e2b8); s.box(0.4, -0.75, 1.15, 0.45, 1.3, 0.14, 0xe8703a, 0.1).box(0.42, -1.1, 1.17, 0.46, 0.18, 0.15, 0xf6e2b8, 0.1); },
  flowers(s) { for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI, x = Math.cos(a) * 1.25, z = Math.sin(a) * 1.25; for (let k = 0; k < 2; k++) s.box(x, -0.3 * Math.sin(a), z, 0.42, 0.42, 0.2, [0xff5a9a, 0xffd23e, 0xffffff, 0xff8a3a][i % 4], k * 0.785); } },
  chain(s) { for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * Math.PI, z = Math.sin(a); s.box(Math.cos(a) * 1.2, -0.5 * Math.max(0, z) * 1.6 + 0.1, z * 1.2, 0.26, 0.24, 0.2, i % 2 ? 0xffc832 : 0xe0a520, a); } s.box(0, -1.15, 1.32, 0.62, 0.62, 0.14, 0xffd040, 0.785).box(0, -1.15, 1.4, 0.26, 0.26, 0.06, 0xe0304a, 0.785); },
};

// Where things go on each head and neck: [height, forward, radius] of the hat, and the eyes.
const FIT = {
  rex: { hat: [0.27, -0.02, 0.17], eyes: { y: 0.19, z: 0.125, across: 0.165, size: 0.07 } },
  troodon: { hat: [0.19, -0.03, 0.115], eyes: { y: 0.13, z: 0.075, across: 0.115, size: 0.075 } },
  pachy: { hat: [0.33, -0.03, 0.145], eyes: { y: 0.115, z: 0.1, across: 0.15, size: 0.065 } },
  raptor: { hat: [0.195, -0.03, 0.115], eyes: { y: 0.13, z: 0.115, across: 0.12, size: 0.065 } },
};
export function makeWear(slot, id, look) {
  const s = new Shape(), fit = FIT[look.head];
  if (slot === 'eyes') { glasses(s, id, fit.eyes); return s.mesh(); }
  if (slot === 'hat') {
    HATS[id](s); const m = s.mesh(), [y, z, r] = fit.hat;
    m.position.set(0, y, z); m.scale.setScalar(r); m.rotation.x = -0.12;
    return m;
  }
  NECKS[id](s); const m = s.mesh(); m.position.set(0, 0.075, 0.02); m.scale.set(0.125 * look.bulk, 0.125, 0.14 * look.bulk);
  return m;
}

// New colors for a dinosaur's skin. Those it doesn't name stay.
export const SKINS = {
  arctic: { top: 0xdfeaf2, under: 0xffffff, stripe: 0x9fc0d8, crest: 0x7fd0ff, tip: 0xffffff, dome: 0x6fa8d8, shine: 0xa8d4f4 },
  candy: { top: 0xff8fc0, under: 0xfff0d8, stripe: 0xff5a9a, crest: 0x5ae0d0, tip: 0xfff08a, dome: 0x9a6af0, shine: 0xc0a0ff },
  midnight: { top: 0x2a2c4a, under: 0x5a5f8a, stripe: 0x6a4af0, crest: 0x8a5aff, tip: 0x3affe0, dome: 0x3affe0, shine: 0xa0fff0 },
  lava: { top: 0x3a2a2c, under: 0xff8a2a, stripe: 0xff4a18, crest: 0xffc030, tip: 0xff5a18, dome: 0xff6a20, shine: 0xffc040 },
  gold: { top: 0xf0b428, under: 0xffe48a, stripe: 0xc88a14, crest: 0xffd850, tip: 0xfff4c0, dome: 0xffd040, shine: 0xfff0a0 },
};
export const GEAR = { black: 0x1c1c24, white: 0xf2f2ee, slime: 0x4be03a, pink: 0xff6ab0, gold: 0xf0b428 };
