// Sheet music, for "You lead". Nothing on the page moves towards anything: the only signs of
// when to play are the note values, rests and time signature, as on paper. Each row is printed
// once as a picture, so drawing it costs almost nothing.
import * as THREE from '../vendor/three.module.min.js';
import { Renderer, COLORS, OPEN, flat, lanesOf } from './render.js';
import { writeMusic, layRows, beamGroups } from './notation.js';

const HEIGHT = 13;                         // units from top to bottom of the screen
const MIDDLE = [-2.55, 2.9], ROW = 0.8;    // where the two staves are, and the distance between their lines
const TALL = 5.3;                          // height of a row's picture
const MARGIN = 1.5;                        // left of the notes, for the time signature
const STEM = 1.3, INK = '#c9ccd8';
const FADE_OUT = 0.45, FADE_IN = 0.6, CURSOR = 0.14; // seconds
const css = color => '#' + color.toString(16).padStart(6, '0');

export class Sheet extends Renderer {
  build() {
    this.hud = 'top';
    this.scene.fog = null;
    for (const m of this.track) m.visible = false;
    const random = (seed => () => (seed = seed * 16807 % 2147483647) / 2147483647)(11), dots = [];
    for (let i = 0; i < 260; i++) dots.push((random() - 0.5) * 34, -1, (random() - 0.5) * HEIGHT);
    const far = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
    this.scene.add(new THREE.Points(far, new THREE.PointsMaterial({ color: 0x5c6178, size: 1.6, sizeAttenuation: false })));
    this.staff = MIDDLE.flatMap(middle => COLORS.map((color, lane) =>
      this.add(this.box, flat(new THREE.Color(color).lerp(new THREE.Color(0x101116), 0.74)), 0, -0.5, middle + (2 - lane) * ROW, 1, 0.02, 0.035)));
    const sheet = () => {
      const m = this.add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flat(0xffffff, { transparent: true, opacity: 0, depthWrite: false }), 0, 0, 0);
      m.visible = false;
      return m;
    };
    this.pages = MIDDLE.map(() => ({ mesh: sheet(), row: null, alpha: 0, printed: -1 }));
    this.sign = sheet(); this.sign.material.opacity = 1;
    this.cursors = [0, 1].map(() => ({ mesh: this.add(this.box, flat(0xffffff, { transparent: true, opacity: 0, depthWrite: false }), 0, -0.4, 0), alpha: 0 }));
    this.music = null; this.rows = null; this.next = 0;
  }

  makeCamera() {
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    camera.up.set(0, 0, -1);
    camera.position.set(0, 20, 0);
    camera.lookAt(0, 0, 0);
    return camera;
  }

  // Held frets show as rings on the note to play. They don't show when to play it.
  makeTarget(color) {
    const ring = this.add(this.box, new THREE.MeshStandardMaterial({ color }), 0, -5, 0);
    ring.visible = false;
    const cap = this.add(new THREE.TorusGeometry(0.42, 0.045, 10, 40).rotateX(Math.PI / 2), flat(color), 0, 0.3, 0);
    const glow = this.add(new THREE.CircleGeometry(1.3, 40).rotateX(-Math.PI / 2), this.glowMaterial(color), 0, 0.35, 0);
    return { ring, cap, glow };
  }

  resize() {
    this.fit(HEIGHT / 2, HEIGHT / 2, 9);
    this.half = Math.min(9.3, this.camera.right - 0.7);
    for (const line of this.staff ?? []) line.scale.x = this.half * 2;
    this.rows = null;                      // laid out again when next drawn
  }

  load(song) {
    this.song = song?.signatures && song.notes.length ? song : null;
    this.music = this.song && writeMusic(song);
    this.rows = null;
  }

  #layOut() {
    this.rows = layRows(this.music, this.half * 2 - MARGIN);
    this.places = [];                      // for each note, its row and how far across the screen it is
    this.rows.forEach((row, r) => { for (const i of row.items) if (i.type === 'note') this.places[i.index] = { row: r, x: MARGIN - this.half + i.x }; });
    for (const p of this.pages) { p.row = null; p.alpha = 0; }
    this.signed = null;
  }

  drawNotes(t, engine, beats, dt) {
    const { pages, cursors } = this;
    if (!engine || !this.music) {
      for (const p of pages) p.mesh.visible = false;
      for (const c of cursors) c.mesh.visible = false;
      this.sign.visible = false;
      this.targets.forEach(g => { g.cap.position.y = -30; });
      return;
    }
    const fresh = engine !== this.engine || !this.rows;
    if (!this.rows) this.#layOut();
    this.engine = engine;
    const { places, rows } = this, count = engine.notes.length;
    const place = places[Math.min(engine.next, count - 1)], done = engine.next >= count;

    if (fresh || engine.next !== this.next) {
      const played = places[engine.next - 1];
      if (played && !fresh) this.targets.forEach((g, lane) => g.glow.position.set(played.x, 0.35, MIDDLE[played.row % 2] + (2 - lane) * ROW));
      // The marker fades from the note just played, and appears on the next one.
      cursors.reverse();
      cursors[0].alpha = 0;
      cursors[0].mesh.position.set(place.x, -0.4, MIDDLE[place.row % 2]);
      cursors[0].mesh.scale.set(0.95, 0.02, ROW * 4 + 1.5);
      this.next = engine.next;
    }
    cursors.forEach((c, i) => {
      c.alpha = Math.max(0, Math.min(1, c.alpha + (i || done ? -dt : dt) / CURSOR));
      c.mesh.visible = c.alpha > 0; c.mesh.material.opacity = 0.2 * c.alpha;
    });
    this.targets.forEach((g, lane) => g.cap.position.set(place.x, done ? -30 : 0.3, MIDDLE[place.row % 2] + (2 - lane) * ROW));

    // The row being played, and the one after it in the other half. A finished row fades into the one after that.
    pages.forEach((page, half) => {
      const wanted = place.row % 2 === half ? place.row : place.row + 1;
      if (page.row === null) { page.row = wanted; page.alpha = fresh ? 1 : 0; page.printed = -1; }
      else if (page.row !== wanted) {
        page.alpha -= dt / FADE_OUT;
        if (page.alpha <= 0 || wanted === place.row) { page.row = wanted; page.alpha = 0; page.printed = -1; }
      } else page.alpha = Math.min(1, page.alpha + dt / FADE_IN);
      page.mesh.visible = !!rows[page.row];
      if (!rows[page.row]) return;
      const last = rows[page.row].items.reduce((n, i) => i.type === 'note' && i.index < engine.next ? i.index : n, 0); // how far it's played
      const key = `${engine.next > 0 ? last : -1} ${engine.wrong}`;          // wrong goes back down when a note is corrected
      if (page.printed !== key) { page.printed = key; this.#print(page, rows[page.row], half); }
      page.mesh.material.opacity = Math.max(0, page.alpha);
    });
    this.#signature(engine.notes[Math.min(engine.next, count - 1)].pos);
  }

  // Gives a sheet a new picture. draw gets a canvas measured in units, with 0,0 at its top left.
  #picture(mesh, x, z, width, height, draw) {
    const scale = this.gl.getPixelRatio() * this.size[1] / (this.camera.top - this.camera.bottom);
    const w = Math.min(4096, Math.ceil(width * scale)), h = Math.ceil(height * scale), old = mesh.material.map;
    const canvas = old?.image.width === w && old.image.height === h ? old.image : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.setTransform(w / width, 0, 0, h / height, 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    draw(g);
    if (canvas === old?.image) old.needsUpdate = true;
    else {
      old?.dispose();
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
      mesh.material.map = map; mesh.material.needsUpdate = true;
    }
    mesh.position.set(x + width / 2, 0, z); mesh.scale.set(width, 1, height);
    mesh.visible = true;
  }

  // The time signature stays at the far left of the top staff, with the speed above it.
  #signature(pos) {
    const latest = list => list.findLast(s => s.pos <= pos + 1e-6) ?? list[0];
    const { num, den } = latest(this.song.signatures), bpm = Math.round(latest(this.song.tempos).bpm), key = [num, den, bpm].join();
    if (key === this.signed) return;
    this.signed = key;
    this.#picture(this.sign, -this.half, MIDDLE[0] - 0.8, 4, TALL + 1.6, g => {
      const middle = TALL / 2 + 1.6;
      timeSignature(g, 0.62, middle, num, den);
      g.fillStyle = INK; g.strokeStyle = INK;
      g.translate(0, 0.55);
      head(g, 0.3, 0.75, INK, false, 0.62);
      g.lineWidth = 0.05; g.beginPath(); g.moveTo(0.47, 0.7); g.lineTo(0.47, 0.05); g.stroke();
      g.font = '0.5px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(`= ${bpm}`, 0.72, 0.62);
    });
  }

  #print(page, row, half) {
    const { notes } = this.engine, middle = TALL / 2, y = lane => middle + (2 - lane) * ROW;
    this.#picture(page.mesh, MARGIN - this.half, MIDDLE[half], this.half * 2 - MARGIN + 0.05, TALL, g => {
      g.strokeStyle = '#6b6f80'; g.lineWidth = 0.05;
      const line = x => { g.beginPath(); g.moveTo(x, y(4)); g.lineTo(x, y(0)); g.stroke(); };
      row.lines.forEach(line);
      if (page.row === this.rows.length - 1) { const x = row.lines.at(-1); line(x - 0.2); g.lineWidth = 0.13; line(x - 0.03); }
      for (const s of row.signs) timeSignature(g, s.x, middle, s.num, s.den);

      const faint = i => notes[i.index].state === 'hit';          // already played
      const lanes = i => lanesOf(notes[i.index]).map(l => l ?? 2), top = i => Math.max(...lanes(i)), low = i => Math.min(...lanes(i));
      const small = i => Math.min(1, Math.max(0.6, i.wide / 0.72));
      const beams = beamGroups(row.items), beamed = new Map(beams.flatMap(group => {
        const up = group.reduce((sum, i) => sum + top(i) + low(i), 0) / group.length / 2 <= 2;
        const end = up ? y(Math.max(...group.map(top))) - STEM * 0.85 : y(Math.min(...group.map(low))) + STEM * 0.85;
        return group.map(i => [i, { up, end }]);
      }));
      const stemOf = i => {
        const open = notes[i.index].mask === 0, up = beamed.get(i)?.up ?? (top(i) + low(i)) / 2 <= 2;
        const from = open ? (up ? y(4) : y(0)) : up ? y(low(i)) : y(top(i));
        const end = beamed.get(i)?.end ?? (open ? from + (up ? -0.7 : 0.7) : up ? y(top(i)) - STEM : y(low(i)) + STEM);
        return { up, from, end, x: i.x + (open ? 0 : (up ? 0.27 : -0.27) * small(i)) };
      };

      let before = null;
      for (const i of row.items) {
        g.globalAlpha = 1;
        if (i.type === 'rest') { rest(g, i, middle); continue; }
        const n = notes[i.index], tie = i.type === 'tie', size = small(i) * (tie ? 0.8 : 1), hollow = i.size >= 2;
        g.globalAlpha = faint(i) ? 0.28 : tie ? 0.5 : 1;
        if (i.size < 4) {
          const s = stemOf(i);
          g.strokeStyle = INK; g.lineWidth = 0.055;
          g.beginPath(); g.moveTo(s.x, s.from); g.lineTo(s.x, s.end); g.stroke();
          if (!beamed.has(i)) for (let f = 0; f < Math.log2(1 / i.size); f++) flag(g, s.x, s.end + (s.up ? 0.24 : -0.24) * f, s.up);
        }
        for (const lane of lanesOf(n)) {
          if (lane !== null) head(g, i.x, y(lane), css(COLORS[lane]), hollow, size);
          else {                           // an open note crosses the whole staff
            g.beginPath(); g.roundRect(i.x - 0.13, y(4) - 0.12, 0.26, ROW * 4 + 0.24, 0.13);
            g.fillStyle = hollow ? '#101116' : css(OPEN); g.fill();
            if (hollow) { g.strokeStyle = css(OPEN); g.lineWidth = 0.07; g.stroke(); }
          }
        }
        if (i.dot) for (const lane of lanes(i)) { g.fillStyle = INK; g.beginPath(); g.arc(i.x + 0.5 * size, y(lane) - 0.17, 0.075, 0, 7); g.fill(); }
        // A curve joins a held note to its continuation, or a note to a hammer-on, which needs no strum.
        if (before && (tie || (n.kind !== 'strum' && !n.plain))) {
          const under = stemOf(i).up, a = under ? y(low(before)) + 0.32 : y(top(before)) - 0.32, b = under ? y(low(i)) + 0.32 : y(top(i)) - 0.32;
          const x1 = before.x + 0.08, x2 = i.x - 0.08, bow = (under ? 1 : -1) * Math.min(0.5, 0.2 + (x2 - x1) * 0.12);
          g.strokeStyle = tie ? INK : '#ffffff'; g.lineWidth = 0.05;
          g.beginPath(); g.moveTo(x1, a); g.quadraticCurveTo((x1 + x2) / 2, (under ? Math.max(a, b) : Math.min(a, b)) + bow, x2, b); g.stroke();
        }
        before = i;
      }

      // Crosses show what was played instead of a note.
      for (const i of row.items) {
        const n = i.type === 'note' && notes[i.index];
        if (!n || n.played === undefined) continue;
        g.globalAlpha = 1; g.lineWidth = 0.085;
        for (const lane of n.played ? lanesOf({ mask: n.played }) : [0, 1, 2, 3, 4]) {
          const r = n.played ? 0.17 : 0.09;
          g.strokeStyle = css(n.played ? COLORS[lane] : OPEN);
          g.beginPath(); g.moveTo(i.x - r, y(lane) - r); g.lineTo(i.x + r, y(lane) + r); g.moveTo(i.x + r, y(lane) - r); g.lineTo(i.x - r, y(lane) + r); g.stroke();
        }
      }

      for (const group of beams) {
        const { up, end } = beamed.get(group[0]), x = i => stemOf(i).x;
        g.fillStyle = INK; g.globalAlpha = group.every(faint) ? 0.28 : 1;
        for (let level = 0, size = 0.5; size >= 0.125; size /= 2, level++) {
          const at = end + (up ? 0.24 : -0.24) * level - (up ? 0 : 0.15);
          group.forEach((i, k) => {
            if (i.size > size) return;
            const next = group[k + 1], joined = next && next.size <= size;
            if (joined) g.fillRect(x(i) - 0.027, at, x(next) - x(i) + 0.054, 0.15);
            else if (!(k && group[k - 1].size <= size)) g.fillRect(k ? x(i) - 0.3 : x(i), at, 0.3, 0.15); // a stub on its own
          });
        }
      }

      // A 3 over each group of triplets.
      const threes = new Map();
      for (const i of row.items) if (i.triplet) { const span = i.size >= 1 ? 96 : 48, key = span + ':' + Math.floor(i.pos / span); threes.set(key, [...threes.get(key) ?? [], i]); }
      g.fillStyle = INK; g.font = 'italic 600 0.46px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const group of threes.values()) {
        const written = group.filter(i => i.type === 'note'), s = written.length ? stemOf(written[0]) : null;
        g.globalAlpha = written.length && written.every(faint) ? 0.28 : 1;
        g.fillText('3', (group[0].x + group.at(-1).x) / 2, s ? s.end + (s.up ? -0.28 : 0.3) : y(4) - 0.4);
      }
    });
    page.mesh.visible = true;
  }
}

