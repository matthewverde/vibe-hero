"""Run with: py -m unittest discover tests"""
import json
import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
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
        self.assertEqual(self.reason(good), "looked correct, but the game rejected it")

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
        self.assertEqual(a["result"]["serverInfo"]["name"], "fret-game")
        self.assertEqual(len(b["result"]["tools"]), 6)
        self.assertEqual(c["error"]["code"], -32601)


if __name__ == "__main__":
    unittest.main()
