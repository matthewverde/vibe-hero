# Vibe Hero

A five-fret guitar rhythm game that runs in the browser. It is a static site with
no build step, and it plays Clone Hero songs (`.sng` files, or folders with `.chart` or
`.mid` plus audio) straight from the player's computer. Nothing is uploaded. Added `.sng`
files are remembered in that browser; folders have to be picked again each visit.

## Run it

Double-click `play.bat`, or run `py serve.py`, then open http://127.0.0.1:8123.
It needs a web server because browsers won't load JavaScript modules from `file://`.

## Test it

`npm test` (Node 20 or newer) checks the chart reader and the game rules.

`py -m unittest discover tests` checks the debugging tools below.

## Check a downloaded song

Drag a `.sng` file or a song folder onto `check_song.bat`. It scans with Windows Defender,
looks inside for anything that doesn't belong in a song, and checks that every note can be
hit. It only reads the file. It needs Node.

## Practice and debugging with an AI assistant

When the game runs through `serve.py`, it records each song: frame times, hits, misses, the
input the game saw, and how busy the computer was (including the names of the three busiest
programs). On Windows, `serve.py` also reads the Pico guitar adapter directly (never the
keyboard), so the two can be compared. Songs with at least 10 notes played are saved in
`runs/`, which Git ignores; delete files there to forget them. The public site records nothing.

`tools/mcp_server.py` offers this to an assistant over MCP. Claude Code finds it through
`.mcp.json` when started in this folder. The last two tools need Song Maker, a separate project, in a folder
called `song-maker` next to this one (or set `SONG_MAKER` to where it is).

| Tool | Answers |
|---|---|
| `practice` | What should I practise in this song, and am I improving? |
| `run_history` | How did my past runs go? |
| `note_results`, `explain_misses` | How did that run go, and why did I miss those notes? |
| `replay` | How would that run score with different rules? |
| `screenshot` | What did the game look like at 1:23? |
| `game_status` | What's happening right now? |
| `performance` | Did it stutter, and was the computer busy? |
| `guitar_check` | Is the guitar getting through? |
| `make_song` | Can you make a song from this file or YouTube link? |
| `download_audio` | Can you save the sound of this video? |
| `check_song` | Is this download safe and playable? |
| `compare_inputs`, `input_log`, `timing_test` | Is input being lost or delayed? |

## Publish it

Run `npm run stamp` after changing anything in `src/`, then commit and push. This stops
browsers mixing the new page with old cached scripts. `npm test` fails if you forget.

## Code

| File | Job |
|---|---|
| `src/engine.js` | Game rules: hits, misses, hammer-ons, sustains, score |
| `src/lead.js` | The rules of "You lead", where the song waits for the player |
| `src/crowd.js`, `src/cheers.js`, `src/shouts.js` | The crowd of a Live Show: its mood, its sound, and where each shout is in `sounds/shouts.mp3` |
| `sounds/` | The crowd's sounds, and where they come from |
| `src/band.js`, `dinos.js`, `shots.js` | The band behind the notes: its stage and garage, the four dinosaurs, and the camera's shots |
| `src/forest.js`, `scenery.js` | The forest and volcano where the band plays behind the menus, and helpers for building places |
| `src/jukebox.js` | Plays random songs in the menus |
| `src/pace.js` | Chooses how many frames a second to draw, up to 120, and draws less on slow devices |
| `src/practice.js` | Splits songs into parts to practice, and finds the one that went worst |
| `src/stretch.js` | Slows music down without lowering its pitch |
| `src/touch.js` | The frets on a touchscreen |
| `src/stone.js` | Draws the menu's buttons as cracked stone tablets |
| `src/modifiers.js` | Optional twists picked before a song, such as "No strumming" |
| `src/notation.js`, `sheet.js` | Writes a chart as sheet music, and draws it for "You lead" |
| `src/chart.js` | Reads `.chart`, `.mid` and `song.ini` |
| `src/sng.js` | Unpacks `.sng` files |
| `src/saved.js` | Remembers added `.sng` files in the browser |
| `src/blurbs.js` | The tips, facts and quotes on the main menu |
| `src/scores.js` | Remembers the best five scores for each song and difficulty in the browser |
| `src/stars.js` | Gives finished songs up to five stars |
| `src/career.js` | Achievements, and the amber that songs earn |
| `src/shop.js`, `outfits.js` | What the band can wear, and what it looks like |
| `src/maker.js`, `tools/maker.py` | "Make a song": turns a sound file or YouTube link into a song with Song Maker. Only when the game runs from `serve.py` |
| `src/library.js` | Finds songs and their audio in a chosen folder |
| `src/audio.js` | Plays the audio and provides the game clock |
| `src/input.js` | Guitar and keyboard |
| `src/mapping.js` | Which button and key does what |
| `src/views.js` | Lists the views to choose from under Settings > View |
| `src/render.js` | Draws the classic highway with Three.js; the other views extend it |
| `src/blocks.js`, `pile.js` | The falling blocks view, and its pile of missed notes |
| `src/road.js` | The rolling road view: plans a road from the song and bends the picture along it |
| `src/orbit.js` | The orbit view: wraps the highway around a spinning record |
| `src/constellation.js`, `phrases.js` | The constellation view, and how songs are split into phrases for it |
| `src/demo.js` | The built-in song that's made in code |
| `src/included.js`, `songs/` | The other songs that come with the game (AI-generated), downloaded when picked |
| `src/listen.js` | Finds the strum and whammy bars of unfamiliar controllers |
| `src/tune.js` | The timing test, which matches picture, sound and strums |
| `src/telemetry.js` | Reports to `serve.py` for debugging, on this computer only |
| `src/main.js` | Menus, and ties everything together |
| `tools/telemetry.py`, `history.py` | Records songs, answers questions about them, and saves them |
| `tools/practice.py` | Finds weak spots |
| `tools/guitar.py`, `load.py` | Read the guitar and the computer's load through Windows |
| `tools/replay.js`, `song_tools.mjs`, `shot.html` | Replays, song checks and screenshots, using the game's own code |

The Raspberry Pi Pico guitar adapter (USB vendor ID `2E8A`) works straight away. Other
controllers are set up step by step the first time you press a button on them, and can be changed under Settings > Button mapping. The whammy bar bends the guitar and earns up to
25% more points on held notes while it moves. Star power isn't supported yet.

Three.js is included in `vendor/` under its MIT licence.
