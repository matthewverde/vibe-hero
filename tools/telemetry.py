"""Records what the game reports and what Windows sees from the guitar, and compares them.

The game posts its events here (via serve.py). While a song is running, a thread also
reads the guitar through the Windows joystick API, outside the browser. Only the Pico
guitar adapter is read, never the keyboard. Runs are kept as files by history.py.
All times are milliseconds on this process's perf_counter clock.
"""
import bisect
import collections
import threading
import time

from tools.guitar import BUTTONS, SUPPORTED, Guitar
from tools.history import History
from tools.load import Load
from tools.practice import coach, fret_names, median

FRETS = 0b11111
STRUM = 0b1100000
WINDOW = 70          # ms, same as WINDOW in src/engine.js
MATCH = 120          # ms, furthest apart one press can be in the two logs


def clock():
    return time.perf_counter() * 1000


def fits(held, mask):
    """Same fret rule as matches() in src/engine.js."""
    if bin(mask).count("1") != 1:
        return held == mask
    return bool(held & mask) and held < mask * 2


def stats(values):
    v = sorted(values)
    if not v:
        return None
    at = lambda q: round(v[min(len(v) - 1, int(len(v) * q))], 2)
    return {"count": len(v), "average": round(sum(v) / len(v), 2), "median": at(.5), "p95": at(.95), "p99": at(.99), "worst": round(v[-1], 2)}


class Run:
    def __init__(self, info):
        self.id = time.strftime("%Y-%m-%d_%H-%M-%S")
        self.info = info
        self.events, self.syncs, self.driver = [], [], []
        self.load = []               # [(at, reading)] from load.py
        self.changed = False         # since it was last saved
        self.driver_polls = 0
        self.driver_start = None     # buttons already down when recording began
        self.last_seen = clock()

    def add(self, e):
        self.events.append(e)
        self.changed = True
        if e.get("song") is not None:
            self.syncs.append((e["at"], e["song"]))

    def data(self):
        return {"info": self.info, "events": list(self.events), "driver": list(self.driver), "driverStart": self.driver_start,
                "driverPolls": self.driver_polls, "load": list(self.load)}

    @classmethod
    def restore(cls, run_id, data):
        run = cls(data["info"])
        run.id, run.last_seen = run_id, float("-inf")
        for e in data["events"]:
            run.add(e)
        run.driver = [tuple(d) for d in data["driver"]]
        run.driver_start, run.driver_polls, run.load = data["driverStart"], data["driverPolls"], data["load"]
        run.changed = False
        return run

    def summary(self):
        notes = self.info.get("notes", [])
        hits, misses = self.of("hit"), self.of("miss")
        errors = [(e["noteTime"] - notes[e["note"]][0]) * 1000 for e in hits if e["how"] == "strum"]
        played = len(hits) + len(misses)
        last = next((e["state"] for e in reversed(self.events) if e.get("state")), {})
        end = next((e for e in reversed(self.events) if e["type"] == "end"), {})
        out = {"id": self.id, "song": self.info.get("song"), "difficulty": self.info.get("difficulty"), "totalNotes": len(notes),
               "notesPlayed": played, "hits": len(hits), "hitPercent": round(100 * len(hits) / played, 1) if played else None,
               "overstrums": len(self.of("overstrum")), "bestStreak": self._best_streak(), "score": end.get("score", last.get("score")),
               "finished": bool(notes) and played == len(notes), "offsetMs": self.info.get("offsetMs"),
               "strumsUsuallyMs": round(median(errors)) if errors else None}
        if "breakdown" in end:
            out["breakdown"] = end["breakdown"]
        if self.info.get("imported"):
            out["imported"] = True
        return out

    def _best_streak(self):
        best = streak = 0
        for e in self.of("hit", "miss", "overstrum"):
            streak = streak + 1 if e["type"] == "hit" else 0
            best = max(best, streak)
        return best

    def of(self, *types):
        return [e for e in self.events if e["type"] in types]

    def song_time(self, at):
        """Song time (s) for a clock time, from the nearest report by the game."""
        if not self.syncs:
            return None
        i = bisect.bisect(self.syncs, (at,))
        near = min(self.syncs[max(0, i - 1):i + 1], key=lambda s: abs(s[0] - at))
        return near[1] + (at - near[0]) / 1000

    def driver_mask(self, at):
        i = bisect.bisect(self.driver, (at, 1 << 30))
        return self.driver[i - 1][1] if i else (self.driver_start or 0)


