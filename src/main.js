import { Engine } from './engine.js';
import { LeadEngine, FLOW, WRONG_SHARE, closeness, soundOf, countIn } from './lead.js';
import { Input } from './input.js';
import { Mapping, ACTIONS, keyName, isPico } from './mapping.js';
import { partName } from './listen.js';
import { Player, ctx } from './audio.js';
import { VIEWS, SHEET, findView } from './views.js';
import { Band } from './band.js';
import { Jukebox, canPlay } from './jukebox.js';
import { findSongs } from './library.js';
import { loadSaved, saveSong, removeSaved, clearSaved } from './saved.js';
import { DIFFICULTIES, SUPER_EASY, superEasy } from './chart.js';
import { demoSong } from './demo.js';
import { Telemetry, local } from './telemetry.js';
import { Scores } from './scores.js';
import { MODIFIERS, Modifiers } from './modifiers.js';
import { loadIncluded } from './included.js';
import { Pads, noZoom } from './touch.js';
import { Crowd, partEnds, EARLY } from './crowd.js';
import { Cheers } from './cheers.js';
import { BLURBS, SHOWN_FOR, shuffled } from './blurbs.js';
import { Tuner, tuneLoop, tuneNotes, tuneBeats, median, spread } from './tune.js';

const $ = id => document.getElementById(id);
// Smoothing edges takes almost half the drawing time on integrated graphics, so it's optional.
let smooth = localStorage.getItem('smooth') === '1';
let bandOn = localStorage.getItem('band') !== '0';     // whether the band plays behind the notes
let menuMusic = localStorage.getItem('menuMusic') !== '0';
let chosen = findView(localStorage.getItem('view'));
let stage = chosen, view = new chosen.View($('stage'), smooth); // stage: the kind of view on screen
$('hud').className = view.hud;
const telemetry = new Telemetry();
const scores = new Scores(localStorage);
const mapping = new Mapping(localStorage);
const modifiers = new Modifiers(sessionStorage);      // kept when the page is refreshed, gone when it's closed
let songs = [demoSong];
let game = null;      // { engine, player, song, pick, diff, label: diff and modifiers, lead: whether it's "You lead", crowd: in a Live Show }
let lead = false;     // whether "You lead" was chosen, where the song waits for the player
let screen = 'main';  // main | songs | difficulty | modifiers | loading | playing | paused | results | tuning | asking | settings | timing | buttons | choosing | remove
let rows = [], cursor = 0, quietUntil = 0, goBack = null;
let touching = false; // whether the player is using a touchscreen: the last thing used decides

// Milliseconds that make up for delays in the player's setup. `offset` holds back the
// timing of strums, `look` holds back the picture. Both are relative to the sound.
let offset = Number(localStorage.getItem('offset')) || 0;
let look = Number(localStorage.getItem('look') ?? offset) || 0; // was one setting before
const now = () => game.player.now() - offset / 1000;
const seen = () => game.player.now() - look / 1000;
function setTiming(newOffset, newLook) {
  offset = newOffset; look = newLook;
  localStorage.setItem('offset', offset); localStorage.setItem('look', look);
}

// Between songs, the band plays random songs in a forest behind these menus. Pages where the notes' picture matters keep that.
const FOREST = ['main', 'songs', 'difficulty', 'modifiers', 'settings'], BETWEEN = [...FOREST, 'views', 'timing', 'buttons', 'choosing', 'remove'];
const jukebox = new Jukebox(() => navigator.connection?.saveData ? [...saved, ...fromFolder, demoSong] : songs);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let songsKnown = false;                               // whether the list of songs is complete
function betweenSongs() {
  const idle = !game && BETWEEN.includes(screen);
  if (idle && menuMusic && songsKnown && canPlay()) jukebox.start();
  jukebox.update();
  const { playing } = jukebox, forest = bandOn && !game && FOREST.includes(screen);
  if (forest && view.band?.where !== 'forest') { view.band = new Band('forest'); view.band.plays = 0; }
  else if (idle && !forest && view.band) { view.band = null; scene = ''; }
  const { band } = view;
  if (band?.where === 'forest' && band.plays !== playing) {
    band.plays = playing;
    playing ? band.load(playing.song, playing.notes, playing.song.end, singing(playing.stems.vocals, playing.song.audioShift)) : band.wait();
  }
  document.body.classList.toggle('forest', band?.where === 'forest');
  document.body.classList.toggle('aside', bandOn && !game);
  $('music').hidden = !idle || !menuMusic || (canPlay() && !playing);
  setText('musicName', playing ? playing.pick.name : touching ? 'Tap anywhere for music' : 'Click or press any key for music');
  setText('musicBy', playing?.pick.artist ?? '');
}

