// The music behind the menus: random songs, one after another, quieter than while playing.
import { Player, ctx } from './audio.js';

const LOUD = 0.35, TRIES = 5;

export class Jukebox {
  playing = null;                      // { pick, song, notes, stems, player } while there's music
  #turn = 0; #heard = new Set();       // songs aren't repeated until all have been played
  // list(): the songs to pick from. makePlayer and random are for tests.
  constructor(list, makePlayer = (stems, shift) => new Player(stems, shift, 0.6, false, LOUD), random = Math.random) { Object.assign(this, { list, makePlayer, random }); }

  // Call it whenever there should be music. Does nothing if there is, or if some is on its way.
  async start() {
    if (this.on) return;
    this.on = true;
    const turn = ++this.#turn;
    for (let i = 0; i < TRIES && turn === this.#turn; i++) {
      const pick = this.#next();
      if (!pick) break;
      try {
        const song = await pick.loadChart(), stems = await pick.loadStems(song);
        if (turn !== this.#turn) return;                       // the player started a song meanwhile
        const notes = song.tracks.Expert ?? Object.values(song.tracks).at(-1) ?? [];
        this.playing = { pick, song, notes, stems, player: this.makePlayer(stems, song.audioShift) };
        return;
      } catch { /* a broken song: try another */ }
    }
  }
  #next() {
    const all = this.list(), key = s => `${s.name}\n${s.artist}`;
    let left = all.filter(s => !this.#heard.has(key(s)));
    if (!left.length) { this.#heard.clear(); left = all.filter(s => s !== this.last || all.length === 1); }
    const pick = left[Math.floor(this.random() * left.length)];
    if (pick) { this.#heard.add(key(pick)); this.last = pick; }
    return pick;
  }

  // Goes on to another song once this one is over.
  update() { if (this.playing && this.playing.player.now() > this.playing.player.duration + 1) { this.stop(); this.start(); } }

  stop() { this.#turn++; this.on = false; this.playing?.player.fadeOut(); this.playing = null; }
}
export const canPlay = () => ctx.state === 'running';
