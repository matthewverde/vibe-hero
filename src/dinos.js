// The band's four dinosaurs and their instruments, built from as few triangles as a Nintendo 64 game would use.
// They face +z, stand on y = 0 and are about as tall as people. Their right is -x.
import * as THREE from '../vendor/three.module.min.js';

export const skin = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
const color = c => new THREE.Color(c);
const DOWN = new THREE.Vector3(0, -1, 0);

// Collects colored triangles, which become one mesh.
export class Shape {
  at = []; tint = [];
  tri(a, b, c, col) { const k = color(col); for (const p of [a, b, c]) { this.at.push(...p); this.tint.push(k.r, k.g, k.b); } return this; }
  quad(a, b, c, d, col) { return this.tri(a, b, c, col).tri(a, c, d, col); }

  // A body part: rings [y, z, half width, half height] along a line in the middle of the body.
  // top and under: colors of its back and belly. stripe: color of every other ring's back.
  loft(rings, { top, under = top, stripe = top, sides = 6, x = 0 }) {
    let was = null;
    const loops = rings.map(([y, z, w, h], i) => {
      const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let up = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      if (was ? up[0] * was[0] + up[1] * was[1] < 0 : up[0] < -0.01) up = [-up[0], -up[1]];
      was = up;
      return Array.from({ length: sides }, (_, k) => { const q = (k + 0.5) / sides * 2 * Math.PI, u = Math.sin(q) * h; return [x + Math.cos(q) * w, y + up[0] * u, z + up[1] * u]; });
    });
    for (let i = 0; i + 1 < loops.length; i++) for (let k = 0; k < sides; k++) {
      const next = (k + 1) % sides, height = Math.sin((k + 1) / sides * 2 * Math.PI);
      this.quad(loops[i][k], loops[i][next], loops[i + 1][next], loops[i + 1][k], height < -0.3 ? under : height > 0.3 && i % 2 ? stripe : top);
    }
    for (const [loop, ring] of [[loops[0], rings[0]], [loops.at(-1), rings.at(-1)]]) for (let k = 0; k < sides; k++) this.tri(loop[k], loop[(k + 1) % sides], [x, ring[0], ring[1]], top);
    return this;
  }
  box(x, y, z, w, h, d, col, turn = 0) {        // turn: around z
    const c = Math.cos(turn), s = Math.sin(turn);
    const p = [-1, 1].flatMap(i => [-1, 1].flatMap(j => [-1, 1].map(k => { const a = i * w / 2, b = j * h / 2; return [x + a * c - b * s, y + a * s + b * c, z + k * d / 2]; })));
    for (const [a, b, e, f] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) this.quad(p[a], p[b], p[e], p[f], col);
    return this;
  }
  spike([x, y, z], [tx, ty, tz], r, col, sides = 4) {
    const d = new THREE.Vector3(tx - x, ty - y, tz - z).normalize(), a = new THREE.Vector3(d.y, d.z, d.x).cross(d).normalize(), b = d.clone().cross(a);
    const ring = Array.from({ length: sides }, (_, k) => { const q = k / sides * 2 * Math.PI, c = Math.cos(q) * r, s = Math.sin(q) * r; return [x + a.x * c + b.x * s, y + a.y * c + b.y * s, z + a.z * c + b.z * s]; });
    ring.forEach((p, k) => this.tri(p, ring[(k + 1) % sides], [tx, ty, tz], col));
    return this;
  }
  // A drum, can, wheel or pole. axis: 'y' or 'z'. ends: color of its flat sides.
  drum(x, y, z, r, length, col, { axis = 'y', sides = 8, ends = col, top = r } = {}) {
    const p = (k, e) => { const q = (k + 0.5) / sides * 2 * Math.PI, rr = e > 0 ? top : r, c = Math.cos(q) * rr, s = Math.sin(q) * rr; return axis === 'y' ? [x + c, y + e * length / 2, z + s] : [x + c, y + s, z + e * length / 2]; };
    for (let k = 0; k < sides; k++) {
      this.quad(p(k, -1), p(k + 1, -1), p(k + 1, 1), p(k, 1), col);
      for (const e of [-1, 1]) this.tri(p(k, e), p(k + 1, e), axis === 'y' ? [x, y + e * length / 2, z] : [x, y, z + e * length / 2], ends);
    }
    return this;
  }
  // A flat feather from a point, as long as `long` in the direction (dx, dy, dz) and `wide` across x or z.
  feather([x, y, z], [dx, dy, dz], wide, col, tip = col, across = 'z') {
    const s = across === 'z' ? [0, 0, wide / 2] : across === 'x' ? [wide / 2, 0, 0] : [0, wide / 2, 0], m = [x + dx * 0.6, y + dy * 0.6, z + dz * 0.6];
    const l = m.map((v, i) => v - s[i]), r = m.map((v, i) => v + s[i]);
    return this.tri([x, y, z], l, r, col).tri(l, r, [x + dx, y + dy, z + dz], tip);
  }
  mesh(material = skin) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}