// items: { label, under?, detail?, go?, adjust? }. back is what the arrow at the top left does, and red on the guitar.
function show(name, title, items, note = '', { back = null, at = 0 } = {}) {
  screen = name; rows = items; cursor = Math.max(0, Math.min(at, items.length - 1)); goBack = back;
  $('menu').hidden = name === 'playing' || name === 'tuning';
  $('back').hidden = !back;
  $('songLinks').hidden = name !== 'songs';
  $('tune').hidden = name !== 'tuning';
  $('hud').hidden = name !== 'playing' && name !== 'paused';
  $('timing').hidden = name !== 'playing';
  $('crowd').hidden = !game?.crowd || (name !== 'playing' && name !== 'paused');
  $('count').hidden = true;                           // drawCount shows it
  $('mods').hidden = !game?.mods || (name !== 'playing' && name !== 'paused');
  showPads();
  $('title').textContent = title;
  $('note').textContent = note;
  $('list').replaceChildren(...items.map((item, i) => {
    const b = document.createElement(item.adjust ? 'div' : 'button');
    b.className = 'row';
    b.append(item.label);
    if (item.under) {
      const both = document.createElement('span'), under = document.createElement('small');
      under.textContent = item.under; both.append(item.label, under);
      b.replaceChildren(both);
    }
    if (item.isOn) { const s = document.createElement('i'); s.className = 'switch'; b.append(s); b.setAttribute('role', 'switch'); }
    if (item.detail) { const s = document.createElement('small'); s.textContent = item.detail; b.append(s); }
    if (item.adjust) for (const [text, name, by] of [['−', 'less', -1], ['+', 'more', 1]]) {
      const step = document.createElement('button');
      step.textContent = text; step.ariaLabel = `${item.label}: ${name}`; step.onclick = () => item.adjust(by);
      by < 0 ? b.lastChild.before(step) : b.append(step);
    }
    if (item.go) b.onclick = () => { if (touching && performance.now() < quietUntil) return; cursor = i; item.go(); };
    b.onfocus = () => { cursor = i; mark(false); };
    return b;
  }));
  showSwitches();
  $('blurb').hidden = name !== 'main';
  clearInterval(blurbTimer);
  $('stats').hidden = name !== 'results';
  $('panel').classList.toggle('wide', name === 'results');
  mark();
}

// Items with isOn have a switch. Changing it in place lets it slide.
function showSwitches() {
  rows.forEach((item, i) => { if (item.isOn) $('list').children[i].setAttribute('aria-checked', item.isOn()); });
}

// The touch frets take the bottom of the screen, and the picture gets what's left.
function showPads() {
  const on = touching && ['playing', 'paused', 'tuning'].includes(screen);
  if (document.body.classList.contains('pads') === on) return;
  document.body.classList.toggle('pads', on);
  view.fill = on;
  view.resize();
}
function useTouch(on) {
  if (touching === on) return;
  touching = on;
  document.body.classList.toggle('touch', on);
  showPads();
}

function mark(scroll = true) {
  [...$('list').children].forEach((b, i) => {
    b.classList.toggle('on', i === cursor);
    if (i === cursor && scroll) b.scrollIntoView({ block: 'nearest' });
  });
}

// Quotes, facts and tips take turns under the main menu, in a new order each time it opens.
let blurbTimer = 0;
function rotateBlurbs() {
  let queue = [];
  const next = () => {
    if (!queue.length) queue = shuffled(BLURBS);
    const { title, text } = queue.pop();
    $('blurbTitle').textContent = title; $('blurbText').textContent = text;
    $('blurb').getAnimations().forEach(a => a.cancel());
    $('blurb').animate([{ opacity: 0 }, { opacity: 1 }], 400);
  };
  next();
  blurbTimer = setInterval(next, SHOWN_FOR);
}

function mainMenu(at = 0) {
  show('main', 'Vibe Hero', [{ label: 'Play', go: () => { lead = false; songMenu(); } },
    { label: 'You lead', detail: 'Read the music, set the pace', go: () => { lead = true; songMenu(); } }, { label: 'Settings', go: () => settings() }], '', { at });
  rotateBlurbs();
}

