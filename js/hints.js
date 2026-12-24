// Coaching words for the Tactician's hints.
// hintInfo() turns the engine's best move into three steps: a nudge that names the idea without
// giving the move away, then the piece to move, then the move itself with a one-line reason.
// endangered() lists a side's pieces that are under attack and not safely guarded.
import * as Chess from './chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const sqn = Chess.sqName;

// The board with a given side to move, to ask "what if it were their turn?"
const asTurn = (b, turn) => ({ board: b, turn, castle: {}, ep: -1, half: 0, full: 1 });

const canCapture = (st, m) => !Chess.inCheck(Chess.makeMove(st, m).board, st.turn);

// Material (in pawns) the side to move wins by capturing on square s, when both sides keep taking
// there with their cheapest piece only as long as it pays. Pinned pieces can't join in.
function captureGain(st, s) {
  const target = st.board[s];
  if (!target || target.t === 'k') return 0;
  const m = Chess.pseudoMoves(st, true)
    .filter((x) => x.capSq === s && (!x.promo || x.promo === 'q'))
    .sort((x, y) => VAL[st.board[x.from].t] - VAL[st.board[y.from].t])
    .find((x) => canCapture(st, x));
  if (!m) return 0;
  const crowned = m.promo ? VAL.q - VAL.p : 0;
  return Math.max(0, VAL[target.t] + crowned - captureGain(Chess.makeMove(st, m), m.to));
}

// A piece on s is in trouble when the enemy can win material by taking it
function inTrouble(b, s) {
  const p = b[s];
  return !!p && p.t !== 'k' && captureGain(asTurn(b, Chess.opp(p.c)), s) > 0;
}

// Does the side to move have a checkmate on the board?
function hasMateInOne(st) {
  return Chess.legalMoves(st).some((m) => {
    const n = Chess.makeMove(st, m);
    return Chess.inCheck(n.board, n.turn) && !Chess.legalMoves(n).length;
  });
}

// An enemy piece the long-range piece on `from` pins against the king or a more valuable piece
function pinFrom(b, from) {
  const me = b[from];
  if (!'brq'.includes(me.t)) return null;
  const f0 = from & 7, r0 = from >> 3;
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if ((!df && !dr) || (me.t === 'b' && !(df && dr)) || (me.t === 'r' && df && dr)) continue;
      let front = -1;
      for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
        const s = r * 8 + f, p = b[s];
        if (!p) continue;
        if (p.c === me.c) break;
        if (front < 0) { if (p.t === 'k' || p.t === 'p') break; front = s; continue; }
        if (p.t === 'k' || (VAL[p.t] > VAL[b[front].t] && VAL[p.t] > VAL[me.t])) return { front, behind: s };
        break;
      }
    }
  }
  return null;
}

// Pieces of `side` (not pawns, not the king) that are in trouble, the queen whenever she is attacked
export function endangered(b, side) {
  const out = [];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || p.c !== side || p.t === 'p' || p.t === 'k') continue;
    const hit = inTrouble(b, s) || (p.t === 'q' && Chess.attackersOf(b, s, Chess.opp(side)).some((from) => canCapture(asTurn(b, Chess.opp(side)), { from, to: s, capSq: s })));
    if (hit) out.push({ sq: s, t: p.t, id: p.id });
  }
  return out.sort((a, c) => VAL[c.t] - VAL[a.t]);
}
export const pieceWord = (t) => ROLE[t];

// Enemy pieces the piece standing on `from` attacks in board b
function targetsOf(b, from) {
  const me = b[from].c, out = [];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || p.c === me) continue;
    if (Chess.attackersOf(b, s, me).includes(from)) out.push(s);
  }
  return out;
}

