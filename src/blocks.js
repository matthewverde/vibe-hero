// Falling blocks: the highway seen from straight above, so notes fall down a flat board
// at an even speed. Missed ones drop past the frets and pile up.
import * as THREE from '../vendor/three.module.min.js';
import { Renderer, COLORS, laneX, flat } from './render.js';
import { Pile, ROWS } from './pile.js';

const TOP = 9.1, BOTTOM = 3.9;             // units shown above and below the frets
const WIDTH = 0.98, HEIGHT = 0.4;          // of a brick
const PILE_TOP = 0.8, ROW = 0.43;          // the middle of the highest line, and the distance between lines
const FLOOR = PILE_TOP + (ROWS - 0.5) * ROW + 0.03;

// A box whose top is smaller than its base, so its edges catch the light.
function brick(width, height, edge) {
  const g = new THREE.BoxGeometry(width, 0.2, height), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) {
    p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * edge); p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * edge);
  }
  const cut = g.toNonIndexed();
  cut.computeVertexNormals();
  return cut;
}

export class Blocks extends Renderer {
  build() {
    this.speed = 5.5; this.past = 0; this.tail = 0.5; this.joinChords = true; this.hideMissed = true;
    this.scene.fog = null;
    this.sun.position.set(-4, 8, -6);
    this.add(this.box, flat(0x5b5e6b), 0, 0, FLOOR, 5.98, 0.1, 0.06);
    this.add(this.box, flat(0x101116), 0, 0.2, FLOOR + 5.03, 7, 0.1, 10);   // hides the board below the floor
    this.flashBar = this.add(this.box, flat(0xffffff, { transparent: true, opacity: 0 }), 0, 0.4, FLOOR - ROW / 2, 5.8, 0.05, ROW);
    // Muted fret colors: you can see which frets you miss, without mistaking them for notes.
    const shape = brick(WIDTH, HEIGHT, 0.07);
    const muted = COLORS.map(c => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).lerp(new THREE.Color(0x24262f), 0.62), roughness: 0.8 }));
    this.bricks = muted.map((material, i) => Array.from({ length: ROWS }, () => this.add(shape, material, laneX(i), 0.1, 0)));
    this.pile = new Pile(); this.flashing = 0;
  }

  makeCamera() {
    const camera = new THREE.OrthographicCamera(-1, 1, TOP, -BOTTOM, 0.1, 40);
    camera.up.set(0, 0, -1);
    camera.position.set(0, 20, 0);
    camera.lookAt(0, 0, 0);
    return camera;
  }

  makeGem() { return brick(WIDTH, HEIGHT, 0.07); }

  makeTarget(color, x) {
    const outline = new THREE.Shape(), hole = new THREE.Path(), w = 0.54, h = 0.27, thick = 0.06;
    outline.moveTo(-w, -h).lineTo(w, -h).lineTo(w, h).lineTo(-w, h);
    hole.moveTo(thick - w, thick - h).lineTo(thick - w, h - thick).lineTo(w - thick, h - thick).lineTo(w - thick, thick - h);
    outline.holes.push(hole);
    this.add(this.box, flat(0x0b0c10), x, -0.03, 0, 2 * w, 0.02, 2 * h);
    const ring = this.add(new THREE.ShapeGeometry(outline).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 }), x, 0.25, 0);
    const cap = this.add(new THREE.PlaneGeometry(2 * w - 0.2, 2 * h - 0.2).rotateX(-Math.PI / 2), flat(color), x, 0, 0);
    // Holding a fret also lights its column, which is easier to notice than the box alone.
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.08, TOP * 2).rotateX(-Math.PI / 2), flat(color, { transparent: true, opacity: 0.09, depthWrite: false }));
    beam.position.set(0, -0.045, -TOP);
    cap.add(beam);
    const glow = this.add(new THREE.PlaneGeometry(2.4, 2).rotateX(-Math.PI / 2), this.glowMaterial(color), x, 0.3, 0);
    return { ring, cap, glow };
  }

  resize() {
    this.fit(TOP, BOTTOM, this.fill ? 5.5 : 6.6);
    this.ahead = (this.camera.top + HEIGHT) / this.speed;
  }

  animate(t, engine, dt) {
    if (engine !== this.engine) { this.engine = engine; this.pile = new Pile(); this.flashing = 0; }
    if (engine && this.pile.update(engine)) this.flashing = 1;
    this.flashing = Math.max(0, this.flashing - dt * 3);
    this.flashBar.visible = this.flashing > 0;
    this.flashBar.material.opacity = this.flashing * 0.8;
    this.bricks.forEach((meshes, i) => meshes.forEach((mesh, row) => {
      const b = this.pile.columns[i][row];
      mesh.visible = !!b;
      if (!b) return;
      // Keep falling at the notes' speed until landing, also when a line below disappears.
      const rest = PILE_TOP + (ROWS - 1 - row) * ROW;
      b.at = Math.min(rest, b.at === undefined ? (t - b.time) * this.speed : b.at + this.speed * dt);
      mesh.position.z = b.at;
    }));
  }
}
