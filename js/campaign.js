// The Ashen Crown: a campaign of twelve story battles told from both sides of the war. This file holds
// the battles, their rules and the saved progress; main.js plays them and draws the war map.
import * as Chess from './chess.js';

const KEY = 'cc_campaign_v1';

// goal kinds: mate (checkmate within `within` of your moves), win (checkmate, however long it takes),
// take (capture the piece `piece` within ...), promote (a pawn reaches the last rank within ...),
// survive (still standing after `moves` of your moves).
// The second star asks for speed (`par` moves) or, for a defence, few losses (`losses`).
export const ACTS = [
  { title: 'The Ashen Gate', side: 'w', line: 'The Holy Kingdom holds the last pass in the north.' },
  { title: "The Dragon's Hour", side: 'b', line: 'Every war has another side. Now you lead the Dragon Legion.' },
  { title: 'The Last Light', side: 'w', line: 'Two armies, one hall. The crown will be settled here.' },
];
export const BATTLES = [
  { id: 'dawn', act: 0, side: 'w', level: 'archmage', title: 'First Light', fen: '6k1/5ppp/8/8/8/1P6/P4PPP/3R2K1 w - - 0 1',
    goal: { kind: 'mate', within: 3 }, par: 1,
    story: 'The night watch has penned the Dragon Lord behind his own spears. One tower stands ready, and nothing guards his back.' },
  { id: 'fork', act: 0, side: 'w', level: 'archmage', title: 'The Rider at the Gate', fen: 'q3k2r/ppp2ppp/8/3N4/8/1P6/P1P2PPP/R5K1 w k - 0 1',
    goal: { kind: 'take', piece: 'q', within: 4 }, par: 2,
    story: 'The Dragon Queen sleeps in the corner tower. A single rider can threaten two crowns at once.' },
  { id: 'horde', act: 0, side: 'w', level: 'squire', title: 'The Horde Below', fen: '4k3/pppppppp/pppppppp/1pp2pp1/8/8/PPPPPPPP/RNBQKBNR w KQ - 0 1',
    goal: { kind: 'win' }, par: 40,
    story: 'Twenty Dragonkin climb out of the ash, shoulder to shoulder, with no captain but the Dragon Lord himself. Break the wall and find him.' },
  { id: 'altar', act: 0, side: 'w', level: 'archmage', title: "The Priest's Gambit", fen: 'r4k1r/ppp1qp2/4bNp1/4p1B1/2PnP2p/3PQ2P/PR2BPP1/5RK1 w - - 0 1',
    goal: { kind: 'mate', within: 4 }, par: 2,
    story: 'The enemy host is larger, but its lord stands in the open. A priest offers himself so the queen may pass.' },
  { id: 'pass', act: 0, side: 'w', level: 'warlord', title: 'Hold the Pass', fen: '4r1k1/ppp2ppp/2n5/q2r4/8/2P2N2/P1P2PPP/R2Q1RK1 w - - 0 1',
    goal: { kind: 'survive', moves: 12 }, losses: 3,
    story: 'You are outnumbered and relief is twelve moves away. Do not win. Do not run. Hold.' },
  { id: 'pyre', act: 1, side: 'b', level: 'archmage', title: 'Embers of Revenge', fen: 'r7/1b3k2/p4p1p/2p5/pP3Pq1/3r2P1/4p2P/4RRK1 b - - 0 1',
    goal: { kind: 'mate', within: 4 }, par: 2,
    story: 'They drove your brood out of the mountains. Tonight their High King sits behind a single row of shields.' },
  { id: 'drakes', act: 1, side: 'b', level: 'squire', title: 'Flight of Drakes', fen: '1nnqknn1/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQ - 0 1',
    goal: { kind: 'win' }, par: 40,
    story: 'Four drakes answer the call, and the Dragon Queen flies with them. The Kingdom marches without its Saint. Leave nothing standing.' },
  { id: 'crawl', act: 1, side: 'b', level: 'champion', title: 'The Long Crawl', fen: '8/5kpp/8/2p5/1p3K2/8/P5PP/8 b - - 0 1',
    goal: { kind: 'promote', within: 16 }, par: 12,
    story: 'Only the smallest are left. If one of them reaches the far wall, it will rise as something the Kingdom has never seen.' },
  { id: 'coil', act: 1, side: 'b', level: 'archmage', title: 'The Coil Tightens', fen: '4r2k/6bp/5p2/1p1p1P2/pq5B/4r1PP/P1R4K/8 b - - 0 1',
    goal: { kind: 'mate', within: 5 }, par: 3,
    story: 'The High King has slipped his guard and walks the edge of the field. Close every door, one after another.' },
  { id: 'towers', act: 1, side: 'b', level: 'knight', title: 'Four Towers', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RRB1KBRR w - - 0 1',
    goal: { kind: 'win' }, par: 45,
    story: 'The Cathedral has rolled out all its towers and left its riders at home. Stone is strong. Stone is slow.' },
  { id: 'spire', act: 2, side: 'w', level: 'archmage', title: 'Break the Spire', fen: 'r6k/1pqbR3/p1n3p1/2Pp3p/3p4/P2B1PQP/1P6/2R3K1 w - - 0 1',
    goal: { kind: 'mate', within: 5 }, par: 3,
    story: 'Their last stronghold is cracking. Throw a tower at the gate and do not stop until it falls.' },
  { id: 'crown', act: 2, side: 'w', level: 'champion', title: 'The Ashen Crown', fen: '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1',
    goal: { kind: 'win' }, par: 45,
    story: 'Every banner that still flies is in this hall. One Dragonspire has already fallen. Finish it.' },
];
export const byId = (id) => BATTLES.find((b) => b.id === id) || null;
export const nextBattle = (id) => BATTLES[BATTLES.findIndex((b) => b.id === id) + 1] || null;

