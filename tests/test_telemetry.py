"""Run with: py -m unittest discover tests"""
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tools import guitar, practice  # noqa: E402
from tools.telemetry import Recorder  # noqa: E402

G, R, DOWN = 1, 2, 64


def record(notes, driver, game, misses, hits=()):
    """Song time in seconds equals clock ms / 1000. driver/game: [(ms, mask)]."""
    r = Recorder(capture=False)
    r.receive([{"type": "start", "at": 0, "song": "T", "offsetMs": 0, "notes": notes, "clockError": 0.1}])
    r.receive([{"type": "sync", "at": t, "song": t / 1000, "frames": [4, 4, 12], "draws": [1, 1, 1], "state": {}} for t in range(0, 10001, 500)])
    r.add_driver(0, 0)
    for at, mask in driver:
        r.add_driver(at, mask)
    was = 0
    for at, mask in game:
        r.receive([{"type": "input", "at": at, "song": at / 1000, "source": "guitar", "was": was, "now": mask}])
        was = mask
    r.receive([{"type": "miss", "at": 0, "song": None, "note": n, "noteTime": 0} for n in misses])
    r.receive([{"type": "hit", "at": 0, "song": None, "note": n, "noteTime": t, "how": "strum"} for n, t in hits])
    return r


class Tests(unittest.TestCase):
    def reason(self, driver, game=None, mask=G):
        r = record([[2.0, mask, "strum", 0]], driver, driver if game is None else game, [0])
        return r.query("misses", {})["notes"][0]["reason"]

    def test_miss_reasons(self):
        self.assertEqual(self.reason([(1900, R), (2000, R | DOWN), (2050, R)]), "strummed with the wrong frets")
        self.assertEqual(self.reason([(1800, G), (1880, G | DOWN), (1900, G)]), "right frets, strummed too early")
        self.assertEqual(self.reason([(1800, G), (2100, G | DOWN), (2130, G)]), "right frets, strummed too late")
        self.assertEqual(self.reason([(1900, G), (2400, 0)]), "no strum near the note")
        good = [(1900, G), (2005, G | DOWN), (2010, G)]
        self.assertEqual(self.reason(good, [(1905, G)]), "pressed on the guitar, but the game never saw it")
        self.assertIn("neighbouring note", self.reason(good))

    def test_compare_finds_lost_press_and_lag(self):
        r = record([[2.0, G, "strum", 0]], [(1000, G), (1100, 0), (3000, R), (3002, 0), (4000, G), (4100, 0)],
                   [(1005, G), (1105, 0), (4005, G), (4105, 0)], [])
        c = r.query("compare", {})
        self.assertEqual((c["matched"], c["seenByWindowsOnly"], c["seenByGameOnly"]), (4, 2, 0))
        self.assertAlmostEqual(c["gameLagMs"]["average"], 5)
        self.assertEqual([x["button"] for x in c["windowsOnly"]], ["red", "red"])

    def test_performance_and_timing(self):
        notes = [[i / 4, G, "strum", 0] for i in range(1, 31)]
        r = record(notes, [], [], [], [(i, n[0] + 0.02) for i, n in enumerate(notes)])
        self.assertEqual(r.query("performance", {})["typicalFps"], 250)
        self.assertEqual(r.query("notes", {})["suggestedOffsetMs"], 20)

    def test_mcp_protocol(self):
        ask = [{"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}}, {"method": "notifications/initialized"},
               {"id": 2, "method": "tools/list"}, {"id": 3, "method": "nope"}]
        out = subprocess.run([sys.executable, str(ROOT / "tools/mcp_server.py")], input="\n".join(json.dumps({"jsonrpc": "2.0", **m}) for m in ask),
                             capture_output=True, text=True, timeout=20).stdout.splitlines()
        a, b, c = map(json.loads, out)
        self.assertEqual(a["result"]["serverInfo"]["name"], "vibe-hero")
        self.assertEqual(len(b["result"]["tools"]), 15)
        self.assertEqual(c["error"]["code"], -32601)

    def test_runs_survive_a_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            notes = [[i / 4, G, "strum", 0] for i in range(1, 13)]
            a = record(notes, [(1000, G), (1100, 0)], [(1004, G), (1104, 0)], [3], [(i, n[0] + 0.01) for i, n in enumerate(notes) if i != 3])
            a.history = Recorder(capture=False, folder=folder).history
            before = {q: a.query(q, {}) for q in ("notes", "misses", "compare", "performance", "recording", "inputs")}
            a.save(everything=True)
            b = Recorder(capture=False, folder=folder)
            self.assertEqual(json.dumps({q: b.query(q, {}) for q in before}), json.dumps(before))
            listed = b.query("history", {"song": "t"})["runs"]
            self.assertEqual([(r["run"], r["hits"], r["notesPlayed"], r["bestStreak"]) for r in listed], [(0, 11, 12, 11)])
            self.assertFalse(b.query("status", {})["live"])
            pathlib.Path(folder, "2020-01-01_00-00-00.json.gz").write_bytes(b"damaged")
            self.assertEqual(b.query("history", {})["total"], 1)

    def test_accidental_starts_are_not_kept(self):
        with tempfile.TemporaryDirectory() as folder:
            r = record([[2.0, G, "strum", 0]], [], [], [0])
            r.history = Recorder(capture=False, folder=folder).history
            r.save(everything=True)
            self.assertEqual(os.listdir(folder), [])

    def test_practice_finds_the_weak_spot(self):
        # 40 notes: the second section's green-to-red changes are missed half the time.
        notes = [[i / 2, G, "strum", 0] for i in range(20)] + [[10 + i / 2, R if i % 2 else G, "strum", 0] for i in range(20)]
        bad = [i for i in range(20, 40) if notes[i][1] == R]
        r = record(notes, [], [], bad, [(i, n[0] + 0.03) for i, n in enumerate(notes) if i not in bad])
        r.runs[0].info.update(difficulty="Expert", sections=[[0, "Intro"], [10, "Verse"]])
        out = r.query("practice", {})
        self.assertEqual([(s["name"], s["hitPercent"]) for s in out["sectionsInOrder"]], [("Intro", 100), ("Verse", 50)])
        self.assertIn("Verse", out["practiceFirst"][0])
        self.assertEqual(out["hardestFretChanges"][0]["name"], "green to red")
        self.assertEqual(out["strumTiming"]["medianMs"], 30)
        self.assertEqual(practice.section_of({}, 50)[1], "0:45-1:00")

    def test_guitar_verdicts(self):
        still = [(0, (32767,) * 6)] * 500
        self.assertFalse(guitar.judge(still)["working"])
        trembling = [(b, (100 + i % 3,) * 6) for i, b in enumerate([0, G, G | DOWN, 0] * 9)]
        self.assertEqual(guitar.judge(trembling)["buttonsSeen"], ["green", "strum_down"])
        self.assertEqual(guitar.judge(trembling)["whammyMovedPercent"], 0)
        moved = [(0, (100, 100, z, 0, 0, 0)) for z in range(0, 65536, 5461)]
        self.assertEqual(guitar.judge(moved)["whammyMovedPercent"], 100)


if __name__ == "__main__":
    unittest.main()