// Changes colors of finished shapes. changes: from the original colors to new ones. Calling it again starts from the original.
export function repaint(object, changes, which = () => true) {
  const key = (r, g, b) => Math.round(r * 2000) * 4004001 + Math.round(g * 2000) * 2001 + Math.round(b * 2000), to = new Map([...changes].map(([from, col]) => { const k = color(from); return [key(k.r, k.g, k.b), color(col)]; }));
  object.traverse(m => {
    const at = m.geometry?.attributes.color;
    if (!at || !which(m)) return;
    const was = m.geometry.userData.colors ??= at.array.slice();
    for (let i = 0; i < was.length; i += 3) { const k = to.get(key(was[i], was[i + 1], was[i + 2])); at.array[i] = k ? k.r : was[i]; at.array[i + 1] = k ? k.g : was[i + 1]; at.array[i + 2] = k ? k.b : was[i + 2]; }
    at.needsUpdate = true;
  });
}

const both = make => { for (const s of [-1, 1]) make(s); };

// Each head has its own shape, but they all share a jaw that opens and a place for the neck.
// own: what it wears unless it gets something else for that place.
const HEADS = {
  rex(s, jaw, c, own) {
    s.loft([[0.05, -0.17, 0.09, 0.1], [0.1, -0.07, 0.19, 0.17], [0.13, 0.08, 0.19, 0.17], [0.1, 0.23, 0.135, 0.13], [0.08, 0.42, 0.13, 0.115], [0.06, 0.54, 0.1, 0.09], [0.04, 0.6, 0.05, 0.05]], { ...c, sides: 8 });
    jaw.loft([[0, -0.06, 0.15, 0.07], [-0.02, 0.12, 0.145, 0.07], [-0.03, 0.36, 0.11, 0.055], [-0.02, 0.5, 0.06, 0.03]], { top: c.mouth, under: c.under, sides: 6 });
    both(x => {
      for (let i = 0; i < 5; i++) { const z = 0.24 + i * 0.07; s.spike([x * (0.115 - i * 0.008), 0, z], [x * (0.11 - i * 0.008), -0.075, z], 0.022, 0xfff6dc, 3); }
      for (let i = 0; i < 3; i++) { const z = 0.24 + i * 0.09; jaw.spike([x * 0.1, 0.02, z], [x * 0.1, 0.07, z], 0.018, 0xfff6dc, 3); }
      s.box(x * 0.165, 0.255, 0.1, 0.07, 0.05, 0.2, c.stripe, x * 0.35);               // brow
      eye(s, x, 0.17, 0.19, 0.125, 0.055, c.eye);
      s.box(x * 0.05, 0.155, 0.56, 0.03, 0.02, 0.03, 0x1c2a1c);
    });
    own.hat.loft([[0.22, -0.1, 0.17, 0.045], [0.265, 0.05, 0.185, 0.045]], { top: 0xd93636, sides: 8 });   // headband
    own.hat.feather([0.12, 0.2, -0.14], [0.12, -0.16, -0.2], 0.08, 0xd93636, 0xb22222, 'y').feather([0.1, 0.18, -0.14], [0.02, -0.24, -0.14], 0.08, 0xb22222, 0xd93636, 'x');
  },
  troodon(s, jaw, c) {
    s.loft([[0.04, -0.13, 0.06, 0.08], [0.08, -0.05, 0.13, 0.13], [0.09, 0.06, 0.125, 0.12], [0.05, 0.18, 0.07, 0.07], [0.03, 0.32, 0.05, 0.05], [0.02, 0.4, 0.025, 0.025]], { ...c, sides: 8 });
    jaw.loft([[0, -0.03, 0.09, 0.045], [-0.01, 0.12, 0.07, 0.04], [-0.01, 0.34, 0.03, 0.02]], { top: c.mouth, under: c.under });
    both(x => { eye(s, x, 0.115, 0.13, 0.075, 0.08, c.eye); for (let i = 0; i < 3; i++) s.feather([x * 0.05, 0.16, -0.04 - i * 0.03], [x * (0.1 + i * 0.03), 0.17 - i * 0.05, -0.16 - i * 0.03], 0.07, c.crest, c.tip); });
    for (let i = 0; i < 4; i++) s.feather([0, 0.19 - i * 0.03, 0.04 - i * 0.05], [0, 0.26 - i * 0.05, -0.1 - i * 0.05], 0.1, i % 2 ? c.tip : c.crest, c.tip);
  },
  pachy(s, jaw, c) {
    s.loft([[0.06, -0.15, 0.08, 0.1], [0.08, -0.06, 0.165, 0.15], [0.07, 0.08, 0.16, 0.14], [0.04, 0.2, 0.1, 0.09], [0.0, 0.31, 0.055, 0.055]], { ...c, sides: 8 });
    s.loft([[0.13, -0.13, 0.1, 0.03], [0.24, -0.1, 0.155, 0.13], [0.27, 0.0, 0.16, 0.15], [0.22, 0.1, 0.13, 0.12], [0.15, 0.17, 0.06, 0.03]], { top: c.dome, under: c.dome, stripe: c.shine, sides: 8 });
    for (let i = 0; i < 9; i++) { const q = -0.35 + i / 8 * (Math.PI + 0.7), x = Math.cos(q), z = -Math.sin(q); s.spike([x * 0.155, 0.17, z * 0.13 + 0.0], [x * 0.225, 0.2, z * 0.2], 0.032, c.knob, 4); }
    jaw.loft([[0, -0.02, 0.11, 0.05], [-0.01, 0.12, 0.09, 0.045], [-0.01, 0.27, 0.045, 0.03]], { top: c.mouth, under: c.under });
    both(x => { eye(s, x, 0.15, 0.115, 0.1, 0.055, c.eye); s.box(x * 0.15, 0.165, 0.1, 0.05, 0.025, 0.1, c.knob, x * 0.25); });
    s.spike([0, 0.06, 0.25], [0, 0.13, 0.29], 0.03, c.knob); s.loft([[-0.005, 0.27, 0.05, 0.05], [-0.03, 0.36, 0.02, 0.025]], { top: 0x4a3a30, sides: 5 });
  },
  raptor(s, jaw, c, own) {
    s.loft([[0.04, -0.15, 0.07, 0.09], [0.08, -0.06, 0.13, 0.13], [0.09, 0.07, 0.125, 0.12], [0.06, 0.2, 0.085, 0.08], [0.05, 0.36, 0.07, 0.065], [0.045, 0.47, 0.055, 0.055], [0.03, 0.53, 0.025, 0.03]], { ...c, sides: 8 });
    jaw.loft([[0, -0.04, 0.1, 0.05], [-0.01, 0.14, 0.085, 0.045], [-0.015, 0.36, 0.055, 0.035], [-0.01, 0.47, 0.03, 0.02]], { top: c.mouth, under: c.under });
    both(x => {
      for (let i = 0; i < 4; i++) s.spike([x * (0.075 - i * 0.005), 0.01, 0.24 + i * 0.065], [x * (0.07 - i * 0.005), -0.045, 0.235 + i * 0.065], 0.015, 0xfff6dc, 3);
      eye(s, x, 0.11, 0.13, 0.085, 0.05, c.eye);
      own.eyes.box(x * 0.075, 0.135, 0.14, 0.13, 0.085, 0.035, 0x08080c).box(x * 0.135, 0.15, 0.05, 0.02, 0.025, 0.18, 0x08080c);    // sunglasses
      own.eyes.box(x * 0.085, 0.155, 0.16, 0.05, 0.02, 0.01, 0x7f8cff, 0.5);
      for (let i = 0; i < 3; i++) s.feather([x * 0.08, 0.13 - i * 0.03, -0.08], [x * 0.09, 0.05 - i * 0.05, -0.2], 0.1, c.crest, c.tip, 'y');
    });
    for (let i = 0; i < 3; i++) s.feather([0, 0.2 - i * 0.03, -0.02 - i * 0.05], [0, 0.12 - i * 0.03, -0.2], 0.09, c.crest, c.tip);
  },
};
function eye(s, x, across, y, z, size, iris) {
  s.box(x * across, y, z, 0.035, size, size * 1.15, iris).box(x * (across + 0.014), y, z + size * 0.12, 0.02, size * 0.8, size * 0.35, 0x0a0a0a);
}

