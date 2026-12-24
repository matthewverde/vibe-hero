// Orbit: a spinning record. The highway is wrapped around it, and notes turn towards a needle
// on the right. There they move down the screen, with the frets in their usual order.
import * as THREE from '../vendor/three.module.min.js';
import { Renderer, flat, laneX, reshape } from './render.js';

const RADIUS = 6.4;                        // of the middle fret's groove
const EDGE = 9.7, LABEL = 3.25;            // sizes of the record and its label
const UP = 10, DOWN = 4;                   // units shown above and below the needle
const FADE = [3.2, 4];                     // how far around (radians) notes start and finish appearing

// The record's middle is RADIUS to the left of the middle fret. Long shapes are wrapped point
// by point. Notes keep their shape, and are only moved and turned.
const place = 'vec4 place = modelMatrix * vec4(transformed, 1.0);';
const wrap = (from, extra) => `
  ${place}
  vec2 spot = ${from};
  float turn = -spot.y / ${RADIUS.toFixed(3)}, far = ${RADIUS.toFixed(3)} + spot.x;
  vec2 across = vec2(cos(turn), -sin(turn)), along = vec2(sin(turn), cos(turn));
  place.xz = vec2(-${RADIUS.toFixed(3)}, 0.0) + across * far ${extra};
  around = turn;
  vec4 mvPosition = viewMatrix * place;
  gl_Position = projectionMatrix * mvPosition;`;
const WRAP = wrap('place.xz', '');
const CARRY = wrap('modelMatrix[3].xz', '+ across * (place.x - spot.x) + along * (place.z - spot.y)');
const HIDE = `gl_FragColor.a *= 1.0 - smoothstep(${FADE[0].toFixed(2)}, ${FADE[1].toFixed(2)}, around);`;

export class Orbit extends Renderer {
  constructor(canvas, smooth) { super(canvas, smooth, 48); }

  build() {
    this.speed = 9.6; this.ahead = FADE[1] * RADIUS / this.speed;
    this.hud = 'middle';
    this.scene.fog = null;
    for (const m of this.track) m.visible = false;
    const change = (m, code) => reshape(m, {}, 'varying float around;', code, HIDE);
    for (const m of [...Object.values(this.tails), ...this.beatMats, this.ribbon]) change(m, WRAP);
    for (const m of [...Object.values(this.mats), this.markers.strum, this.markers.hopo]) change(m, CARRY);

    const disc = (radius, material, y) => {
      const m = this.add(new THREE.CircleGeometry(radius, 128), material, -RADIUS, y, 0);
      m.rotation.x = -Math.PI / 2;
      return m;
    };
    disc(EDGE, flat(0xffffff, { map: this.makeVinyl() }), -0.3);
    for (let i = 0; i < 5; i++) {
      const groove = this.add(new THREE.RingGeometry(RADIUS + laneX(i) - 0.02, RADIUS + laneX(i) + 0.02, 160), flat(0x3b3d49), -RADIUS, -0.2, 0);
      groove.rotation.x = -Math.PI / 2;
    }
    this.paper = document.createElement('canvas');
    this.paper.width = this.paper.height = 1024;
    this.print = new THREE.CanvasTexture(this.paper);
    this.print.colorSpace = THREE.SRGBColorSpace; this.print.anisotropy = 4;
    this.label = disc(LABEL, flat(0xffffff, { map: this.print }), -0.15);
    this.write('Vibe Hero');

    // The arm rests on the record from the right. It ends at the edge, so it never covers notes.
    const metal = flat(0x9a9ca6), dark = flat(0x3b3d49), rod = (x1, z1, x2, z2, width, material, y) => {
      const m = this.add(this.box, material, (x1 + x2) / 2, y, (z1 + z2) / 2, width, 0.1, Math.hypot(x2 - x1, z2 - z1));
      m.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    };
    rod(-2.9, 0, 3.1, 0, 0.05, metal, -0.1);
    rod(3, 0, 4.1, 0, 0.5, metal, 0.1);
    rod(4, 0, 3.8, -6.5, 0.16, metal, 0.2);
    for (const [r, material, y] of [[0.85, dark, 0.1], [0.4, metal, 0.3]]) this.add(new THREE.CylinderGeometry(r, r, 0.1, 40), material, 3.8, y, -6.5);
  }

  makeVinyl() {
    const c = document.createElement('canvas'), g = c.getContext('2d'), half = 1024;
    c.width = c.height = half * 2;
    g.fillStyle = '#15161c'; g.fillRect(0, 0, half * 2, half * 2);
    g.lineWidth = 1.5;
    for (let r = half * LABEL / EDGE + 8; r < half - 14; r += 6) {
      g.strokeStyle = r % 4 < 2 ? '#1c1d25' : '#101116';
      g.beginPath(); g.arc(half, half, r, 0, 2 * Math.PI); g.stroke();
    }
    const shine = g.createConicGradient(-0.9, half, half);   // light catching the grooves
    for (const [at, a] of [[0, 0.1], [0.08, 0], [0.42, 0], [0.5, 0.1], [0.58, 0], [0.92, 0], [1, 0.1]]) shine.addColorStop(at, `rgba(200, 210, 255, ${a})`);
    g.fillStyle = shine; g.fillRect(0, 0, half * 2, half * 2);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return map;
  }

  // Prints the song's name around the label, twice if it fits.
  write(name) {
    const g = this.paper.getContext('2d'), half = this.paper.width / 2, r = half * 0.87;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#4a1f33'; g.fillRect(0, 0, half * 2, half * 2);
    g.strokeStyle = '#7d3a58'; g.lineWidth = 4;
    g.beginPath(); g.arc(half, half, half * 0.8, 0, 2 * Math.PI); g.stroke();
    g.font = '600 48px system-ui, sans-serif'; g.fillStyle = '#e3a9c3'; g.textAlign = 'center';
    let letters = [...name];
    const length = () => g.measureText(letters.join('')).width / r;
    if (length() > 5.6) { while (length() > 5.4) letters.pop(); letters.push('…'); }
    const times = length() < 2.6 ? 2 : 1;
    for (let k = 0; k < times; k++) {
      let angle = k * Math.PI - length() / 2;
      for (const letter of letters) {
        const w = g.measureText(letter).width / r;
        g.setTransform(1, 0, 0, 1, half, half); g.rotate(angle + w / 2);
        g.fillText(letter, 0, -r);
        angle += w;
      }
    }
    this.print.needsUpdate = true;
  }

  makeCamera() {
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    camera.up.set(0, 0, -1);
    camera.position.set(-RADIUS, 20, 0);
    camera.lookAt(-RADIUS, 0, 0);
    return camera;
  }

  resize() { this.fit(UP, DOWN, 2 * EDGE + 0.4); }

  load(song) { this.write(song?.meta?.name || 'Vibe Hero'); }

  animate(t, engine) { this.label.rotation.z = engine ? -t * this.speed / RADIUS : 0; }
}
