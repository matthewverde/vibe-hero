"""Serve the game to this computer only, and open it. Stop with Ctrl+C."""
import argparse
import functools
import http.server
import json
import pathlib
import urllib.parse
import webbrowser

from tools.maker import Maker
from tools.telemetry import Recorder, clock

ROOT = pathlib.Path(__file__).resolve().parent
origins = runs = None
recorder = None
maker = Maker()


class Handler(http.server.SimpleHTTPRequestHandler):
    # Set explicitly: Windows' registry often has the wrong type for .js.
    extensions_map = {"": "application/octet-stream", ".html": "text/html", ".js": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    def send_head(self):
        # Recorded runs are only available through /debug/, which checks who is asking.
        path = pathlib.Path(self.translate_path(self.path)).resolve()
        if path == runs or runs in path.parents:
            self.send_error(404)
            return None
        return super().send_head()

    # Debugging data for the game and tools/mcp_server.py. The checks stop other
    # websites open in the browser from reading or writing it.
    def _ours(self):
        return "http://" + self.headers.get("Host", "") in origins and self.headers.get("Origin", origins[0]) in origins

    def _debug(self, make):
        if not self._ours():
            return self.send_error(403)
        try:
            status, body = 200, make()
        except (ValueError, KeyError, TypeError) as e:
            status, body = 400, {"error": str(e)}
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        if url.path == "/debug/clock":
            return self._debug(lambda: {"ms": clock()})
        if url.path.startswith("/debug/"):
            return self._debug(lambda: recorder.query(url.path[7:], dict(urllib.parse.parse_qsl(url.query))))
        if url.path == "/make/ready":
            return self._debug(maker.ready)
        if url.path == "/make/job":
            return self._debug(maker.status)
        if url.path == "/make/song":
            if not self._ours() or not maker.song:
                return self.send_error(404)
            song = maker.song
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(song)))
            self.end_headers()
            return self.wfile.write(song)
        super().do_GET()

    def do_POST(self):
        size, url = int(self.headers.get("Content-Length") or 0), urllib.parse.urlsplit(self.path)
        if url.path == "/make/file":                   # music to turn into a song; it's saved while it arrives
            self.close_connection = True               # if it's refused, the rest of the file is still on its way
            return self._debug(lambda: maker.file(dict(urllib.parse.parse_qsl(url.query)).get("name", ""), self.rfile, size))
        if url.path == "/make/link" and size < 10_000:
            body = self.rfile.read(size)
            return self._debug(lambda: maker.link(json.loads(body)["link"]))
        if self.path != "/debug/events" or size > 5_000_000:
            return self.send_error(404)
        body = self.rfile.read(size)
        self._debug(lambda: recorder.receive(json.loads(body)) or {})


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64  # the default of 5 refuses some files when a page loads


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--no-open", action="store_true", help="don't open the browser")
    args.add_argument("--port", type=int, default=8123)
    args.add_argument("--runs", type=pathlib.Path, default=ROOT / "runs", help="where to keep recorded songs")
    args = args.parse_args()
    origins = (f"http://127.0.0.1:{args.port}", f"http://localhost:{args.port}")
    runs = args.runs.resolve()
    recorder = Recorder(folder=runs)
    server = Server(("127.0.0.1", args.port), functools.partial(Handler, directory=str(ROOT)))
    print(f"Game running at {origins[0]} - press Ctrl+C to stop", flush=True)
    if not args.no_open:
        webbrowser.open(origins[0])
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        recorder.save(everything=True)
