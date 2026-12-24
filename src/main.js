import { Engine } from './engine.js';
import { Input } from './input.js';
import { Player, ctx } from './audio.js';
import { Renderer } from './render.js';
import { findSongs } from './library.js';
import { loadSaved, saveSong, clearSaved } from './saved.js';
import { DIFFICULTIES } from './chart.js';
import { demoSong } from './demo.js';
import { Telemetry } from './telemetry.js';

const $ = id => document.getElementById(id);
// Smoothing edges takes almost half the drawing time on integrated graphics, so it's optional.
const smooth = localStorage.getItem('smooth') === '1';
const view = new Renderer($('stage'), smooth);
const telemetry = new Telemetry();
let songs = [demoSong];
let game = null;      // { engine, player, song, pick, diff }
let screen = 'songs'; // songs | difficulty | loading | playing | paused | results
let rows = [], cursor = 0;

// Milliseconds added to compensate for delay in the player's setup.
let offset = Number(localStorage.getItem('offset')) || 0;
const now = () => game.player.now() - offset / 1000;

function show(name, title, items, note = '') {
  screen = name; rows = items; cursor = 0;
  $('menu').hidden = name === 'playing';
  $('hud').hidden = name !== 'playing' && name !== 'paused';
  $('title').textContent = title;
  $('note').textContent = note;
  $('list').replaceChildren(...items.map((item, i) => {
    const b = document.createElement('button');
    b.append(item.label);
    if (item.detail) { const s = document.createElement('small'); s.textContent = item.detail; b.append(s); }
    b.onclick = () => { cursor = i; item.go(); };
    b.onfocus = () => { cursor = i; mark(); };
    return b;
  }));
  $('tools').hidden = name !== 'songs';
  mark();
}

function mark() {
  [...$('list').children].forEach((b, i) => {
    b.classList.toggle('on', i === cursor);
    if (i === cursor) b.scrollIntoView({ block: 'nearest' });
  });
}

function songMenu(note = '') {
  show('songs', 'Pick a song', songs.map(s => ({ label: s.name, detail: s.artist, go: () => choose(s) })), note);
}

async function choose(pick) {
  show('loading', 'Loading…', []);
  try {
    const song = await pick.loadChart();
    const diffs = DIFFICULTIES.filter(d => song.tracks[d]);
    show('difficulty', pick.name, [
      ...diffs.map(d => ({ label: d, detail: `${song.tracks[d].length} notes`, go: () => play(pick, song, d) })),
      { label: 'Back', go: () => songMenu() },
    ]);
  } catch (e) { songMenu(`Couldn't open "${pick.name}": ${e.message}`); }
}

async function play(pick, song, diff, stems) {
  show('loading', 'Loading…', []);
  try {
    stems ??= await pick.loadStems(song);
    await soundOn();
  } catch (e) { return songMenu(`Couldn't play "${pick.name}": ${e.message}`); }
  if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));
  const player = new Player(stems, song.audioShift);
  const engine = new Engine(song.tracks[diff], {
    hit: (n, t, how) => { player.guitar(true); view.flash(n.mask); telemetry.add('hit', null, { note: n.index, noteTime: t, how }); },
    miss: (n, t) => { player.guitar(false); telemetry.add('miss', null, { note: n.index, noteTime: t }); },
    overstrum: t => { player.guitar(false); telemetry.add('overstrum', null, { noteTime: t }); },
  });
  engine.setFrets(input.buttons & 31, -10);
  game = { pick, song, diff, stems, player, engine, end: Math.max(song.end + 1.5, player.duration) };
  show('playing', '', []);
  telemetry.start({ song: pick.name, difficulty: diff, offsetMs: offset, display: view.info,
    notes: engine.notes.map(n => [n.time, n.mask, n.kind, n.len]) });
}

const state = () => {
  const e = game.engine;
  return { screen, score: Math.floor(e.score), streak: e.streak, hits: e.hits, notesPassed: e.next, guitarConnected: input.connected };
};

// Browsers block sound until a click or key press; guitar buttons don't count.
async function soundOn() {
  ctx.resume();
  await new Promise(r => setTimeout(r, 150));
  if (ctx.state === 'running') return;
  show('loading', 'Click or press any key', [], 'Your browser needs this once before it can play sound.');
  await new Promise(done => {
    const wake = () => ctx.resume();
    const check = () => {
      if (ctx.state !== 'running') return;
      removeEventListener('pointerdown', wake); removeEventListener('keydown', wake);
      ctx.removeEventListener('statechange', check);
      done();
    };
    addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    ctx.addEventListener('statechange', check);
    check();
  });
}