class Recorder:
    def __init__(self, capture=True, folder=None):
        self.runs = collections.deque(maxlen=5)
        self.history = History(folder) if folder else None
        self.loaded = {}                 # runs read back from files
        self.lock = threading.Lock()
        self.driver_status = "not started"
        if folder:
            threading.Thread(target=self._save_often, daemon=True).start()
        if capture and SUPPORTED:
            threading.Thread(target=self._capture, daemon=True).start()
            threading.Thread(target=self._watch_load, daemon=True).start()
        elif capture:
            self.driver_status = "only available on Windows"

    def receive(self, events):
        with self.lock:
            for e in events:
                if e["type"] == "start":
                    run, n = Run(e), 1
                    first = run.id
                    while any(r.id == run.id for r in self.runs) or (self.history and self.history.path(run.id).exists()):
                        n += 1
                        run.id = f"{first}-{n}"
                    self.runs.append(run)
                    continue
                if not self.runs:
                    continue
                run = self.runs[-1]
                run.last_seen = clock()
                run.add(e)

    def add_driver(self, at, mask):
        with self.lock:
            if self.runs:
                run = self.runs[-1]
                chosen = run.info.get("padMap")       # the player may have changed the buttons
                if chosen:
                    mask = sum(1 << i for i, b in enumerate(chosen) if isinstance(b, int) and b >= 0 and mask >> b & 1)
                if run.driver_start is None:
                    run.driver_start = mask
                elif mask != run.driver_mask(at):
                    run.driver.append((at, mask))
                run.driver_polls += 1

    def _live(self):
        with self.lock:
            return bool(self.runs) and clock() - self.runs[-1].last_seen < 3000

    def _capture(self):
        guitar = Guitar()
        while True:
            if not self._live():
                time.sleep(0.05)
            elif guitar.pad is None and not guitar.find():
                self.driver_status = "guitar not found"
                time.sleep(1)
            else:
                reading = guitar.read()
                if reading is None:
                    self.driver_status = "guitar disconnected"
                    continue
                self.driver_status = "recording"
                self.add_driver(clock(), reading[0])
                time.sleep(0.001)

    def _watch_load(self):
        try:
            load = Load()
        except OSError:
            return
        was_live = False
        while True:
            time.sleep(2)
            live = self._live()
            if live:
                reading = load.read()
                if was_live:                          # the first one covers the time before the song
                    with self.lock:
                        self.runs[-1].load.append((clock(), reading))
            was_live = live

    # ---- keeping runs ----

    def _save_often(self):
        while True:
            time.sleep(1)
            self.save()

    def save(self, everything=False):
        """Save runs that changed and have gone quiet."""
        if not self.history:
            return
        with self.lock:
            due = [r for r in self.runs if r.changed and (everything or r is not self.runs[-1] or clock() - r.last_seen > 2500)]
            for r in due:
                r.changed = False
        for r in due:
            if len(r.of("hit", "miss")) >= 10:        # not worth keeping otherwise
                try:
                    self.history.save(r.id, r.summary(), r.data())
                except OSError as e:
                    print("Couldn't save a run:", e, flush=True)

    def _all_ids(self):
        """Every run, newest first."""
        with self.lock:
            ids = {r.id for r in self.runs}
        return sorted(ids | (self.history.ids() if self.history else set()), reverse=True)

    def _get(self, run_id):
        with self.lock:
            found = next((r for r in self.runs if r.id == run_id), None)
        if found:
            return found
        if run_id not in self.loaded:
            while len(self.loaded) >= 8:
                self.loaded.pop(next(iter(self.loaded)))
            self.loaded[run_id] = Run.restore(run_id, self.history.load(run_id))
        return self.loaded[run_id]

    def _summaries(self, song=None):
        """(run number, summary) for songs, newest first."""
        with self.lock:
            here = {r.id: r for r in self.runs}
        out = []
        for n, run_id in enumerate(self._all_ids()):
            s = here[run_id].summary() if run_id in here else self.history.summary(run_id)
            if s and s["totalNotes"] and (not song or song.lower() in s["song"].lower()):
                out.append((n, s))
        return out

    # ---- queries used by the MCP server ----

    def query(self, name, args):
        if name not in QUERIES:
            raise ValueError("Unknown query")
        ids = self._all_ids()
        if not ids:
            return {"message": "No song recorded yet. Play one at http://127.0.0.1:8123 first."}
        if name in ("history", "practice"):
            return getattr(self, "_" + name)(args)
        back = int(args.get("run", 0))
        if not 0 <= back < len(ids):
            raise ValueError(f"Only {len(ids)} run(s) recorded")
        return getattr(self, "_" + name)(self._get(ids[back]), args)

    def _history(self, args):
        found = self._summaries(args.get("song"))
        return {"total": len(found), "runs": [{"run": n, **s} for n, s in found[:int(args.get("limit", 20))]]}

    def _practice(self, args):
        found = [(n, s) for n, s in self._summaries(args.get("song")) if s["notesPlayed"] >= 10]
        if not found:
            return {"message": "No recorded runs of that song yet."}
        latest = found[0][1]
        same = [s for _, s in found if all(s[k] == latest[k] for k in ("song", "difficulty", "totalNotes"))]
        return coach([self._get(s["id"]) for s in same[:max(1, int(args.get("runs", 3)))]], same)

    def _recording(self, run, args):
        """Everything needed to play the run's input through the rules again."""
        return {"info": run.info, "end": run.syncs[-1][1] if run.syncs else 0, "summary": run.summary(),
                "inputs": [{k: e[k] for k in ("song", "source", "was", "now")} for e in run.of("input")],
                "whammy": [[e["song"], e["position"]] for e in run.of("whammy")]}

    def _status(self, run, args):
        last = next((e["state"] for e in reversed(run.events) if e.get("state")), {})
        return {**{k: run.info.get(k) for k in ("song", "difficulty", "offsetMs")}, "totalNotes": len(run.info.get("notes", [])),
                "songTime": run.syncs[-1][1] if run.syncs else None, **last,
                "live": clock() - run.last_seen < 2000, "runsRecorded": len(self._all_ids()),
                "driver": {"status": self.driver_status, "readings": run.driver_polls, "changes": len(run.driver)}}

    def _timing(self, run, args):
        strums = run.of("tune")
        views = {v: stats([e["error"] for e in strums if e["view"] == v]) for v in ("sound", "picture", "both")}
        audio = [e["state"]["audio"] for e in run.of("sync") if e.get("state", {}).get("audio")]
        return {"song": run.info.get("song"), "startedWith": {"pictureMs": run.info.get("lookMs"), "strumsMs": run.info.get("offsetMs")},
                "strumsVsSoundMs": views, "measurements": [{k: e[k] for k in ("result", "look", "offset")} for e in run.of("tuned")],
                "strums": [[e["view"], round(e["error"]), e["look"], e["offset"]] for e in strums][-120:],
                "audioClock": {"first": audio[0], "last": audio[-1], "outputLatencyMs": stats([a["outputLatencyMs"] for a in audio]),
                               "browserEstimateMinusGameMs": stats([a["browserEstimateMinusGameMs"] for a in audio if a["browserEstimateMinusGameMs"] is not None])} if audio else None}

    def _performance(self, run, args):
        syncs = run.of("sync")
        frames = [f for e in syncs for f in e["frames"]]
        s = stats(frames)
        if not s:
            return {"message": "No frames recorded yet"}
        usual = s["median"]
        slow = sorted(((max(e["frames"]), round(e["song"], 1), e["at"]) for e in syncs if e["frames"]), reverse=True)[:8]
        # Each reading covers the 2 seconds before it, so use the first one at or after the moment.
        def busy(at):
            r = next((r for t, r in run.load if at - 500 <= t <= at + 2500), None)
            return {"computer": r} if r else {}
        cpu, gpu = ([r[k] for _, r in run.load if r[k] is not None] for k in ("cpu", "gpu"))
        return {"averageFps": round(1000 / s["average"], 1), "typicalFps": round(1000 / usual, 1), "frameMs": s,
                "framesOver1_5xTypical": sum(f > usual * 1.5 for f in frames),
                "percentOver1_5xTypical": round(100 * sum(f > usual * 1.5 for f in frames) / len(frames), 2),
                "javascriptDrawMs": stats([d for e in syncs for d in e["draws"]]),
                "worstMoments": [{"songTime": t, "frameMs": f, **busy(at)} for f, t, at in slow],
                "computerPercent": {"cpu": stats(cpu), "busiestGraphicsChip": stats(gpu)} if run.load else None, "display": run.info.get("display")}

    def _notes(self, run, args):
        hits, misses, over = run.of("hit"), run.of("miss"), run.of("overstrum")
        notes = run.info["notes"]
        errors = [(e["noteTime"] - notes[e["note"]][0]) * 1000 for e in hits if e["how"] == "strum"]
        out = {"hits": len(hits), "misses": len(misses), "overstrums": len(over)}
        for e in run.of("end"):
            if "breakdown" in e:                      # perfect, slightly early, missed late and so on
                out["breakdown"] = e["breakdown"]
        s = stats(errors)
        if s:
            out["strumTimingMs"] = {"average": s["average"], "median": s["median"], "early": sum(x < 0 for x in errors), "late": sum(x > 0 for x in errors),
                                    "meaning": "positive = strummed late"}
            if s["count"] >= 20:
                out["suggestedOffsetMs"] = round((run.info.get("offsetMs") or 0) + s["median"])
        return out

    def _misses(self, run, args):
        found = [self._explain(run, e["note"]) for e in run.of("miss")]
        reasons = collections.Counter(m["reason"] for m in found)
        return {"misses": len(found), "reasons": dict(reasons), "notes": found[-int(args.get("limit", 40)):]}

    def _explain(self, run, index):
        """Judge a missed note using the Windows log when there is one, else the game's own."""
        t, mask, kind = run.info["notes"][index][:3]
        rules = run.info.get("rules") or {}
        usable = FRETS if rules.get("frets", True) else 0     # with "Only strumming", frets do nothing
        out = {"note": index, "songTime": round(t, 3), "needed": fret_names(mask), "kind": kind}
        driver = bool(run.driver)
        strums, before = [], run.driver_start or 0
        log = run.driver if driver else [(e["at"], e["now"]) for e in run.of("input")]
        for at, now in log:
            if now & ~before & STRUM:
                off = (run.song_time(at) - t) * 1000
                if abs(off) <= 200:
                    strums.append((off, now & usable, at))
            before = now
        out["judgedFrom"] = "windows" if driver else "game"
        out["strums"] = [{"offsetMs": round(o), "held": fret_names(h)} for o, h, _ in strums]
        good = [s for s in strums if abs(s[0]) <= WINDOW and fits(s[1], mask)]
        if not rules.get("strums", True):
            near = any(abs((run.song_time(at) - t) * 1000) <= WINDOW and fits(now & FRETS, mask) for at, now in log)
            out["reason"] = "the right frets were already down and weren't pressed anew" if near else "the frets weren't pressed near the note (no strumming)"
        elif good:
            seen = [(e["song"] - t) * 1000 for e in run.of("input") if e["now"] & ~e["was"] & STRUM and abs(e["at"] - good[0][2]) < 30]
            if not seen:
                out["reason"] = "pressed on the guitar, but the game never saw it"
            elif min(map(abs, seen)) > WINDOW:       # the two clocks differ by a few ms
                out["reason"] = "right frets, strummed too early" if seen[0] < 0 else "right frets, strummed too late"
            else:
                out["reason"] = "the strum counted for a neighbouring note, or came after this one was already lost"
        elif not strums and kind == "hopo" and any(abs((run.song_time(at) - t) * 1000) <= WINDOW and fits(now & FRETS, mask) for at, now in log):
            out["reason"] = "right fret, but a hammer-on needs a strum after the streak breaks"
        elif not strums:
            out["reason"] = "no strum near the note"
        elif any(fits(h, mask) for _, h, _ in strums):
            o = min((s[0] for s in strums if fits(s[1], mask)), key=abs)
            out["reason"] = "right frets, strummed too early" if o < 0 else "right frets, strummed too late"
        else:
            out["reason"] = "strummed with the wrong frets"
        return out

    def _compare(self, run, args):
        """Pair every press and release in the Windows log with the same one in the game's log."""
        if run.driver_start is None:
            return {"message": f"No Windows-side recording for this run ({self.driver_status})"}
        game = [e for e in run.of("input") if e.get("source") == "guitar"]
        end = run.syncs[-1][0] if run.syncs else 0
        begin = run.info["at"]
        lags, lost, extra, pairs = [], [], [], 0
        for bit, name in enumerate(BUTTONS):
            a, was = [], run.driver_start
            for at, now in run.driver:
                if (now ^ was) >> bit & 1 and begin <= at <= end:
                    a.append((at, now >> bit & 1))
                was = now
            b = [(e["at"], e["now"] >> bit & 1) for e in game if (e["now"] ^ e["was"]) >> bit & 1]
            i = j = 0
            while i < len(a) or j < len(b):
                if i < len(a) and j < len(b) and a[i][1] == b[j][1] and abs(b[j][0] - a[i][0]) <= MATCH:
                    lags.append(b[j][0] - a[i][0]); pairs += 1; i += 1; j += 1
                elif j == len(b) or (i < len(a) and a[i][0] < b[j][0]):
                    lost.append((a[i], name)); i += 1
                else:
                    extra.append((b[j], name)); j += 1
        show = lambda rows: [{"button": n, "action": "press" if d else "release", "songTime": round(run.song_time(at), 3)} for (at, d), n in sorted(rows)[:30]]
        return {"matched": pairs, "seenByWindowsOnly": len(lost), "seenByGameOnly": len(extra),
                "gameLagMs": stats(lags), "lagNote": "How much later the game saw each change. Accurate to about 2 ms.",
                "clockErrorMs": round(run.info.get("clockError", 0), 2), "windowsOnly": show(lost), "gameOnly": show(extra)}

    def _inputs(self, run, args):
        a, b = float(args.get("from", 0)), float(args.get("to", 1e9))
        rows, was = [], run.driver_start or 0
        for at, now in run.driver:
            rows.append((at, "windows", was, now)); was = now
        rows += [(e["at"], "game:" + e["source"], e["was"], e["now"]) for e in run.of("input")]
        out = []
        for at, src, was, now in sorted(rows):
            song = run.song_time(at)
            if song is None or not a <= song <= b:
                continue
            edge = [("+" if now >> i & 1 else "-") + n for i, n in enumerate(BUTTONS) if (now ^ was) >> i & 1]
            out.append({"songTime": round(song, 4), "source": src, "change": " ".join(edge), "held": fret_names(now & FRETS)})
        limit = int(args.get("limit", 200))
        return {"total": len(out), "events": out[:limit]}


QUERIES = ("status", "performance", "notes", "misses", "compare", "inputs", "timing", "history", "practice", "recording")
