"""Checks whether a downloaded song looks safe and playable.

Drag a .sng file or a song folder onto check_song.bat, or run:
    py tools/check_song.py <path>

It scans with Windows Defender, then looks inside for anything that doesn't belong in a
song. It only reads: nothing is unpacked to disk, run, changed or deleted.
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Problem(Exception):
    pass


def node(*args, data=None):
    """Run song_tools.mjs, which uses the game's own code."""
    if not shutil.which("node"):
        raise Problem("This needs Node.js, which isn't installed or isn't on the PATH.")
    try:
        done = subprocess.run(["node", str(ROOT / "tools/song_tools.mjs"), *args], input=json.dumps(data).encode(), capture_output=True, timeout=60)
        out = json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise Problem("That took over a minute, so it was stopped.")
    except ValueError:
        raise Problem("Node failed: " + done.stderr.decode("utf-8", "replace")[-500:])
    if "error" in out:
        raise Problem(out["error"])
    return out


def scan(path):
    """'no threats found', 'THREAT FOUND', or why it couldn't be scanned."""
    platforms = pathlib.Path(os.environ.get("ProgramData", "/none"), "Microsoft/Windows Defender/Platform")
    tools = sorted(platforms.glob("*/MpCmdRun.exe")) if platforms.is_dir() else []
    tools = tools[-1:] or [t for t in [pathlib.Path(os.environ.get("ProgramFiles", "/none"), "Windows Defender/MpCmdRun.exe")] if t.exists()]
    if not tools:
        return "not scanned: Windows Defender isn't available"
    try:
        # DisableRemediation: report only, never delete or quarantine.
        done = subprocess.run([str(tools[0]), "-Scan", "-ScanType", "3", "-File", str(path), "-DisableRemediation"],
                              stdin=subprocess.DEVNULL, capture_output=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired):
        return "not scanned: Windows Defender didn't finish"
    text = done.stdout.decode("utf-8", "replace").lower()
    if done.returncode == 0 and "found no threats" in text:
        return "no threats found"
    return "THREAT FOUND" if "threat" in text and "failed" not in text else f"not scanned: Windows Defender gave error {done.returncode}"


def check(path):
    path = pathlib.Path(path).expanduser()
    if not path.is_absolute():
        raise Problem("Give the full path to the song.")
    if not path.exists():
        raise Problem("There's nothing at that path.")
    if not (path.is_dir() or path.suffix.lower() == ".sng"):
        raise Problem("That isn't a .sng file or a folder.")
    defender = scan(path)
    if defender == "THREAT FOUND":
        return {"verdict": "Don't use this file: Windows Defender found a threat.", "windowsDefender": defender}
    try:
        out = node("check", str(path))
    except Problem as e:
        return {"verdict": f"Don't use this file: it couldn't be read as a song ({e}).", "windowsDefender": defender}
    verdict = "Be careful: see the problems below." if out["problems"] else "Looks safe and playable." if defender == "no threats found" \
        else "Nothing suspicious inside, but it wasn't scanned for viruses."
    return {"verdict": verdict, "windowsDefender": defender, **out, "note": "No check can prove that a file is safe, but the game only reads songs as data and never runs anything in them."}


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:
        r = check(pathlib.Path(sys.argv[1]).resolve())
    except Problem as e:
        sys.exit(str(e))
    print(f"\n{r['verdict']}\n\nWindows Defender: {r['windowsDefender']}")
    if "files" in r:
        print(f"Song: {r.get('name')} by {r.get('artist')} (charted by {r.get('charter')})")
        for name, d in r["difficulties"].items():
            print(f"  {name}: {d['notes']} notes")
        print("Inside: " + ", ".join(f["name"] for f in r["files"]))
        for p in r["problems"]:
            print("PROBLEM: " + p)
        print("\n" + r["note"])


if __name__ == "__main__":
    main()
