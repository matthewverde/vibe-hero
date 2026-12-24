"""Serve the game to this computer only, and open it. Stop with Ctrl+C."""
import functools
import http.server
import json
import pathlib
import sys
import urllib.parse
import webbrowser

from tools.telemetry import Recorder, clock

ORIGINS = ("http://127.0.0.1:8123", "http://localhost:8123")
recorder = None


class Handler(http.server.SimpleHTTPRequestHandler):
    # Set explicitly: Windows' registry often has the wrong type for .js.
    extensions_map = {"": "application/octet-stream", ".html": "text/html", ".js": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    # Debugging data for the game and tools/mcp_server.py. The checks stop other
    # websites open in the browser from reading or writing it.
    def _debug(self, make):
        if "http://" + self.headers.get("Host", "") not in ORIGINS or self.headers.get("Origin", ORIGINS[0]) not in ORIGINS:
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
        super().do_GET()

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        if self.path != "/debug/events" or size > 5_000_000:
            return self.send_error(404)
        body = self.rfile.read(size)
        self._debug(lambda: recorder.receive(json.loads(body)) or {})


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64  # the default of 5 refuses some files when a page loads


if __name__ == "__main__":
    root = str(pathlib.Path(__file__).resolve().parent)
    recorder = Recorder()
    server = Server(("127.0.0.1", 8123), functools.partial(Handler, directory=root))
    print("Game running at http://127.0.0.1:8123 - press Ctrl+C to stop", flush=True)
    if "--no-open" not in sys.argv:
        webbrowser.open("http://127.0.0.1:8123")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