function head(g, x, y, color, hollow, size) {
  g.save(); g.translate(x, y); g.rotate(-0.35); g.scale(size, size);
  g.beginPath(); g.ellipse(0, 0, 0.32, 0.235, 0, 0, 2 * Math.PI);
  g.fillStyle = hollow ? '#101116' : color; g.fill();
  if (hollow) { g.beginPath(); g.ellipse(0, 0, 0.28, 0.195, 0, 0, 2 * Math.PI); g.lineWidth = 0.1; g.strokeStyle = color; g.stroke(); }
  g.restore();
}

function flag(g, x, y, up) {
  const d = up ? 1 : -1;
  g.strokeStyle = INK; g.lineWidth = 0.09;
  g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 0.05, y + 0.3 * d, x + 0.42, y + 0.35 * d, x + 0.26, y + 0.8 * d); g.stroke();
}

function timeSignature(g, x, middle, num, den) {
  g.fillStyle = '#eef0f6'; g.font = '700 100px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  // Old-style digits differ in height, so fit each by its real shape. Tiny fonts can't be measured well.
  for (const [text, y] of [[num, middle - ROW], [den, middle + ROW]]) {
    const m = g.measureText(text), tall = ROW * 1.75 / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    g.save(); g.translate(x, y); g.scale(Math.min(tall, 1.1 / m.width), tall);
    g.fillText(text, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    g.restore();
  }
}

function rest(g, item, middle) {
  const { x } = item;
  g.fillStyle = INK; g.strokeStyle = INK;
  if (item.bars) {
    const w = item.wide * 0.36;
    g.fillRect(x - w, middle - 0.16, 2 * w, 0.32); g.fillRect(x - w - 0.06, middle - 0.5, 0.07, 1); g.fillRect(x + w, middle - 0.5, 0.07, 1);
    g.font = '700 0.8px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(item.bars, x, middle - ROW * 2 - 0.55);
  } else if (item.size === 4) g.fillRect(x - 0.3, middle - ROW, 0.6, 0.27);       // hangs from a line
  else if (item.size === 2) g.fillRect(x - 0.3, middle - 0.27, 0.6, 0.27);        // sits on a line
  else if (item.size === 1) {
    g.beginPath(); g.moveTo(x - 0.14, middle - 0.75); g.lineTo(x + 0.2, middle - 0.25);
    g.quadraticCurveTo(x - 0.12, middle + 0.02, x + 0.22, middle + 0.4);
    g.quadraticCurveTo(x - 0.22, middle + 0.2, x + 0.04, middle + 0.75);
    g.quadraticCurveTo(x - 0.42, middle + 0.4, x - 0.06, middle + 0.2);
    g.lineTo(x - 0.22, middle - 0.1); g.quadraticCurveTo(x + 0.06, middle - 0.35, x - 0.14, middle - 0.75); g.fill();
  } else {
    const hooks = Math.round(Math.log2(1 / item.size)), first = middle - 0.35 * hooks / 2 - 0.1;
    g.lineWidth = 0.065; g.beginPath(); g.moveTo(x + 0.22, first - 0.04); g.lineTo(x - 0.06, first + 0.35 * hooks + 0.45); g.stroke();
    for (let k = 0; k < hooks; k++) {
      const y = first + 0.35 * k, end = x + 0.22 - 0.1 * k;
      g.beginPath(); g.arc(end - 0.36, y, 0.1, 0, 7); g.fill();
      g.beginPath(); g.moveTo(end - 0.36, y + 0.08); g.quadraticCurveTo(end - 0.12, y + 0.12, end, y - 0.04); g.stroke();
    }
  }
  if (item.dot) { g.beginPath(); g.arc(x + 0.42, middle - 0.17, 0.075, 0, 7); g.fill(); }
}