const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// state: position with the hinter to move; move: the engine's choice (a legal move object);
// san: its notation; score: engine score for the side to move (centipawns, mate scores > 99000).
export function hintInfo(state, move, san, score = 0) {
  const b = state.board, me = state.turn, them = Chess.opp(me);
  const mover = b[move.from];
  const after = Chess.makeMove(state, move);
  const ab = after.board;
  const movedT = move.promo || mover.t;
  const piece = move.castle ? 'Castle your king.' : `Move your ${ROLE[mover.t]} on ${sqn(move.from)}.`;
  const captured = move.capSq >= 0 ? b[move.capSq] : null;
  const isCheck = san.endsWith('+');
  const withCheck = isCheck ? ', with check' : '';
  const r = (nudge, why) => ({ nudge, piece, why });

  if (san.endsWith('#')) return r('There is a checkmate in one move. Look at every check!', "It's checkmate.");
  if (Chess.isMateScore(score) && score > 0) {
    const n = Math.max(1, Math.ceil((Chess.MATE_SCORE - score) / 2));
    return r(`You have a forced checkmate${n <= 5 ? ` in ${n}` : ''}. Start with forcing moves and keep the king boxed in.`,
      `Starts a forced checkmate${isCheck ? ', beginning with check' : ''}.`);
  }

  // answering a check
  if (Chess.inCheck(b, me)) {
    const checkers = Chess.attackersOf(b, Chess.kingSq(b, me), them);
    if (captured && checkers.includes(move.capSq)) {
      return r('Your king is in check. Can you get rid of the attacker?', `Removes the checking ${ROLE[captured.t]}.`);
    }
    if (mover.t === 'k') return r('Your king is in check. Where is it truly safe?', 'Steps the king out of danger.');
    return r('Your king is in check. Running is not the only answer.', `Blocks the check with the ${ROLE[movedT]}.`);
  }

  // the enemy would mate next move, and this stops it
  if (hasMateInOne(asTurn(b, them)) && !hasMateInOne(after)) {
    return r('The enemy is threatening checkmate. How can you stop it?',
      captured ? `Takes the ${ROLE[captured.t]} and ends the threat of checkmate${withCheck}.` : `Ends the threat of checkmate${withCheck}.`);
  }

  if (move.promo) {
    return r('One of your pawns is close to being crowned.', `Crowns the pawn as a ${ROLE[move.promo]}${withCheck}.`);
  }

  // captures: what is taken, and what the enemy can win back on that square
  const lost = move.castle ? 0 : captureGain(after, move.to);
  if (captured) {
    const gain = VAL[captured.t] - lost;
    const retaken = Chess.pseudoMoves(after, true).some((m) => m.capSq === move.to && canCapture(after, m));
    if (gain > 0) {
      if (!retaken) return r("One of the enemy's pieces is left unguarded.", `Takes the ${ROLE[captured.t]} for free${withCheck}.`);
      if (!lost) return r('There is a capture here that wins material.', `Wins the ${ROLE[captured.t]}: your ${ROLE[movedT]} is safe on ${sqn(move.to)}${withCheck}.`);
      return r('There is a capture here that wins material.', `Trades your ${ROLE[movedT]} for their ${ROLE[captured.t]}, a good deal${withCheck}.`);
    }
    if (gain < 0) return r('A bold sacrifice is in the air.', `Gives up the ${ROLE[movedT]} for a ${ROLE[captured.t]}, and what follows is worth more${withCheck}.`);
    return r('An exchange would help you here.', `Trades your ${ROLE[movedT]} for their ${ROLE[captured.t]}, an even swap that improves your position${withCheck}.`);
  }

  // one of our pieces is in danger and the move deals with it
  const danger = endangered(b, me).filter((d) => d.t !== 'q' || inTrouble(b, d.sq));
  for (const d of danger) {
    const nowSafe = move.from === d.sq ? !inTrouble(ab, move.to) : ab[d.sq] && ab[d.sq].c === me && !inTrouble(ab, d.sq);
    if (!nowSafe) continue;
    const nudge = `Your ${ROLE[d.t]} on ${sqn(d.sq)} is in danger.`;
    if (move.from === d.sq) return r(nudge, `Moves the ${ROLE[d.t]} out of harm's way${withCheck}.`);
    return r(nudge, `Protects the ${ROLE[d.t]} on ${sqn(d.sq)}.`);
  }

  if (lost > 0 && movedT !== 'p') {
    return r('A bold sacrifice is in the air.', `Offers the ${ROLE[movedT]} on ${sqn(move.to)}${withCheck}. Taking it would cost the enemy more.`);
  }

  // a fork: the moved piece hits two worthwhile targets at once and can't simply be taken
  if (!move.castle && !lost) {
    const tg = targetsOf(ab, move.to).filter((s) => {
      const p = ab[s];
      return p.t === 'k' || VAL[p.t] > VAL[movedT] || !Chess.attackersOf(ab, s, them).length;
    });
    if (tg.length >= 2 && tg.some((s) => ab[s].t !== 'p')) {
      const names = tg.map((s) => ab[s]).sort((a, c) => VAL[c.t] - VAL[a.t]).slice(0, 3).map((p) => `the ${ROLE[p.t]}`);
      return r('Look for a move that attacks two things at once.', `Forks ${list(names)}.`);
    }
  }

  if (!isCheck && hasMateInOne(asTurn(ab, me))) {
    return r('You can create a threat the enemy must not ignore.', 'Threatens checkmate on the next move.');
  }

  if (!move.castle && !lost) {
    const pin = pinFrom(ab, move.to), old = pinFrom(b, move.from);
    if (pin && !(old && old.front === pin.front)) {
      return r('One enemy piece is standing in front of a more important one.', `Pins the ${ROLE[ab[pin.front].t]} on ${sqn(pin.front)} against the ${ROLE[ab[pin.behind].t]}${withCheck}.`);
    }
  }

  if (isCheck) return r('A check could seize the initiative.', 'Checks the king and keeps the enemy on the back foot.');

  // a new threat against an enemy piece
  const before = new Set(endangered(b, them).map((d) => d.id));
  const fresh = endangered(ab, them).filter((d) => !before.has(d.id) && d.t !== 'p');
  if (fresh.length) {
    const t = fresh[0];
    return r('You can put real pressure on one of the enemy pieces.', `Attacks the ${ROLE[t.t]} on ${sqn(t.sq)}.`);
  }

  if (move.castle) return r('Your king would be safer tucked away behind its pawns.', 'Castles the king to safety and brings the rook toward the centre.');

  const backRank = me === 'w' ? 0 : 7;
  if (state.full <= 14 && (mover.t === 'n' || mover.t === 'b') && (move.from >> 3) === backRank) {
    return r('Not all of your pieces have joined the fight yet.', `Develops the ${ROLE[mover.t]} toward the centre.`);
  }
  const toF = move.to & 7, toR = move.to >> 3;
  if (mover.t === 'p' && state.full <= 14 && toF >= 2 && toF <= 5 && toR >= 2 && toR <= 5) {
    return r('Fight for the centre of the board.', 'Claims space in the centre.');
  }
  const pawnOn = (f, c) => { for (let rk = 1; rk < 7; rk++) { const p = b[rk * 8 + f]; if (p && p.t === 'p' && p.c === c) return true; } return false; };
  const heavy = b.reduce((n, p) => n + (p && p.t !== 'p' && p.t !== 'k' ? VAL[p.t] : 0), 0);
  if (mover.t === 'r') {
    if (!pawnOn(toF, me) && toF !== (move.from & 7)) {
      return r('Rooks love open lines. Is there a better file for one?', `Puts the rook on ${pawnOn(toF, them) ? 'a half-open' : 'an open'} file, where it can reach the enemy camp.`);
    }
    return r('One of your rooks could be doing more.', 'Brings the rook to a more useful square.');
  }
  if (mover.t === 'k') {
    return heavy <= 26 ? r('In the endgame the king is a fighting piece.', 'Brings the king into play.')
      : r('Your king could stand a little better.', 'Steps the king to a safer square.');
  }
  if (mover.t === 'p') {
    const ahead = (rk) => (me === 'w' ? rk > toR : rk < toR);
    const passed = !b.some((p, s) => p && p.t === 'p' && p.c === them && Math.abs((s & 7) - toF) <= 1 && ahead(s >> 3));
    if (passed) return r('One of your pawns has no enemy pawn left to stop it.', 'Pushes the passed pawn closer to its crown.');
    return r('Think about your pawns. One of them has a useful step to take.', 'A useful pawn step that helps your position.');
  }
  return r('No tactics right now. Which of your pieces could stand better?', `Brings the ${ROLE[mover.t]} to a better square.`);
}
