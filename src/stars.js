// Stars for finished songs. No browser code, so it can be tested alone.
// They depend on the share of the best possible score, so long and short songs, and every difficulty, are judged alike.
// Limits come from simulations: about 50, 70, 82, 92 and 96% of the notes, or fewer in long streaks.
export const LIMITS = [0.08, 0.18, 0.27, 0.42, 0.62];

// The score for hitting everything without strumming too often. The whammy bar can add a little more.
export function bestScore(notes) {
  let score = 0;
  notes.forEach((n, i) => {
    let frets = 0;
    for (let m = n.mask; m; m &= m - 1) frets++;
    score += 50 * Math.min(4, 1 + Math.floor((i + 1) / 10)) * (Math.max(1, frets) + (n.len || 0));
  });
  return score;
}

export const starsFor = (score, best) => LIMITS.filter(l => best > 0 && score / best >= l).length;

// The same with parts of stars, for the display during a song: 2.5 is halfway to the third.
export function starsSoFar(score, best) {
  const share = best > 0 ? score / best : 0, i = LIMITS.findIndex(l => share < l);
  if (i < 0) return LIMITS.length;
  const from = LIMITS[i - 1] ?? 0;
  return i + (share - from) / (LIMITS[i] - from);
}

export const drawn = stars => '★'.repeat(stars) + '☆'.repeat(LIMITS.length - stars);
