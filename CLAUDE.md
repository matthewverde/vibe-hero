# Vibe Hero

Browser guitar game that plays Clone Hero songs. Plain JavaScript modules and Three.js, no build
step and no npm dependencies. See `README.md` for what each file does and for the debugging tools.

- Live: https://matthewverde.github.io/vibe-hero/ (GitHub Pages serves `main`, so **pushing to main publishes**)
- The guitar adapter's firmware is a separate project: https://github.com/matthewverde/guitar-hero-mcu
- The game was first called "fret-game", and a local folder may still have that name.

## Working on it

- Run: `py serve.py --no-open`, then http://127.0.0.1:8123. Restart it only after Python changes, and
  not in the middle of a song (`/debug/status` shows `live`). For anything else, refresh the page.
- After any change in `src/`: `npm run stamp`, or browsers mix old and new scripts and a test fails.
- Test: `npm test` and `py -m unittest discover tests`. For menu, input or drawing changes, also try it
  in a real browser with a simulated controller (replace `navigator.getGamepads`) and look at a screenshot,
  and with the keyboard: Enter selects in menus but strums in songs.
- Block `**/debug/**` requests in browser tests against `serve.py`, or they get saved in the player's `runs/`.
- Publishing: ask first. Afterwards, wait for the new stamp to appear on the live site (GitHub may
  cache pages for 10 minutes) and check it there.

## Don't break

- **The Pico guitar must always work with no setup.** It is recognized by USB vendor ID `2E8A`: buttons
  0-4 frets, 5 strum up, 6 strum down, 7 minus, 8 plus, and axis 2 for whammy (-1 resting, 1 full).
  `tests/input.test.js` covers this. Other controllers get the step-by-step setup.
- Settings, scores and songs are kept in the player's browser (localStorage and IndexedDB). Keep
  reading data saved by older versions.
- Songs never leave the player's computer. Don't commit or publish song files; they're copyrighted. The only exception is `songs/`:
  songs generated for the game, which are ours to share. Credit how they were made in `songs/README.md`.
- The public site records nothing. Telemetry is only for `serve.py` on this computer.
- Both repositories are public: no personal details, email addresses or local paths.

## Design decisions

- Drawing tops out at 120 fps, always in whole refreshes of the screen (72 on 144 Hz), as uneven steps look worse than fewer. The band gets 60 at most.
  `src/pace.js` steps down when a device can't keep up: 60, band at 30, fewer pixels, and then 30 for everything. It remembers that, and tries higher again after
  finished songs. If 30 is still too much, it pauses once to offer turning off the band. It stops when nothing moves (paused, and menus without the band). Before that, an idle
  menu kept the GPU busy, so the band in the menus is drawn at 30 fps. Input and rules run on their own 4 ms timer.
- Views (`src/views.js`) change only the picture, never rules, timing or scores. They extend `Renderer` and
  share its note drawing. Its constructor calls `build()`, so set a view's options there, not in class
  fields, and don't call `#private` methods from it (neither exists yet, and it crashes).