// The color of each instrument that the shop can change.
export const PAINT = { guitar: [0xe02828], bass: [0x1f7fd0], drums: [0xb8242c], vocals: [0xb8bac4, 0x3a3a44] };
const LOOKS = {
  guitar: { head: 'rex', size: 1.22, bulk: 1.18, arms: [0.25, 0.23, 0.045], shoulder: 0.2,
    skin: { top: 0x5f8f3a, under: 0xd8cf8e, stripe: 0x3f6a2c, mouth: 0xa8404a, eye: 0xffc22e } },
  vocals: { head: 'troodon', size: 1, bulk: 0.78, arms: [0.36, 0.34, 0.036], shoulder: 0.15, wings: true,
    skin: { top: 0x2f9d9a, under: 0xf2e6c8, stripe: 0x1d6f86, mouth: 0xd0566a, eye: 0xfff04a, crest: 0xff5a8a, tip: 0xffb02e } },
  drums: { head: 'pachy', size: 1.06, bulk: 1.08, arms: [0.35, 0.33, 0.05], shoulder: 0.2, seated: true,
    skin: { top: 0xc7803c, under: 0xf0d6a0, stripe: 0x9a5a2a, mouth: 0xb04a50, eye: 0x9fe8ff, dome: 0xd8432f, shine: 0xf0634a, knob: 0xf5e6c0 } },
  bass: { head: 'raptor', size: 1.1, bulk: 0.92, arms: [0.37, 0.35, 0.042], shoulder: 0.17, wings: true, sickle: true,
    skin: { top: 0x6d4bb0, under: 0xcfc3e6, stripe: 0x3b2a78, mouth: 0xb84a62, eye: 0xff8a2e, crest: 0x27c4e8, tip: 0xf2f6ff } },
};

