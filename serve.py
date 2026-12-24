"""Serve the game to this computer only, and open it. Stop with Ctrl+C."""
import functools
import http.server
import pathlib
import sys
import webbrowser


class Handler(http.server.SimpleHTTPRequestHandler):
    # Set explicitly: Windows' registry often has the wrong type for .js.
    extensions_map = {"": "application/octet-stream", ".html": "text/html", ".js": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64  # the default of 5 refuses some files when a page loads


if __name__ == "__main__":
    root = str(pathlib.Path(__file__).resolve().parent)
    server = Server(("127.0.0.1", 8123), functools.partial(Handler, directory=root))
    print("Game running at http://127.0.0.1:8123 - press Ctrl+C to stop", flush=True)
    if "--no-open" not in sys.argv:
        webbrowser.open("http://127.0.0.1:8123")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