function songMenu(note = '', select = null) {
  show('songs', lead ? 'You lead: pick a song' : 'Pick a song', songs.map(s => ({ label: s.name, under: s.artist, detail: lead ? '' : bestOf(s.name), go: () => choose(s) })),
    note || (saved.length || fromFolder.length ? '' : 'Add your own with "Upload a song" at the top.'),
    { back: () => mainMenu(), at: songs.findIndex(s => select && s.name === select.name && s.artist === select.artist) });
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function settings(at = 0, note = '') {
  show('settings', 'Settings', [
    { label: 'Song folder', detail: fromFolder.length ? `${folderName}, ${plural(fromFolder.length, 'song')}` : 'Choose a folder', go: () => pickFiles('folder') },
    { label: 'Add songs', detail: '.sng files', go: () => pickFiles('sng') },
    { label: 'Remove songs', detail: saved.length ? `${saved.length} saved` : 'None saved', go: () => saved.length ? removeMenu() : settings(2, 'There are no saved songs to remove.') },
    { label: 'View', detail: chosen.name, go: () => viewMenu() },
    { label: 'Smooth edges', detail: smooth ? 'On' : 'Off', go: () => { setSmooth(!smooth); settings(4, smooth ? 'Looks better, but needs a faster graphics chip.' : ''); } },
    { label: 'Band', detail: bandOn ? 'On' : 'Off', go: () => { bandOn = !bandOn; localStorage.setItem('band', bandOn ? '1' : '0'); settings(5, bandOn ? 'Four dinosaurs play along behind the notes.' : ''); } },
    { label: 'Menu music', detail: menuMusic ? 'On' : 'Off', go: () => { menuMusic = !menuMusic; localStorage.setItem('menuMusic', menuMusic ? '1' : '0'); if (!menuMusic) jukebox.stop(); settings(6); } },
    { label: 'Timing', detail: `Picture ${signed(look)}, strums ${signed(offset)}`, go: () => timingMenu() },
    { label: 'Tune timing', detail: 'Measure it for me', go: () => tune() },
    { label: 'Button mapping', go: () => buttonMenu() },
  ], note, { back: () => mainMenu(2), at });
}

// Browsers only open the file window after a click or key press, not a guitar button.
function pickFiles(id) {
  if (navigator.userActivation && !navigator.userActivation.isActive)
    return settings(cursor, 'Click this with the mouse, or use the keyboard: your browser needs that to open files.');
  $(id).click();
}

function viewMenu(at = VIEWS.indexOf(chosen)) {
  show('views', 'View', VIEWS.map((v, i) => ({ label: v.name, under: v.about, detail: v === chosen ? 'Selected' : '',
    go: () => { chosen = v; localStorage.setItem('view', v.id); newStage(); viewMenu(i); } })),
    'Only the picture changes. Timing and scores work the same in every view. "You lead" always uses sheet music.', { back: () => settings(3), at });
}

function setSmooth(on) {
  smooth = on;
  localStorage.setItem('smooth', on ? '1' : '0');
  newStage();
}

// Edge smoothing is fixed when a canvas is first used, so this starts a new one.
function newStage(kind = chosen) {
  const old = $('stage'), canvas = old.cloneNode();
  view.dispose();
  old.replaceWith(canvas);
  stage = kind; view = new kind.View(canvas, smooth);
  $('hud').className = view.hud;
  scene = '';
}

function timingMenu(at = 0) {
  const row = (label, value, i, set) => ({ label, detail: signed(value), adjust: by => { set(Math.max(-300, Math.min(300, value + by * 5))); timingMenu(i); } });
  show('timing', 'Timing', [
    row('Picture', look, 0, v => setTiming(offset, v)),
    row('Strums', offset, 1, v => setTiming(v, look)),
    { label: 'Set both to 0', go: () => { setTiming(0, 0); timingMenu(2); } },
  ], 'Raise Picture if notes reach the frets on screen before you hear them. Raise Strums if your hits count as late. Guitar: blue for less, orange for more.',
  { back: () => settings(7), at });
}

function removeMenu() {
  const ask = (what, go) => show('remove', `Remove ${what}?`, [{ label: 'Remove', go: async () => {
    let note = 'Removed from this browser. Your original files are untouched.';
    try { await go(); await readSaved(); } catch { note = "Couldn't remove that."; }
    listSongs();
    settings(2, note);
  } }, { label: 'Keep', go: () => removeMenu() }], 'This only removes the copy saved in this browser.', { back: () => removeMenu(), at: 1 });
  show('remove', 'Remove songs', [
    ...saved.map(s => ({ label: s.name, detail: s.artist, go: () => ask(`"${s.name}"`, () => removeSaved(s.file)) })),
    ...(saved.length > 1 ? [{ label: 'Remove all', detail: plural(saved.length, 'song'), go: () => ask('all saved songs', clearSaved) }] : []),
  ], '', { back: () => settings(2) });
}

function buttonMenu(at = 0, note = 'Select one, then press the guitar button or key you want for it.') {
  const map = input.padId && mapping.pad(input.padId), stepByStep = input.newPad ?? (input.padId && !isPico(input.padId) ? input.padId : null);
  show('buttons', 'Button mapping', [
    ...ACTIONS.map((label, i) => ({ label, go: () => chooseButton(i),
      detail: [map ? map[i] !== -1 ? `Guitar ${partName(map[i])}` : 'No guitar button' : '', 'Key ' + mapping.keysFor(i).map(keyName).join(' or ')].filter(Boolean).join(', ') })),
    { label: 'Whammy bar', detail: !input.padId ? 'Plug in a guitar first' : mapping.whammy(input.padId) || isPico(input.padId) ? 'Ready' : 'Not set up', go: chooseWhammy },
    ...stepByStep ? [{ label: 'Set up step by step', detail: 'All buttons, one at a time', go: () => setUp(stepByStep) }] : [],
    { label: 'Back to normal', detail: 'Undo all changes', go: () => { mapping.reset(); buttonMenu(10, 'All buttons and keys are back to normal.'); } },
  ], note, { back: () => settings(9), at });
}

async function chooseWhammy() {
  const id = input.padId;
  if (!id) return buttonMenu(9, 'Plug in your guitar and set up its buttons first.');
  show('choosing', 'Whammy bar', [{ label: 'Cancel', go: () => input.cancelChoice() }], 'Push the whammy bar all the way, then let it go.');
  const choice = await input.chooseWhammy(id);
  if (choice) mapping.setWhammy(id, choice.whammy);
  input.settle();
  buttonMenu(9, choice ? 'The whammy bar is ready.' : undefined);
}

// Walks through every button of a controller we don't know. Nothing is saved until the end.
const STEPS = [0, 1, 2, 3, 4, 5, 6, 8];
let declined = new Set();
function offerSetUp(id) {
  if (screen === 'asking' && offered === id) return setUp(id); // pressed again, on the offer itself
  if (declined.has(id) || !['main', 'songs', 'settings'].includes(screen)) return;
  offered = id;
  show('asking', 'New controller found', [{ label: 'Set it up', detail: 'About a minute', go: () => setUp(id) },
    { label: 'Not now', go: () => { offered = null; declined.add(id); mainMenu(); } }],
    'Press any button on it to start. You only need to do this once.');
}
let offered = null;
async function setUp(id) {
  offered = null;
  const rest = [...navigator.getGamepads()].find(p => p?.id === id)?.axes.slice();
  if (!rest) return mainMenu();
  const map = ACTIONS.map(() => -1), skipped = [], count = STEPS.length + 1;
  const page = (title, note) => show('choosing', title, [{ label: 'Skip this one', go: () => input.cancelChoice('skip') }, { label: 'Cancel', detail: 'Nothing will be saved', go: () => input.cancelChoice() }], note);
  const cancelled = () => { declined.add(id); input.settle(); mainMenu(); };
  for (let i = 0, problem = ''; i < STEPS.length;) {
    const action = STEPS[i], strum = action === 5 || action === 6;
    page(ACTIONS[action], `${problem}Step ${i + 1} of ${count}. ${strum ? `Push the strum bar ${action === 5 ? 'up' : 'down'} and hold it for a moment.` : action === 8 ? 'Press the button you want for pausing, such as plus or start.' : 'Press this fret on the guitar.'}`);
    const choice = await input.choose({ strum, only: id, rest });
    if (!choice) return cancelled();
    const used = choice === 'skip' ? -1 : map.indexOf(choice.button);
    problem = used >= 0 ? `That one is already the ${ACTIONS[used].toLowerCase()}. ` : '';
    if (problem) continue;
    if (choice === 'skip') skipped.push(ACTIONS[action].toLowerCase()); else map[action] = choice.button;
    i++;
  }
  page('Whammy bar', `Step ${count} of ${count}. Push the whammy bar all the way, then let it go.`);
  const choice = await input.chooseWhammy(id);
  if (!choice) return cancelled();
  if (choice === 'skip') skipped.push('whammy bar');
  if (map.every(b => b === -1)) return cancelled();
  mapping.setPad(id, map, choice.whammy);
  input.settle();
  show('asking', 'Your guitar is ready', [{ label: 'Play', go: () => songMenu() }, { label: 'Main menu', go: () => mainMenu() }],
    skipped.length ? `Skipped: ${skipped.join(', ')}. You can set these later under Settings > Button mapping.` : 'Strum to move, green to select, red to go back.');
}

async function chooseButton(action) {
  show('choosing', ACTIONS[action], [{ label: 'Cancel', go: () => input.cancelChoice() }], 'Press the guitar button or key you want for this.');
  const choice = await input.choose({ strum: action === 5 || action === 6 });
  if (choice?.key) mapping.setKey(choice.key, action);
  else if (choice) mapping.setButton(choice.pad, action, choice.button);
  input.settle();                                     // the chosen button is probably still held down
  buttonMenu(action, choice ? `${ACTIONS[action]} is now ${choice.key ? 'key ' + keyName(choice.key) : 'guitar ' + partName(choice.button)}.` : undefined);
}

function bestOf(name) {
  const top = scores.best(name, modifiers.names);
  return top ? `Best ${top.score.toLocaleString()} (${top.difficulty})` : 'No score yet';
}

function best(...song) {
  const top = scores.list(...song)[0];
  return top ? `, best ${top.score.toLocaleString()}` : '';
}

async function choose(pick) {
  show('loading', 'Loading…', []);
  try {
    const song = await pick.loadChart();
    if (song.tracks.Easy) song.tracks[SUPER_EASY] ??= superEasy(song.tracks.Easy);
    levelMenu(pick, song);
  } catch (e) { songMenu(`Couldn't open "${pick.name}": ${e.message}`); }
}

// They stay on from song to song, so it's easy to forget one that changes how a song is played.
const modsOn = (names = modifiers.names) => names ? `${names} is on. You can turn it off under Modifiers.` : '';

function levelMenu(pick, song) {
  const diffs = [SUPER_EASY, ...DIFFICULTIES].filter(d => song.tracks[d]);
  show('difficulty', pick.name, [
      ...diffs.map(d => ({ label: d, detail: `${song.tracks[d].length} notes${d === SUPER_EASY ? ', only green and red' : ''}${lead ? '' : best(pick.name, modifiers.label(d), song.tracks[d].length)}`, go: () => play(pick, song, d) })),
    { label: 'Modifiers', detail: modifiers.summary || 'None', go: () => modifierMenu(pick, song) },
  ], modsOn(), { back: () => songMenu('', pick), at: diffs.indexOf('Easy') });
}

function modifierMenu(pick, song, at = 0) {
  show('modifiers', 'Modifiers', [{ label: 'Casual', under: 'Play without a crowd, so you can\'t get booed off the stage.',
    isOn: () => modifiers.casual, go: () => { modifiers.setCasual(!modifiers.casual); showSwitches(); } },
  ...MODIFIERS.map(m => ({ label: m.name, under: m.about, isOn: () => modifiers.on.has(m.id), go: () => { modifiers.toggle(m.id); showSwitches(); } }))],
    'These stay on for every song until you turn them off or close the game.' + (lead ? '' : ' No strumming and Only strumming have their own high scores.'),
    { back: () => levelMenu(pick, song), at });
}

// In "You lead", a wrong note sounds like the last time its frets came up in the song.
function playInstead(player, { notes, frets }, n) {
  const source = soundOf(notes, n.index, frets);
  if (!source) return;
  const until = notes[source.index + 1]?.time ?? Infinity;  // before the next note is heard
  player.borrow(source.time, Math.max(0.12, Math.min(2, Math.max(source.len, 0.12, until - source.time - 0.02), until - source.time - 0.02)));
}

// How loud the singer is at any moment, for songs that have the singing separately.
function singing(track, shift) {
  if (!track) return null;
  const sound = track.getChannelData(0), rate = track.sampleRate;
  return t => {
    const from = Math.floor((t + shift) * rate);
    let sum = 0;
    for (let i = Math.max(0, from); i < Math.min(sound.length, from + 1200); i += 3) sum += sound[i] ** 2;
    return Math.min(1, Math.sqrt(sum / 400) * 6);
  };
}

let cheers = null;    // the crowd's sound, which goes on for a moment after the song
async function play(pick, song, diff, stems) {
  jukebox.stop();
  show('loading', 'Loading…', []);
  try {
    stems ??= await pick.loadStems(song);
    await soundOn();
    if (!modifiers.casual) await Cheers.ready();
  } catch (e) { return songMenu(`Couldn't play "${pick.name}": ${e.message}`); }
  if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));
  const notes = modifiers.apply(song.tracks[diff]), first = notes[0], ticks = lead ? countIn(song, first) : [];
  const crowd = modifiers.casual ? null : new Crowd();
  cheers?.stop(); cheers = crowd && await Cheers.start();
  const player = new Player(stems, song.audioShift, Math.max(3, 1 - (ticks[0] ?? 0)));   // a slow count needs more time
  player.tick(ticks);
  const engine = lead ? new LeadEngine(notes, {
    hit: (n, t, how, moved) => {
      const right = how !== 'wrong';
      if (n.error !== undefined) crowd?.add(closeness(n.error) * (right ? 1 : WRONG_SHARE));
      if (moved) player.jump(n.time + offset / 1000, right); else { player.hush(false); player.guitar(right); }
      if (right) player.giveBack(); else playInstead(player, engine, n);
      view.flash(right ? n.mask : engine.frets);
    },
    fix: n => { player.giveBack(); player.guitar(true); view.flash(n.mask); },
  }, (ticks.at(-1) + first.time) / 2, modifiers.rules) : new Engine(notes, {
    hit: (n, t, how) => { crowd?.add(1); player.guitar(true); view.flash(n.mask); telemetry.add('hit', null, { note: n.index, noteTime: t, how }); },
    miss: (n, t) => { crowd?.add(0, 1, n.tried === 'unstrummed'); player.guitar(false); telemetry.add('miss', null, { note: n.index, noteTime: t }); },
    overstrum: t => { crowd?.add(0, 0.5); player.guitar(false); telemetry.add('overstrum', null, { noteTime: t }); },
  }, modifiers.rules);
  engine.setFrets(input.buttons & 31, -10);
  engine.whammy = engine.whammyMark = input.whammy;
  timingShown = -1;
  if (stage !== (lead ? SHEET : chosen)) newStage(lead ? SHEET : chosen);
  view.load({ ...song, notes });
  // Not in "You lead": a drummer who's about to hit something would show when to play.
  view.band = bandOn && !lead ? view.band?.where === (crowd ? 'stage' : 'garage') ? view.band : new Band(crowd ? 'stage' : 'garage') : null;
  view.band?.load(song, notes, song.end, singing(stems.vocals, song.audioShift));
  game = { pick, song, diff, label: modifiers.label(diff), mods: modifiers.names, stems, player, engine, end: Math.max(song.end + 1.5, player.duration), lead, ticks, crowd, partEnds: crowd ? partEnds(song, notes) : [] };
  [...$('hud').querySelectorAll('span')].forEach((s, i) => { s.textContent = (lead ? ['Score', 'Last note', 'Music waited'] : ['Score', 'Multiplier', 'Streak'])[i]; });
  $('mods').textContent = game.mods;
  show('playing', '', []);
  if (lead) return;                                   // the debugging tools only know the normal rules
  telemetry.start({ song: pick.name, difficulty: game.label, offsetMs: offset, lookMs: look, view: chosen.id, display: view.info,
    notes: engine.notes.map(n => [n.time, n.mask, n.kind, n.len]), frets: engine.frets, whammy: engine.whammy, padMap: input.padId && mapping.pad(input.padId), rules: engine.rules,
    beats: song.beats.map(b => [b.time, +b.measure]), sections: song.sections.map(s => [s.time, s.name]) });
}