export class Dino {
  constructor(who) {
    const look = this.look = LOOKS[who], c = look.skin, b = look.bulk;
    const bone = (parent, x, y, z, shape) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); if (shape) o.add(shape.mesh()); return o; };
    this.who = who;
    this.root = new THREE.Group(); this.root.scale.setScalar(look.size);
    this.tall = look.seated ? 0.64 : 0.84;                 // height of the hips
    this.hips = bone(this.root, 0, this.tall, 0);
    this.torso = bone(this.hips, 0, 0, 0, new Shape().loft([[-0.18, -0.16, 0.1 * b, 0.1 * b], [-0.07, -0.1, 0.21 * b, 0.23 * b], [0.14, -0.01, 0.25 * b, 0.26 * b], [0.38, 0.05, 0.225 * b, 0.225 * b], [0.56, 0.1, 0.16 * b, 0.165 * b], [0.66, 0.14, 0.09 * b, 0.1 * b]], { ...c, sides: 8 }));
    const ruff = new Shape().loft([[-0.06, -0.02, 0.14 * b, 0.15 * b], [0.12, 0.03, 0.115 * b, 0.13 * b], [0.3, 0.06, 0.1 * b, 0.115 * b]], c);
    if (look.wings) for (let i = 0; i < 8; i++) { const q = i / 8 * 2 * Math.PI, x = Math.cos(q), z = Math.sin(q); ruff.feather([x * 0.1, 0.08, z * 0.1 + 0.02], [x * 0.1, -0.2, z * 0.1], 0.09, c.crest, c.tip, Math.abs(x) > 0.7 ? 'z' : 'x'); }
    this.neck = bone(this.torso, 0, 0.58, 0.1, ruff);
    const skull = new Shape(), chin = new Shape(), own = { hat: new Shape(), eyes: new Shape() };
    HEADS[look.head](skull, chin, c, own);
    this.head = bone(this.neck, 0, 0.29, 0.07, skull);
    this.own = Object.fromEntries(Object.entries(own).filter(([, s]) => s.at.length).map(([slot, s]) => { const m = s.mesh(); this.head.add(m); return [slot, m]; }));
    this.extra = {};                                       // things from the shop
    this.jaw = bone(this.head, 0, -0.005, 0, chin);

    this.tail = [];
    const widths = [0.17, 0.12, 0.075, 0.02].map(w => w * b);
    for (let i = 0, parent = this.hips; i < 3; i++) {
      const s = new Shape().loft([[0, 0, widths[i], widths[i] * 1.1], [-0.02, -0.2, (widths[i] + widths[i + 1]) / 2, (widths[i] + widths[i + 1]) / 2], [-0.03, -0.4, widths[i + 1], widths[i + 1]]], c);
      if (look.wings && i === 2) for (let k = -2; k <= 2; k++) s.feather([0, 0, -0.15], [k * 0.09, 0.02, -0.42 + Math.abs(k) * 0.05], 0.1, c.crest, c.tip, 'x');
      parent = bone(parent, 0, i ? -0.03 : -0.02, i ? -0.38 : -0.1, s); this.tail.push(parent);
    }

    const [upper, lower, thick] = look.arms, limb = (l, a, b2, extra) => { const s = new Shape().loft([[0.02, 0, a, a], [-l * 0.5, 0, (a + b2) / 2 * 1.1, (a + b2) / 2 * 1.1], [-l, 0, b2, b2]], { ...c, under: c.top, sides: 5 }); extra?.(s); return s; };
    this.arms = {}; this.legs = {};
    both(side => {
      const shoulder = bone(this.torso, side * look.shoulder, 0.46, 0.13, limb(upper, thick * 1.35, thick));
      const hand = s => {
        for (const k of [-1, 0, 1]) s.spike([k * thick * 0.55, -lower, thick * 0.3], [k * thick * 0.9, -lower - 0.07, thick * 1.1], thick * 0.4, 0xf3ead0, 3);
        if (look.wings) for (let i = 0; i < 4; i++) s.feather([0, -0.03 - i * lower / 4.5, -thick], [side * 0.03, -0.07, -0.2 + i * 0.025], 0.085, c.crest, c.tip, 'y');
      };
      this.arms[side] = { upper: shoulder, lower: bone(shoulder, 0, -upper, 0, limb(lower, thick, thick * 0.8, hand)), lengths: [upper, lower] };
      const thigh = bone(this.root, side * 0.15 * b, this.tall, -0.03, limb(0.43, 0.135 * b, 0.075 * b));
      const shin = bone(thigh, 0, -0.43, 0, limb(0.41, 0.075 * b, 0.05 * b));
      const foot = new Shape().loft([[0.03, -0.06, 0.045, 0.045], [0.02, 0.05, 0.075, 0.04], [0.0, 0.17, 0.085, 0.025]], { ...c, under: c.top });
      for (const k of [-1, 0, 1]) foot.spike([k * 0.055, 0, 0.15], [k * 0.075, -0.02, 0.25], 0.025, 0x2b2620, 3);
      if (look.sickle) foot.spike([-side * 0.07, 0.03, 0.08], [-side * 0.09, 0.15, 0.16], 0.03, 0x2b2620, 4);
      this.legs[side] = { upper: thigh, lower: shin, lengths: [0.43, 0.41], foot: bone(this.root, 0, 0, 0, foot) };
      this.legs[side].foot.position.set(side * (look.seated ? 0.27 : 0.2) * b, 0.04, look.seated ? 0.4 : 0.03);
    });
    this.ankle = new THREE.Vector3();
  }

  // worn: { hat, eyes, neck, skin }, ids from shop.js or null for the usual look. make and skins are from outfits.js.
  wear(worn, make, skins) {
    for (const slot of ['hat', 'eyes', 'neck']) {
      const id = worn[slot] ?? null;
      if ((this.extra[slot]?.id ?? null) === id) continue;
      if (this.extra[slot]) { this.extra[slot].mesh.removeFromParent(); this.extra[slot].mesh.geometry.dispose(); }
      this.extra[slot] = id && { id, mesh: make(slot, id, this.look) };
      if (id) (slot === 'neck' ? this.neck : this.head).add(this.extra[slot].mesh);
      if (this.own[slot]) this.own[slot].visible = !id;
    }
    const { skin } = this.look, to = skins[worn.skin] ?? {}, own = new Set(Object.values(this.extra).filter(Boolean).map(e => e.mesh).concat(Object.values(this.own)));
    if (this.skin !== (worn.skin ?? null)) repaint(this.root, new Map(Object.entries(to).filter(([k]) => skin[k] !== undefined).map(([k, v]) => [skin[k], v])), m => !own.has(m) && !m.userData.gear);
    this.skin = worn.skin ?? null;
  }

  // Bends a leg or arm so that it ends at a point given in the space of its parent. pole: which way the joint points.
  bend(limb, target, pole) {
    const [a, b] = limb.lengths, from = limb.upper.position, dir = v1.subVectors(target, from), d = Math.min(a + b - 0.002, Math.max(Math.abs(a - b) + 0.01, dir.length()));
    dir.normalize();
    const side = v2.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize(), cos = (a * a + d * d - b * b) / (2 * a * d);
    const joint = v3.copy(dir).multiplyScalar(a * cos).addScaledVector(side, a * Math.sqrt(Math.max(0, 1 - cos * cos)));
    const rest = v4.copy(dir).multiplyScalar(d).sub(joint).normalize();
    limb.upper.quaternion.setFromUnitVectors(DOWN, joint.normalize());
    limb.lower.quaternion.setFromUnitVectors(DOWN, rest).premultiply(q1.copy(limb.upper.quaternion).invert());
  }
  // The feet stay where they are while the body moves.
  stand() {
    for (const side of [-1, 1]) {
      const leg = this.legs[side];
      leg.upper.position.y = this.hips.position.y; leg.upper.position.x = side * 0.15 * this.look.bulk + this.hips.position.x;
      this.bend(leg, this.ankle.copy(leg.foot.position).add(LIFT), this.look.seated ? KNEE_UP : KNEE);
    }
  }
  // Puts a hand on a point of something attached to the torso, or anywhere if `space` isn't given.
  hold(side, point, space = this.torso) {
    v5.copy(point);
    if (space !== this.torso) this.torso.worldToLocal(space.localToWorld(v5));
    this.bend(this.arms[side], v5, side < 0 ? ELBOW_R : ELBOW_L);
  }
}
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion();
const LIFT = new THREE.Vector3(0, 0.05, -0.04), KNEE = new THREE.Vector3(0, 0, 1), KNEE_UP = new THREE.Vector3(0, 1, 0.3);
const ELBOW_R = new THREE.Vector3(-0.8, -0.5, -0.5), ELBOW_L = new THREE.Vector3(0.8, -0.5, -0.5);

