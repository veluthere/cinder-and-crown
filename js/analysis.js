// Post-game analysis: the engine evaluates every position of a finished game, each move is
// classified by how much winning chance it gave away, and a win-chance chart is drawn.
// "Win chance" is the expected score (a draw counts half) derived from the engine evaluation.
import * as Chess from './chess.js';
import { analysisChannel } from './ai-client.js';
import { isBookLine } from './openings.js';

const CP_CAP = 1500;
// Expected score for White (0..1) from a White-perspective centipawn evaluation
export const winChance = (cp) => 1 / (1 + Math.pow(10, -Math.max(-CP_CAP, Math.min(CP_CAP, cp)) / 400));

export const MARKS = {
  inaccuracy: { glyph: '?!', label: 'Inaccuracy', min: 0.05 },
  mistake: { glyph: '?', label: 'Mistake', min: 0.1 },
  blunder: { glyph: '??', label: 'Blunder', min: 0.18 },
};

export function classify(loss) {
  if (loss >= MARKS.blunder.min) return 'blunder';
  if (loss >= MARKS.mistake.min) return 'mistake';
  if (loss >= MARKS.inaccuracy.min) return 'inaccuracy';
  return null;
}

// Every move gets one grade, from the winning chance it gave away (0..1, mover's point of view)
export const QUALITY = {
  book: { glyph: '▤', label: 'Book', tip: 'A known opening move' },
  best: { glyph: '★', label: 'Best', tip: "The engine's own choice" },
  excellent: { glyph: '✔', label: 'Excellent', tip: 'Gives away almost nothing' },
  good: { glyph: '✓', label: 'Good', tip: 'A small concession' },
  inaccuracy: { glyph: '?!', label: 'Inaccuracy', tip: 'A better move was available' },
  mistake: { glyph: '?', label: 'Mistake', tip: 'Gives away a real share of the win' },
  blunder: { glyph: '??', label: 'Blunder', tip: 'Throws away a large share of the win' },
};
export const QUALITY_ORDER = ['book', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

export function gradeMove({ loss, isBest, book }) {
  const bad = isBest ? null : classify(loss);
  if (book && bad !== 'mistake' && bad !== 'blunder') return 'book';
  if (bad) return bad;
  if (isBest) return 'best';
  return loss < 0.02 ? 'excellent' : 'good';
}


// game.timeline[i].state is the position before ply i+1. Returns a cancel function.
export function analyzeGame(game, { onProgress, onDone }) {
  const tl = game.timeline;
  const items = [];
  const counts = {};
  for (let i = 0; i < tl.length; i++) {
    const k = Chess.posKey(tl[i].state);
    // repetition history up to and including this position, so the position that completes a
    // threefold repetition is scored as the draw it is
    counts[k] = (counts[k] || 0) + 1;
    items.push({ state: tl[i].state, posCounts: { ...counts } });
  }
  const n = items.length;
  const timeMs = Math.round(Math.max(120, Math.min(400, 14000 / n)));
  const evals = new Array(n).fill(null); // White-perspective centipawns
  const bests = new Array(n).fill(null);
  // Work from the end of the game back to the start: the engine remembers what it has just seen, so
  // every position is judged knowing how the game went on, and the scores of neighbours agree.
  analysisChannel.request({ type: 'analyze', items: items.slice().reverse(), timeMs }, (msg) => {
    if (msg.type === 'step') {
      const i = n - 1 - msg.index, st = items[i].state;
      const r = msg.result;
      evals[i] = st.turn === 'w' ? r.score : -r.score;
      bests[i] = r.best;
      if (onProgress) onProgress((msg.index + 1) / n);
    } else if (msg.type === 'done') {
      onDone(summarize(game, evals, bests));
    }
  });
  return () => analysisChannel.cancel();
}

function summarize(game, evals, bests) {
  const tl = game.timeline;
  const moves = [];
  const fresh = () => ({ acc: [], ...Object.fromEntries(QUALITY_ORDER.map((k) => [k, 0])) });
  const sides = { w: fresh(), b: fresh() };
  const standardStart = Chess.toFEN(tl[0].state) === Chess.toFEN(Chess.initialState());
  for (let i = 0; i + 1 < tl.length; i++) {
    const mover = tl[i].state.turn;
    const before = mover === 'w' ? winChance(evals[i]) : 1 - winChance(evals[i]);
    const after = mover === 'w' ? winChance(evals[i + 1]) : 1 - winChance(evals[i + 1]);
    const loss = Math.max(0, before - after);
    const played = tl[i + 1].last;
    const best = bests[i];
    const isBest = !!(best && played && best.from === played.from && best.to === played.to &&
      (best.promo || null) === (played.promo || null));
    const mark = isBest ? null : classify(loss);
    // per-move accuracy, same shape as common online formulas (100 = no loss)
    const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669));
    sides[mover].acc.push(acc);
    const book = standardStart && !!game.sans && isBookLine(game.sans.slice(0, i + 1));
    const quality = gradeMove({ loss, isBest, book });
    sides[mover][quality]++;
    // White's win chance before and after the move, and the mover's own before / after
    moves.push({
      ply: i + 1, no: tl[i].state.full, mover, loss, mark, quality, isBest, best, evalAfter: evals[i + 1],
      wBefore: winChance(evals[i]), wAfter: winChance(evals[i + 1]), before, after,
    });
  }
  // turning points: the biggest swings of the game (mistakes and blunders), in game order
  const turning = moves.filter((m) => m.mark === 'mistake' || m.mark === 'blunder')
    .sort((a, b) => b.loss - a.loss).slice(0, 4).sort((a, b) => a.ply - b.ply);
  for (const c of ['w', 'b']) {
    const a = sides[c].acc;
    sides[c].accuracy = a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  }
  return { evals, moves, sides, turning };
}