// The early/late meter: the marker sits at the average of the last 30 strums, and the
// percentages cover the whole song so far.
const METER = 0.05;                                   // seconds from the middle to either end
let timingShown = -1;                                 // strums counted in the percentages on screen
function drawTiming(e) {
  const off = e.recentError, ready = e.errors.length >= 4;   // the first few would jump around
  const left = ready ? (50 + 50 * Math.max(-1, Math.min(1, off / METER))).toFixed(1) + '%' : '50%';
  const mark = $('timingMark'), look = !ready ? 'waiting' : Math.abs(off) <= 0.01 ? 'good' : '';
  if (mark.style.left !== left) mark.style.left = left;
  if (mark.className !== look) mark.className = look;
  if (e.errors.length === timingShown) return;
  timingShown = e.errors.length;
  const share = e.timingShares;
  for (const [id, n] of [['shareEarly', share.early], ['shareOnTime', share.onTime], ['shareLate', share.late]]) setText(id, ready ? n + '%' : '–');
}

function drawCrowd({ energy, mood }) {
  cheers.follow(energy);
  if (view.band) { view.band.mood = energy; view.band.cheer = cheers.cheering; }
  setText('crowdMood', mood.name);
  const left = (energy * 100).toFixed(1) + '%';
  if ($('crowdMark').style.left !== left) $('crowdMark').style.left = left;
  if ($('crowd').className !== mood.id) $('crowd').className = mood.id;
}