// Guitars lie along x, with the neck towards +x and the strings facing +z. Hands go near the middle of the body.
export function makeGuitar(bass) {
  const s = new Shape();
  if (bass) {
    s.box(-0.12, 0, 0, 0.36, 0.24, 0.055, 0x1f7fd0).box(0.09, 0.115, 0, 0.18, 0.07, 0.055, 0x1f7fd0, 0.25).box(0.06, -0.11, 0, 0.13, 0.07, 0.055, 0x1f7fd0, -0.25).box(-0.27, -0.01, 0, 0.1, 0.3, 0.055, 0x1f7fd0);
    s.box(-0.1, -0.02, 0.03, 0.22, 0.15, 0.01, 0xf4f4f4).box(-0.12, 0, 0.04, 0.05, 0.1, 0.02, 0x111111);
    s.box(0.5, 0.02, 0.02, 0.86, 0.05, 0.035, 0x5a3a20).box(1.0, 0.035, 0.02, 0.17, 0.09, 0.03, 0x1f7fd0, 0.12);
    for (const y of [-0.012, 0.004, 0.02, 0.036]) s.box(0.4, y, 0.045, 1.14, 0.004, 0.004, 0xe8e8e8);
  } else {                                             // a V, of course
    s.box(-0.13, 0.13, 0, 0.46, 0.13, 0.05, 0xe02828, -0.42).box(-0.13, -0.13, 0, 0.46, 0.13, 0.05, 0xe02828, 0.42).box(0.05, 0, 0, 0.16, 0.16, 0.05, 0xe02828);
    s.box(0, 0, 0.03, 0.16, 0.09, 0.012, 0xf4f4f4).box(-0.03, 0, 0.038, 0.03, 0.08, 0.02, 0x111111).box(0.05, 0, 0.038, 0.03, 0.08, 0.02, 0x111111);
    s.box(0.42, 0, 0.02, 0.62, 0.05, 0.035, 0x3a2416).box(0.77, 0.02, 0.02, 0.14, 0.1, 0.03, 0xe02828, 0.3);
    for (const y of [-0.016, 0, 0.016]) s.box(0.32, y, 0.045, 0.82, 0.004, 0.004, 0xe8e8e8);
    for (let i = 0; i < 4; i++) s.box(0.24 + i * 0.11, 0, 0.039, 0.015, 0.02, 0.004, 0xffffff);
  }
  return s.mesh();
}