const NAME = { w: { q: 'Saint Queen', k: 'High King' }, b: { q: 'Dragon Queen', k: 'Dragon Lord' } };
const moves = (n) => `${n} ${n === 1 ? 'move' : 'moves'}`;
export function goalText(b) {
  const g = b.goal, foe = Chess.opp(b.side);
  if (g.kind === 'mate') return `Checkmate within ${moves(g.within)}`;
  if (g.kind === 'win') return `Checkmate the ${NAME[foe].k}`;
  if (g.kind === 'take') return `Capture the ${NAME[foe][g.piece]} within ${moves(g.within)}`;
  if (g.kind === 'promote') return `Promote a pawn within ${moves(g.within)}`;
  return `Survive ${moves(g.moves)}`;
}
// what each of the three stars asks for
export const starTexts = (b) => ['Reach the goal',
  b.losses !== undefined ? `Lose no more than ${b.losses} pieces` : b.par === 1 ? 'In a single move' : `In ${moves(b.par)} or fewer`,
  'No hints, no moves taken back'];

// `timeline` is the game's list of { state, last } from the start of the battle. Returns null while the
// battle goes on, else { won, reason, stars, moves }.
export function judge(b, timeline, { helped = false, status = null } = {}) {
  const g = b.goal, now = timeline[timeline.length - 1].state, foe = Chess.opp(b.side);
  const mine = timeline.slice(1).filter((_, i) => timeline[i].state.turn === b.side).length;
  const st = status || Chess.gameStatus(now, {});
  const mated = st.type === 'checkmate' ? st.winner : null;
  const count = (s, c) => s.board.reduce((n, p) => n + (p && p.c === c ? 1 : 0), 0);
  const win = () => {
    const second = b.losses !== undefined ? count(timeline[0].state, b.side) - count(now, b.side) <= b.losses : mine <= b.par;
    return { won: true, moves: mine, stars: [true, second, !helped] };
  };
  const lose = (reason) => ({ won: false, reason, moves: mine, stars: [false, false, false] });
  if (mated === b.side) return win();
  if (mated === foe) return lose(`The ${NAME[b.side].k} has fallen.`);
  if (g.kind === 'survive') {
    if (mine >= g.moves && now.turn === b.side) return win();
    return st.over ? win() : null; // any draw means the line held
  }
  if (g.kind === 'take' && timeline.some((t, i) => i && t.last && t.last.capSq >= 0 && timeline[i - 1].state.turn === b.side && timeline[i - 1].state.board[t.last.capSq].t === g.piece)) return win();
  if (g.kind === 'promote' && timeline.some((t, i) => i && t.last && t.last.promo && timeline[i - 1].state.turn === b.side)) return win();
  if (st.over) return lose('The battle ended without a victor.');
  if (g.within && mine >= g.within) return lose(g.kind === 'mate' ? `The ${NAME[foe].k} slipped away.` : 'The moment has passed.');
  return null;
}
export const movesLeft = (b, timeline) => {
  const mine = timeline.slice(1).filter((_, i) => timeline[i].state.turn === b.side).length;
  const n = b.goal.within || b.goal.moves;
  return n ? Math.max(0, n - mine) : null;
};

// ---------------------------------------------------------------- progress: { [id]: [bool, bool, bool] }
let progress = {};
try { const p = JSON.parse(localStorage.getItem(KEY)); if (p && typeof p === 'object') progress = p; } catch { /* storage is off: progress lasts for this visit */ }
export const starsOf = (id) => (Array.isArray(progress[id]) ? progress[id] : [false, false, false]);
export const wonBattle = (id) => !!starsOf(id)[0];
// a battle opens when the one before it is won
export const isOpen = (id) => { const i = BATTLES.findIndex((b) => b.id === id); return i <= 0 || wonBattle(BATTLES[i - 1].id) || wonBattle(id); };
export const totalStars = () => BATTLES.reduce((n, b) => n + starsOf(b.id).filter(Boolean).length, 0);
export const current = () => BATTLES.find((b) => !wonBattle(b.id)) || null;
// keeps every star ever earned; returns the ones that are new
export function record(id, stars) {
  const old = starsOf(id), fresh = stars.map((s, i) => s && !old[i]);
  progress[id] = old.map((s, i) => s || stars[i]);
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* as above */ }
  return fresh;
}