// The count-in: a circle that pulses with each tick, and is gone by the first note.
function drawCount(t) {
  const { ticks, engine } = game, n = ticks.findLastIndex(x => x <= t), over = engine.next > 0 || t >= engine.notes[0].time;
  $('count').hidden = n < 0 || over;
  if ($('count').hidden) return;
  const since = t - ticks[n], pulse = Math.exp(-since / 0.13);
  setText('count', String(n + 1));
  $('count').style.transform = `translate(-50%, -50%) scale(${(0.8 + 0.3 * pulse).toFixed(3)})`;
  $('count').style.opacity = (0.45 + 0.55 * pulse).toFixed(3);
}

const state = () => {
  const e = game.engine;
  return { screen, score: Math.floor(e.score), streak: e.streak, hits: e.hits, notesPassed: e.next, guitarConnected: input.connected,
    audio: game.player.clockInfo };
};

// Browsers block sound until a click or key press; guitar buttons don't count. For fingers, it's when they lift.
const WAKES = ['pointerdown', 'pointerup', 'click', 'keydown'];
addEventListener('click', () => ctx.resume(), { once: true });
for (const type of WAKES) addEventListener(type, () => { if (menuMusic && !game && !canPlay()) ctx.resume(); });
async function soundOn() {
  ctx.resume();
  await new Promise(r => setTimeout(r, 150));
  if (ctx.state === 'running') return;
  show('loading', touching ? 'Tap the screen' : 'Click or press any key', [], 'Your browser needs this once before it can play sound.');
  await new Promise(done => {
    const wake = () => ctx.resume();
    const check = () => {
      if (ctx.state !== 'running') return;
      for (const type of WAKES) removeEventListener(type, wake);
      ctx.removeEventListener('statechange', check);
      done();
    };
    for (const type of WAKES) addEventListener(type, wake);
    ctx.addEventListener('statechange', check);
    check();
  });
}

