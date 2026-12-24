import { Engine } from './engine.js';
import { Input } from './input.js';
import { Player, ctx } from './audio.js';
import { Renderer } from './render.js';
import { findSongs } from './library.js';
import { loadSaved, saveSong, clearSaved } from './saved.js';
import { DIFFICULTIES } from './chart.js';
import { demoSong } from './demo.js';
import { Telemetry, local } from './telemetry.js';
import { Scores } from './scores.js';
import { Tuner, tuneLoop, tuneNotes, tuneBeats, median, spread } from './tune.js';

const $ = id => document.getElementById(id);
// Smoothing edges takes almost half the drawing time on integrated graphics, so it's optional.
const smooth = localStorage.getItem('smooth') === '1';
const view = new Renderer($('stage'), smooth);
const telemetry = new Telemetry();
const scores = new Scores(localStorage);
let songs = [demoSong];
let game = null;      // { engine, player, song, pick, diff }
let screen = 'songs'; // songs | difficulty | loading | playing | paused | results | tuning | asking
let rows = [], cursor = 0, quietUntil = 0;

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
  $('timing').hidden = name !== 'playing';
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
  $('stats').hidden = name !== 'results';
  $('help').hidden = name === 'results';
  $('panel').classList.toggle('wide', name === 'results');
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
    { label: 'Tune timing', detail: 'Match the picture to the sound', go: () => tune() },
  ], note);
}

function best(...song) {
  const top = scores.list(...song)[0];
  return top ? `, best ${top.score.toLocaleString()}` : '';
}

