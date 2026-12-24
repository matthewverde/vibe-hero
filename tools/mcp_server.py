"""MCP server (stdio) that lets an AI assistant inspect the locally running game, and make songs for it.

Recorded songs come from serve.py at 127.0.0.1:8123, so start the game first (play.bat).
Replays and song checks also need Node. Screenshots need Edge or Chrome.
Making songs needs Song Maker, see song_maker.py. Nothing else needs any packages.
"""
import base64
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tools import guitar, song_maker  # noqa: E402
from tools.check_song import Problem, check, node  # noqa: E402

GAME = os.environ.get("VIBE_HERO_URL", "http://127.0.0.1:8123")
RUN = {"run": {"type": "integer", "minimum": 0, "description": "Which recorded run: 0 = latest, 1 = the one before, and so on. run_history lists them."}}
SONG = {"song": {"type": "string", "description": "Part of a song's name"}}


def limit(default):
    return {"limit": {"type": "integer", "minimum": 1, "maximum": 1000, "description": f"Most rows to return (default {default})"}}


def ask(query, args):
    try:
        with urllib.request.urlopen(f"{GAME}/debug/{query}?{urllib.parse.urlencode(args)}", timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise Problem(e.read().decode("utf-8", "replace"))
    except OSError:
        raise Problem("The game isn't running on this computer. Start it with play.bat, then play a song.")


def recording(args):
    found = ask("recording", {"run": args.get("run", 0)})
    if "info" not in found:
        raise Problem(found.get("message", "No recording"))
    if not found["info"].get("notes"):
        raise Problem("That run was a timing test, not a song.")
    return found


def replay(args):
    found = recording(args)
    rules = {new: args[old] / scale for old, new, scale in (("hit_window_ms", "window", 1000), ("strum_leniency_ms", "strumLeniency", 1000)) if old in args}
    if "hammer_ons_need_streak" in args:
        rules["hammerOnsNeedStreak"] = args["hammer_ons_need_streak"]
    out = node("replay", data={"recording": found, "rules": rules, "shift": args.get("shift_ms", 0) / 1000})
    s = found["summary"]
    return {"song": s["song"], "id": s["id"], "asPlayed": {k: s[k] for k in ("hits", "notesPlayed", "hitPercent", "bestStreak", "overstrums", "score")}, **out,
            "note": "Compare changedRules with sameRules. sameRules should be very close to asPlayed; if not, the rules or the run's settings have changed since. "
                    "A player might also have played differently under other rules."}


def browser():
    folders = [os.environ.get(k) for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    places = [pathlib.Path(f) / p for p in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe") for f in folders if f]
    places += [pathlib.Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")]
    found = next((str(p) for p in places if p.exists()), None) or shutil.which("google-chrome") or shutil.which("chromium")
    if not found:
        raise Problem("Screenshots need Edge or Chrome.")
    return found


def screenshot(args):
    recording(args)                                   # a clear message if there's nothing to draw
    page = f"{GAME}/tools/shot.html?" + urllib.parse.urlencode({"run": args.get("run", 0), "at": args["time"]})
    # A separate, temporary profile: never touches the player's own browser.
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        image = pathlib.Path(folder) / "shot.png"
        try:
            subprocess.run([browser(), "--headless=new", f"--screenshot={image}", f"--user-data-dir={folder}/profile", "--window-size=1280,800", "--hide-scrollbars",
                            "--no-first-run", "--disable-extensions", "--mute-audio", "--virtual-time-budget=4000", page],
                           stdin=subprocess.DEVNULL, capture_output=True, timeout=40)
        except subprocess.TimeoutExpired:
            raise Problem("The browser took too long to draw the picture.")
        if not image.exists():
            raise Problem("The browser didn't produce a picture.")
        return {"type": "image", "data": base64.b64encode(image.read_bytes()).decode(), "mimeType": "image/png"}


TOOLS = {   # name: (query for serve.py, or a function; description; arguments; required arguments)
    "game_status": ("status", "Current or last song: position, score, streak, hits, misses, and whether the guitar is being recorded.", RUN),
    "run_history": ("history", "Every recorded song, newest first: date, hit percentage, best streak, score. Gives the run numbers the other tools take.", {**SONG, **limit(20)}),
    "practice": ("practice", "What to practise in a song: the parts, fret changes and kinds of note where the most hits are lost, timing habits, and progress over time.",
                 {**SONG, "runs": {"type": "integer", "minimum": 1, "maximum": 8, "description": "How many recent runs to combine (default 3)"}}),
    "note_results": ("notes", "Hits, misses, overstrums, whether strums tend to be early or late, and a suggested timing offset.", RUN),
    "explain_misses": ("misses", "Why each missed note was missed, judged from the guitar input Windows recorded: wrong frets, early, late, no strum, or a game fault.", {**limit(40), **RUN}),
    "replay": (replay, "Plays a recorded run's input through the game's rules again with some rules changed, and compares the results. Useful before changing how the game judges notes.",
               {"hit_window_ms": {"type": "number", "minimum": 10, "maximum": 200, "description": "How far from a note a strum still counts (normally 70)"},
                "strum_leniency_ms": {"type": "number", "minimum": 0, "maximum": 200, "description": "How long a strum waits for the right frets (normally 50)"},
                "hammer_ons_need_streak": {"type": "boolean", "description": "Whether a mistake means the next note must be strummed (normally true)"},
                "shift_ms": {"type": "number", "minimum": -200, "maximum": 200, "description": "Move all input later (positive) or earlier (negative)"}, **RUN}),
    "screenshot": (screenshot, "A picture of the game at a moment in a recorded run, showing the notes, held frets, score and timing at that point.",
                   {"time": {"type": "number", "minimum": 0, "description": "Song time in seconds"}, **RUN}, ["time"]),
    "performance": ("performance", "Frame rate and frame times, the worst stutters with how busy the computer was at that moment, the graphics chip and resolution.", RUN),
    "compare_inputs": ("compare", "Compares guitar input recorded by Windows with what the game saw: lost or extra presses, and lag.", RUN),
    "input_log": ("inputs", "Raw timeline of input changes from both Windows and the game, by song time in seconds.",
                  {"from": {"type": "number", "description": "Start, in song seconds"}, "to": {"type": "number", "description": "End, in song seconds"}, **limit(200), **RUN}),
    "timing_test": ("timing", "Results of the Tune timing screen: strums to sound alone and picture alone, the gap between them, and the browser's audio delay. Audio delay is recorded for songs too.", RUN),
    "guitar_check": (lambda args: guitar.check(min(20, max(1, args.get("seconds", 5)))),
                     "Whether the guitar is plugged in and getting through, which buttons were pressed and how far the whammy bar moved during the check. Works without the game. To test them, ask the player to press everything while it runs.",
                     {"seconds": {"type": "number", "minimum": 1, "maximum": 20, "description": "How long to watch (default 5)"}}),
    "check_song": (lambda args: check(args["path"]), "Whether a downloaded song looks safe and playable: a Windows Defender scan, anything inside that doesn't belong, difficulties and note counts, and whether every note can be hit. Only reads the file.",
                   {"path": {"type": "string", "description": "Full path to a .sng file, or a folder holding one song"}}, ["path"]),
    "make_song": (song_maker.make, "Makes a playable .sng song, with notes for every difficulty, from a music file or a YouTube link. Takes about 10 seconds. Saves it in Song Maker's songs folder, and never replaces a file.",
                  {"source": {"type": "string", "description": "Full path to a sound or video file, or a link to one YouTube video of up to 15 minutes"},
                   "guitar": {"type": "string", "description": "Full path to a recording of only the guitar, if there is one. The source must then be everything else. Gives better notes."},
                   "name": {"type": "string", "description": "The song's title, if the one from the file or video isn't right"},
                   "artist": {"type": "string", "description": "Who made it, likewise"}}, ["source"]),
    "download_audio": (song_maker.download, "Saves only the sound of a YouTube video as an mp3, in Song Maker's downloads folder. Not needed before make_song, which takes links itself.",
                       {"link": {"type": "string", "description": "Link to one YouTube video of up to 15 minutes"}}, ["link"]),
}
WRITES = {"make_song", "download_audio"}   # these save files; all others only look


def call(name, args):
    source, _, props, *required = TOOLS[name]
    try:
        for r in required[0] if required else ():
            if r not in args:
                raise Problem(f"Missing argument: {r}")
        args = {k: v for k, v in args.items() if k in props}
        out = source(args) if callable(source) else ask(source, args)
    except Problem as e:
        return {"content": [{"type": "text", "text": str(e)}], "isError": True}
    except Exception as e:                            # one bad call mustn't end the server
        return {"content": [{"type": "text", "text": f"{type(e).__name__}: {e}"}], "isError": True}
    return {"content": [out if out.get("type") == "image" else {"type": "text", "text": json.dumps(out, indent=1)}], "isError": False}


def handle(method, params):
    if method == "initialize":
        return {"protocolVersion": params.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}},
                "serverInfo": {"name": "vibe-hero", "version": "2.1.0"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [{"name": n, "description": d, "inputSchema": {"type": "object", "properties": p, "required": r[0] if r else []},
                           "annotations": {"readOnlyHint": False, "destructiveHint": False, "openWorldHint": True} if n in WRITES else {"readOnlyHint": True}} for n, (_, d, p, *r) in TOOLS.items()]}
    if method == "tools/call" and params.get("name") in TOOLS:
        return call(params["name"], params.get("arguments") or {})
    return None


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if "id" not in msg or "method" not in msg:
            continue     # notifications need no answer
        result = handle(msg["method"], msg.get("params") or {})
        reply = {"result": result} if result is not None else {"error": {"code": -32601, "message": "Unknown method or tool"}}
        print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], **reply}), flush=True)


if __name__ == "__main__":
    main()
