"""Tests for making songs from inside the game. Song Maker itself is replaced."""
import io
import pathlib
import sys
import time
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from tools.check_song import Problem  # noqa: E402
from tools.maker import Maker  # noqa: E402


def finished(maker):
    for _ in range(200):
        if maker.status()["state"] != "working":
            return maker.status()
        time.sleep(0.01)
    raise AssertionError("still working")


class Making(unittest.TestCase):
    def setUp(self):
        self.seen = []

        def run(source, out):
            path = pathlib.Path(source)
            self.seen.append((source, path.read_bytes() if path.is_file() else None))
            made = pathlib.Path(out.removeprefix("--out=")) / "A - B.sng"
            made.parent.mkdir()
            made.write_bytes(b"song")
            return {"path": str(made)}
        self.maker = Maker(run)

    def test_a_file_becomes_a_song_and_nothing_is_left_behind(self):
        self.maker.file("..\\..\\My/Song?.mp3", io.BytesIO(b"music and more"), 5)
        self.assertEqual(finished(self.maker), {"state": "done", "name": "A - B.sng"})
        self.assertEqual(self.maker.song, b"song")
        source, data = self.seen[0]
        self.assertEqual((pathlib.Path(source).name, data), ("Song_.mp3", b"music"))
        self.assertFalse(pathlib.Path(source).parent.exists())

    def test_only_music_and_youtube_links_are_accepted(self):
        for name, size in [("a.exe", 5), ("a.mp3", 0), ("a.mp3", 10**12), ("", 5)]:
            with self.assertRaises(ValueError):
                self.maker.file(name, io.BytesIO(b"12345"), size)
        with self.assertRaises(ValueError):
            self.maker.file("short.mp3", io.BytesIO(b"12"), 5)
        for link in ["https://example.com/watch?v=1", "--sound-only", "file:///c:/x", None, "https://youtube.com.evil.com/x"]:
            with self.assertRaises(ValueError):
                self.maker.link(link)
        self.assertEqual(self.maker.status()["state"], "idle")
        self.assertEqual(self.seen, [])

    def test_a_failure_is_explained_and_the_next_song_still_works(self):
        good = self.maker.run

        def bad(*_):
            raise Problem("no notes")
        self.maker.run = bad
        self.maker.link("https://youtu.be/abc")
        self.assertEqual(finished(self.maker), {"state": "failed", "why": "no notes"})
        self.maker.run = good
        self.maker.link("https://www.youtube.com/watch?v=abc")
        self.assertEqual(finished(self.maker)["state"], "done")

    def test_one_song_at_a_time(self):
        self.maker.job = {"state": "working", "began": time.monotonic()}
        with self.assertRaisesRegex(ValueError, "busy"):
            self.maker.link("https://youtu.be/abc")


if __name__ == "__main__":
    unittest.main()
