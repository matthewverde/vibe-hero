"""Finds what to practise: where in the song, and on which kinds of notes, a player loses hits."""
import collections

FRETS = ("green", "red", "yellow", "blue", "orange")
BLOCK = 15          # seconds, when the chart doesn't name its sections


def fret_names(mask):
    return "+".join(n for i, n in enumerate(FRETS) if mask >> i & 1) or "open"


def median(values):
    return sorted(values)[len(values) // 2] if values else None


def section_of(info, t):
    """(position, name) of the part of the song at time t."""
    sections = info.get("sections") or []
    if not sections:
        n = int(max(0, t) // BLOCK)
        stamp = lambda s: f"{s // 60}:{s % 60:02}"
        return n, f"{stamp(n * BLOCK)}-{stamp((n + 1) * BLOCK)}"
    i = sum(start <= t + 0.01 for start, _ in sections) - 1
    return i, sections[i][1] if i >= 0 else "Start"


def note_kind(mask, kind):
    return ("chord" if mask & (mask - 1) else "single note") + {"strum": ", strummed", "hopo": ", hammer-on or pull-off", "tap": ", tap"}[kind]


def speed(gap):
    return "first note" if gap is None else "very fast (under 150 ms apart)" if gap < 150 else "fast (150-250 ms)" if gap < 250 else "medium (250-500 ms)" if gap < 500 else "slow (over 500 ms)"


def rows(run):
    """One row for every note the run got to."""
    notes, out = run.info["notes"], []
    judged = {e["note"]: e for e in run.of("hit", "miss")}
    for i, e in sorted(judged.items()):
        t, mask, kind = notes[i][:3]
        before = notes[i - 1] if i else None
        out.append({"time": t, "section": section_of(run.info, t), "kind": note_kind(mask, kind),
                    "change": f"{fret_names(before[1])} to {fret_names(mask)}" if before and before[1] != mask else None,
                    "speed": speed((t - before[0]) * 1000 if before else None), "hit": e["type"] == "hit",
                    "error": (e["noteTime"] - t) * 1000 if e.get("how") == "strum" else None})
    return out


def tally(found, key, least):
    groups = collections.defaultdict(list)
    for r in found:
        if r[key] is not None:
            groups[r[key]].append(r)
    out = []
    for name, g in groups.items():
        if len(g) < least:
            continue
        missed = sum(not r["hit"] for r in g)
        errors = [r["error"] for r in g if r["error"] is not None]
        out.append({"name": name, "notes": len(g), "missed": missed, "hitPercent": round(100 * (1 - missed / len(g)), 1),
                    "strumsUsuallyMs": round(median(errors)) if len(errors) >= 5 else None})
    return out


def coach(runs, summaries):
    """runs: newest first, all of the same song and difficulty. summaries: every such run, newest first."""
    each = [rows(r) for r in runs]
    found = [r for run in each for r in run]
    if not found:
        return {"message": "No notes were played in these runs."}
    rate = sum(not r["hit"] for r in found) / len(found)
    # Missed notes beyond what this player's average would predict: many notes and a poor rate both count.
    excess = lambda g: g["missed"] - rate * g["notes"]
    worst = lambda groups: sorted((g for g in groups if excess(g) >= 1), key=excess, reverse=True)

    sections = sorted(tally(found, "section", 1), key=lambda g: g["name"][0])
    for g in sections:
        trend = []
        for run in reversed(each):
            here = [r["hit"] for r in run if r["section"] == g["name"]]
            if here:
                trend.append(round(100 * sum(here) / len(here)))
        g["hitPercentOldestToNewest"] = trend
    weak_sections = worst([g for g in sections if g["notes"] >= 8])[:3]
    for g in sections:
        g["name"] = g["name"][1]
    changes = worst(tally(found, "change", 4))[:6]
    kinds, speeds = tally(found, "kind", 5), tally(found, "speed", 5)

    focus = [f"{g['name']}: {g['missed']} of {g['notes']} notes missed" for g in weak_sections]
    focus += [f"Changing from {g['name']}: {g['missed']} of {g['notes']} missed" for g in changes[:2]]
    focus += [f"{g['name'][0].upper() + g['name'][1:]}: {g['missed']} of {g['notes']} missed" for g in worst(kinds)[:1] + worst(speeds)[:1]]
    errors = [r["error"] for r in found if r["error"] is not None]
    timing = None
    if len(errors) >= 20:
        third = len(errors) // 3
        timing = {"medianMs": round(median(errors)), "typicalSpreadMs": round(median([abs(e - median(errors)) for e in errors])),
                  "within20MsPercent": round(100 * sum(abs(e) <= 20 for e in errors) / len(errors)), "meaning": "positive = late"}
        if len(runs) == 1:
            timing["firstThirdMs"], timing["lastThirdMs"] = round(median(errors[:third])), round(median(errors[-third:]))
    return {"song": runs[0].info["song"], "difficulty": runs[0].info["difficulty"], "runsCombined": len(runs),
            "notesJudged": len(found), "hitPercent": round(100 * (1 - rate), 1), "practiceFirst": focus,
            "sectionsInOrder": sections, "hardestFretChanges": changes, "byKind": kinds, "bySpeed": speeds, "strumTiming": timing,
            "progressOldestToNewest": [{k: s.get(k) for k in ("id", "hitPercent", "notesPlayed", "totalNotes", "bestStreak", "finished", "imported")} for s in reversed(summaries)][-15:],
            "note": "Runs that stopped early only cover the first sections, so compare sections rather than overall percentages."}
