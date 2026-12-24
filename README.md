# Fret game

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

## Debugging with an AI assistant

When the game runs through `serve.py`, it records each song: frame times, hits, misses and
the input the game saw. On Windows, `serve.py` also reads the Pico guitar adapter directly
(never the keyboard), so the two can be compared. The last five songs are kept in memory
only, and the public site records nothing.

`tools/mcp_server.py` offers this to an assistant over MCP. Claude Code finds it through
`.mcp.json` when started in this folder. Tools: `game_status`, `performance`,
`note_results`, `explain_misses`, `compare_inputs`, `timing_test`, `input_log`.

## Publish it

Run `npm run stamp` after changing anything in `src/`, then commit and push. This stops
browsers mixing the new page with old cached scripts. `npm test` fails if you forget.

## Code

| File | Job |
|---|---|
| `src/engine.js` | Game rules: hits, misses, hammer-ons, sustains, score |
| `src/chart.js` | Reads `.chart`, `.mid` and `song.ini` |
| `src/sng.js` | Unpacks `.sng` files |
| `src/saved.js` | Remembers added `.sng` files in the browser |
| `src/library.js` | Finds songs and their audio in a chosen folder |
| `src/audio.js` | Plays the audio and provides the game clock |
| `src/input.js` | Guitar and keyboard |
| `src/render.js` | Draws the highway with Three.js |
| `src/demo.js` | The built-in song |
| `src/tune.js` | The timing test, which matches picture, sound and strums |
| `src/telemetry.js` | Reports to `serve.py` for debugging, on this computer only |
| `src/main.js` | Menus, and ties everything together |

The only controller recognised so far is the Raspberry Pi Pico guitar adapter
(USB vendor ID `2E8A`). Star power and whammy effects aren't supported yet.

Three.js is included in `vendor/` under its MIT licence.