// Returns { root, cymbals }. The parts are where the drummer's hands expect them (see SPOTS).
export const SPOTS = { hat: [-0.5, 0.86, 0.42], snare: [0.24, 0.66, 0.46], left: [0.2, 0.9, 0.72], right: [-0.2, 0.9, 0.72], floor: [-0.52, 0.62, 0.12], crash: [0.62, 1.2, 0.62] };
export function makeDrums(sign) {
  const root = new THREE.Group(), s = new Shape(), RED = 0xb8242c, HOOP = 0xd9d9de, WHITE = 0xf2f0e6;
  s.drum(0, 0.33, 0.78, 0.33, 0.4, RED, { axis: 'z', sides: 10, ends: 0x17171c });
  s.drum(0, 0.33, 0.985, 0.345, 0.03, HOOP, { axis: 'z', sides: 10, ends: WHITE });
  const drum = ([x, y, z], r, h) => s.drum(x, y - h / 2 - 0.02, z, r, h, RED, { ends: WHITE }).drum(x, y - 0.02, z, r + 0.012, 0.025, HOOP, { ends: WHITE });
  drum(SPOTS.snare, 0.16, 0.14); drum(SPOTS.left, 0.14, 0.18); drum(SPOTS.right, 0.14, 0.18); drum(SPOTS.floor, 0.19, 0.38);
  const pole = (x, z, h) => s.drum(x, h / 2, z, 0.014, h, 0x9a9ca6, { sides: 4 });
  pole(SPOTS.snare[0], SPOTS.snare[2], 0.5); pole(SPOTS.hat[0], SPOTS.hat[2], 0.9); pole(SPOTS.crash[0], SPOTS.crash[2], 1.22); pole(-0.98, 0.5, 1.42); pole(0, 0.72, 0.9);
  s.drum(0, 0.52, -0.06, 0.19, 0.08, 0x18181c).drum(0, 0.25, -0.06, 0.03, 0.5, 0x9a9ca6, { sides: 4 }).drum(0, 0.03, -0.06, 0.2, 0.03, 0x9a9ca6, { sides: 5 });
  root.add(s.mesh());
  if (sign) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.31, 10), new THREE.MeshLambertMaterial({ map: sign })); m.position.set(0, 0.33, 1.004); root.add(m); }
  const cymbal = (x, y, z, r) => { const g = new THREE.Group(); g.add(new Shape().drum(0, 0, 0, r, 0.035, 0xe0b040, { sides: 10, top: 0.03, ends: 0xe0b040 }).mesh()); g.position.set(x, y, z); root.add(g); return g; };
  const [hx, hy, hz] = SPOTS.hat, [cx, cy, cz] = SPOTS.crash;
  cymbal(hx, hy - 0.05, hz, 0.17).rotation.x = Math.PI;
  return { root, cymbals: { hat: cymbal(hx, hy - 0.015, hz, 0.17), crash: cymbal(cx, cy, cz, 0.24), ride: cymbal(-0.98, 1.4, 0.5, 0.24) } };
}
