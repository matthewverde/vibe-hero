"""Lets the game make songs: it runs Song Maker (see song_maker.py) in the background, one song at a time."""
import pathlib
import re
import shutil
import tempfile
import threading
import time

from tools import song_maker
from tools.check_song import Problem

LARGEST = 300_000_000                                  # bytes, enough for a long lossless recording or a video
KINDS = {".mp3", ".wav", ".flac", ".ogg", ".opus", ".m4a", ".aac", ".wma", ".mp4", ".mkv", ".webm", ".mov"}


class Maker:
    def __init__(self, run=song_maker.run):
        self.run, self.lock = run, threading.Lock()
        self.job = {"state": "idle"}
        self.song = None                               # the finished song's bytes

    def ready(self):
        return {"ready": song_maker.home() is not None}

    def link(self, link):
        if not isinstance(link, str) or not re.fullmatch(r"https://((www|m|music)\.)?(youtube\.com|youtu\.be)/\S+", link.strip()):
            raise ValueError("That isn't a link to a YouTube video.")
        return self._start(lambda folder: link.strip())

    def file(self, name, stream, size):
        """stream holds the music, of which `size` bytes are read."""
        name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", pathlib.PurePath(name.replace("\\", "/")).name)[-120:].lstrip("-. ")
        if pathlib.PurePath(name).suffix.lower() not in KINDS:
            raise ValueError("That kind of file isn't music the game can read.")
        if not 0 < size <= LARGEST:
            raise ValueError("That file is empty." if size <= 0 else "That file is too large. The most is 300 MB.")

        def save(folder):
            path, left = folder / name, size
            with path.open("wb") as f:
                while left and (part := stream.read(min(left, 1 << 20))):
                    f.write(part)
                    left -= len(part)
            if left:
                raise ValueError("The file didn't arrive completely.")
            return str(path)
        return self._start(save)

    def _start(self, prepare):
        with self.lock:
            if self.job["state"] == "working":
                raise ValueError("Song Maker is still busy with another song.")
            self.job, self.song = {"state": "working", "began": time.monotonic()}, None
        folder = pathlib.Path(tempfile.mkdtemp(prefix="vibe-hero-"))
        try:
            source = prepare(folder)
        except BaseException:
            shutil.rmtree(folder, ignore_errors=True)
            self.job = {"state": "idle"}
            raise
        threading.Thread(target=self._work, args=(source, folder), daemon=True).start()
        return {}

    def _work(self, source, folder):
        try:
            path = pathlib.Path(self.run(source, f"--out={folder / 'made'}")["path"])
            self.song = path.read_bytes()
            self.job = {"state": "done", "name": path.name}
        except Problem as e:
            self.job = {"state": "failed", "why": str(e)}
        except Exception as e:                         # whatever happened, the game shouldn't wait forever
            self.job = {"state": "failed", "why": f"Song Maker stopped: {e}"}
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def status(self):
        job = dict(self.job)
        if "began" in job:
            job["seconds"] = round(time.monotonic() - job.pop("began"))
        return job
