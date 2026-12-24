"""MCP server (stdio) that lets an AI assistant inspect the locally running game.

It only reads from serve.py at 127.0.0.1:8123, so start the game first (play.bat).
No packages needed.
"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

URL = "http://127.0.0.1:8123/debug/"
RUN = {"run": {"type": "integer", "minimum": 0, "maximum": 4, "description": "0 = latest song played, 1 = the one before, and so on"}}
LIMIT = {"limit": {"type": "integer", "minimum": 1, "maximum": 1000, "description": "Most rows to return"}}
TOOLS = {
    "game_status": ("status", "Current or last song: position, score, streak, hits, misses, and whether the guitar is being recorded.", {}),
    "performance": ("performance", "Frame rate and frame times, the worst stutters and when they happened, the graphics chip and resolution.", {}),
    "note_results": ("notes", "Hits, misses, overstrums, whether strums tend to be early or late, and a suggested timing offset.", {}),
    "explain_misses": ("misses", "Why each missed note was missed, judged from the guitar input Windows recorded: wrong frets, early, late, no strum, or a game fault.", LIMIT),
    "compare_inputs": ("compare", "Compares guitar input recorded by Windows with what the game saw: lost or extra presses, and lag.", {}),
    "timing_test": ("timing", "Results of the Tune timing screen: strums to sound alone and picture alone, the gap between them, and the browser's audio delay. Audio delay is recorded for songs too.", {}),
    "input_log": ("inputs", "Raw timeline of input changes from both Windows and the game, by song time in seconds.",
                  {"from": {"type": "number", "description": "Start, in song seconds"}, "to": {"type": "number", "description": "End, in song seconds"}, **LIMIT}),
}


def call(name, args):
    query, _, props = TOOLS[name]
    args = {k: v for k, v in args.items() if k in props or k == "run"}
    try:
        with urllib.request.urlopen(URL + query + "?" + urllib.parse.urlencode(args), timeout=10) as r:
            return json.dumps(json.load(r), indent=1), False
    except urllib.error.HTTPError as e:
        return e.read().decode("utf-8", "replace"), True
    except OSError:
        return "The game isn't running on this computer. Start it with play.bat, then play a song.", True


def handle(method, params):
    if method == "initialize":
        return {"protocolVersion": params.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}},
                "serverInfo": {"name": "fret-game", "version": "1.0.0"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [{"name": n, "description": d, "inputSchema": {"type": "object", "properties": {**p, **RUN}},
                           "annotations": {"readOnlyHint": True}} for n, (_, d, p) in TOOLS.items()]}
    if method == "tools/call" and params.get("name") in TOOLS:
        text, failed = call(params["name"], params.get("arguments") or {})
        return {"content": [{"type": "text", "text": text}], "isError": failed}
    return None


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if "id" not in msg or "method" not in msg:
            continue     # notifications need no answer
        result = handle(msg["method"], msg.get("params") or {})
        reply = {"result": result} if result is not None else {"error": {"code": -32601, "message": "Unknown method or tool"}}
        print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], **reply}), flush=True)


if __name__ == "__main__":
    main()