async function pause() {
  if (screen !== 'playing') return;
  telemetry.flush(now(), state()); telemetry.pause();
  show('paused', 'Paused', [
    { label: 'Resume', go: resume }, { label: 'Restart', go: restart }, { label: 'Quit song', go: quit }]);
  await ctx.suspend();
}
async function resume() {
  await ctx.resume();
  show('playing', '', []);
  game.engine.setFrets(input.buttons & 31, now()); // frets may have changed while paused
}
function restart() { const g = game; g.player.stop(); play(g.pick, g.song, g.diff, g.stems); }
function quit() { game.player.stop(); game = null; ctx.resume(); songMenu(); }

function results() {
  const e = game.engine;
  telemetry.flush(now(), state()); telemetry.on = false;
  game.player.stop();
  const pct = Math.floor(e.hits / e.notes.length * 100);
  show('results', `${Math.floor(e.score).toLocaleString()} points`, [
    { label: 'Play again', go: restart }, { label: 'Pick another song', go: quit }],
    `${pct}% of notes hit (${e.hits} of ${e.notes.length}). Longest streak: ${e.best}.`);
}

const input = new Input(button => {
  if (screen === 'playing') {
    if (button === 5 || button === 6) game.engine.strum(now());
    if (button === 8) pause();
    return;
  }
  if (!rows.length) return;
  if (button === 5) { cursor = (cursor + rows.length - 1) % rows.length; mark(); }
  if (button === 6) { cursor = (cursor + 1) % rows.length; mark(); }
  if (button === 0) rows[cursor].go();
  if (button === 1 && screen === 'difficulty') songMenu();
  if (button === 8 && screen === 'paused') resume();
}, frets => { if (screen === 'playing') game.engine.setFrets(frets, now()); },
(source, was, held) => { if (screen === 'playing') telemetry.add('input', now(), { source, was, now: held }); });

let fromFolder = [], saved = [];
function refresh(note, select) {
  songs = [...saved, ...fromFolder].sort((a, b) => a.name.localeCompare(b.name));
  songs.push(demoSong);
  $('forget').hidden = !saved.length;
  if (screen !== 'songs') return;
  songMenu(note);
  const i = songs.findIndex(s => select && s.name === select.name && s.artist === select.artist);
  if (i >= 0) { cursor = i; mark(); }
}
const added = ({ songs: found, unreadable }) =>
  (found.length ? (found.length === 1 ? `Added "${found[0].name}". Select it below to play.` : `Added ${found.length} songs.`) : 'No Clone Hero songs found there.')
  + (unreadable ? ` Couldn't read ${unreadable} .sng file${unreadable === 1 ? '' : 's'}.` : '');

$('folder').onchange = async e => {
  $('note').textContent = 'Looking for songs…';
  const result = await findSongs(e.target.files);
  e.target.value = '';
  fromFolder = result.songs;
  refresh(added(result), result.songs[0]);
};
$('sng').onchange = async e => {
  const files = [...e.target.files];
  $('note').textContent = 'Adding…';
  e.target.value = '';
  const result = await findSongs(files);
  let note = added(result);
  try {
    for (const f of files) if ((await findSongs([f])).songs.length) await saveSong(f);
    saved = (await findSongs(await loadSaved())).songs;
  } catch {
    saved = [...saved, ...result.songs];
    note += " Your browser couldn't save them, so you'll need to add them again next time.";
  }
  refresh(note, result.songs[0]);
};
$('forget').onclick = async () => {
  try { await clearSaved(); } catch { return refresh("Couldn't remove the saved songs."); }
  saved = [];
  refresh('Removed the saved songs from this browser. Your original files are untouched.');
};
$('smooth').checked = smooth;
$('smooth').onchange = e => { localStorage.setItem('smooth', e.target.checked ? '1' : '0'); location.reload(); };
$('offset').value = offset;
$('offset').oninput = e => { offset = Number(e.target.value) || 0; localStorage.setItem('offset', offset); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// Input and rules run faster than the screen redraws, for tighter timing.
setInterval(() => {
  input.poll();
  if (screen !== 'playing') return;
  const t = now();
  game.engine.update(t);
  if (t > game.end) results();
}, 4);

let last = performance.now();
function frame(ms) {
  const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
  const e = game?.engine;
  const began = performance.now();
  // Draw for the moment this frame was due, not when the code got to run: steadier movement.
  const t = e ? now() - Math.min(0.05, Math.max(0, began - ms) / 1000) : 0;
  view.draw(t, e, game?.song.beats, input.buttons & 31, dt);
  if (screen === 'playing') telemetry.frame(ms, performance.now() - began, now(), state());
  if (e) {
    $('score').textContent = Math.floor(e.score).toLocaleString();
    $('streak').textContent = e.streak;
    $('mult').textContent = e.multiplier + '×';
  }
  $('pad').textContent = input.connected ? 'Guitar connected' : 'Press a button on the guitar to connect it';
  requestAnimationFrame(frame);
}
globalThis.debug = { get game() { return game; }, get screen() { return screen; }, now: () => game && now() };
songMenu();
requestAnimationFrame(frame);
loadSaved().then(findSongs).then(r => { saved = r.songs; if (saved.length) refresh(''); }).catch(() => {});