- Rolling road: it never bends near the frets, and no hill may hide notes (`tests/views.test.js`).
- "You lead" (`src/lead.js`) is a separate mode: the song waits until something is strummed. Timing is scored, and
  wrong frets count half but still move the song on (the player's wish: a wrong note beats no note). So do failed hammer-ons. Notes
  up to 70 ms off don't interrupt the music, or it would stutter. Strums over 0.75 s early are ignored, because
  jumping further felt awkward. There's no failing except in a Live Show. It always shows still sheet music (`sheet.js`): after the count-in, nothing may approach
  or count down to a note, because reading the timing from the note values is the point. Its results aren't saved or recorded: the tools and high scores assume the normal rules.
- Practice (`src/practice.js`) repeats one part of a song in the garage, without a crowd. Green alone starts it again, so "Play it again" must stay the first choice.
  Its results aren't saved or recorded, like those of "You lead". After a normal run the results offer the part with the largest share of misses, which is also remembered (localStorage `hardest`).
  Slowing down makes chart time itself run slower (`player.speed`), so every view and the band slow down too. Timing windows and errors are scaled back to real time.
  Any amount of real time taken off chart time must be multiplied by `player.speed`, as in `now()`.
- Live Show (`src/crowd.js`) is the default. The Casual modifier turns it off, and then a song can't be failed. The crowd follows the last 25 notes or so.
  A lone miss hardly matters, but misses close together count more and more, until they end the song
  (about 17 in a row). Hammer-ons lost only because of the miss before them don't add up. Notes score the same, so high scores are shared, but only finished songs count.
  The better the playing, the quieter the crowd, as cheering during the music was distracting. A faint murmur stays, because silence felt empty.
  When a part of the song ends, cheering swells and fades like a bell curve over 5 to 11 seconds. A quick burst felt abrupt.
  The worse, the louder: people chat instead of listening, and then boo. Shouts are rare during the music: more often was distracting.
  Its sounds (`sounds/`) are real recordings that are free to use, plus generated shouts over them. A crowd made in code sounded like cars.
  Only add sounds with a licence that allows it, and credit them in `sounds/README.md`.
- The band (`src/band.js`) is four dinosaurs: T-rex guitar, troodon vocals, pachycephalosaurus drums, utahraptor bass. They play on a stage with a dark
  crowd in a Live Show, and in a garage in Casual. It's meant to look like a Nintendo 64 game, so it's drawn 300 lines high and stretched, which also keeps it cheap.
  It only decorates, and stays dimmer than the notes; Settings > Band turns it off. Lights slide between colours and never flash, as flashing can
  cause seizures. Close-ups stay beside the road (`aim`), and the road's far end fades into the band's picture (`dissolve` in `render.js`).
  Between songs it plays random songs (`src/jukebox.js`) in a forest with an erupting volcano (`src/forest.js`), at less than half the volume. The menu is
  then at the left, so that the band can be seen. Pages where the notes' picture matters, such as View, show that instead. Sound can only start after a click or key press.
  "You lead" has no band: a drummer about to hit something would show when to play.
- Touchscreens (`src/touch.js`): a tap is a fret and a strum in one, judged by `tap` and `lift` in the engines. Fingers of a chord may land
  up to 80 ms apart, a finger still lifting from the last note is ignored, and lifting plays nothing. Sliding to another
  fret (`slide`) plays hammer-ons and pull-offs, but never strums. The pads show when the last
  thing used was a finger, and the picture shrinks to fit above them (use `size` in views, not the window's). Upright, lanes line up with the pads.
- Stars (`src/stars.js`) go by the share of the best possible score, never of notes alone, so streaks count. Limits come from simulated players; five stars is
  about 96% of the notes. Older scores get theirs when the song's difficulty list opens. Changing the limits doesn't change stars already saved.
- Achievements and amber (`src/career.js`, localStorage `career`) are only for fun: amber buys looks for the band (`src/shop.js`, drawn in `src/outfits.js`), never anything
  that changes playing or scores, and never costs real money. Item and achievement ids are saved, so don't rename them. Moving through the shop tries things on; buying takes two presses.
  Finished songs of any kind pay, practice and "You lead" only through achievements. The shop shows the band even when Settings > Band is off.
- "Make a song" (`src/maker.js`, `tools/maker.py`) runs Song Maker, a separate private project, through `serve.py`, so it's hidden on the public site and nothing is sent there.
  It takes a sound file or a YouTube link (only those sites), one at a time, and deletes the music afterwards. Songs go to the browser's storage like uploaded ones.
- Modifiers (`src/modifiers.js`) change the notes and pass rules to the engine, in both modes. They last for the session
  (sessionStorage), and their high scores are separate (`Expert + No strumming`), as an easier run shouldn't beat a normal one.
  A yellow label shows them during songs: the player once forgot one was on and thought chords were broken.
  With "No strumming", views draw no hammer-on lines (`plain`): every note would have one, and repeated notes would look held.
- Hammer-on lines between notes are thin and coloured. Brighter or thicker ones were distracting, or
  looked like held notes.
- The timing meter shows shares of the last 30 notes, not seconds, because note density varies.
- Back is an arrow at the top left, not a row in the list. Red and Esc also go back. Pages that delete
  something start on the safe choice.
- Browsers only open file pickers after a mouse click or key press, never from a guitar button.
- Main menu texts (`src/blurbs.js`): 25 words at most, 15 seconds each, shuffled on every visit. Check
  quotes and facts against a source; many famous music quotes are misattributed.
- After a mistake, the next hammer-on must be strummed (`hammerOnsNeedStreak`). This is deliberate.

## Not tested yet

A real phone or tablet (only emulated), a real Mac, and real guitars other than the Pico one (such as CRKD).
