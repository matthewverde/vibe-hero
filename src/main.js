import { Engine } from './engine.js';
import { Input } from './input.js';
import { Player, ctx } from './audio.js';
import { Renderer } from './render.js';
import { findSongs } from './library.js';
import { loadSaved, saveSong, clearSaved } from './saved.js';
import { DIFFICULTIES } from './chart.js';
import { demoSong } from './demo.js';
import { Telemetry } from './telemetry.js';
import { Tuner, tuneLoop, tuneNotes, tuneBeats, median, spread } from './tune.js';

const $ = id => document.getElementById(id);
// Smoothing edges takes almost half the drawing time on integrated graphics, so it's optional.
const smooth = localStorage.getItem('smooth') === '1';
const view = new Renderer($('stage'), smooth);
const telemetry = new Telemetry();
let songs = [demoSong];
let game = null;      // { engine, player, song, pick, diff }
let screen = 'songs'; // songs | difficulty | loading | playing | paused | results | tuning
let rows = [], cursor = 0;

// Milliseconds that make up for delays in the player's setup. `offset` holds back the
// timing of strums, `look` holds back the picture. Both are relative to the sound.
let offset = Number(localStorage.getItem('offset')) || 0;
let look = Number(localStorage.getItem('look') ?? offset) || 0; // was one setting before
const now = () => game.player.now() - offset / 1000;
const seen = () => game.player.now() - look / 1000;
function setTiming(newOffset, newLook) {
  offset = newOffset; look = newLook;
  localStorage.setItem('offset', offset); localStorage.setItem('look', look);
  $('offset').value = offset; $('look').value = look;
}

function show(name, title, items, note = '') {
  screen = name; rows = items; cursor = 0;
  $('menu').hidden = name === 'playing' || name === 'tuning';
  $('tune').hidden = name !== 'tuning';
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
  show('songs', 'Pick a song', [
    ...songs.map(s => ({ label: s.name, detail: s.artist, go: () => choose(s) })),
    { label: 'Tune timing', detail: 'Match the picture to the sound', go: tune },
  ], note);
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
  telemetry.start({ song: pick.name, difficulty: diff, offsetMs: offset, lookMs: look, display: view.info,
    notes: engine.notes.map(n => [n.time, n.mask, n.kind, n.len]) });
}

