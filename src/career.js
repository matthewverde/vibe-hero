// Achievements, amber (the money for dressing up the band) and what has been bought, remembered in this browser only.
import { findItem, MEMBERS } from './shop.js';

// Harder levels pay more per star. Modifiers that make it easier halve it.
const PER_STAR = { 'Super Easy': 5, Easy: 10, Medium: 14, Hard: 18, Expert: 25 };
export const pay = ({ stars, difficulty, modified, full }) => Math.round(stars * (PER_STAR[difficulty] ?? 10) * (modified ? 0.5 : 1)) + (full ? 50 : 0);

const TOUR = 9;                                        // not all of them, or new songs would move the goal away
// done(run, c): run is what just happened, { kind, ... }. c counts everything so far.
const song = check => (run, c) => run.kind === 'song' && check(run, c);
const reach = (id, name, about, amber, count, goal) => ({ id, name, about, amber, goal, has: c => c[count] ?? 0, done: (_, c) => (c[count] ?? 0) >= goal });
export const ACHIEVEMENTS = [
  { id: 'first', name: 'First gig', about: 'Finish a song in front of a crowd.', amber: 25, done: song(r => r.live) },
  { id: 'garage', name: 'Garage band', about: 'Finish a song with Casual on.', amber: 25, done: song(r => !r.live) },
  { id: 'extinct', name: 'Extinction event', about: 'Get booed off the stage.', amber: 25, done: r => r.kind === 'booed' },
  { id: 'comeback', name: 'Comeback', about: 'Win back a booing crowd and leave it cheering.', amber: 100, done: song(r => r.live && r.lowest < 0.38 && r.energy >= 0.6) },
  { id: 'loved', name: 'Crowd favorite', about: 'End a song with the crowd hooked.', amber: 50, done: song(r => r.mood === 'hooked') },
  { id: 'streak50', name: 'Warming up', about: 'Hit 50 notes in a row.', amber: 25, done: song(r => r.streak >= 50) },
  { id: 'streak100', name: 'On fire', about: 'Hit 100 notes in a row.', amber: 50, done: song(r => r.streak >= 100) },
  { id: 'streak250', name: 'Eruption', about: 'Hit 250 notes in a row.', amber: 150, done: song(r => r.streak >= 250) },
  { id: 'streak500', name: 'Meteor strike', about: 'Hit 500 notes in a row.', amber: 300, done: song(r => r.streak >= 500) },
  { id: 'five', name: 'Five stars', about: 'Earn five stars on any song.', amber: 75, done: song(r => r.stars >= 5) },
  { id: 'fiveExpert', name: 'Apex predator', about: 'Earn five stars on Expert.', amber: 200, done: song(r => r.stars >= 5 && r.difficulty === 'Expert') },
  { id: 'full', name: 'Not a scratch', about: 'Hit every note of a song in one streak.', amber: 200, done: song(r => r.full) },
  { id: 'timing', name: 'Living metronome', about: 'Hit 75% of the notes in a song within 20 ms.', amber: 100, done: song(r => r.notes >= 100 && r.perfect / r.notes >= 0.75) },
  { id: 'expert', name: 'No training wheels', about: 'Finish a song on Expert.', amber: 50, done: song(r => r.difficulty === 'Expert') },
  { id: 'twist', name: 'Playing with a twist', about: 'Finish a song with a modifier that changes the notes or rules.', amber: 25, done: song(r => r.modified) },
  { id: 'lead', name: 'Band leader', about: 'Finish a song in "You lead".', amber: 50, done: r => r.kind === 'lead' },
  { ...reach('songs10', 'Setlist', 'Finish 10 different songs.', 100, 'different', 10) },
  { id: 'tour', name: 'World tour', about: 'Earn three stars on nine of the songs that come with the game.', amber: 250, goal: TOUR, has: c => c.toured ?? 0, done: (_, c) => (c.toured ?? 0) >= Math.min(TOUR, c.tourSize || TOUR) },
  { ...reach('notes1k', 'Sore fingers', 'Hit 1,000 notes.', 50, 'notes', 1000) },
  { ...reach('notes10k', 'Claws of steel', 'Hit 10,000 notes.', 250, 'notes', 10000) },
  { ...reach('practice10', 'Homework', 'Practice parts of songs 10 times.', 50, 'practiced', 10) },
  { id: 'evolve', name: 'Evolution', about: 'Hit 90% of a part at full speed after practicing it slower.', amber: 100, done: r => r.kind === 'practice' && r.speed === 100 && r.percent >= 90 && r.slower },
  { id: 'maker', name: 'Songwriter', about: 'Turn your own music into a song with Song Maker.', amber: 75, done: r => r.kind === 'made' },
  { id: 'dressed', name: 'Dressed to kill', about: 'Give every member of the band something new to wear.', amber: 100, done: (_, c) => c.dressed >= 4 },
];

const BACK_PAY = 25, MOST_BACK_PAY = 500;

export class Career {
  // scores: from before this existed. They earn some amber to start with.
  constructor(storage, scores = {}) {
    this.storage = storage;
    let saved = null;
    try { saved = JSON.parse(storage.getItem('career')); } catch { /* damaged or blocked: start again */ }
    this.data = { amber: 0, done: {}, count: {}, played: {}, owned: [], worn: {}, ...saved };
    this.backPay = saved ? 0 : Math.min(MOST_BACK_PAY, BACK_PAY * Object.values(scores).filter(l => l.length).length);
    if (!saved) { this.data.amber = this.backPay; if (this.backPay) this.save(); }
  }
  save() { try { this.storage.setItem('career', JSON.stringify(this.data)); } catch { /* still kept until the page closes */ } }
  get amber() { return this.data.amber; }
  get worn() { return this.data.worn; }

  // Something happened. Returns { amber: earned by playing, unlocked: [achievements] }.
  // tour: names of the songs that come with the game.
  add(run, tour = []) {
    const { count: c, played, done } = this.data;
    let amber = 0;
    if (run.kind === 'song') {
      amber = pay(run);
      played[run.song] = Math.max(played[run.song] ?? 0, run.stars);
      c.notes = (c.notes ?? 0) + run.hits;
    }
    if (run.kind === 'practice') c.practiced = (c.practiced ?? 0) + 1;
    c.different = Object.keys(played).length;
    c.dressed = Object.keys(MEMBERS).filter(who => Object.values(this.data.worn[who] ?? {}).some(Boolean)).length;
    if (tour.length) { c.tourSize = tour.length; c.toured = tour.filter(name => played[name] >= 3).length; }
    const unlocked = ACHIEVEMENTS.filter(a => !done[a.id] && a.done(run, c));
    for (const a of unlocked) { done[a.id] = Date.now(); this.data.amber += a.amber; }
    this.data.amber += amber;
    this.save();
    return { amber, unlocked };
  }

  has(slot, id) { return this.data.owned.includes(`${slot}:${id}`); }
  buy(slot, id) {
    const item = findItem(slot, id);
    if (!item || this.has(slot, id) || item.price > this.data.amber) return false;
    this.data.amber -= item.price; this.data.owned.push(`${slot}:${id}`); this.save();
    return true;
  }
  // id: null for the usual look.
  wear(who, slot, id) {
    if (id && !this.has(slot, id)) return;
    this.data.worn[who] = { ...this.data.worn[who], [slot]: id };
    this.save();
  }
}
