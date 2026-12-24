// Finds Clone Hero songs in the files the player picks. Nothing is uploaded.
import { decodeText, parseIni, parseChart, parseMidi } from './chart.js';
import { openSng } from './sng.js';
import { ctx } from './audio.js';

const STEMS = /^(song|guitar|rhythm|bass|keys|drums(_[1-4])?|vocals(_[12])?|crowd)\.(ogg|opus|mp3|wav|flac|m4a)$/;

export async function findSongs(files) {
  const dirs = new Map(), songs = [];
  let unreadable = 0;
  for (const f of files) {
    const path = f.webkitRelativePath || f.name, cut = path.lastIndexOf('/');
    if (/\.sng$/i.test(path)) {
      try {
        const sng = await openSng(f);
        const song = makeSong(sng.files, sng.ini, f.name.replace(/\.sng$/i, ''));
        song ? songs.push(song) : unreadable++;
      } catch { unreadable++; }
      continue;
    }
    const dir = path.slice(0, Math.max(cut, 0));
    if (!dirs.has(dir)) dirs.set(dir, new Map());
    dirs.get(dir).set(f.name.toLowerCase(), f);
  }
  for (const [dir, f] of dirs) {
    const ini = f.has('song.ini') ? parseIni(decodeText(await f.get('song.ini').arrayBuffer())) : {};
    const song = makeSong(f, ini, dir.split('/').pop());
    if (song) songs.push(song);
  }
  return { songs, unreadable };
}

function makeSong(files, ini, fallbackName) {
  const chart = files.get('notes.mid') ?? files.get('notes.chart');
  if (!chart) return null;
  return {
    name: ini.name || fallbackName || 'Unknown song', artist: ini.artist || '',
    async loadChart() {
      const data = await chart.arrayBuffer();
      return chart.name.toLowerCase().endsWith('.mid') ? parseMidi(data, ini) : parseChart(decodeText(data), ini);
    },
    loadStems: song => loadStems(files, song.streams),
  };
}

async function loadStems(files, streams) {
  const picked = new Map();
  for (const [name, file] of files) {
    const m = name.match(STEMS);
    if (m && !picked.has(m[1])) picked.set(m[1], file);
  }
  if ([...picked.keys()].some(k => k.startsWith('drums_'))) picked.delete('drums');
  if ([...picked.keys()].some(k => k.startsWith('vocals_'))) picked.delete('vocals');
  if (!picked.size) // older charts name their audio inside the chart file
    for (const [stem, name] of Object.entries(streams)) {
      const file = name && files.get(name.toLowerCase());
      if (file) picked.set(stem, file);
    }
  if (!picked.size) throw new Error('No audio files found next to this chart');
  return Object.fromEntries(await Promise.all([...picked].map(async ([stem, file]) => {
    try { return [stem, await ctx.decodeAudioData(await file.arrayBuffer())]; }
    catch { throw new Error(`Your browser can't play ${file.name}`); }
  })));
}
