// Reads Clone Hero charts (.chart and .mid) into one common song format:
//   { meta, audioShift, end, beats: [{time, measure}], sections: [{time, name}], tracks: { Expert: [note] },
//     signatures: [{pos, num, den}], tempos: [{pos, bpm}] }
//   note = { time, len, mask, kind, pos, hold }   times in seconds; pos and hold (its length) in quarter notes; mask bits 0-4 = green..orange,
//   mask 0 = open note; kind = 'strum' | 'hopo' | 'tap'
// Audio position for chart time t is t + audioShift.
export const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Expert'];

// An even simpler version of a song's Easy notes: only single green and red ones, all strummed.
// Green and red stay as they are. Anything else (yellow, mostly) becomes whichever of the two
// keeps the tune's movement: the same fret when a note repeats, the other one when it changes.
export const SUPER_EASY = 'Super Easy';
export function superEasy(notes) {
  const GREEN = 1, RED = 2, simple = m => m === GREEN || m === RED;
  let was = null, now = null;
  return notes.map((n, i) => {
    if (simple(n.mask)) now = n.mask;
    else if (n.mask !== was) now = (now ?? (simple(notes[i + 1]?.mask) ? notes[i + 1].mask : GREEN)) === GREEN ? RED : GREEN;
    was = n.mask;
    return { ...n, mask: now, kind: 'strum' };
  });
}

export function decodeText(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch { return new TextDecoder('windows-1252').decode(b); }
}

export function parseIni(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([^=;[\]]+?)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1].toLowerCase()] = m[2].replace(/<[^>]*>/g, ''); // drop colour tags
  }
  return out;
}

