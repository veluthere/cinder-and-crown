// Persistent player records: results against the AI with an estimated rating, and the War Council
// puzzle deck built from the player's own mistakes. Stored in localStorage when it is available;
// without it everything still works for the current visit.
const STATS_KEY = 'crown_cinder_stats_v1';
const PUZZLE_KEY = 'crown_cinder_puzzles_v1';
const MAX_GAMES = 30;
const MAX_PUZZLES = 60;

function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v || fallback; } catch { return fallback; }
}
function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* unavailable */ } }

// ---------------------------------------------------------------- stats
const freshStats = () => ({ rating: 800, played: 0, rated: 0, total: { w: 0, l: 0, d: 0 }, byLevel: {}, bestAccuracy: null, games: [] });
let stats = { ...freshStats(), ...load(STATS_KEY, {}) };
export const getStats = () => stats;

// Games rated so far (older saves predate the count, and every game they hold was rated)
export const ratedCount = () => (typeof stats.rated === 'number' ? stats.rated : stats.played);

// result: 'w' | 'l' | 'd' from the player's point of view. oppElo: the AI level's estimated rating.
// A game in which the player took a hint is kept in the records but leaves the rating untouched.
export function recordGame({ level, levelName, oppElo, side, result, endType, moves, hints, coached = false }) {
  const rated = !hints;
  const before = Math.round(stats.rating);
  if (rated) {
    const score = result === 'w' ? 1 : result === 'd' ? 0.5 : 0;
    const expected = 1 / (1 + 10 ** ((oppElo - stats.rating) / 400));
    const n = ratedCount();
    const k = n < 10 ? 48 : 28; // provisional rating moves faster
    stats.rating = Math.max(100, stats.rating + k * (score - expected));
    stats.rated = n + 1;
  } else if (typeof stats.rated !== 'number') {
    stats.rated = stats.played;
  }
  stats.played++;
  stats.total[result]++;
  const lv = stats.byLevel[level] || (stats.byLevel[level] = { w: 0, l: 0, d: 0 });
  lv[result]++;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  stats.games.unshift({
    id, date: Date.now(), level, levelName, side, result, endType, moves, hints, coached, unrated: !rated,
    accuracy: null, ratingAfter: Math.round(stats.rating), delta: Math.round(stats.rating) - before,
  });
  stats.games = stats.games.slice(0, MAX_GAMES);
  store(STATS_KEY, stats);
  return id;
}

export function setGameAccuracy(id, accuracy) {
  const g = stats.games.find((x) => x.id === id);
  if (!g || accuracy === null || accuracy === undefined) return;
  g.accuracy = Math.round(accuracy);
  if (stats.bestAccuracy === null || g.accuracy > stats.bestAccuracy) stats.bestAccuracy = g.accuracy;
  store(STATS_KEY, stats);
}

export function resetStats() { stats = freshStats(); store(STATS_KEY, stats); }

// Rating after each rated war still on file, oldest first, led by the rating before the first of them
export function ratingHistory() {
  const g = stats.games.filter((x) => !x.unrated && typeof x.ratingAfter === 'number').reverse();
  return g.length ? { start: g[0].ratingAfter - g[0].delta, games: g } : { start: Math.round(stats.rating), games: [] };
}
export const findGame = (id) => stats.games.find((x) => x.id === id) || null;

// ---------------------------------------------------------------- War Council puzzles
let puzzles = load(PUZZLE_KEY, []);
export const getPuzzles = () => puzzles;

// p: { fen, side, best: {from, to, promo}, bestSan, playedSan, before, mark, levelName }
export function addPuzzles(list) {
  let added = 0;
  for (const p of list) {
    if (puzzles.some((x) => x.fen === p.fen)) continue;
    puzzles.unshift({ ...p, id: `${Date.now()}-${added}-${Math.random().toString(36).slice(2, 6)}`, date: Date.now(), solved: false, tries: 0 });
    added++;
  }
  // over the cap, drop solved puzzles first, then the oldest
  while (puzzles.length > MAX_PUZZLES) {
    let i = puzzles.map((x) => x.solved).lastIndexOf(true);
    if (i < 0) i = puzzles.length - 1;
    puzzles.splice(i, 1);
  }
  store(PUZZLE_KEY, puzzles);
  return added;
}

export function updatePuzzle(id, patch) {
  const p = puzzles.find((x) => x.id === id);
  if (!p) return;
  Object.assign(p, patch);
  store(PUZZLE_KEY, puzzles);
}

export function removePuzzle(id) {
  puzzles = puzzles.filter((x) => x.id !== id);
  store(PUZZLE_KEY, puzzles);
}