async function choose(pick) {
  show('loading', 'Loading…', []);
  try {
    const song = await pick.loadChart();
    const diffs = DIFFICULTIES.filter(d => song.tracks[d]);
    show('difficulty', pick.name, [
      ...diffs.map(d => ({ label: d, detail: `${song.tracks[d].length} notes${best(pick.name, d, song.tracks[d].length)}`, go: () => play(pick, song, d) })),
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
  engine.whammy = engine.whammyMark = input.whammy;
  game = { pick, song, diff, stems, player, engine, end: Math.max(song.end + 1.5, player.duration) };
  show('playing', '', []);
  telemetry.start({ song: pick.name, difficulty: diff, offsetMs: offset, lookMs: look, display: view.info,
    notes: engine.notes.map(n => [n.time, n.mask, n.kind, n.len]), frets: engine.frets, whammy: engine.whammy, rules: engine.rules,
    beats: song.beats.map(b => [b.time, +b.measure]), sections: song.sections.map(s => [s.time, s.name]) });
}

// The early/late meter: the marker sits at the average of every strum so far.
const METER = 0.05;                                   // seconds from the middle to either end
function drawTiming(e) {
  const off = e.averageError, ready = e.timed >= 4;   // the first few would jump around
  const left = ready ? (50 + 50 * Math.max(-1, Math.min(1, off / METER))).toFixed(1) + '%' : '50%';
  const mark = $('timingMark'), look = !ready ? 'waiting' : Math.abs(off) <= 0.01 ? 'good' : '';
  if (mark.style.left !== left) mark.style.left = left;
  if (mark.className !== look) mark.className = look;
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

// Measures the player's timing, then asks before saving. view 'live' is for adjusting by eye.
async function tune(step = 'sound', from = { look, offset }) {
  show('loading', 'Loading…', []);
  await soundOn();
  const player = new Player({ song: await tuneLoop(ctx.sampleRate) }, 0, 2, true);
  const engine = new Engine(tuneNotes, { hit: n => view.flash(n.mask) });
  game = { player, engine, song: { beats: tuneBeats }, end: Infinity, tuner: new Tuner(from.look, from.offset, step), saved: { look, offset } };
  look = from.look; offset = from.offset;             // tried out here, saved only if applied
  show('tuning', '', []);
  telemetry.start({ song: 'Timing test', difficulty: '', offsetMs: offset, lookMs: look, display: view.info, notes: [] });
  drawTuner();
}

function tuneButton(button) {
  const t = game.tuner;
  if (button === 5 || button === 6) {
    const audio = game.player.now(), was = t.view;
    if (audio < -0.3) return;
    const error = t.strum(audio);
    game.engine.strum(now());
    telemetry.add('tune', now(), { view: was === 'live' ? 'both' : was, error, look, offset });
    if (t.view === 'done') {
      telemetry.add('tuned', now(), { result: t.result, look: t.look, offset: t.offset });
      return askTiming();
    }
  }
  if (t.view === 'live') {
    if (button === 3) t.nudge(-5);
    if (button === 4) t.nudge(5);
    if (button === 8) return askTiming();
    look = t.look;
  } else if (button === 8) return leaveTuning('Timing not changed.');
  game.player.volume(t.view !== 'picture');
  drawTuner();
}

// Stops the test and puts the saved timing back, unless new timing is given.
function leaveTuning(note, timing = game.saved) {
  if (game.player.nodes.length) stopTuning();
  setTiming(timing.offset, timing.look);
  game = null;
  songMenu(note);
}
function stopTuning() {
  telemetry.flush(now(), state()); telemetry.on = false;
  game.player.stop();
}

function askTiming() {
  const { tuner: t, saved } = game, r = t.result, found = { look: t.look, offset: t.offset };
  stopTuning();
  const again = go => () => { look = saved.look; offset = saved.offset; go(); };
  const cancel = { label: 'Keep my old timing', go: () => leaveTuning('Timing not changed.') };
  if (r && !r.steady)
    show('asking', "Couldn't measure your timing", [{ label: 'Try again', go: again(() => tune()) }, cancel],
      'Your strums were too uneven to be sure, so nothing has changed.');
  else
    show('asking', 'Apply this timing?', [
      { label: 'Apply', go: () => leaveTuning('New timing saved.', found) },
      { label: 'Try it out first', detail: 'Adjust by eye', go: again(() => tune('live', found)) },
      { label: 'Measure again', go: again(() => tune()) }, cancel],
      (!r ? '' : Math.abs(r.gap) < 8 ? 'Your picture and sound already match. '
        : `The picture is ${Math.round(Math.abs(r.gap))} ms ${r.gap > 0 ? 'behind' : 'ahead of'} the sound. `)
      + `Picture: ${signed(saved.look)} → ${signed(found.look)}. Strums: ${signed(saved.offset)} → ${signed(found.offset)}.`);
  quietUntil = performance.now() + 1200;              // the player is probably still strumming
}

const signed = ms => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(Math.round(ms)) + ' ms';
function drawTuner() {
  const t = game.tuner, live = t.view === 'live';
  $('tuneTitle').textContent = { live: 'Adjust by eye', sound: 'Step 1 of 2: strum to the sound', picture: 'Step 2 of 2: strum to the picture' }[t.view];
  $('tuneText').textContent = {
    sound: "The picture is hidden. Strum with each beat you hear. You don't need the frets. It moves on by itself.",
    picture: "The sound is off. Strum as each note crosses its ring. You don't need the frets. It stops by itself.",
    live: 'Do the notes cross the rings exactly when you hear them?',
  }[t.view];
  $('tuneHelp').textContent = live ? 'Blue (F): notes sooner. Orange (G): notes later. Plus (Esc): done.' : 'Plus (Esc): cancel.';
  $('tuneBar').hidden = live; $('tuneBar').value = t.progress;
  $('tuneLive').hidden = !live;
  $('tuneLook').textContent = signed(t.look);
  const errors = live ? t.strums.map(x => x - t.offset) : [];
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
  telemetry.add('input', now(), { source: 'resume', was: game.engine.frets, now: input.buttons & 31 });
  game.engine.setFrets(input.buttons & 31, now()); // frets may have changed while paused
}
function restart() { const g = game; endRecording(false); g.player.stop(); play(g.pick, g.song, g.diff, g.stems); }
function quit() { endRecording(false); game.player.stop(); game = null; ctx.resume(); songMenu(); }

function endRecording(finished) {
  const e = game.engine;
  telemetry.add('end', now(), { finished, score: Math.floor(e.score), best: e.best, breakdown: e.breakdown });
  telemetry.flush(now(), state()); telemetry.on = false;
}

const STATS = [
  ['Notes hit', [['perfect', 'Perfect', 'within 20 ms'], ['slightlyEarly', 'Slightly early'], ['slightlyLate', 'Slightly late'],
    ['withoutStrum', 'Hammer-ons and pull-offs']]],
  ['Notes missed', [['missedEarly', 'Too early'], ['missedLate', 'Too late'], ['missedFrets', 'Wrong frets'],
    ['missedUnstrummed', 'Needed a strum', 'after a mistake'], ['missedSkipped', 'Skipped', 'no strum of its own']]],
];
const day = date => new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function drawScores(list, place) {
  const group = document.createElement('section'), heading = document.createElement('h2'), rows = document.createElement('ol');
  heading.textContent = 'High scores';
  rows.append(...list.map((s, i) => {
    const row = document.createElement('li'), points = document.createElement('b'), about = document.createElement('small');
    points.textContent = s.score.toLocaleString();
    about.textContent = `${s.percent}%, ${i + 1 === place ? 'this run' : day(s.date)}`;
    row.classList.toggle('new', i + 1 === place);
    row.append(points, about);
    return row;
  }));
  group.append(heading, rows);
  $('stats').append(group);
}

function drawStats(e) {
  const counts = e.breakdown, make = (tag, text, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  $('stats').replaceChildren(...STATS.map(([title, rows]) => {
    const total = rows.reduce((n, [key]) => n + counts[key], 0), group = make('section', '');
    const heading = make('h2', title); heading.append(make('b', total));
    group.append(heading, ...rows.map(([key, label, hint]) => {
      const row = make('div', '', 'stat ' + key), name = make('span', label), bar = make('i', '');
      if (hint) name.append(' ', make('small', hint));
      bar.style.width = (total ? 100 * counts[key] / total : 0) + '%';
      row.append(name, make('b', counts[key]), bar);
      return row;
    }));
    return group;
  }));
}

function results() {
  const e = game.engine;
  endRecording(true);
  game.player.stop();
  const pct = Math.floor(e.hits / e.notes.length * 100), off = Math.round((e.averageError ?? 0) * 1000);
  const song = [game.pick.name, game.diff, e.notes.length];
  const place = scores.add(...song, { score: Math.floor(e.score), percent: pct, streak: e.best, date: Date.now() });
  drawStats(e);
  drawScores(scores.list(...song), place);
  show('results', `${place === 1 ? 'New high score: ' : ''}${Math.floor(e.score).toLocaleString()} points`, [
    { label: 'Play again', go: restart }, { label: 'Pick another song', go: quit }],
    `${pct}% of notes hit (${e.hits} of ${e.notes.length}). Longest streak: ${e.best}.`
    + (e.timed ? ` Your strums averaged ${off ? `${Math.abs(off)} ms ${off < 0 ? 'early' : 'late'}` : 'right on time'}.` : '')
    + (e.whammyPoints >= 1 ? ` Whammy bonus: ${Math.floor(e.whammyPoints)} points.` : ''));
}

const input = new Input(button => {
  if (screen === 'tuning') return tuneButton(button);
  if (screen === 'playing') {
    if (button === 5 || button === 6) game.engine.strum(now());
    if (button === 8) pause();
    return;
  }
  if (!rows.length || performance.now() < quietUntil) return;
  if (button === 5) { cursor = (cursor + rows.length - 1) % rows.length; mark(); }
  if (button === 6) { cursor = (cursor + 1) % rows.length; mark(); }
  if (button === 0) rows[cursor].go();
  if (button === 1 && screen === 'difficulty') songMenu();
  if (button === 8 && screen === 'paused') resume();
}, frets => {
  if (screen === 'playing') game.engine.setFrets(frets, now());
  if (screen === 'tuning') game.engine.setFrets(frets & 7, now()); // blue and orange move the notes
},
(source, was, held) => { if (screen === 'playing' || screen === 'tuning') telemetry.add('input', now(), { source, was, now: held }); },
position => {
  if (screen !== 'playing') return;
  game.engine.setWhammy(position, now());
  telemetry.add('whammy', now(), { position });
});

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
$('sng').onchange = e => {
  const files = [...e.target.files];
  e.target.value = '';
  addSongs(files);
};
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();                                 // otherwise the browser opens the file
  if (screen === 'songs' && e.dataTransfer.files.length) addSongs([...e.dataTransfer.files]);
});
async function addSongs(files) {
  $('note').textContent = 'Adding…';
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
}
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
  if (document.hidden) screen === 'tuning' ? leaveTuning('Timing not changed.') : pause();
});

// Input and rules run faster than the screen redraws, for tighter timing.
setInterval(() => {
  input.poll();
  if (screen !== 'playing' && screen !== 'tuning') return;
  const t = now();
  game.engine.update(t);
  game.player.bend(game.engine.sustains.length ? game.engine.whammy : 0);
  if (t > game.end) results();
}, 4);

// Replacing text makes the browser repaint, even when it's the same text.
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

// Drawing is capped to save power and heat. Input and rules run on their own timer.
const FRAME = 1000 / 60;
let last = performance.now(), due = 0, scene = '', settled = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  if (ms < due - 2) return;                           // screens refresh a little unevenly
  due = Math.max(due + FRAME, ms + FRAME / 2);        // keep an even beat, but don't rush to catch up
  const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
  setText('pad', input.connected ? 'Guitar connected' : 'Press a button on the guitar to connect it');

  // In menus and while paused nothing moves, so only draw for a moment after a change.
  const moving = screen === 'playing' || screen === 'tuning';
  const looks = [screen, input.buttons & 31, innerWidth, innerHeight, devicePixelRatio].join();
  if (looks !== scene) { scene = looks; settled = ms + 500; }
  if (!moving && ms > settled) return;

  const e = game?.engine;
  const began = performance.now();
  // Draw for the moment this frame was due, not when the code got to run: steadier movement.
  const t = e ? seen() - Math.min(0.05, Math.max(0, began - ms) / 1000) : 0;
  view.draw(t, game?.tuner?.view === 'sound' ? null : e, game?.song.beats, input.buttons & 31, dt);
  if (moving) telemetry.frame(ms, performance.now() - began, now(), state);
  if (e) {
    setText('score', Math.floor(e.score).toLocaleString());
    setText('streak', String(e.streak));
    setText('mult', e.multiplier + '×');
    if (screen === 'playing') drawTiming(e);
  }
}
globalThis.debug = { get game() { return game; }, get screen() { return screen; }, now: () => game && now(), audio: () => game && game.player.now(), seen: () => game && seen() };
// On the computer that records runs, start the high scores from the finished ones.
if (local && scores.empty) fetch('debug/history?limit=1000').then(r => r.json()).then(({ runs = [] }) => {
  for (const r of runs.reverse()) if (r.finished) {
    const [y, mo, d, h, mi, s] = r.id.match(/\d+/g);
    scores.add(r.song, r.difficulty, r.totalNotes, { score: r.score, percent: Math.floor(r.hitPercent), streak: r.bestStreak, date: +new Date(y, mo - 1, d, h, mi, s) });
  }
}).catch(() => {});
songMenu();
requestAnimationFrame(frame);
loadSaved().then(findSongs).then(r => { saved = r.songs; if (saved.length) refresh(''); }).catch(() => {});