// Measures the player's timing, then asks before saving. view 'live' is for adjusting by eye.
async function tune(step = 'sound', from = { look, offset }) {
  jukebox.stop();
  show('loading', 'Loading…', []);
  await soundOn();
  const player = new Player({ song: await tuneLoop(ctx.sampleRate) }, 0, 2, true);
  const engine = new Engine(tuneNotes, { hit: n => view.flash(n.mask) });
  game = { player, engine, song: { beats: tuneBeats }, end: Infinity, tuner: new Tuner(from.look, from.offset, step), saved: { look, offset } };
  if (chosen.tuneOn && stage.id !== chosen.tuneOn) newStage(findView(chosen.tuneOn));
  view.load(null); view.band = null;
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
  if (stage !== chosen) newStage();
  settings(8, note);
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
    picture: "The sound is off. Strum as each note reaches its fret on screen. You don't need the frets. It stops by itself.",
    live: 'Do the notes reach the frets on screen exactly when you hear them?',
  }[t.view];
  if (touching) for (const id of ['tuneTitle', 'tuneText']) $(id).textContent = $(id).textContent.replace('strum to', 'tap to').replace('Strum', 'Tap').replace("You don't need the frets.", 'Any fret will do.');
  $('tuneHelp').textContent = touching ? live ? 'Blue: notes sooner. Orange: notes later. Pause button: done.' : 'Pause button: cancel.' : live ? 'Blue (F): notes sooner. Orange (G): notes later. Plus (Esc): done.' : 'Plus (Esc): cancel.';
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
function quit() { cheers?.stop(); endRecording(false); game.player.stop(); const { pick } = game; game = null; view.band = null; ctx.resume(); if (stage !== chosen) newStage(); songMenu('', pick); }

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

// "You lead" has its own.
const LEAD_STATS = [
  ['In time', [['perfect', 'Perfect', 'within 20 ms'], ['slightlyEarly', 'Slightly early'], ['slightlyLate', 'Slightly late'], ['withoutStrum', 'Not scored', 'fretted ahead, or first']]],
  ['Out of time', [['tooEarly', 'Too early'], ['farEarly', 'Far too early', 'over 250 ms'], ['tooLate', 'Too late'], ['farLate', 'Far too late', 'over 250 ms']]],
];
function leadResults(e) {
  drawStats(e, LEAD_STATS);
  show('results', `${Math.floor((e.accuracy ?? 0) * 100)}% score`, [{ label: 'Play again', go: restart }, { label: 'Pick another song', go: quit }],
    farewell() + `You were typically ${Math.round((e.typicalError ?? 0) * 1000)} ms off. The music waited ${e.waited.toFixed(1)} s for you, and you jumped ${e.skipped.toFixed(1)} s ahead. Longest run in time: ${e.best}.`
    + (e.wrong ? ` Wrong notes, which count half: ${e.wrong} of ${e.notes.length}.` : '') + ' Results of this mode are not saved yet.' + withModifiers());
}
const withModifiers = () => game.mods ? ` Modifier: ${game.mods}.` : '';

