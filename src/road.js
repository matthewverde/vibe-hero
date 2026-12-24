// Rolling road: the highway, bent into hills and turns that follow the song. The road is
// planned once per song. While playing, the graphics card moves every point of the picture
// by the road's shape at that distance, so notes, tails and lines all bend together.
import * as THREE from '../vendor/three.module.min.js';
import { Renderer, flat, reshape } from './render.js';

const EYE = { height: 5.2, back: 5.4 };    // where the camera is, measured from the frets
const STRAIGHT = 4;                        // units before the frets that never bend, so timing stays easy to read
const POINTS = 44, GAP = 0.6;              // the shape is worked out at this many points, this far apart
const STEP = 0.05;                         // seconds between points of the plan
const SMOOTH = 1.5;                        // seconds; larger makes gentler hills and turns

// Plans the road for a song: how steep it is and where it heads at each moment. Busy parts
// climb and quiet ones descend, each new section starts with a drop, and turns lean towards
// the frets being played. The same song always gives the same road.
export function planRoad({ beats, sections = [], notes }) {
  const bars = beats.filter(b => b.measure).map(b => b.time);
  if (bars.length < 2 || !notes.length) return null;
  const spans = bars.slice(0, -1).map((from, i) => ({ from, to: bars[i + 1], count: 0, sum: 0, frets: 0 }));
  let i = 0;
  for (const n of notes) {
    while (i < spans.length - 1 && n.time >= spans[i].to - 0.01) i++;
    spans[i].count++;
    for (let f = 0; f < 5; f++) if (n.mask >> f & 1) { spans[i].sum += f - 2; spans[i].frets++; }
  }
  const scaled = list => {                 // around the average, from -1 to 1
    const mean = list.reduce((a, b) => a + b, 0) / list.length, most = Math.max(...list.map(x => Math.abs(x - mean)));
    return list.map(x => most > 1e-6 ? (x - mean) / most : 0);
  };
  const busy = scaled(spans.map(s => s.count / (s.to - s.from)));
  const side = scaled(spans.map(s => s.frets ? s.sum / s.frets : 0));
  // Songs without named sections get one every eight bars.
  const nearest = time => bars.reduce((best, b, k) => Math.abs(b - time) < Math.abs(bars[best] - time) ? k : best, 0);
  const starts = new Set(sections.length > 1 ? sections.map(s => nearest(s.time)) : spans.map((_, k) => k).filter(k => k % 8 === 0));
  let section = 0;
  const climbs = [], turns = [];
  spans.forEach((_, k) => {
    if (starts.has(k)) section++;
    const drop = k > 0 && starts.has(k) ? -0.8 : starts.has(k + 1) ? 0.5 : 0;
    climbs.push(0.55 * busy[k] + drop);
    turns.push(0.3 * side[k] + 0.28 * ((k >> 1) + section & 1 ? 1 : -1));
  });

  const size = Math.ceil((bars.at(-1) - bars[0]) / STEP) + 1;
  const spread = values => {               // one value per bar becomes a smooth curve
    let out = new Float64Array(size), k = 0;
    for (let p = 0; p < size; p++) { while (k < spans.length - 1 && bars[0] + p * STEP >= spans[k].to) k++; out[p] = values[k]; }
    const reach = Math.round(SMOOTH / STEP / 2);
    for (let pass = 0; pass < 3; pass++) {
      const sums = new Float64Array(size + 1), next = new Float64Array(size);
      for (let p = 0; p < size; p++) sums[p + 1] = sums[p] + out[p];
      for (let p = 0; p < size; p++) {     // repeat the end values beyond both ends
        const a = p - reach, b = p + reach, from = Math.max(0, a), to = Math.min(size - 1, b);
        next[p] = (sums[to + 1] - sums[from] + (from - a) * out[0] + (b - to) * out[size - 1]) / (2 * reach + 1);
      }
      out = next;
    }
    return out;
  };
  return { start: bars[0], climb: spread(climbs), turn: spread(turns), sections: [...starts].sort((a, b) => a - b).map(k => bars[k]) };
}

const at = (curve, start, time) => {
  const p = Math.max(0, Math.min(curve.length - 1, (time - start) / STEP)), i = Math.min(curve.length - 2, Math.floor(p));
  return curve.length < 2 ? curve[0] ?? 0 : curve[i] + (curve[i + 1] - curve[i]) * (p - i);
};

// How far the road is moved sideways (x) and up (y), and how much it leans, at each point
// ahead, seen from time t. No hill ever hides the road behind it: every point must appear
// higher on the screen than the one before.
export function shapeRoad(plan, t, speed, out = Array.from({ length: POINTS + 1 }, () => ({ x: 0, y: 0, z: 0 }))) {
  if (!plan) { for (const p of out) p.x = p.y = p.z = 0; return out; }
  const { start, climb, turn } = plan, here = t + STRAIGHT / speed;
  const climb0 = at(climb, start, here), turn0 = at(turn, start, here);
  let x = 0, y = 0, sight = -Infinity, flatBefore = 0;
  out.forEach((p, i) => {
    const d = i * GAP, beyond = d - STRAIGHT, flatSight = -EYE.height / (d + EYE.back);
    if (beyond > 0) {
      const step = Math.min(GAP, beyond), middle = here + (beyond - step / 2) / speed;
      x += (at(turn, start, middle) - turn0) * step;
      y += (at(climb, start, middle) - climb0) * step;
    }
    let up = (y - EYE.height) / (d + EYE.back);          // the slope of the line of sight
    if (up > 0) up = 0.12 * Math.tanh(up / 0.12);         // high hills stay on the screen
    if (i) up = Math.max(up, sight + 0.45 * (flatSight - flatBefore));
    sight = up; flatBefore = flatSight;
    p.x = x;
    p.y = up * (d + EYE.back) + EYE.height;
    const time = here + beyond / speed;
    p.z = beyond > 0 ? Math.min(1, beyond / 8) * Math.max(-0.12, Math.min(0.12, 0.35 * (at(turn, start, time + 0.2) - at(turn, start, time - 0.2)) / 0.4)) : 0;
  });
  return out;
}

