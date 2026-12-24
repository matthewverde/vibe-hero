// Turns a chart into written music: bars of notes and rests with their values, laid out in
// rows. No drawing, so it can be tested alone. Lengths are whole numbers, 48 to a quarter
// note, so that both sixteenths (12) and triplets (16) come out exact.
export const QUARTER = 48;
const BEAT = QUARTER;

// size: 4 whole, 2 half, 1 quarter, 0.5 eighth, 0.25 sixteenth, 0.125 thirty-second
const value = (length, size, extra = {}) => ({ length, size, dot: false, triplet: false, ...extra });
const STRAIGHT = [value(192, 4), value(144, 2, { dot: true }), value(96, 2), value(72, 1, { dot: true }), value(48, 1),
  value(36, 0.5, { dot: true }), value(24, 0.5), value(18, 0.25, { dot: true }), value(12, 0.25), value(6, 0.125)];
const TRIPLETS = [value(64, 2, { triplet: true }), value(32, 1, { triplet: true }), value(16, 0.5, { triplet: true }), value(8, 0.25, { triplet: true }), value(4, 0.125, { triplet: true })];
const largest = (list, length) => list.find(v => v.length <= length) ?? null;

// The first value to write for a note or rest of some length. Whatever is left needs another one.
export function firstValue(length, pos) {
  if (length % 6 === 0) return largest(STRAIGHT, length);
  const exact = TRIPLETS.find(v => v.length === length);
  if (exact) return exact;
  if (length > BEAT) {                     // reach the next beat first, then whole beats
    const rest = pos % BEAT;
    return rest ? firstValue(BEAT - rest, pos) : largest(STRAIGHT, length - length % BEAT);
  }
  return largest([...TRIPLETS, ...STRAIGHT].sort((a, b) => b.length - a.length), length);
}

// Bars: { pos, length, num, den, changed, items, empty }. Items, in order:
//   { type: 'note', index, pos, ...value }   to be played; index is its place in `notes`
//   { type: 'tie', index, pos, ...value }    the same note held on, not played again
//   { type: 'rest', pos, ...value }          or with `bars` when that many whole bars are silent
export function writeMusic({ notes, signatures }) {
  const units = x => Math.round(x * QUARTER);
  const starts = notes.map(n => units(n.pos)), pieces = [];
  let end = 0;
  notes.forEach((n, i) => {
    const pos = starts[i], gap = i + 1 < notes.length ? starts[i + 1] - pos : Infinity, held = units(n.hold);
    let sound;
    if (held) {                            // charts end held notes a little early, to leave time to let go
      const round = Math.ceil(held / 24) * 24;
      sound = gap < Infinity && gap - held <= Math.max(12, gap / 4) ? gap : Math.min(gap, round - held <= 12 ? round : Math.ceil(held / 12) * 12);
    } else sound = gap <= BEAT ? gap : BEAT - pos % BEAT; // a short note lasts until the next beat at most
    pieces.push({ pos, sound: Math.max(4, sound), held: !!held });
    end = Math.max(end, pos + Math.max(4, sound));
  });

  const signs = signatures.map(s => ({ ...s, pos: units(s.pos) })), bars = [];
  for (let s = 0, pos = signs[0].pos; pos < end;) {
    const sign = signs[s], next = signs[s + 1]?.pos ?? Infinity, full = Math.max(12, Math.round(4 * QUARTER * sign.num / sign.den));
    const length = Math.min(full, Math.max(1, next - pos));
    bars.push({ pos, length, num: sign.num, den: sign.den, changed: pos === sign.pos && s > 0, items: [], empty: true });
    pos += length;
    while (signs[s + 1] && signs[s + 1].pos <= pos) s++;
  }

  let b = 0;
  let filled = bars[0]?.pos ?? 0;          // everything before this is written
  const rests = until => {
    while (b < bars.length && filled < until) {
      const bar = bars[b], stop = Math.min(until, bar.pos + bar.length), at = filled - bar.pos;
      if (filled >= bar.pos + bar.length) { b++; continue; }
      if (!at && stop === bar.pos + bar.length) { bar.items.push({ type: 'rest', pos: filled, ...value(bar.length, 4), whole: true }); filled = stop; continue; }
      const toBeat = at % BEAT ? Math.min(stop - filled, BEAT - at % BEAT) : stop - filled;
      const v = toBeat % 6 ? firstValue(toBeat, at) : STRAIGHT.find(x => !x.dot && x.size < 4 && x.length <= toBeat && at % x.length === 0);
      if (!v) { filled += toBeat; continue; }              // too short to write
      bar.items.push({ type: 'rest', pos: filled, ...v });
      filled += v.length;
    }
  };
  pieces.forEach(({ pos, sound, held }, index) => {
    if (pos - filled >= 6) rests(pos);
    filled = pos;
    while (b < bars.length - 1 && pos >= bars[b].pos + bars[b].length) b++;
    let left = sound, type = 'note';
    do {
      const bar = bars[b], room = bar.pos + bar.length - filled;
      if (room <= 0) { if (++b >= bars.length) { b--; break; } continue; }
      const v = firstValue(Math.min(left, room), filled - bar.pos) ?? TRIPLETS.at(-1);
      bar.items.push({ type, index, pos: filled, ...v }); bar.empty = false;
      filled += v.length; left -= v.length; type = 'tie';
    } while (held && left >= 4);
  });
  const last = bars.at(-1);
  if (last) rests(last.pos + last.length);

  // Several silent bars become one long rest with a number.
  const out = [];
  for (const bar of bars) {
    const before = out.at(-1);
    if (bar.empty && before?.empty && !bar.changed) { before.items[0].bars = (before.items[0].bars ?? 1) + 1; before.length += bar.length; }
    else out.push(bar);
  }
  return out;
}