function drawStats(e, stats = STATS) {
  const counts = e.breakdown, make = (tag, text, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  $('stats').replaceChildren(...stats.map(([title, rows]) => {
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

// The crowd has had enough. The score of an unfinished song isn't kept.
function booed() {
  const e = game.engine, far = Math.round(100 * e.next / e.notes.length);
  quietUntil = performance.now() + 1200;              // the player is probably still strumming
  endRecording(false);
  game.player.powerDown(); cheers.finish(0);
  $('stats').replaceChildren();
  show('results', 'Booed off the stage', [{ label: 'Try again', go: restart }, { label: 'Pick another song', go: quit }],
    `You got ${far}% of the way through. ` + (game.lead ? 'Play closer to the beat, and don\'t keep them waiting.' : 'The crowd forgives a few misses, but not many in a row.')
    + ' To play without a crowd, turn on Casual under Modifiers.');
}
const FAREWELL = { furious: 'The crowd nearly threw you out', booing: 'The crowd booed', restless: 'The crowd clapped politely', listening: 'The crowd cheered', hooked: 'The crowd went nuts' };
const farewell = () => game.crowd ? `${FAREWELL[game.crowd.mood.id]}. ` : '';

function results() {
  const e = game.engine;
  if (touching) quietUntil = performance.now() + 700;   // the player may still be tapping
  endRecording(true);
  game.player.stop();
  if (game.crowd) cheers.finish(Math.max(game.crowd.energy, game.crowd.energy > 0.4 ? 0.8 : 0)); // even a quiet crowd claps at the end
  if (game.lead) return leadResults(e);
  const pct = Math.floor(e.hits / e.notes.length * 100), off = Math.round((e.averageError ?? 0) * 1000), share = e.timingShares;
  const song = [game.pick.name, game.label, e.notes.length];
  const place = scores.add(...song, { score: Math.floor(e.score), percent: pct, streak: e.best, date: Date.now() });
  drawStats(e);
  drawScores(scores.list(...song), place);
  show('results', `${place === 1 ? 'New high score: ' : ''}${Math.floor(e.score).toLocaleString()} points`, [
    { label: 'Play again', go: restart }, { label: 'Pick another song', go: quit }],
    farewell() + `${pct}% of notes hit (${e.hits} of ${e.notes.length}). Longest streak: ${e.best}.`
    + (e.errors.length ? ` ${game.mods === 'No strumming' ? 'Frets' : 'Strums'}: ${share.early}% early, ${share.onTime}% on time, ${share.late}% late, averaging ${off ? `${Math.abs(off)} ms ${off < 0 ? 'early' : 'late'}` : 'right on time'}.` : '')
    + (e.whammyPoints >= 1 ? ` Whammy bonus: ${Math.floor(e.whammyPoints)} points.` : '') + withModifiers());
}

const input = new Input(mapping, button => {
  useTouch(false);
  if (screen === 'tuning') return tuneButton(button);
  if (screen === 'playing') {
    if (button === 5 || button === 6) game.engine.strum(now());
    if (button === 8) pause();
    return;
  }
  if (!rows.length || performance.now() < quietUntil) return;
  if (button === 5) { cursor = (cursor + rows.length - 1) % rows.length; mark(); }
  if (button === 6) { cursor = (cursor + 1) % rows.length; mark(); }
  if (button === 0) rows[cursor].go?.();
  else if (button === 1 && goBack) goBack();
  else if (button === 3) rows[cursor].adjust?.(-1);
  else if (button === 4) rows[cursor].adjust?.(1);
  else if (button === 8) screen === 'paused' ? resume() : goBack?.();
}, frets => {
  if (screen === 'playing') game.engine.setFrets(frets, now());
  if (screen === 'tuning') game.engine.setFrets(frets & 7, now()); // blue and orange move the notes
},
(source, was, held) => { if (screen === 'playing' || screen === 'tuning') telemetry.add('input', now(), { source, was, now: held }); },
position => {
  if (screen !== 'playing') return;
  game.engine.setWhammy(position, now());
  telemetry.add('whammy', now(), { position });
}, offerSetUp,
(held, pressed, ago, slid) => {
  if (screen === 'tuning' && pressed && !slid) return tuneButton(game.tuner.view === 'live' && pressed >= 8 ? pressed === 8 ? 3 : 4 : 6);
  if (screen !== 'playing') return;
  const t = now() - ago / 1000;
  if (slid) game.engine.slide(held, pressed, t);
  else pressed ? game.engine.tap(held, pressed, t) : game.engine.lift(held, t);
});
const pads = new Pads($('pads'), (...touch) => input.touch(...touch));
noZoom(() => document.body.classList.contains('pads'));
addEventListener('blur', () => { pads.clear(); input.touches = 0; });
addEventListener('pointerdown', e => useTouch(e.pointerType === 'touch'), true);
$('pause').onclick = () => { $('pause').blur(); screen === 'tuning' ? tuneButton(8) : pause(); };

// Enter strums during a song, but in menus it selects the highlighted row. This runs before Input sees the key.
addEventListener('keydown', e => {
  if (e.code !== 'Enter' || e.ctrlKey || e.altKey || e.metaKey) return;
  if (screen === 'playing' || screen === 'tuning' || !rows.length || input.waiting?.keys) return;
  if (/^(BUTTON|A|INPUT)$/.test(e.target.tagName) && !e.target.classList.contains('row')) return; // those handle it themselves
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat && performance.now() >= quietUntil) rows[cursor].go?.();
}, true);

let fromFolder = [], folderName = '', saved = [], included = []; // included: they come with the game
function listSongs() {
  songs = [...saved, ...fromFolder].sort((a, b) => a.name.localeCompare(b.name));
  songs.push(...included, demoSong);                  // the player's own songs come first
}
async function readSaved() {
  const found = [];
  for (const f of await loadSaved()) found.push(...(await findSongs([f])).songs.map(s => ({ ...s, file: f.name })));
  saved = found;
}
// Show the result of adding songs, on whichever page the player is.
function songsChanged(row, result, note = added(result)) {
  listSongs();
  if (screen === 'settings') settings(row, note);
  else if (screen === 'songs' || screen === 'main') songMenu(note, result.songs[0]);
}
const added = ({ songs: found, unreadable }) =>
  (found.length ? (found.length === 1 ? `Added "${found[0].name}".` : `Added ${found.length} songs.`) : 'No Clone Hero songs found there.')
  + (unreadable ? ` Couldn't read ${unreadable} .sng file${unreadable === 1 ? '' : 's'}.` : '');

$('folder').onchange = async e => {
  $('note').textContent = 'Looking for songs…';
  const files = [...e.target.files], result = await findSongs(files);
  e.target.value = '';
  fromFolder = result.songs; folderName = files[0]?.webkitRelativePath.split('/')[0] ?? '';
  songsChanged(0, result);
};
$('sng').onchange = e => {
  const files = [...e.target.files];
  e.target.value = '';
  addSongs(files);
};
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();                                 // otherwise the browser opens the file
  if (['main', 'songs', 'settings'].includes(screen) && e.dataTransfer.files.length) addSongs([...e.dataTransfer.files]);
});
async function addSongs(files) {
  $('note').textContent = 'Adding…';
  const result = await findSongs(files);
  let note = added(result);
  try {
    for (const f of files) if ((await findSongs([f])).songs.length) await saveSong(f);
    await readSaved();
  } catch {
    saved = [...saved, ...result.songs];
    note += " Your browser couldn't save them, so you'll need to add them again next time.";
  }
  songsChanged(1, result, note);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) screen === 'tuning' ? leaveTuning('Timing not changed.') : pause();
  if (!game && jukebox.playing) document.hidden ? ctx.suspend() : ctx.resume();
});