export function parseChart(text, ini = {}) {
  const sections = {};
  let name = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(/^\[(.+)\]$/);
    if (head) sections[name = head[1]] = [];
    else if (name && line.includes('=')) {
      const i = line.indexOf('=');
      sections[name].push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  const info = {};
  for (const [k, v] of sections.Song ?? []) info[k.toLowerCase()] = v.replace(/^"|"$/g, '');
  const resolution = Number(info.resolution) || 192;

  const tempos = [], sigs = [];
  for (const [k, v] of sections.SyncTrack ?? []) {
    const p = v.split(/\s+/);
    if (p[0] === 'B') tempos.push({ tick: +k, bpm: p[1] / 1000 });
    if (p[0] === 'TS') sigs.push({ tick: +k, num: +p[1], den: 2 ** (p[2] ?? 2) });
  }

  const tracks = {};
  for (const diff of DIFFICULTIES) {
    const chords = new Map();
    for (const [k, v] of sections[diff + 'Single'] ?? []) {
      const m = v.match(/^N\s+(\d+)\s+(\d+)/);
      if (!m) continue;
      const tick = +k, type = +m[1];
      const c = chords.get(tick) ?? { tick, len: 0, mask: 0, any: false };
      chords.set(tick, c);
      if (type <= 4) c.mask |= 1 << type;
      else if (type === 5) c.flip = true;
      else if (type === 6) c.tap = true;
      if (type <= 4 || type === 7) { c.any = true; c.len = Math.max(c.len, +m[2]); }
    }
    tracks[diff] = [...chords.values()].filter(c => c.any);
  }
  const marks = (sections.Events ?? []).map(([k, v]) => ({ tick: +k, text: v.replace(/^E\s+/, '').replace(/^"|"$/g, '') }));
  return build({
    resolution, tempos, sigs, tracks, ini, info, marks,
    hopoTicks: Math.floor(resolution * 65 / 192),
    offset: Number(info.offset) || 0,
  });
}

export function parseMidi(buffer, ini = {}) {
  const d = new DataView(buffer), u8 = new Uint8Array(buffer);
  const tag = p => String.fromCharCode(...u8.subarray(p, p + 4));
  if (tag(0) !== 'MThd') throw new Error('Not a MIDI file');
  const resolution = d.getUint16(12);
  const tempos = [], sigs = [], midiTracks = [];
  let p = 8 + d.getUint32(4);
  while (p + 8 <= u8.length) {
    const end = Math.min(p + 8 + d.getUint32(p + 4), u8.length);
    if (tag(p) === 'MTrk') midiTracks.push(readTrack(p + 8, end));
    p = end;
  }

  function readTrack(q, end) {
    const varint = () => { let v = 0, b; do { b = u8[q++]; v = v << 7 | b & 127; } while (b & 128 && q < end); return v; };
    const t = { name: '', notes: [], sysex: [], texts: [], marks: [] }, on = new Map();
    let tick = 0, status = 0;
    while (q < end) {
      tick += varint();
      if (u8[q] & 128) status = u8[q++];
      if (status === 0xff) {
        const type = u8[q++], n = varint(), s = q;
        q += n;
        if (type === 0x51) tempos.push({ tick, bpm: 6e7 / (u8[s] << 16 | u8[s + 1] << 8 | u8[s + 2]) });
        else if (type === 0x58) sigs.push({ tick, num: u8[s], den: 2 ** u8[s + 1] });
        else if (type >= 1 && type <= 7) {
          const text = decodeText(buffer.slice(s, q));
          if (type === 3 && !t.name) t.name = text.trim();
          else { t.texts.push(text); t.marks.push({ tick, text }); }
        }
      } else if (status === 0xf0 || status === 0xf7) {
        const n = varint();
        t.sysex.push({ tick, data: u8.subarray(q, q + n) });
        q += n;
      } else {
        const a = u8[q++], op = status >> 4;
        const b = op === 12 || op === 13 ? 0 : u8[q++];
        if (op === 9 && b) on.set(a, tick);
        else if ((op === 8 || op === 9) && on.has(a)) {
          t.notes.push({ pitch: a, start: on.get(a), end: tick });
          on.delete(a);
        }
      }
    }
    return t;
  }

  const guitar = midiTracks.find(t => t.name === 'PART GUITAR') ?? midiTracks.find(t => t.name === 'T1 GEMS');
  if (!guitar) throw new Error('This MIDI chart has no guitar part');
  const enhancedOpens = guitar.texts.some(t => /^\[?ENHANCED_OPENS\]?$/.test(t.trim()));
  const cutoff = Number(ini.sustain_cutoff_threshold) || Math.floor(resolution / 3) + 1;
  const tracks = {};
  DIFFICULTIES.forEach((diff, di) => {
    const base = 60 + di * 12;
    const ranges = pitch => guitar.notes.filter(n => n.pitch === pitch).map(n => [n.start, n.end]);
    // Phase Shift SysEx: "PS\0" 00 <difficulty|FF> <1=open 4=tap> <1=on 0=off>
    const sysexRanges = type => {
      const out = []; let start = null;
      for (const { tick, data: x } of guitar.sysex) {
        if (x[0] !== 0x50 || x[1] !== 0x53 || (x[4] !== di && x[4] !== 0xff) || x[5] !== type) continue;
        if (x[6]) start = tick;
        else if (start !== null) { out.push([start, tick]); start = null; }
      }
      return out;
    };
    const within = (list, t) => list.some(([a, b]) => t >= a && (t < b || t === a));
    const opens = sysexRanges(1), taps = [...ranges(104), ...sysexRanges(4)];
    const forceHopo = ranges(base + 5), forceStrum = ranges(base + 6);
    const chords = new Map();
    for (const n of guitar.notes) {
      const f = n.pitch - base;
      if (f > 4 || f < (enhancedOpens ? -1 : 0)) continue;
      const c = chords.get(n.start) ?? { tick: n.start, len: 0, mask: 0 };
      chords.set(n.start, c);
      if (f >= 0) c.mask |= 1 << f;
      const len = n.end - n.start;
      if (len >= cutoff) c.len = Math.max(c.len, len);
    }
    for (const c of chords.values()) {
      if (within(opens, c.tick)) c.mask = 0;
      c.tap = within(taps, c.tick);
      c.forceHopo = within(forceHopo, c.tick);
      c.forceStrum = within(forceStrum, c.tick);
    }
    tracks[diff] = [...chords.values()];
  });
  let hopoTicks = Math.floor(resolution / 3) + 1;
  if (/^(1|true)$/i.test(ini.eighthnote_hopo ?? '')) hopoTicks = Math.floor(resolution / 2) + 1;
  hopoTicks = Number(ini.hopo_frequency) || hopoTicks;
  const marks = midiTracks.find(t => t.name === 'EVENTS')?.marks ?? [];
  return build({ resolution, tempos, sigs, tracks, ini, info: {}, marks, hopoTicks, offset: 0, midi: true });
}

const count = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };

// Named parts of the song, such as "Verse 1": "section Verse 1", "[section Verse 1]" or "[prc_verse_1]".
const sectionName = text => text.match(/^\[?(?:section[ _]|prc_)(.+?)\]?$/i)?.[1].replace(/_/g, ' ').trim();

function build({ resolution, tempos, sigs, tracks, ini, info, marks, hopoTicks, offset, midi }) {
  tempos = tempos.filter(t => t.bpm > 0).sort((a, b) => a.tick - b.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, bpm: 120 });
  let time = 0;
  tempos.forEach((t, i) => {
    if (i) time += (t.tick - tempos[i - 1].tick) * 60 / (resolution * tempos[i - 1].bpm);
    t.time = time;
  });
  const seconds = tick => {
    let lo = 0, hi = tempos.length - 1;
    while (lo < hi) { const mid = lo + hi + 1 >> 1; if (tempos[mid].tick <= tick) lo = mid; else hi = mid - 1; }
    return tempos[lo].time + (tick - tempos[lo].tick) * 60 / (resolution * tempos[lo].bpm);
  };

  const out = {};
  let endTick = 0;
  for (const diff of DIFFICULTIES) {
    const chords = (tracks[diff] ?? []).sort((a, b) => a.tick - b.tick);
    if (!chords.length) continue;
    out[diff] = chords.map((c, i) => {
      const prev = chords[i - 1];
      let hopo = !!prev && count(c.mask) <= 1 && c.mask !== prev.mask && c.tick - prev.tick <= hopoTicks;
      if (midi && hopo && count(prev.mask) > 1 && c.mask & prev.mask) hopo = false;
      if (c.flip) hopo = !hopo;
      // This game's own rule: chords can be hammered on and pulled off too, in and out,
      // when the frets change quickly enough, unless the chart asks for a strum.
      else if (prev && c.mask !== prev.mask && c.tick - prev.tick <= hopoTicks) hopo = true;
      if (c.forceHopo) hopo = true;
      if (c.forceStrum) hopo = false;
      endTick = Math.max(endTick, c.tick + c.len);
      const start = seconds(c.tick);
      return { time: start, len: c.len ? seconds(c.tick + c.len) - start : 0, mask: c.mask,
               kind: c.tap ? 'tap' : hopo ? 'hopo' : 'strum', pos: c.tick / resolution, hold: c.len / resolution };
    });
  }
  if (!Object.keys(out).length) throw new Error('No five-fret guitar notes in this chart');

  sigs.sort((a, b) => a.tick - b.tick);
  if (!sigs.length || sigs[0].tick > 0) sigs.unshift({ tick: 0, num: 4, den: 4 });
  const beats = [];
  sigs.forEach((s, i) => {
    const stop = sigs[i + 1]?.tick ?? endTick + resolution * 8;
    const step = Math.max(1, resolution * 4 / s.den);
    for (let t = s.tick, n = 0; t < stop; t += step, n++) beats.push({ time: seconds(t), measure: n % s.num === 0 });
  });

  // .chart Offset: higher = audio sooner. song.ini delay: higher = notes later.
  const delay = Number(ini.delay) || 0;
  return {
    meta: { name: ini.name || info.name || 'Unknown song', artist: ini.artist || info.artist || '' },
    audioShift: delay ? -delay / 1000 : offset,
    end: seconds(endTick), beats, tracks: out,
    signatures: sigs.map(s => ({ pos: s.tick / resolution, num: s.num, den: s.den })), tempos: tempos.map(t => ({ pos: t.tick / resolution, bpm: t.bpm })),
    sections: marks.map(m => ({ time: seconds(m.tick), name: sectionName(m.text) })).filter(s => s.name).sort((a, b) => a.time - b.time),
    streams: { song: info.musicstream, guitar: info.guitarstream, rhythm: info.rhythmstream, bass: info.bassstream },
  };
}