const state = () => {
  const e = game.engine;
  return { screen, score: Math.floor(e.score), streak: e.streak, hits: e.hits, notesPassed: e.next, guitarConnected: input.connected,
    audio: game.player.clockInfo };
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

async function tune() {
  show('loading', 'Loading…', []);
  await soundOn();
  const player = new Player({ song: await tuneLoop(ctx.sampleRate) }, 0, 2, true);
  const engine = new Engine(tuneNotes, { hit: n => view.flash(n.mask) });
  game = { player, engine, song: { beats: tuneBeats }, end: Infinity, tuner: new Tuner(look, offset) };
  show('tuning', '', []);
  telemetry.start({ song: 'Timing test', difficulty: '', offsetMs: offset, lookMs: look, display: view.info, notes: [] });
  drawTuner();
}

function tuneButton(button) {
  const t = game.tuner, both = t.view === 'both';
  if (button === 5 || button === 6) {
    const audio = game.player.now(), was = t.view;
    if (audio < -0.3) return;
    const error = t.strum(audio);
    game.engine.strum(now());
    telemetry.add('tune', now(), { view: was, error, look, offset });
    if (t.result && was === 'picture' && t.view === 'both') telemetry.add('tuned', now(), { result: t.result, look: t.look, offset: t.offset });
  }
  if (button === 3 && both) t.nudge(-5);
  if (button === 4 && both) t.nudge(5);
  if (button === 7) both ? t.measure() : (t.view = 'both');
  if (button === 8) { telemetry.flush(now(), state()); telemetry.on = false; return quit(); }
  setTiming(t.offset, t.look);
  game.player.volume(t.view !== 'picture');
  drawTuner();
}

const signed = ms => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(Math.round(ms)) + ' ms';
function drawTuner() {
  const t = game.tuner, both = t.view === 'both', r = t.result;
  $('tuneTitle').textContent = { both: 'Tune timing', sound: 'Step 1 of 2: strum to the sound', picture: 'Step 2 of 2: strum to the picture' }[t.view];
  $('tuneText').textContent = {
    sound: 'The picture is hidden. Strum with each beat you hear. You don\'t need the frets.',
    picture: 'The sound is off. Strum as each note crosses its ring. You don\'t need the frets.',
    both: !r ? 'Do the notes cross the rings exactly when you hear them? Move them with blue and orange, or press minus to measure it.'
      : !r.steady ? 'Your strums were too uneven to measure, so nothing was changed. Press minus to try again.'
      : Math.abs(r.gap) < 8 ? `The picture and sound already matched (${signed(r.gap)} apart). Strum timing is set to ${signed(t.offset)}.`
      : `The picture was ${Math.round(Math.abs(r.gap))} ms ${r.gap > 0 ? 'behind' : 'ahead of'} the sound. That's fixed now. Press minus to check it again.`,
  }[t.view];
  $('tuneHelp').textContent = both ? 'Blue (F): notes sooner. Orange (G): notes later. Minus: measure. Plus (Esc): done.' : 'Minus: cancel. Plus (Esc): done.';
  $('tuneBar').hidden = both; $('tuneBar').value = both ? 0 : t.progress;
  $('tuneLive').hidden = !both;
  $('tuneLook').textContent = signed(t.look);
  const errors = t.strums.map(x => x - t.offset);
  $('tuneStrum').textContent = errors.length < 4 ? 'strum along to see' : `${signed(median(errors))} (give or take ${Math.round(spread(errors))})`;
  $('tuneDots').replaceChildren(...errors.map((x, i) => {
    const d = document.createElement('i');
    d.style.left = 50 + Math.max(-50, Math.min(50, x / 1.5)) + '%'; d.style.opacity = 0.25 + 0.75 * (i + 1) / errors.length;
    return d;
  }));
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
  if (screen === 'tuning') return tuneButton(button);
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
}, frets => {
  if (screen === 'playing') game.engine.setFrets(frets, now());
  if (screen === 'tuning') game.engine.setFrets(frets & 7, now()); // blue and orange move the notes
},
(source, was, held) => { if (screen === 'playing' || screen === 'tuning') telemetry.add('input', now(), { source, was, now: held }); });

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
setTiming(offset, look);
for (const id of ['offset', 'look']) $(id).onchange = () => setTiming(Number($('offset').value) || 0, Number($('look').value) || 0);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) screen === 'tuning' ? tuneButton(8) : pause();
});

// Input and rules run faster than the screen redraws, for tighter timing.
setInterval(() => {
  input.poll();
  if (screen !== 'playing' && screen !== 'tuning') return;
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
  const t = e ? seen() - Math.min(0.05, Math.max(0, began - ms) / 1000) : 0;
  view.draw(t, game?.tuner?.view === 'sound' ? null : e, game?.song.beats, input.buttons & 31, dt);
  if (screen === 'playing' || screen === 'tuning') telemetry.frame(ms, performance.now() - began, now(), state());
  if (e) {
    $('score').textContent = Math.floor(e.score).toLocaleString();
    $('streak').textContent = e.streak;
    $('mult').textContent = e.multiplier + '×';
  }
  $('pad').textContent = input.connected ? 'Guitar connected' : 'Press a button on the guitar to connect it';
  requestAnimationFrame(frame);
}
globalThis.debug = { get game() { return game; }, get screen() { return screen; }, now: () => game && now(), audio: () => game && game.player.now(), seen: () => game && seen() };
songMenu();
requestAnimationFrame(frame);
loadSaved().then(findSongs).then(r => { saved = r.songs; if (saved.length) refresh(''); }).catch(() => {});