$('upload').onclick = () => { $('upload').blur(); pickFiles('sng'); };
$('songLinks').lastElementChild.onclick = e => e.currentTarget.blur();
$('back').onclick = () => { $('back').blur(); goBack?.(); }; // blur, so Enter doesn't go back again

// Input and rules run faster than the screen redraws, for tighter timing.
setInterval(() => {
  input.poll();
  if (screen !== 'playing' && screen !== 'tuning') return;
  const t = now();
  game.engine.update(t);
  game.player.bend(game.engine.sustains.length ? game.engine.whammy : 0);
  if (game.lead && !game.engine.done) {
    // Silence takes as long as any sound to be heard, so ask for it that much sooner.
    if (t > game.engine.notes[game.engine.next].time + Math.max(0, FLOW - game.player.delay)) game.player.hush(true);
  } else if (t > game.end) results();
  if (screen === 'playing' && game.crowd) {
    const e = game.engine;
    if (game.lead && e.next > 0 && !e.done) game.crowd.wait(t - e.notes[e.next].time, t - (game.crowdAt ?? t));
    game.crowdAt = t;
    if (t >= game.partEnds[0] - EARLY) { game.partEnds.shift(); cheers.applaud(game.crowd.energy); }
    if (game.crowd.gone) booed();
  }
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
  $('guitar').classList.toggle('on', input.connected);
  setText('pad', input.connected ? 'Guitar connected' : input.newPad ? 'New controller found' : 'Guitar not connected');
  setText('padHelp', input.connected ? '' : input.newPad ? 'Set it up in Settings > Button mapping' : 'Plug it in and press any of its buttons');

  betweenSongs();
  const forest = view.band?.where === 'forest';
  if (forest) {
    if (calm.matches && ms > 1500 && ms > settled) return;
    due = Math.max(due, ms + 1000 / 30 - 4);            // half as often as in songs: it's only a backdrop
    return view.drawBand(jukebox.playing ? jukebox.playing.player.now() - look / 1000 : ms / 1000 % 800, dt);
  }

  // In other menus and while paused nothing moves, so only draw for a moment after a change.
  const moving = screen === 'playing' || screen === 'tuning';
  const looks = [screen, input.buttons & 31, innerWidth, innerHeight, devicePixelRatio, touching].join();
  if (looks !== scene) { scene = looks; settled = ms + 500; }
  if (!moving && ms > settled) return;

  const e = game?.engine;
  const began = performance.now();
  // Draw for the moment this frame was due, not when the code got to run: steadier movement.
  const t = e ? seen() - Math.min(0.05, Math.max(0, began - ms) / 1000) : 0;
  view.draw(t, game?.tuner?.view === 'sound' ? null : e, game?.song.beats, input.buttons & 31, dt);
  if (screen === 'playing' && game.crowd) drawCrowd(game.crowd);
  if (moving) telemetry.frame(ms, performance.now() - began, now(), state);
  if (game?.lead) {
    const late = e.waiting(now()) && e.next > 0 ? now() - e.notes[e.next].time : e.last;   // counts up while waiting
    setText('score', e.accuracy === null ? '–' : Math.floor(e.accuracy * 100) + '%');
    setText('mult', late === null ? '–' : `${late <= -0.005 ? '−' : late >= 0.005 ? '+' : ''}${Math.abs(late).toFixed(2)} s`);
    setText('streak', e.waited.toFixed(1) + ' s');
    if (screen === 'playing') { drawTiming(e); drawCount(t); }
  } else if (e) {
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
useTouch(matchMedia('(pointer: coarse)').matches);
mainMenu();
requestAnimationFrame(frame);
const listed = loadIncluded().then(list => {
  const at = songs[cursor];
  included = list; listSongs();
  if (screen === 'songs') songMenu('', at);
}).catch(() => {});                                   // offline: the song made in code still works
const kept = readSaved().then(() => { listSongs(); if (screen === 'songs') songMenu(); if (screen === 'settings') settings(cursor); }).catch(() => {});
Promise.all([listed, kept]).then(() => { songsKnown = true; });