const BEND = `
  vec4 place = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    place = instanceMatrix * place;
  #endif
  place = modelMatrix * place;
  float along = clamp(-place.z / ${GAP.toFixed(3)}, 0.0, ${(POINTS - 0.001).toFixed(3)});
  vec3 bend = mix(road[int(along)], road[int(along) + 1], fract(along));
  place.y += bend.y - bend.z * place.x;
  place.x += bend.x;
  vec4 mvPosition = viewMatrix * place;
  gl_Position = projectionMatrix * mvPosition;`;

const RAILS = [0x8f9bff, 0xff9ccb, 0x86dcea, 0xc9b6ff].map(c => new THREE.Color(c)); // one per section, in turn
const POSTS = 3.5;                         // how far from the middle

export class Road extends Renderer {
  constructor(canvas, smooth) { super(canvas, smooth, 60); }

  build() {
    this.fov = 60;
    this.plan = null;
    this.shape = Array.from({ length: POINTS + 1 }, () => new THREE.Vector3());
    // Everything drawn so far, or later from these materials, follows the road.
    const bending = new Set([...Object.values(this.mats), ...Object.values(this.tails), ...this.beatMats, this.ribbon, this.join, this.markers.strum, this.markers.hopo]);
    this.scene.traverse(o => { if (o.material) { bending.add(o.material); o.frustumCulled = false; } });
    this.post = flat(0xffffff); bending.add(this.post);
    // The far end fades into the sky, not to black.
    for (const m of bending) reshape(m, { road: { value: this.shape } }, `uniform vec3 road[${POINTS + 1}];`, BEND,
      'gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);');
    this.posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.9, 0.09).translate(0, 0.35, 0), this.post, 80);
    this.posts.frustumCulled = false;
    this.scene.add(this.posts);
    this.spot = new THREE.Matrix4();
    this.makeSky();
  }

  makeCamera() {
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 140);
    camera.position.set(0, EYE.height, EYE.back);
    camera.lookAt(0, 0, -7.5);
    return camera;
  }

  // Stars and a glowing horizon far away, which shift as the road climbs and turns. Without them, hills are hard to feel.
  makeSky() {
    const spots = [], random = (seed => () => (seed = seed * 16807 % 2147483647) / 2147483647)(7);
    for (let i = 0; i < 700; i++) {
      const across = (random() - 0.5) * 3.6, up = (random() - 0.45) * 1.5;
      spots.push(100 * Math.sin(across) * Math.cos(up), 100 * Math.sin(up), -100 * Math.cos(across) * Math.cos(up));
    }
    const stars = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    this.sky = new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xc4caf0, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8, depthWrite: false }));
    this.sky.position.set(0, EYE.height, EYE.back);
    this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 1; c.height = 64;
    const fade = g.createLinearGradient(0, 0, 0, 64);
    fade.addColorStop(0, '#000'); fade.addColorStop(0.62, '#666'); fade.addColorStop(0.66, '#fff'); fade.addColorStop(0.7, '#444'); fade.addColorStop(1, '#000');
    g.fillStyle = fade; g.fillRect(0, 0, 1, 64);
    this.glow = flat(0xffffff, { map: new THREE.CanvasTexture(c), side: THREE.BackSide, fog: false, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    const horizon = new THREE.Mesh(new THREE.CylinderGeometry(105, 105, 44, 40, 1, true), this.glow);
    horizon.renderOrder = -2; horizon.frustumCulled = false;
    this.sky.add(horizon);
    this.scene.add(this.sky);
  }

  load(song) { this.plan = song && planRoad(song); this.beats = song?.beats ?? []; }

  animate(t, engine, dt) {
    const plan = engine ? this.plan : null;
    this.sky.visible = !this.band;
    shapeRoad(plan, t, this.speed, this.shape);
    const here = t + STRAIGHT / this.speed;
    this.sky.rotation.x = plan ? -0.45 * at(plan.climb, plan.start, here) : 0;
    this.sky.rotation.y = plan ? 0.6 * at(plan.turn, plan.start, here) : 0;
    let section = 0;
    while (plan && section < plan.sections.length - 1 && plan.sections[section + 1] <= t) section++;
    this.rail.color.lerp(RAILS[section % RAILS.length], dt ? Math.min(1, dt * 4) : 1);
    this.post.color.copy(this.rail.color); this.glow.color.copy(this.rail.color);

    let used = 0;
    if (plan) for (const b of this.beats) {
      if (b.time > t + this.ahead) break;
      if (b.time < t - this.past || used >= 80) continue;
      for (const x of [-POSTS, POSTS]) {
        this.spot.makeScale(1, b.measure ? 1.6 : 0.6, 1).setPosition(x, 0, (t - b.time) * this.speed);
        this.posts.setMatrixAt(used++, this.spot);
      }
    }
    this.posts.count = used; this.posts.instanceMatrix.needsUpdate = true;
  }
}
