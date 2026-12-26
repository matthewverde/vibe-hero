// Draws the menu's buttons as stone tablets: chipped edges, cracks and a little moss.
// The picked one is sandstone, with lava glowing in its cracks. Each tablet keeps its own shape.
const LIGHT = [-0.45, -0.89];                         // where the light comes from
const STONES = [[92, 84, 76], [84, 82, 80], [98, 84, 70], [80, 78, 72]], SANDSTONE = [226, 170, 92];
const rgb = (c, k = 1, a = 1) => `rgba(${c.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join()},${a})`;

// The same numbers every time for the same tablet
export function dice(text) {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (a = 0, b = 1) => {
    n = n + 0x6d2b79f5 | 0;
    let t = Math.imul(n ^ n >>> 15, 1 | n);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return a + ((t ^ t >>> 14) >>> 0) / 4294967296 * (b - a);
  };
}

// The edge, clockwise from the top left. Always inside 0..w and 0..h.
export function outline(w, h, roll, round = false) {
  if (round) return Array.from({ length: 13 }, (_, i) => {
    const a = (i + roll(-0.25, 0.25)) / 13 * 2 * Math.PI, r = roll(0.88, 1);
    return [w / 2 * (1 + Math.cos(a) * r), h / 2 * (1 + Math.sin(a) * r)];
  });
  const cut = [0, 1, 2, 3].map(() => roll() < 0.3 ? roll(8, 13) : roll(3, 6)), points = [];
  // along: how far along this side, deep: how far in from it
  const side = (length, from, to, place) => {
    points.push(place(from, 0.5));
    for (let at = from + roll(10, 34); at < length - to - 12; at += roll(14, 48)) {
      if (roll() < 0.24) { const wide = roll(5, 10); points.push(place(at, 0.6), place(at + wide * 0.4, roll(3, 6.5)), place(at + wide, 1)); at += wide; }
      else points.push(place(at, roll(0, 2)));
    }
    points.push(place(length - to, 0.5));
  };
  side(w, cut[0], cut[1], (a, d) => [a, d]); side(h, cut[1], cut[2], (a, d) => [w - d, a]);
  side(w, cut[2], cut[3], (a, d) => [w - a, h - d]); side(h, cut[3], cut[0], (a, d) => [d, h - a]);
  return points;
}

function trace(g, points) { g.beginPath(); points.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); }

// words: where the text is, as [left, top, right, bottom]. Cracks stop before it.
export function crackLines(w, h, inner, roll, words = []) {
  const clear = (x, y) => !words.some(([a, b, c, d]) => x > a - 5 && x < c + 5 && y > b - 2 && y < d + 2);
  const cracks = [], grow = (x, y, angle, left, wide) => {
    const line = [[x, y]];
    while (left > 0) {
      const step = roll(4, 10); angle += roll(-0.75, 0.75); x += Math.cos(angle) * step; y += Math.sin(angle) * step; left -= step; if (!clear(x, y)) break; line.push([x, y]);
      if (left > 10 && roll() < 0.28) grow(x, y, angle + (roll() < 0.5 ? 1 : -1) * roll(0.6, 1.1), left * 0.5, wide * 0.7);
    }
    if (line.length > 1) cracks.push([line, wide]);
  };
  for (let i = 0, n = w < 90 ? 2 : 2 + Math.floor(w / 190); i < n; i++) {
    const [x, y] = inner[Math.floor(roll(0, inner.length))];
    grow(x, y, Math.atan2(h / 2 - y, (w / 2 - x) * 0.25) + roll(-0.5, 0.5), roll(0.45, 1.1) * Math.min(h, 60), roll(1.1, 1.8));
  }
  return cracks;
}

function drawCracks(g, cracks, lit) {
  g.lineJoin = g.lineCap = 'round';
  const stroke = (color, extra, move = 0) => { g.strokeStyle = color; for (const [line, wide] of cracks) { trace(g, line.map(([a, b]) => [a + move, b + move])); g.lineWidth = wide + extra; g.stroke(); } };
  if (lit) { stroke('#ff6a1a40', 5); stroke('#b8400c', 1.6); stroke('#ff8a1f', 0.2); stroke('#ffe08a', -0.7); }
  else { stroke('#ffffff26', 0, 1); stroke('#1c1714c0', 0); }
}

