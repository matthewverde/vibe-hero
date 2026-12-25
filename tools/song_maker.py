"""Runs Song Maker, a separate project that turns music into songs for the game.

It's looked for in a folder called song-maker next to this one, or wherever SONG_MAKER points.
"""
import json
import os
import pathlib
import subprocess
import sys

from tools.check_song import ROOT, Problem, node


def wanted():
    return pathlib.Path(os.environ.get("SONG_MAKER") or ROOT.parent / "song-maker")


def home():
    """Its folder, or None if it isn't there."""
    return wanted() if (wanted() / "make_song.py").is_file() else None


def run(source, *options, timeout=240):
    if not home():
        raise Problem(f"Song Maker isn't at {wanted()}. Set SONG_MAKER to its folder.")
    if source.startswith("-"):
        raise Problem("That isn't a file or a link.")
    try:
        done = subprocess.run([sys.executable, str(home() / "make_song.py"), "--json", *options, source], stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout,
                              creationflags=getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0))    # somebody may be playing meanwhile
        out = json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise Problem("That took over 4 minutes, so it was stopped.")
    except ValueError:
        raise Problem("Song Maker failed: " + done.stderr.decode("utf-8", "replace").strip()[-500:])
    if "error" in out:
        raise Problem(out["error"])
    return out


def is_link(text):
    return text.lower().startswith(("http://", "https://"))


def make(args):
    source, options = args["source"].strip(), []
    for path in [args.get("guitar"), None if is_link(source) else source]:
        if path and not pathlib.Path(path).is_absolute():
            raise Problem("Give the full path to the music file, or a YouTube link starting with https://.")
    if args.get("guitar"):
        if is_link(source):
            raise Problem("A separate guitar recording only works with a music file, not a link.")
        options.append("--guitar=" + args["guitar"])
    options += [f"--{key}={args[key]}" for key in ("name", "artist") if args.get(key)]
    out = run(source, *options)
    found = node("check", out["path"])
    return {**out, "name": found.get("name"), "artist": found.get("artist"), "lastNoteSeconds": found.get("lastNoteSeconds"), "playable": found["playable"], "problems": found["problems"],
            "next": 'To play it, the player clicks "Upload a song" in the game and picks this file. The notes are a first draft made by a program.'}


def download(args):
    return run(args["link"].strip(), "--sound-only")