const space = item => item.bars ? 3.2 : item.whole ? 2.4 : 0.92 * (Math.max(6, item.length) / 12) ** 0.45;
const PAD = 0.35, SIGN = 1;                // room after a bar line, and for a new time signature

// Splits bars into rows of a certain width. Longer notes get more room, though not in
// proportion, as in printed music. Rows: { items: [{ ...item, x }], lines: [x], signs: [{ x, num, den }] }
export function layRows(bars, width, most = 4) {
  const parts = bars.flatMap(bar => {
    const total = bar.items.reduce((sum, i) => sum + space(i), PAD), count = Math.ceil(total / (width * 1.35));
    const base = { num: bar.num, den: bar.den, pos: bar.pos };
    if (count < 2) return [{ ...base, items: bar.items, changed: bar.changed, ends: true }];
    const out = [{ ...base, items: [], changed: bar.changed, ends: false }];   // a bar too crowded for one row
    let used = 0;
    for (const item of bar.items) {
      if (used >= total / count && (item.pos - bar.pos) % BEAT === 0) { out.push({ ...base, items: [], changed: false, ends: false }); used = 0; }
      out.at(-1).items.push(item); used += space(item);
    }
    out.at(-1).ends = true;
    return out;
  });
  const size = part => part.items.reduce((sum, i) => sum + space(i), PAD + (part.changed ? SIGN : 0));
  const groups = [];
  let used = Infinity;
  for (const part of parts) {
    if (used + size(part) > width || groups.at(-1).length >= most) { groups.push([]); used = 0; }
    groups.at(-1).push(part); used += size(part);
  }
  return groups.map((group, g) => {
    const natural = group.reduce((sum, p) => sum + size(p), 0), scale = Math.min(width / natural, g === groups.length - 1 ? 1.3 : Infinity);
    const row = { items: [], lines: [], signs: [], scale };
    let x = 0;
    for (const part of group) {
      if (part.changed) { row.signs.push({ x: x + SIGN * scale / 2, num: part.num, den: part.den }); x += SIGN * scale; }
      x += PAD * scale;
      for (const item of part.items) {
        const wide = space(item) * scale;
        row.items.push({ ...item, x: item.whole ? x + wide / 2 : x + Math.min(0.4, wide / 2), wide, beat: beatOf(item, part) });
        x += wide;
      }
      if (part.ends) row.lines.push(x);
    }
    return row;
  });
}

// Notes in the same beat are joined by beams. In 6/8 and the like, a beat is three eighths.
function beatOf(item, { pos, num, den }) {
  const beat = den >= 8 && num > 3 && num % 3 === 0 ? 12 * QUARTER / den : Math.max(BEAT, 4 * QUARTER / den);
  return pos + Math.floor((item.pos - pos) / beat) * beat;
}

// Runs of two or more short notes to join, without rests between them.
export function beamGroups(items) {
  const out = [];
  let run = [];
  const close = () => { if (run.length > 1) out.push(run); run = []; };
  for (const item of items) {
    const joins = item.type === 'note' && item.size <= 0.5;
    if (!joins || (run.length && run[0].beat !== item.beat)) close();
    if (joins) run.push(item);
  }
  close();
  return out;
}