export function drawTablet(g, w, h, name, { lit = false, round = false, words = [] } = {}) {
  const roll = dice(name), points = outline(w, h, roll, round), base = lit ? SANDSTONE : STONES[Math.floor(roll(0, STONES.length))], n = points.length;
  const inner = points.map(([x, y], i) => {
    const [ax, ay] = points[(i + n - 1) % n], [bx, by] = points[(i + 1) % n], long = Math.hypot(bx - ax, by - ay) || 1, deep = roll(2.4, 4.4);
    return [x - (by - ay) / long * deep, y + (bx - ax) / long * deep];
  });
  // the sloping edge: one flat piece per stretch, lighter or darker by the way it faces
  trace(g, points); g.fillStyle = rgb(base, 0.6); g.fill();
  points.forEach((p, i) => {
    const j = (i + 1) % n, q = points[j], long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, facing = ((q[1] - p[1]) * LIGHT[0] - (q[0] - p[0]) * LIGHT[1]) / long;
    trace(g, [p, q, inner[j], inner[i]]); g.fillStyle = g.strokeStyle = rgb(base, 0.86 + facing * 0.44 + roll(-0.05, 0.05)); g.lineWidth = 0.5; g.fill(); g.stroke();
  });
  g.save(); trace(g, inner); g.closePath(); g.clip();
  const shade = g.createLinearGradient(0, 0, 0, h); shade.addColorStop(0, rgb(base, 1.06)); shade.addColorStop(1, rgb(base, 0.88)); g.fillStyle = shade; g.fillRect(0, 0, w, h);
  // broad flat faces, like the rest of the game's world
  const across = Math.max(2, Math.round(w / 46)), grid = [0, 1, 2].map(r => Array.from({ length: across + 1 }, (_, c) => [(c + (c % across ? roll(-0.35, 0.35) : 0)) * w / across, r === 1 ? h * roll(0.3, 0.7) : r * h / 2]));
  for (let r = 0; r < 2; r++) for (let c = 0; c < across; c++) for (const t of [[grid[r][c], grid[r][c + 1], grid[r + 1][c]], [grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]]]) {
    const k = roll(-1, 1); trace(g, t); g.fillStyle = k > 0 ? `rgba(255,240,215,${k * 0.07})` : `rgba(0,0,0,${-k * 0.1})`; g.fill();
  }
  for (let i = 0; i < w * h / 260; i++) { const x = roll(0, w), y = roll(0, h), s = roll(0.6, 1.9); g.fillStyle = roll() < 0.6 ? '#0000002e' : '#fff5e02b'; g.fillRect(x, y, s, s); }
  drawCracks(g, crackLines(w, h, inner, dice(name + ' cracks'), words), lit);
  g.restore();
  if (!lit && !round && roll() < 0.45) {              // moss along the bottom edge
    const at = roll() < 0.5 ? roll(4, w * 0.2) : roll(w * 0.7, w - 30);
    for (let i = 0; i < 9; i++) {
      const x = Math.min(w - 5, at + roll(0, 30)), y = h - roll(1.5, 5), s = roll(2, 4.5);
      trace(g, [[x - s, y + s * 0.4], [x - s * 0.4, y - s * 0.7], [x + s * 0.6, y - s * 0.5], [x + s, y + s * 0.4]]); g.fillStyle = ['#6f8f3f', '#587a31', '#87a64e'][Math.floor(roll(0, 3))]; g.fill();
    }
  }
}

// --- On the page ---
// Only tablets in sight are drawn, since a song list can be very long.
const known = new WeakMap();
function paint(el) {
  const it = known.get(el); if (!it?.seen) return;
  const w = el.offsetWidth, h = el.offsetHeight, k = Math.min(3, Math.max(1, devicePixelRatio || 1)), key = [w, h, k, it.lit].join();
  if (!w || !h || it.key === key) return;
  it.key = key;
  it.canvas ??= Object.assign(document.createElement('canvas'), { className: 'stone', ariaHidden: 'true' });
  it.canvas.width = Math.round(w * k); it.canvas.height = Math.round(h * k);
  const g = it.canvas.getContext('2d'); g.scale(it.canvas.width / w, it.canvas.height / h);
  drawTablet(g, w, h, it.name, { ...it, words: it.round ? [] : wordsIn(el) });
  if (it.canvas.parentNode !== el) el.prepend(it.canvas);
  el.classList.add('carved');
}
function wordsIn(el) {
  const box = el.getBoundingClientRect(), all = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange(), found = [];
  while (all.nextNode()) { range.selectNodeContents(all.currentNode); for (const r of range.getClientRects()) found.push([r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top]); }
  return found;
}
let sizes, sight;
function watch() {
  sizes = new ResizeObserver(list => { for (const { target } of list) paint(target); });
  sight = new IntersectionObserver(list => {
    for (const { target, isIntersecting } of list) {
      const it = known.get(target); it.seen = isIntersecting;
      if (isIntersecting) paint(target);
      else if (it.canvas) { it.canvas.remove(); it.canvas = it.key = null; target.classList.remove('carved'); }
    }
  }, { rootMargin: '150px' });
}

// Turns an element into a tablet, or changes one that already is.
export function carve(el, name, { lit = false, round = false } = {}) {
  const it = known.get(el);
  if (it) { if (it.lit !== lit) { it.lit = lit; paint(el); } return; }
  if (!sizes) watch();
  known.set(el, { name, lit, round, seen: false });
  sizes.observe(el); sight.observe(el);
}
