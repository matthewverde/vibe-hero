// Splits a song into phrases for the constellation view. No drawing, so it can be tested alone.
const SHORTEST = 1.8, LONGEST = 4;         // seconds; whole bars are joined or split to fit

export function planPhrases(beats) {
  const out = [];
  let start = beats[0]?.time ?? 0;
  for (const b of beats) {
    const length = b.time - start;
    if (length > LONGEST - 0.01 || (b.measure && length > SHORTEST - 0.01)) { out.push({ start, end: b.time }); start = b.time; }
  }
  const last = beats.at(-1)?.time ?? 0;
  if (last > start || !out.length) out.push({ start, end: Math.max(last, start + SHORTEST) });
  return out;
}

// Which phrase a time belongs to. Times before the song count as the first, after it as the last.
export function phraseAt(phrases, time) {
  let lo = 0, hi = phrases.length - 1;
  while (lo < hi) { const m = lo + hi + 1 >> 1; if (phrases[m].start <= time + 0.005) lo = m; else hi = m - 1; }
  return lo;
}