export const pct = (x) => `${Math.round(x * 100)}%`;

// Win-chance chart as an SVG string: the line is the Holy Kingdom's chance (top = 100%), gold above
// 50% and ember below. Gridlines at 25/50/75%, coloured dots on marked moves, a cursor on activePly.
export function chartSVG(result, activePly = null, w = 220, h = 70) {
  const ev = result.evals;
  const n = ev.length;
  if (n < 2) return '';
  const pad = 3;
  const x = (i) => (i / (n - 1)) * w;
  const y = (cp) => pad + (1 - winChance(cp)) * (h - 2 * pad);
  let line = '';
  ev.forEach((cp, i) => { line += `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(cp).toFixed(1)}`; });
  const mid = h / 2;
  const area = `${line}L${w},${mid}L0,${mid}Z`;
  const grid = [0.25, 0.5, 0.75].map((f) => {
    const gy = pad + (1 - f) * (h - 2 * pad);
    return `<line x1="0" x2="${w}" y1="${gy}" y2="${gy}" stroke="rgba(255,255,255,${f === 0.5 ? 0.22 : 0.08})" stroke-width="0.6" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  const dots = result.moves.filter((m) => m.mark).map((m) => {
    const c = m.mark === 'blunder' ? '#ff4a3a' : m.mark === 'mistake' ? '#ffa040' : '#ffe08a';
    return `<circle cx="${x(m.ply).toFixed(1)}" cy="${y(ev[m.ply]).toFixed(1)}" r="2.6" fill="${c}"><title>Move ${m.no || Math.ceil(m.ply / 2)}: ${MARKS[m.mark].label} (${pct(m.before)} → ${pct(m.after)})</title></circle>`;
  }).join('');
  const cursor = activePly !== null && activePly >= 0 && activePly < n
    ? `<line x1="${x(activePly)}" x2="${x(activePly)}" y1="0" y2="${h}" stroke="#67d6ff" stroke-width="1" opacity="0.85" vector-effect="non-scaling-stroke"/><circle cx="${x(activePly)}" cy="${y(ev[activePly])}" r="2.4" fill="#67d6ff"/>` : '';
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="eval-svg" role="img" aria-label="Holy Kingdom win chance over the game">
    <defs><clipPath id="evTop"><rect x="0" y="0" width="${w}" height="${mid}"/></clipPath>
    <clipPath id="evBot"><rect x="0" y="${mid}" width="${w}" height="${mid}"/></clipPath></defs>
    <rect x="0" y="0" width="${w}" height="${h}" fill="rgba(0,0,0,0.25)"/>
    <path d="${area}" fill="rgba(230,189,98,0.42)" clip-path="url(#evTop)"/>
    <path d="${area}" fill="rgba(255,74,36,0.38)" clip-path="url(#evBot)"/>
    ${grid}
    <path d="${line}" fill="none" stroke="#f1e2bd" stroke-width="1.1" vector-effect="non-scaling-stroke"/>
    ${cursor}${dots}</svg>`;
}

// Ply index (0..n-1) under a click at clientX on the chart element
export function plyFromChart(el, clientX, n) {
  const r = el.getBoundingClientRect();
  const t = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  return Math.round(t * (n - 1));
}
