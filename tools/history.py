"""Keeps finished runs as files, so they survive restarts. Each file is gzipped JSON:
the first line is a short summary, so listing many runs stays quick; the second is everything."""
import gzip
import json
import pathlib
import re

ID = re.compile(r"\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d(-\d+)?")


class History:
    def __init__(self, folder):
        self.folder = pathlib.Path(folder)
        self.summaries = {}

    def path(self, run_id):
        return self.folder / f"{run_id}.json.gz"

    def ids(self):
        return {p.name[:-8] for p in self.folder.glob("*.json.gz") if ID.fullmatch(p.name[:-8])}

    def save(self, run_id, summary, data):
        self.folder.mkdir(exist_ok=True)
        part = self.folder / f"{run_id}.part"
        with gzip.open(part, "wt", encoding="utf-8", compresslevel=5) as f:
            f.write(json.dumps(summary) + "\n" + json.dumps(data))
        part.replace(self.path(run_id))              # never leaves a half-written run
        self.summaries[run_id] = summary

    def summary(self, run_id):
        """None if the file is damaged."""
        if run_id not in self.summaries:
            try:
                with gzip.open(self.path(run_id), "rt", encoding="utf-8") as f:
                    self.summaries[run_id] = json.loads(f.readline())
            except (OSError, EOFError, ValueError):
                self.summaries[run_id] = None
        return self.summaries[run_id]

    def load(self, run_id):
        with gzip.open(self.path(run_id), "rt", encoding="utf-8") as f:
            f.readline()
            return json.loads(f.readline())
