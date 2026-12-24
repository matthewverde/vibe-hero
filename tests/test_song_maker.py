"""py -m unittest discover tests"""
import json
import os
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from tools import mcp_server, song_maker  # noqa: E402


def call(tool, **args):
    out = mcp_server.handle("tools/call", {"name": tool, "arguments": args})
    return out["isError"], out["content"][0]["text"]


class SongMaker(unittest.TestCase):
    def setUp(self):
        # A stand-in that shows what it was asked, so these tests need neither the real one nor the internet.
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        pathlib.Path(self.folder.name, "make_song.py").write_text("import json, sys\na = sys.argv[1:]\nprint('oops' if 'bad' in a[-1] else json.dumps({'error': 'No such video'} if 'gone' in a[-1] else {'path': 'x.sng', 'asked': a}))")
        patch = mock.patch.dict(os.environ, SONG_MAKER=self.folder.name)
        patch.start()
        self.addCleanup(patch.stop)
        check = mock.patch.object(song_maker, "node", return_value={"playable": True, "problems": [], "name": "n"})
        check.start()
        self.addCleanup(check.stop)

    def test_make_song(self):
        error, text = call("make_song", source="https://youtu.be/abc", name="--out=C:/", artist="B")
        self.assertFalse(error)
        self.assertEqual(json.loads(text)["asked"], ["--json", "--name=--out=C:/", "--artist=B", "https://youtu.be/abc"])   # values can't become options
        self.assertTrue(json.loads(text)["playable"])

    def test_download(self):
        self.assertEqual(json.loads(call("download_audio", link="https://youtu.be/abc")[1])["asked"], ["--json", "--sound-only", "https://youtu.be/abc"])

    def test_problems(self):
        for args, message in (({"source": "song.mp3"}, "full path"), ({"source": "--out=x"}, "full path"), ({}, "Missing argument"), ({"source": "https://gone"}, "No such video"),
                              ({"source": "https://bad"}, "Song Maker failed"), ({"source": "https://a", "guitar": os.path.abspath("g.wav")}, "not a link")):
            error, text = call("make_song", **args)
            self.assertTrue(error)
            self.assertIn(message, text)
        self.assertTrue(call("download_audio", link="--help")[0])
        os.environ["SONG_MAKER"] = os.path.join(self.folder.name, "nowhere")
        self.assertIn("Set SONG_MAKER", call("download_audio", link="https://youtu.be/abc")[1])

    def test_only_these_tools_write(self):
        tools = mcp_server.handle("tools/list", {})["tools"]
        self.assertEqual({t["name"] for t in tools if not t["annotations"]["readOnlyHint"]}, {"make_song", "download_audio"})


if __name__ == "__main__":
    unittest.main()
