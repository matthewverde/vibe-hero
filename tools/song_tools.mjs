// Work for mcp_server.py that needs the game's own code. Prints JSON.
//   node song_tools.mjs replay        recording and rules as JSON on stdin
//   node song_tools.mjs check <path>  a .sng file, or a folder holding a song
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { decodeText, parseChart, parseIni, parseMidi } from '../src/chart.js';
import { openSng } from '../src/sng.js';
import { perfectRun, replay } from './replay.js';

const percent = (a, b) => b ? Math.round(1000 * a / b) / 10 : null;
const result = e => ({ hits: e.hits, notesPassed: e.next, percent: percent(e.hits, e.next), bestStreak: e.best, overstrums: e.overstrums, score: Math.floor(e.score), whammyPoints: Math.floor(e.whammyPoints), breakdown: e.breakdown });

function replayBoth({ recording, rules, shift }) {
  return { sameRules: result(replay(recording)), changedRules: result(replay(recording, { rules, shift })) };
}

const KNOWN = /\.(chart|mid|ini|opus|ogg|mp3|wav|png|jpe?g|webm|mp4|avi)$/;
const starts = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));
function looksLike(b) {
  if (starts(b, 'MZ')) return 'Windows program';
  if (starts(b, '\x7fELF')) return 'Linux program';
  if (starts(b, 'PK\x03\x04') || starts(b, 'Rar!') || starts(b, '7z\xbc\xaf')) return 'archive';
  if (starts(b, '#!')) return 'script';
  if (starts(b, 'OggS')) return 'Ogg/Opus audio';
  if (starts(b, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'MP3 audio';
  if (starts(b, 'RIFF')) return 'RIFF media';
  if (starts(b, 'MThd')) return 'MIDI';
  if (starts(b, '\x89PNG')) return 'PNG image';
  if (starts(b, '\xff\xd8')) return 'JPEG image';
  return 'other';
}

async function check(path) {
  const problems = [], files = [];
  let ini, entries;
  if (statSync(path).isDirectory()) {
    entries = new Map(readdirSync(path, { withFileTypes: true }).filter(f => f.isFile()).map(f =>
      [f.name.toLowerCase(), { name: f.name, arrayBuffer: async () => new Uint8Array(readFileSync(join(path, f.name))).buffer }]));
    ini = entries.has('song.ini') ? parseIni(decodeText(await entries.get('song.ini').arrayBuffer())) : {};
  } else ({ ini, files: entries } = await openSng(new Blob([readFileSync(path)])));
  const isSng = !statSync(path).isDirectory();

  let audio = 0;
  for (const [name, f] of entries) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer()), type = looksLike(bytes);
      files.push({ name, bytes: bytes.length, type });
      if (/audio/.test(type)) audio++;
      if (/program|archive|script/.test(type)) problems.push(`${name} is a ${type}, which doesn't belong in a song`);
      else if (!KNOWN.test(name)) problems.push(`${name} isn't a kind of file songs normally contain`);
      if (/[\\/:]|\.\./.test(name)) problems.push(`${name} has a path in its name`);
    } catch (e) { problems.push(`${name}: ${e.message}`); }
  }
  if (!audio) problems.push('No audio found');
  const extra = isSng ? statSync(path).size - files.reduce((n, f) => n + f.bytes, 0) : 0; // normally a few KB of index
  if (extra > 65536) problems.push(`${extra} bytes don't belong to any file inside`);

  const out = { file: basename(path), name: ini.name, artist: ini.artist, charter: ini.charter, files, difficulties: {} };
  const midi = entries.get('notes.mid'), chart = entries.get('notes.chart');
  try {
    if (!midi && !chart) throw new Error('No notes.chart or notes.mid');
    const song = midi ? parseMidi(await midi.arrayBuffer(), ini) : parseChart(decodeText(await chart.arrayBuffer()), ini);
    out.name ??= song.meta.name;
    out.lastNoteSeconds = Math.round(song.end);
    out.sections = song.sections.map(s => s.name);
    for (const [difficulty, notes] of Object.entries(song.tracks)) {
      const e = perfectRun(notes), some = f => notes.filter(f).length;
      out.difficulties[difficulty] = { notes: notes.length, chords: some(n => n.mask & n.mask - 1), noStrumNeeded: some(n => n.kind !== 'strum'),
        held: some(n => n.len), perfectRunHits: e.hits };
      if (e.hits < notes.length) problems.push(`${difficulty}: a simulated perfect run hit only ${e.hits} of ${notes.length} notes`);
    }
  } catch (e) { problems.push('Chart: ' + e.message); }
  return { playable: Object.keys(out.difficulties).length > 0 && audio > 0, problems, ...out };
}

const [mode, path] = process.argv.slice(2);
try {
  console.log(JSON.stringify(mode === 'check' ? await check(path) : replayBoth(JSON.parse(readFileSync(0, 'utf8')))));
} catch (e) {
  console.log(JSON.stringify({ error: e.message }));
  process.exitCode = 1;
}
