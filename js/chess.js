// Chess rules, opening book, engine and AI levels.
// Zero dependencies (also used inside the AI web worker and the Node tests).
// Squares are 0..63, index = rank * 8 + file. Rank 0 = White's home rank ("1").

export const FILES = 'abcdefgh';
export const sqName = (s) => FILES[s & 7] + ((s >> 3) + 1);
// UCI long algebraic (e2e4, e7e8q; castling as the king's two-square move)
export const toUci = (m) => sqName(m.from) + sqName(m.to) + (m.promo || '');
export const parseSq = (name) => {
  if (!name || name.length !== 2) return -1;
  const f = FILES.indexOf(name[0]), r = Number(name[1]) - 1;
  return f >= 0 && r >= 0 && r < 8 ? r * 8 + f : -1;
};
export const opp = (c) => (c === 'w' ? 'b' : 'w');
const sq = (f, r) => r * 8 + f;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ALL = DIAG.concat(ORTH);

export function initialState() {
  const board = new Array(64).fill(null);
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  let id = 0;
  for (let f = 0; f < 8; f++) {
    board[sq(f, 0)] = { t: back[f], c: 'w', id: id++ };
    board[sq(f, 1)] = { t: 'p', c: 'w', id: id++ };
    board[sq(f, 6)] = { t: 'p', c: 'b', id: id++ };
    board[sq(f, 7)] = { t: back[f], c: 'b', id: id++ };
  }
  return {
    board,
    turn: 'w',
    castle: { wK: true, wQ: true, bK: true, bQ: true },
    castleFiles: { wK: 7, wQ: 0, bK: 7, bQ: 0 },
    ep: -1,
    half: 0,
    full: 1,
  };
}

function cloneState(st) {
  return {
    board: st.board.slice(),
    turn: st.turn,
    castle: { ...st.castle },
    castleFiles: st.castleFiles ? { ...st.castleFiles } : { wK: 7, wQ: 0, bK: 7, bQ: 0 },
    ep: st.ep,
    half: st.half,
    full: st.full,
  };
}

export function isAttacked(b, s, by) {
  const f = s & 7, r = s >> 3;
  const pr = by === 'w' ? r - 1 : r + 1;
  if (pr >= 0 && pr < 8) {
    for (const df of [-1, 1]) {
      const pf = f + df;
      if (pf < 0 || pf > 7) continue;
      const p = b[sq(pf, pr)];
      if (p && p.c === by && p.t === 'p') return true;
    }
  }
  for (const [df, dr] of KN) {
    const f2 = f + df, r2 = r + dr;
    if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) continue;
    const p = b[sq(f2, r2)];
    if (p && p.c === by && p.t === 'n') return true;
  }
  for (const [df, dr] of ALL) {
    const f2 = f + df, r2 = r + dr;
    if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) continue;
    const p = b[sq(f2, r2)];
    if (p && p.c === by && p.t === 'k') return true;
  }
  for (const [dirs, kinds] of [[ORTH, 'rq'], [DIAG, 'bq']]) {
    for (const [df, dr] of dirs) {
      let f2 = f + df, r2 = r + dr;
      while (f2 >= 0 && f2 < 8 && r2 >= 0 && r2 < 8) {
        const p = b[sq(f2, r2)];
        if (p) {
          if (p.c === by && kinds.includes(p.t)) return true;
          break;
        }
        f2 += df; r2 += dr;
      }
    }
  }
  return false;
}

export function attackersOf(b, s, by) {
  const out = [];
  const f = s & 7, r = s >> 3;
  const pr = by === 'w' ? r - 1 : r + 1;
  if (pr >= 0 && pr < 8) {
    for (const df of [-1, 1]) {
      const pf = f + df;
      if (pf < 0 || pf > 7) continue;
      const idx = sq(pf, pr), p = b[idx];
      if (p && p.c === by && p.t === 'p') out.push(idx);
    }
  }
  for (const [df, dr] of KN) {
    const f2 = f + df, r2 = r + dr;
    if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) continue;
    const idx = sq(f2, r2), p = b[idx];
    if (p && p.c === by && p.t === 'n') out.push(idx);
  }
  for (const [df, dr] of ALL) {
    const f2 = f + df, r2 = r + dr;
    if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) continue;
    const idx = sq(f2, r2), p = b[idx];
    if (p && p.c === by && p.t === 'k') out.push(idx);
  }
  for (const [dirs, kinds] of [[ORTH, 'rq'], [DIAG, 'bq']]) {
    for (const [df, dr] of dirs) {
      let f2 = f + df, r2 = r + dr;
      while (f2 >= 0 && f2 < 8 && r2 >= 0 && r2 < 8) {
        const idx = sq(f2, r2), p = b[idx];
        if (p) {
          if (p.c === by && kinds.includes(p.t)) out.push(idx);
          break;
        }
        f2 += df; r2 += dr;
      }
    }
  }
  return out;
}

function pushPawn(out, from, to, capSq, toRank) {
  if (toRank === 7 || toRank === 0) {
    for (const promo of ['q', 'r', 'b', 'n']) out.push({ from, to, capSq, promo });
  } else out.push({ from, to, capSq });
}

function canCastleSide(st, c, side, kingS, home) {
  const b = st.board, o = opp(c);
  if (!st.castle[c + side]) return null;
  const cf = st.castleFiles || { wK: 7, wQ: 0, bK: 7, bQ: 0 };
  const rFile = cf[c + side];
  const rookS = sq(rFile, home);
  const rk = b[rookS];
  if (!rk || rk.t !== 'r' || rk.c !== c) return null;

  const kFile = kingS & 7;
  const kDestFile = side === 'K' ? 6 : 2;
  const rDestFile = side === 'K' ? 5 : 3;

  // All squares traversed by king or rook must be empty (ignoring king & rook themselves)
  const minF = Math.min(kFile, kDestFile, rFile, rDestFile);
  const maxF = Math.max(kFile, kDestFile, rFile, rDestFile);
  for (let f = minF; f <= maxF; f++) {
    const s = sq(f, home);
    if (s === kingS || s === rookS) continue;
    if (b[s]) return null;
  }

  // King cannot start in check, pass through check, or land in check
  const step = kDestFile >= kFile ? 1 : -1;
  for (let f = kFile; ; f += step) {
    if (isAttacked(b, sq(f, home), o)) return null;
    if (f === kDestFile) break;
  }

  return { from: kingS, to: sq(kDestFile, home), capSq: -1, castle: side, rookFrom: rookS, rookTo: sq(rDestFile, home) };
}

export function pseudoMoves(st, capturesOnly = false) {
  const b = st.board, c = st.turn, o = opp(c), out = [];

  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || p.c !== c) continue;
    const f = s & 7, r = s >> 3;
    if (p.t === 'p') {
      const dir = c === 'w' ? 1 : -1, r1 = r + dir;
      if (r1 < 0 || r1 > 7) continue;
      const one = sq(f, r1);
      if (!b[one] && (!capturesOnly || r1 === 0 || r1 === 7)) {
        pushPawn(out, s, one, -1, r1);
        const start = c === 'w' ? 1 : 6;
        if (!capturesOnly && r === start && !b[sq(f, r + 2 * dir)]) {
          out.push({ from: s, to: sq(f, r + 2 * dir), capSq: -1, double: true });
        }
      }
      for (const df of [-1, 1]) {
        const f2 = f + df;
        if (f2 < 0 || f2 > 7) continue;
        const t = sq(f2, r1), q = b[t];
        if (q && q.c === o) pushPawn(out, s, t, t, r1);
        else if (!q && t === st.ep) {
          out.push({ from: s, to: t, capSq: sq(f2, r), ep: true });
        }
      }
    } else if (p.t === 'n' || p.t === 'k') {
      for (const [df, dr] of p.t === 'n' ? KN : ALL) {
        const f2 = f + df, r2 = r + dr;
        if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) continue;
        const t = sq(f2, r2), q = b[t];
        if (!q) { if (!capturesOnly) out.push({ from: s, to: t, capSq: -1 }); }
        else if (q.c === o) out.push({ from: s, to: t, capSq: t });
      }
      if (p.t === 'k' && !capturesOnly) {
        const home = c === 'w' ? 0 : 7;
        if ((s >> 3) === home && (st.castle[c + 'K'] || st.castle[c + 'Q'])) {
          const mk = canCastleSide(st, c, 'K', s, home);
          if (mk) out.push(mk);
          const mq = canCastleSide(st, c, 'Q', s, home);
          if (mq) out.push(mq);
        }
      }
    } else {
      const dirs = p.t === 'b' ? DIAG : p.t === 'r' ? ORTH : ALL;
      for (const [df, dr] of dirs) {
        let f2 = f + df, r2 = r + dr;
        while (f2 >= 0 && f2 < 8 && r2 >= 0 && r2 < 8) {
          const t = sq(f2, r2), q = b[t];
          if (!q) { if (!capturesOnly) out.push({ from: s, to: t, capSq: -1 }); }
          else { if (q.c === o) out.push({ from: s, to: t, capSq: t }); break; }
          f2 += df; r2 += dr;
        }
      }
    }
  }

  return out;
}

export function makeMove(st, m) {
  const n = cloneState(st), b = n.board, p = b[m.from];
  const captured = m.capSq >= 0 ? b[m.capSq] : null;
  const c = st.turn, o = opp(c);

  if (m.castle) {
    const rk = b[m.rookFrom];
    b[m.from] = null;
    b[m.rookFrom] = null;
    b[m.to] = p;
    b[m.rookTo] = rk;
  } else {
    if (m.capSq >= 0) b[m.capSq] = null;
    b[m.from] = null;
    b[m.to] = m.promo ? { t: m.promo, c: p.c, id: p.id } : p;
  }

  // Update castling rights
  const cf = n.castleFiles;
  if (p.t === 'k') { n.castle[p.c + 'K'] = false; n.castle[p.c + 'Q'] = false; }
  for (const s of [m.from, m.to]) {
    if (s === sq(cf.wQ, 0)) n.castle.wQ = false;
    if (s === sq(cf.wK, 0)) n.castle.wK = false;
    if (s === sq(cf.bQ, 7)) n.castle.bQ = false;
    if (s === sq(cf.bK, 7)) n.castle.bK = false;
  }

  n.ep = m.double ? (m.from + m.to) >> 1 : -1;
  n.half = p.t === 'p' || captured ? 0 : st.half + 1;
  if (st.turn === 'b') n.full++;
  n.turn = o;
  return n;
}

export function kingSq(b, c) {
  for (let s = 0; s < 64; s++) { const p = b[s]; if (p && p.t === 'k' && p.c === c) return s; }
  return -1;
}

export function inCheck(b, c) {
  const k = kingSq(b, c);
  return k >= 0 && isAttacked(b, k, opp(c));
}

export function legalMoves(st) {
  const res = [];
  for (const m of pseudoMoves(st)) {
    const n = makeMove(st, m);
    if (!inCheck(n.board, st.turn)) res.push(m);
  }
  return res;
}

// The en-passant square only matters for repetition if a pawn can actually capture there
function epRelevant(st) {
  if (st.ep < 0) return false;
  const c = st.turn, f = st.ep & 7, r = (st.ep >> 3) + (c === 'w' ? -1 : 1);
  for (const df of [-1, 1]) {
    const f2 = f + df;
    if (f2 < 0 || f2 > 7) continue;
    const p = st.board[sq(f2, r)];
    if (p && p.t === 'p' && p.c === c) return true;
  }
  return false;
}

export function posKey(st) {
  let k = '';
  for (let s = 0; s < 64; s++) {
    const p = st.board[s];
    k += p ? (p.c === 'w' ? p.t.toUpperCase() : p.t) : '.';
  }
  const c = st.castle;
  return k + st.turn + (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '') + (epRelevant(st) ? st.ep : -1);
}

// ---------------------------------------------------------------- FEN (standard + Shredder/X-FEN castling)
function castleString(st) {
  const c = st.castle, cf = st.castleFiles || { wK: 7, wQ: 0, bK: 7, bQ: 0 };
  const wk = kingSq(st.board, 'w'), bk = kingSq(st.board, 'b');
  const standard = cf.wK === 7 && cf.wQ === 0 && cf.bK === 7 && cf.bQ === 0 &&
    (!(c.wK || c.wQ) || wk === 4) && (!(c.bK || c.bQ) || bk === 60);
  let out = '';
  if (standard) {
    out = (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '');
  } else {
    out = (c.wK ? FILES[cf.wK].toUpperCase() : '') + (c.wQ ? FILES[cf.wQ].toUpperCase() : '') +
      (c.bK ? FILES[cf.bK] : '') + (c.bQ ? FILES[cf.bQ] : '');
  }
  return out || '-';
}

export function toFEN(st) {
  const ranks = [];
  for (let r = 7; r >= 0; r--) {
    let row = '', empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = st.board[sq(f, r)];
      if (!p) empty++;
      else {
        if (empty) { row += empty; empty = 0; }
        row += p.c === 'w' ? p.t.toUpperCase() : p.t;
      }
    }
    if (empty) row += empty;
    ranks.push(row);
  }
  const epStr = st.ep >= 0 ? sqName(st.ep) : '-';
  return `${ranks.join('/')} ${st.turn} ${castleString(st)} ${epStr} ${st.half} ${st.full}`;
}

export function fromFEN(fen) {
  const parts = fen.trim().split(/\s+/);
  const rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('FEN needs 8 ranks');
  const board = new Array(64).fill(null);
  let id = 0;
  for (let r = 7; r >= 0; r--) {
    const row = rows[7 - r];
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') f += Number(ch);
      else {
        if (!'pnbrqkPNBRQK'.includes(ch) || f > 7) throw new Error(`Bad FEN piece "${ch}"`);
        const c = ch === ch.toUpperCase() ? 'w' : 'b';
        board[sq(f++, r)] = { t: ch.toLowerCase(), c, id: id++ };
      }
    }
  }
  const castle = { wK: false, wQ: false, bK: false, bQ: false };
  const castleFiles = { wK: 7, wQ: 0, bK: 7, bQ: 0 };
  const cStr = parts[2] || '-';
  for (const ch of cStr === '-' ? '' : cStr) {
    const c = ch === ch.toUpperCase() ? 'w' : 'b';
    const home = c === 'w' ? 0 : 7;
    const k = kingSq(board, c);
    if (k < 0 || (k >> 3) !== home) continue;
    const kf = k & 7;
    const isRook = (f) => { const p = board[sq(f, home)]; return p && p.t === 'r' && p.c === c; };
    const lower = ch.toLowerCase();
    let side = null, file = -1;
    if (lower === 'k') { side = 'K'; for (let f = 7; f > kf; f--) if (isRook(f)) { file = f; break; } }
    else if (lower === 'q') { side = 'Q'; for (let f = 0; f < kf; f++) if (isRook(f)) { file = f; break; } }
    else if (lower >= 'a' && lower <= 'h') {
      file = FILES.indexOf(lower);
      side = file > kf ? 'K' : 'Q';
      if (!isRook(file)) file = -1;
    }
    if (side && file >= 0) { castle[c + side] = true; castleFiles[c + side] = file; }
  }
  const st = {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castle,
    castleFiles,
    ep: parts[3] && parts[3] !== '-' ? parseSq(parts[3]) : -1,
    half: Number(parts[4]) || 0,
    full: Number(parts[5]) || 1,
  };
  return st;
}

export function toPGN(sans, meta = {}) {
  const headers = [
    '[Event "Cinder & Crown"]',
    `[Site "Local"]`,
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]`,
    `[White "${meta.white || 'Holy Kingdom'}"]`,
    `[Black "${meta.black || 'Dragon Legion'}"]`,
    `[Result "${meta.result || '*'}"]`,
  ];
  if (meta.startFen) headers.push('[SetUp "1"]', `[FEN "${meta.startFen}"]`);
  // a game from a set-up position keeps that position's move number and may start with Black to move
  const fenParts = meta.startFen ? meta.startFen.trim().split(/\s+/) : [];
  let num = Number(fenParts[5]) || 1;
  let i = 0;
  const body = [];
  if (fenParts[1] === 'b' && sans.length) {
    body.push(`${num}... ${sans[0]}`);
    num++;
    i = 1;
  }
  for (; i < sans.length; i += 2, num++) {
    body.push(`${num}. ${sans[i]}${sans[i + 1] ? ' ' + sans[i + 1] : ''}`);
  }
  return `${headers.join('\n')}\n\n${body.join(' ')} ${meta.result || '*'}`.trim();
}

export function toSAN(st, m, legal) {
  const p = st.board[m.from];
  let s;
  if (m.castle) {
    s = m.castle === 'K' ? 'O-O' : 'O-O-O';
  } else {
    const cap = m.capSq >= 0;
    if (p.t === 'p') {
      s = (cap ? FILES[m.from & 7] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    } else {
      let dis = '';
      const others = (legal || []).filter((o) => o.to === m.to && o.from !== m.from && st.board[o.from].t === p.t);
      if (others.length) {
        const sameFile = others.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = others.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) dis = FILES[m.from & 7];
        else if (!sameRank) dis = String((m.from >> 3) + 1);
        else dis = sqName(m.from);
      }
      s = p.t.toUpperCase() + dis + (cap ? 'x' : '') + sqName(m.to);
    }
  }
  const n = makeMove(st, m);
  if (inCheck(n.board, n.turn)) s += legalMoves(n).length ? '+' : '#';
  return s;
}

// Parse a typed move: coordinate ("e2e4", "e7e8q", "e1g1") or SAN ("Nf3", "exd5", "O-O", "e8=Q+").
// Returns the matching legal move or null.
export function parseMoveText(st, text, legal = legalMoves(st)) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const base = legal;
  const t = raw.replace(/[+#!?]/g, '').replace(/0/g, 'O');
  const coord = t.toLowerCase().match(/^([a-h][1-8])\s*[-x]?\s*([a-h][1-8])\s*=?([qrbn])?$/);
  if (coord) {
    const from = parseSq(coord[1]), to = parseSq(coord[2]), promo = coord[3] || null;
    let ms = base.filter((m) => m.from === from && (m.to === to || (m.castle && m.rookFrom === to)));
    if (ms.some((m) => m.promo)) ms = ms.filter((m) => m.promo === (promo || 'q'));
    return ms.length === 1 ? ms[0] : null;
  }
  const upper = t.toUpperCase();
  if (upper === 'O-O' || upper === 'OO') return base.find((m) => m.castle === 'K') || null;
  if (upper === 'O-O-O' || upper === 'OOO') return base.find((m) => m.castle === 'Q') || null;
  const clean = t.replace(/\s+/g, '');
  const matches = base.filter((m) => toSAN(st, m, base).replace(/[+#]/g, '') === clean);
  if (matches.length === 1) return matches[0];
  // Lenient: lowercase piece letter ("nf3") or missing "x"
  const loose = (s) => s.toLowerCase().replace('x', '').replace('=', '');
  const lm = base.filter((m) => loose(toSAN(st, m, base).replace(/[+#]/g, '')) === loose(clean));
  return lm.length === 1 ? lm[0] : null;
}

function insufficient(b) {
  const minors = [];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || p.t === 'k') continue;
    if (p.t === 'p' || p.t === 'r' || p.t === 'q') return false;
    minors.push({ t: p.t, shade: ((s >> 3) + (s & 7)) & 1 });
  }
  if (minors.length <= 1) return true;
  if (minors.every((m) => m.t === 'b')) return minors.every((m) => m.shade === minors[0].shade);
  return false;
}

// Can color c possibly deliver mate? Used when the opponent's flag falls: a timeout is only a win if
// the side with time left still has mating material.
export function hasMatingMaterial(b, c) {
  let minors = 0, other = 0, enemy = 0;
  for (const p of b) {
    if (!p || p.t === 'k') continue;
    if (p.c !== c) { enemy++; continue; }
    if (p.t === 'n' || p.t === 'b') minors++;
    else other++;
  }
  if (other > 0 || minors >= 2) return true;
  if (minors === 0) return false;
  // a lone minor piece can only mate with help from enemy pieces blocking their own king
  return enemy > 0;
}

export function gameStatus(st, posCounts) {
  const check = inCheck(st.board, st.turn);
  const legal = legalMoves(st);
  if (!legal.length) {
    return check ? { over: true, type: 'checkmate', winner: opp(st.turn), check } : { over: true, type: 'stalemate', check };
  }
  if (st.half >= 100) return { over: true, type: 'fifty', check };
  if (insufficient(st.board)) return { over: true, type: 'insufficient', check };
  if (posCounts && posCounts[posKey(st)] >= 3) return { over: true, type: 'repetition', check };
  return { over: false, check, legal };
}

// ---------------------------------------------------------------- Opening book
// One line of play per row, starting with its weight: the more weight behind a move, the more often
// the AI picks it. Positions are matched, not move orders, so transpositions stay in the book.
export const BOOK_LINES = `
3 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7
2 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6
2 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O h3 Bb7 d3 d6 a3
2 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 d3 b5 Bb3 Bc5 c3 O-O O-O d6
2 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6 Nbd2 Nc5 c3
1 e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 c3 Bd7 d4 Nf6 O-O
2 e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4 c5 Nb3 Qxd1 Rxd1
1 e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3 h5 d3 Qf6
3 e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8 Nc3
2 e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 Re1 Nd6 Nxe5 Be7 Bf1 Nxe5 Rxe5 O-O
2 e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Bc5 c3 O-O O-O d6 Nbd2 a6
1 e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3 exd4 Nxd4 Nf6 O-O Be7
1 e4 e5 Nf3 Nc6 Bb5 Bc5 c3 Nf6 O-O O-O d4 Bb6
3 e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2
2 e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 a6 a4 Ba7 Re1 O-O
1 e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5 Qb3 Nce7
1 e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nge7 cxd4 d5
1 e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Be7 d4 Na5 Be2 exd4 Qxd4 Nf6
3 e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3 Na5 Bb5 a6 Ba4 b5 Bc2 c5
2 e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O O-O
2 e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5 Bd6
1 e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4 Re1 d5 Bxd5 Qxd5 Nc3 Qa5 Nxe4 Be6
1 e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 e5 d5 Bb5 Ne4 Nxd4 Bd7
2 e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6 b3
2 e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 O-O O-O
1 e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6 Bd3 d5 exd5 cxd5 O-O O-O
1 e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 O-O Nxe4 Re1 d5 Bxd5 Qxd5 Nc3
2 e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6 Bg5 Bxc3 bxc3
1 e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Nd4 Ba4 Bc5 Nxe5 O-O
1 e4 e5 Nf3 Nc6 Nc3 Nf6 d4 exd4 Nxd4 Bb4 Nxc6 bxc6 Bd3 d5
1 e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 d5 Nb8 Bd3 Nc5 Nxe5 Nxd3+ Nxd3
3 e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4 Be2 O-O
2 e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Nc3 Nxc3 dxc3 Be7 Be3 Nc6 Qd2
1 e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5 Nd7 Nxd7 Bxd7 O-O
1 e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7 O-O O-O
1 e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7 Bf4 O-O Qd2
2 e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3 f5
1 e4 e5 Nc3 Nf6 Bc4 Nc6 d3 Bb4 Bg5 h6 Bxf6 Bxc3+ bxc3 Qxf6
1 e4 e5 Nc3 Nf6 g3 d5 exd5 Nxd5 Bg2 Nxc3 bxc3 Bd6
1 e4 e5 Nc3 Nc6 Bc4 Nf6 d3 Na5 Nge2 Nxc4 dxc4
2 e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3 Bd6 Nc3
1 e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Be7 O-O O-O
1 e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6
1 e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bc4 Nxd5 O-O Be7
1 e4 e5 f4 exf4 Nf3 d6 d4 g5 h4 g4 Ng1
1 e4 e5 f4 Bc5 Nf3 d6 Nc3 Nf6 Bc4 Nc6 d3
1 e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6 Nc3 Bb4 Bd2 O-O O-O-O
3 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7
2 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7
2 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O Kh1
1 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4 e6 Bb3 b5 O-O Be7 Qf3
1 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 h3 e5 Nde2 h5
2 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O Rc8 Bb3
1 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be2 Bg7 O-O O-O Be3 Nc6 Nb3
2 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5 e6 Qd2 a6 O-O-O Bd7 f4
1 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Be2 e5 Nb3 Be7 O-O O-O
2 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be2 Be7 O-O O-O f4 Nc6 Be3
1 e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 g4 h6 h4 Nc6 Rg1
2 e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6 c3 Nf6 Re1 e6 d4 cxd4 cxd4 d5
1 e4 c5 Nf3 d6 Bb5+ Nd7 d4 Nf6 Nc3 cxd4 Qxd4 e5 Qd3
1 e4 c5 Nf3 d6 c3 Nf6 Be2 g6 O-O Bg7 Bb5+ Bd7
3 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Nd5 Be7 Bxf6 Bxf6 c3
2 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 d6 O-O Bd7
1 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O Bb3 d6 f3
2 e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 e5 Bxc6 dxc6 d3 Qe7
1 e4 c5 Nf3 Nc6 Bb5 e6 O-O Nge7 Re1 a6 Bf1 d5
1 e4 c5 Nf3 Nc6 Bb5 d6 O-O Bd7 Re1 Nf6 c3 a6
2 e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O Qc7 Qe2 d6 c4 g6
2 e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Bd3 Nf6 O-O Ne5 h3 Bc5
1 e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 a6 Nxc6 bxc6 Bd3 d5 O-O Nf6
1 e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nf6 Nc3 d6 Be3 a6 f3 Be7 Qd2
1 e4 c5 Nf3 e6 c3 d5 exd5 Qxd5 d4 Nf6 Na3
2 e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7
2 e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Be2 Nc6 O-O cxd4 cxd4 Be7 Nc3 Qd6
2 e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 Be3 e6 Qd2 Rb8 Nge2 Nd4
1 e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bc4 e6 f5 Nge7
1 e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bb5 Nd4 O-O Nxb5 Nxb5 d5
1 e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7
1 e4 c5 d4 cxd4 c3 Nf6 e5 Nd5 Nf3 Nc6 cxd4 d6
3 e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7 Qxg7 Rg8 Qxh7 cxd4 Ne2 Nbc6 f4
1 e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Nf3 b6 Bb5+ Bd7 Bd3
2 e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3 cxd4 Nxd4 Bc5 Qd2 O-O O-O-O a6
2 e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5 Qd2 Nc6
1 e4 e6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6 Nxf6+ Nxf6 Bd3 c5 dxc5 Bxc5
2 e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6 exf6 Nxf6
2 e4 e6 d4 d5 Nd2 c5 exd5 exd5 Ngf3 Nc6 Bb5 Bd6 dxc5 Bxc5 O-O Ne7 Nb3 Bd6
1 e4 e6 d4 d5 Nd2 c5 exd5 Qxd5 Ngf3 cxd4 Bc4 Qd6 O-O Nf6 Nb3 Nc6
2 e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4 Nbd2 Na5 Be2 Bd7 O-O Ne7
1 e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Bd7 Be2 Nge7 O-O cxd4 cxd4 Nf5 Nc3
2 e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O Bg5 Bg4 c3 c6
1 e4 e6 d3 d5 Nd2 Nf6 Ngf3 c5 g3 Nc6 Bg2 Be7 O-O O-O Re1 b5
3 e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6
2 e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Nxf6+ exf6 c3 Bd6 Bd3 O-O Qc2 Re8+ Ne2
1 e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Ng5 Ngf6 Bd3 e6 N1f3 Bd6 Qe2 h6 Ne4
3 e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nd7 O-O Ne7 c4
1 e4 c6 d4 d5 e5 Bf5 Nc3 e6 g4 Bg6 Nge2 c5 h4 h5
1 e4 c6 d4 d5 e5 c5 dxc5 e6 Be3 Nh6 c3 Nf5 Bd4
2 e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 Nc6 Nf3 Bg4 cxd5 Nxd5 Qb3 Bxf3 gxf3 e6
2 e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4 cxd5 Nxd5 Bd2 Nc6 Bd3 O-O
2 e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7 Nd2 e6 Ngf3
2 e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3 e6 d3 Nf6 Bd2
2 e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6 Bd2 c6 Nd5 Qd8
2 e4 d5 exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 c6 Ne5 Nbd7 Bf4
1 e4 d5 exd5 Qxd5 Nc3 Qd8 d4 Nf6 Nf3 g6 Bc4 Bg7 O-O O-O
1 e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 Be2 Bg7 O-O O-O c4 Nb6
2 e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6 a4 Nbd7
1 e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6 O-O c5 d5
1 e4 d6 d4 Nf6 Nc3 g6 Be3 c6 Qd2 b5 Bd3 Nbd7 Nf3
1 e4 g6 d4 Bg7 Nc3 d6 Be3 a6 Nf3 b5 Bd3 Nd7
1 e4 g6 d4 Bg7 Nf3 d6 Bc4 Nf6 Qe2 O-O O-O
2 e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6 h3 Bh5
1 e4 Nf6 e5 Nd5 d4 d6 Nf3 dxe5 Nxe5 c6 Be2 Bf5
1 e4 Nf6 e5 Nd5 c4 Nb6 d4 d6 exd6 cxd6 Nc3 g6 Be3 Bg7
1 e4 Nc6 Nf3 d6 d4 Nf6 Nc3 Bg4 Be3 e6 h3 Bh5
3 d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5
2 d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Qc2 Nbd7 Bd3 O-O Nge2 Re8
2 d4 d5 c4 e6 Nf3 Nf6 Nc3 Be7 Bf4 O-O e3 c5 dxc5 Bxc5 Qc2 Nc6
1 d4 d5 c4 e6 Nc3 Nf6 Nf3 Bb4 Bg5 h6 Bxf6 Qxf6 e3 O-O Rc1
1 d4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O
2 d4 d5 c4 e6 Nf3 Nf6 g3 Be7 Bg2 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7
3 d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O Nbd7 Qe2 Bg6
2 d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3 Bb7 O-O
2 d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 h6 Bxf6 Qxf6 e3 Nd7 Bd3 dxc4 Bxc4 g6 O-O Bg7
2 d4 d5 c4 c6 Nf3 Nf6 e3 Bf5 Nc3 e6 Nh4 Bg6 Nxg6 hxg6
1 d4 d5 c4 c6 cxd5 cxd5 Nc3 Nf6 Bf4 Nc6 e3 Bf5 Nf3 e6 Bb5
1 d4 d5 c4 c6 Nc3 Nf6 e3 a6 Nf3 b5 b3 Bg4
2 d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Bb3 Nc6 Nc3
1 d4 d5 c4 dxc4 e4 e5 Nf3 exd4 Bxc4 Nc6 O-O Be6
1 d4 d5 c4 dxc4 e4 Nf6 e5 Nd5 Bxc4 Nb6 Bd3 Nc6
1 d4 d5 c4 Nc6 Nc3 dxc4 Nf3 Nf6 e4 Bg4 Be3 e6
3 d4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3 b6
2 d4 d5 Nf3 Nf6 Bf4 c5 e3 Nc6 Nbd2 e6 c3 Bd6 Bg3 O-O
1 d4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O Nbd2 c5 c3
2 d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O dxc5 Bxc5 e4
1 d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 b3 Nc6 O-O Bd6 Bb2 O-O
1 d4 d5 Nf3 Nf6 g3 c6 Bg2 Bf5 O-O e6 Nbd2 h6 b3 Be7 Bb2 O-O
3 d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7
2 d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 e3 d6 f3 Nbd7
1 d4 Nf6 c4 e6 Nc3 Bb4 Qc2 d5 cxd5 exd5 Bg5 h6 Bxf6 Qxf6 a3 Bxc3+ Qxc3
1 d4 Nf6 c4 e6 Nc3 Bb4 Nf3 b6 Bg5 Bb7 e3 h6 Bh4 Bxc3+ bxc3 d6
1 d4 Nf6 c4 e6 Nc3 Bb4 e3 b6 Bd3 Bb7 Nf3 O-O O-O d5
3 d4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7 Bg2 c6 Bc3 d5 Nbd2 Nbd7 O-O O-O
1 d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O Nc3 Ne4 Qc2 Nxc3 Qxc3
1 d4 Nf6 c4 e6 Nf3 b6 a3 Bb7 Nc3 d5 cxd5 Nxd5 Qc2 Nxc3 bxc3 Be7
2 d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bg5 h6 Bh4 O-O e3 b6 Be2 Bb7
1 d4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6 Bg2 Bxd2+ Nbxd2 d6 O-O
2 d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 a4 Bd7 Qxc4 Bc6
1 d4 Nf6 c4 e6 g3 d5 Bg2 dxc4 Nf3 a6 O-O Nc6 e3 Bd7
3 d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7 Be3 f5 f3 f4
1 d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 b4 Nh5 Re1
2 d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5 d5 Nh5 Qd2 f5 O-O-O Nd7
1 d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 c5 Nge2 Nc6 Qd2
1 d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4 O-O Nf3 c5 d5 e6 Be2 exd5 cxd5
1 d4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nbd7 Nc3 e5 e4 c6 h3
3 d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Rb1 O-O Be2 cxd4 cxd4 Qa5+ Bd2 Qxa2 O-O
2 d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Bc4 c5 Ne2 Nc6 Be3 O-O O-O
2 d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3 dxc4 Qxc4 O-O e4 a6 Be2 b5 Qb3
1 d4 Nf6 c4 g6 Nc3 d5 Bf4 Bg7 e3 c5 dxc5 Qa5 Rc1
2 d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8 Nd2
1 d4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6 e4 Bxf1 Kxf1 g6 g3 Bg7
1 d4 Nf6 c4 c5 d5 b5 Nf3 g6 cxb5 a6 b6 d6 Nc3
1 d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Bc5 e3 Nc6 Be2 Ngxe5 Nxe5 Nxe5 O-O O-O
2 d4 Nf6 Bf4 g6 Nf3 Bg7 e3 O-O Be2 d6 h3 c5 c3
1 d4 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nd2 d5 Ngf3
2 d4 Nf6 Nf3 e6 Bf4 c5 e3 Nc6 c3 d5 Nbd2 Bd6 Bg3
2 d4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6 h3
1 d4 Nf6 Nf3 g6 g3 Bg7 Bg2 O-O O-O d6 b3 e5
2 d4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+ c3 Nf6 d5
1 d4 Nf6 Bg5 e6 e4 h6 Bxf6 Qxf6 Nf3 d6 Nc3
1 d4 Nf6 Bg5 d5 Bxf6 exf6 e3 Bd6 c4 dxc4 Bxc4 O-O
1 d4 Nf6 Nc3 d5 Bg5 Nbd7 Nf3 h6 Bh4 e6 e3 Be7
2 d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 Qe8 d5
1 d4 f5 g3 Nf6 Bg2 e6 Nf3 d5 O-O Bd6 c4 c6 b3 Qe7
1 d4 f5 c4 Nf6 Nc3 g6 g3 Bg7 Bg2 O-O Nf3 d6 O-O
1 d4 e6 c4 d5 Nc3 c6 e4 dxe4 Nxe4 Bb4+ Bd2 Qxd4 Bxb4 Qxe4+ Be2
1 d4 e6 e4 d5 Nc3 Bb4 e5 c5 a3
1 d4 d6 e4 Nf6 Nc3 e5 Nf3 Nbd7 Bc4 Be7 O-O O-O
2 c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O a3
2 c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4 Bg2 O-O O-O e4 Ng5 Bxc3 bxc3 Re8
1 c4 e5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 e4 Nge7 Nge2 O-O O-O
1 c4 e5 g3 Nf6 Bg2 d5 cxd5 Nxd5 Nc3 Nb6 Nf3 Nc6 O-O Be7
2 c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7 O-O O-O d4 cxd4 Nxd4 Nxd4 Qxd4 d6
1 c4 c5 Nf3 Nf6 d4 cxd4 Nxd4 e6 g3 d5 Bg2 e5 Nf3 d4
1 c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 e6 O-O Nge7 d3 O-O
2 c4 Nf6 Nc3 e6 e4 d5 e5 d4 exf6 dxc3 bxc3 Qxf6 d4
1 c4 Nf6 Nc3 e6 Nf3 d5 d4 Be7 Bf4 O-O e3
1 c4 Nf6 Nc3 g6 e4 d6 d4 Bg7 Be2 O-O Nf3 e5
2 c4 e6 Nf3 d5 g3 Nf6 Bg2 Be7 O-O O-O b3 c5 Bb2 Nc6 e3
1 c4 c6 Nf3 d5 e3 Nf6 Nc3 e6 b3 Nbd7 Bb2 Bd6 d4 O-O
1 c4 c6 e4 d5 exd5 cxd5 d4 Nf6 Nc3 e6 Nf3
2 Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3 Nbd7 Nbd2 e5 e4 dxe4 dxe4 Be7
2 Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5 e4 Nc6 Re1 b5
2 Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O b3 c5 e3 Nc6 Bb2 b6
1 Nf3 d5 c4 d4 g3 Nc6 Bg2 e5 d3 Nf6 O-O
1 Nf3 d5 c4 c6 g3 Nf6 Bg2 Bg4 b3 e6 Bb2 Nbd7
2 Nf3 d5 d4 Nf6 c4 e6 Nc3 Be7 Bg5 h6 Bh4 O-O e3
2 Nf3 Nf6 c4 g6 Nc3 Bg7 e4 d6 d4 O-O Be2 e5
1 Nf3 Nf6 c4 b6 g3 Bb7 Bg2 e6 O-O Be7 Nc3 O-O Re1
1 Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O d3 d6 e4 c5 Nbd2 Nc6
1 Nf3 c5 c4 Nf6 Nc3 d5 cxd5 Nxd5 e4 Nb4 Bc4 Nd3+ Ke2 Nf4+ Kf1 Ne6
1 Nf3 c5 e4 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6
1 Nf3 g6 e4 Bg7 d4 d6 Nc3 Nf6 Be2 O-O O-O
1 g3 d5 Bg2 Nf6 Nf3 c6 O-O Bg4 d3 Nbd7 Nbd2 e5 e4
1 g3 e5 Bg2 d5 d3 Nf6 Nf3 Nc6 O-O Be7 c3 O-O Nbd2
1 b3 e5 Bb2 Nc6 e3 Nf6 Bb5 Bd6 Na3 Na5 Be2 a6
1 b3 d5 Bb2 Nf6 e3 e6 Nf3 Be7 c4 O-O Nc3 c5 cxd5 Nxd5
1 f4 d5 Nf3 g6 e3 Bg7 Be2 Nf6 O-O O-O d3 c5 Qe1 Nc6
1 f4 d5 Nf3 Nf6 e3 Bg4 Be2 e6 O-O Bd6
1 Nc3 d5 e4 d4 Nce2 e5 Ng3 Be6 Nf3 f6
`.trim().split('\n').map((l) => l.split(' '));

// Find the move written as `san` without generating notation for every legal move
function sanMove(st, san) {
  const s = san.replace(/[+#]/g, '');
  const castle = s === 'O-O' ? 'K' : s === 'O-O-O' ? 'Q' : null;
  const [, letter, file, rank, target] = castle ? [] : s.match(/^([NBRQK]?)([a-h]?)([1-8]?)x?([a-h][1-8])$/) || [];
  const type = (letter || 'p').toLowerCase(), to = parseSq(target);
  return pseudoMoves(st).find((m) => {
    if (castle) return m.castle === castle;
    if (m.castle || m.to !== to || st.board[m.from].t !== type) return false;
    if (file && FILES[m.from & 7] !== file) return false;
    if (rank && (m.from >> 3) + 1 !== Number(rank)) return false;
    return !inCheck(makeMove(st, m).board, st.turn);
  }) || null;
}

let book = null; // posKey -> [{ from, to, w }]
function loadBook() {
  book = new Map();
  const reached = new Map(); // moves so far -> position, so shared beginnings are played out once
  for (const [weight, ...moves] of BOOK_LINES) {
    let st = initialState(), path = '';
    for (const san of moves) {
      const key = posKey(st);
      path += ` ${san}`;
      let step = reached.get(path);
      if (!step) {
        const m = sanMove(st, san);
        if (!m) break;
        reached.set(path, step = { m, next: makeMove(st, m) });
      }
      if (!book.has(key)) book.set(key, []);
      const list = book.get(key), known = list.find((x) => x.from === step.m.from && x.to === step.m.to);
      if (known) known.w += Number(weight);
      else list.push({ from: step.m.from, to: step.m.to, w: Number(weight) });
      st = step.next;
    }
  }
}

// A book move for the position, or null. `plies` is how many half-moves of theory the player knows;
// `mainLine` always takes the most popular move instead of choosing by weight.
function bookMove(st, plies, mainLine) {
  if (!plies || (st.full - 1) * 2 + (st.turn === 'b' ? 1 : 0) >= plies) return null;
  if (!book) loadBook();
  const list = book.get(posKey(st));
  if (!list) return null;
  let choice = list[0];
  if (mainLine) for (const x of list) { if (x.w > choice.w) choice = x; }
  else {
    let r = Math.random() * list.reduce((s, x) => s + x.w, 0);
    for (const x of list) { r -= x.w; if (r <= 0) { choice = x; break; } }
  }
  return { from: choice.from, to: choice.to, promo: null };
}

// ================================================================ Engine
// The search works on its own compact board (a 16x8 "0x88" array, where a square is rank * 16 + file
// and any step off the board sets a bit in 0x88) with make/unmake and incremental scores, which is
// many times faster than copying the game state for every position. Pieces are 1..6 (pawn, knight,
// bishop, rook, queen, king), plus 8 for Black.
const MATE = 100000;
const MATE_BOUND = MATE - 1000;
const INF = 1000000;
const MAX_PLY = 120;
const TYPE_IDX = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
const TYPE_CH = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const to88 = (s) => s + (s & 56);
const to64 = (s) => (s + (s & 7)) >> 1;

const KN_STEP = [33, 31, 18, 14, -33, -31, -18, -14];
const SLIDE = [15, 17, -15, -17, 1, -1, 16, -16]; // diagonals first, then straight lines
const PHASE_W = [0, 0, 1, 1, 2, 4, 0];

// For every difference between two squares: which pieces attack along it (1 knight, 2 diagonal,
// 4 straight, 8 king), the step that walks it, and the distance in king moves.
const ATT = new Uint8Array(256), STEP = new Int8Array(256), CHEB = new Uint8Array(256);
for (const d of KN_STEP) ATT[d + 128] |= 1;
SLIDE.forEach((d, i) => {
  ATT[d + 128] |= 8;
  for (let n = 1; n < 8; n++) { ATT[d * n + 128] |= i < 4 ? 2 : 4; STEP[d * n + 128] = d; }
});
for (let a = 0; a < 128; a++) {
  if (a & 0x88) continue;
  for (let b = 0; b < 128; b++) if (!(b & 0x88)) CHEB[b - a + 128] = Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)));
}

// ---------------------------------------------------------------- hashing
function makePrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
}
const prng = makePrng(0xC0FFEE42);
const rndTable = (n) => { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = prng(); return a; };
const Z_HI = rndTable(16 * 128), Z_LO = rndTable(16 * 128);
const Z_CASTLE_HI = rndTable(16), Z_CASTLE_LO = rndTable(16);
const Z_EP_HI = rndTable(128), Z_EP_LO = rndTable(128);
Z_EP_HI[0] = 0; Z_EP_LO[0] = 0; // square 0 means "no en passant"
const [Z_SIDE_HI, Z_SIDE_LO] = rndTable(2);

// ---------------------------------------------------------------- evaluation weights
// Every weight has a middlegame (MG) and an endgame (EG) value, blended by the material left. They
// were fitted to several hundred thousand positions from the engine's own games, each scored by a much stronger
// engine. Piece-square tables include the piece's own value; the first row is the side's home rank.
const PST_MG = new Int16Array([
  // pawn
  0, 0, 0, 0, 0, 0, 0, 0,
  83, 96, 89, 90, 66, 126, 133, 96,
  83, 85, 95, 87, 82, 107, 126, 90,
  86, 87, 107, 120, 113, 125, 104, 92,
  94, 105, 103, 118, 120, 117, 123, 101,
  112, 133, 96, 133, 123, 115, 121, 107,
  151, 133, 111, 121, 151, 123, 111, 133,
  0, 0, 0, 0, 0, 0, 0, 0,
  // knight
  259, 327, 326, 335, 330, 358, 340, 295,
  334, 340, 343, 360, 361, 357, 350, 326,
  312, 342, 351, 363, 378, 366, 370, 335,
  329, 361, 364, 371, 371, 384, 365, 354,
  318, 362, 362, 389, 386, 394, 368, 384,
  338, 387, 367, 384, 411, 418, 374, 365,
  277, 325, 325, 318, 382, 363, 304, 303,
  228, 297, 270, 314, 312, 213, 278, 233,
  // bishop
  380, 403, 381, 389, 378, 368, 380, 353,
  420, 405, 396, 398, 399, 397, 415, 395,
  380, 393, 409, 399, 400, 409, 410, 382,
  372, 379, 395, 414, 412, 399, 385, 386,
  376, 378, 384, 419, 409, 405, 393, 369,
  366, 394, 369, 426, 405, 428, 416, 401,
  338, 310, 360, 320, 347, 403, 385, 349,
  341, 341, 366, 293, 323, 344, 310, 341,
  // rook
  491, 496, 506, 518, 520, 524, 475, 486,
  465, 488, 496, 526, 500, 520, 493, 449,
  482, 482, 467, 491, 497, 492, 512, 488,
  485, 488, 458, 537, 497, 494, 520, 478,
  479, 503, 512, 496, 506, 509, 483, 482,
  505, 550, 536, 515, 534, 570, 519, 527,
  482, 497, 504, 510, 553, 522, 541, 513,
  494, 504, 514, 488, 518, 455, 480, 487,
  // queen
  1062, 1068, 1100, 1096, 1097, 1076, 1037, 1072,
  1070, 1081, 1103, 1106, 1113, 1114, 1120, 1073,
  1064, 1092, 1082, 1094, 1095, 1099, 1097, 1075,
  1081, 1054, 1085, 1083, 1083, 1093, 1084, 1075,
  1070, 1064, 1074, 1079, 1083, 1100, 1078, 1085,
  1046, 1094, 1046, 1110, 1077, 1125, 1091, 1097,
  1045, 1036, 1087, 1105, 1096, 1069, 1155, 1110,
  1036, 1092, 1047, 1095, 1069, 1066, 1070, 1102,
  // king
  -35, 59, 34, 1, 29, -7, 31, 23,
  38, -3, -11, -5, -8, 1, 21, 12,
  4, 29, -21, -64, -57, -33, -3, 7,
  -26, -34, -49, -79, -59, -38, -56, -57,
  -30, -10, -52, -103, -21, -59, 21, -7,
  -27, -43, -61, -73, -56, -4, -26, -51,
  -26, -36, -30, -31, -55, -23, -27, -9,
  -31, -38, -35, -45, -36, -27, -24, -32,
]);
const PST_EG = new Int16Array([
  // pawn
  0, 0, 0, 0, 0, 0, 0, 0,
  107, 115, 117, 119, 129, 107, 97, 101,
  94, 106, 95, 110, 124, 106, 90, 100,
  108, 113, 108, 93, 98, 101, 108, 109,
  112, 102, 104, 87, 100, 97, 99, 115,
  106, 117, 126, 106, 112, 112, 109, 134,
  100, 118, 138, 127, 110, 115, 156, 129,
  0, 0, 0, 0, 0, 0, 0, 0,
  // knight
  235, 282, 250, 266, 287, 258, 274, 239,
  228, 273, 280, 280, 287, 274, 285, 257,
  276, 283, 280, 308, 294, 275, 275, 266,
  290, 266, 313, 309, 315, 304, 300, 279,
  294, 286, 302, 327, 325, 296, 307, 262,
  263, 255, 308, 313, 282, 295, 295, 254,
  283, 284, 287, 295, 271, 309, 259, 297,
  197, 272, 242, 261, 243, 285, 237, 245,
  // bishop
  278, 316, 304, 299, 312, 321, 277, 330,
  264, 289, 302, 301, 307, 316, 303, 251,
  305, 322, 305, 329, 326, 311, 300, 311,
  311, 308, 328, 333, 319, 327, 326, 284,
  319, 333, 334, 321, 344, 313, 321, 313,
  305, 301, 324, 312, 336, 338, 290, 293,
  296, 334, 314, 311, 339, 303, 313, 297,
  300, 326, 331, 304, 289, 298, 318, 329,
  // rook
  527, 528, 521, 512, 513, 514, 538, 513,
  536, 516, 540, 515, 527, 520, 513, 525,
  549, 536, 547, 530, 535, 536, 526, 536,
  527, 548, 555, 528, 530, 559, 542, 555,
  546, 543, 548, 547, 537, 559, 530, 547,
  555, 529, 543, 537, 528, 535, 535, 541,
  562, 545, 551, 546, 546, 558, 547, 547,
  560, 558, 554, 565, 554, 568, 567, 561,
  // queen
  955, 955, 911, 968, 949, 945, 972, 925,
  960, 983, 932, 962, 942, 925, 944, 1001,
  972, 954, 1014, 995, 1023, 1026, 1018, 996,
  933, 968, 1002, 1058, 1029, 1054, 1045, 1036,
  1033, 1019, 1033, 1072, 1073, 1029, 1068, 1049,
  1005, 961, 1071, 1001, 1013, 1047, 1063, 1056,
  989, 987, 1030, 966, 1022, 1089, 1032, 1002,
  986, 981, 991, 998, 956, 1003, 994, 992,
  // king
  -18, -68, -44, -51, -56, -43, -46, -79,
  -58, -16, -6, -14, -17, -13, -24, -34,
  -33, -26, -2, 13, 8, 1, -15, -54,
  -41, 4, 12, 16, 10, 17, -1, -3,
  -24, 9, 40, 26, 17, 31, -6, -9,
  -10, 49, 34, 44, 18, 22, 30, -2,
  -68, -56, 35, 56, 29, 40, 32, 34,
  -85, -59, -30, -41, 9, -10, -45, -66,
]);
// Where each group of positional weights starts in W_MG and W_EG
const F_MOB_N = 0, F_MOB_B = 9, F_MOB_R = 23, F_MOB_Q = 38, F_PHALANX = 66, F_GUARDED = 74, F_DOUBLED = 82,
  F_ISOLATED = 83, F_BACKWARD = 85, F_PASSED = 86, F_PASS_OWNK = 94, F_PASS_FOEK = 102, F_PASS_BLOCKED = 110,
  F_PASS_FREE = 118, F_ROOK_BEHIND = 126, F_SHIELD = 127, F_STORM = 135, F_ROOK_FILE = 143, F_BISHOP_PAIR = 145,
  F_OUTPOST = 146, F_PAWN_HITS = 148, F_MINOR_HITS = 154, F_ROOK_HITS = 161, F_KING_DANGER = 168;
const W_MG = new Int16Array([
  73, 96, 106, 113, 123, 129, 135, 142, 136, 50, 63, 74, 84, 88, 91, 93, 96, 97, 101, 109, 93, 107, 52, 51, 73,
  82, 93, 95, 100, 105, 109, 111, 105, 117, 123, 123, 127, 137, 130, 140, 142, 143, 145, 148, 152, 154, 159, 161,
  161, 167, 170, 178, 167, 170, 183, 184, 195, 171, 110, 188, 146, 105, 87, 53, 19, 16, 0, 7, 10, 13, 22, 55, 66,
  0, 3, 6, 16, 13, 22, 48, 124, 3, -11, -1, -13, -4, 0, -11, -7, -5, 14, -8, 58, 0, 31, -94, -36, -27, -11, -8,
  29, 23, -51, 20, 32, 11, -9, -32, -15, -50, 0, -1, 18, -16, -19, 14, -36, 0, 0, -5, -25, -5, -7, -9, 14, 0, 17,
  -16, 9, 0, 1, -37, 26, 11, -5, -8, -18, -27, -3, 3, 11, 7, 0, 58, 32, 50, 30, 34, 0, 0, -88, -73, -84, -73, 0,
  -7, 26, 54, 64, 71, 0, 0, -12, 9, 19, 0, 80, 0, -13, 8, -3, 23, 18, 38, 32, 50, 52, 73, 48, 84, 61, 64, 79, 95,
  112, 103, 158, 120, 189, 143, 226, 187, 175, 209, 237, 259, 258, 240, 280, 283, 241, 263, 260, 260, 260, 260,
  260, 260, 260, 260, 260, 260, 260, 260, 260, 260,
]);
const W_EG = new Int16Array([
  9, 17, 65, 78, 89, 99, 99, 96, 93, -12, 39, 57, 67, 79, 89, 90, 96, 101, 104, 103, 105, 147, 104, 15, 66, 79,
  88, 106, 113, 120, 131, 135, 143, 143, 152, 151, 154, 148, -2, 35, 35, 55, 91, 123, 146, 156, 193, 185, 213,
  217, 213, 222, 230, 243, 225, 241, 221, 218, 226, 186, 161, 165, 128, 82, 38, 29, 0, -3, 1, 9, 37, 53, 210, 0,
  0, 3, 10, 11, 21, 54, 62, 0, -25, -4, -17, -17, 0, 13, 12, 39, 75, 109, 171, 0, 62, 83, 25, 2, -24, -35, -39,
  -34, -15, -59, -18, 14, 54, 81, 61, 100, 0, -10, 5, -13, -9, -32, -38, 0, 0, 6, 18, -3, 23, 77, 90, 0, 20, 6,
  -2, 4, -8, 8, -2, 2, -7, -2, 36, -8, -1, -2, -10, -15, 0, -7, -1, 48, 11, 5, 0, 0, -55, -98, -46, 9, 0, 13, 38,
  40, 63, -16, 0, 0, 23, 35, 32, 0, 24, 0, -4, -18, 9, -21, -6, -20, 3, -13, 51, 1, 92, 34, 70, 4, 68, -10, 72,
  14, 53, -8, 31, -11, 66, -6, 9, 13, 1, 13, 1, -11, 5, 5, -16, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);
const TEMPO = 36;

// Piece-square scores expanded to signed values per piece code and 0x88 square
const PSQ_MG = new Int16Array(16 * 128), PSQ_EG = new Int16Array(16 * 128);
function buildPsq() {
  for (let t = 1; t <= 6; t++) {
    for (let s = 0; s < 64; s++) {
      const w = (t - 1) * 64 + s, b = (t - 1) * 64 + (s ^ 56), x = to88(s);
      PSQ_MG[t * 128 + x] = PST_MG[w]; PSQ_EG[t * 128 + x] = PST_EG[w];
      PSQ_MG[(t | 8) * 128 + x] = -PST_MG[b]; PSQ_EG[(t | 8) * 128 + x] = -PST_EG[b];
    }
  }
}
buildPsq();

// ---------------------------------------------------------------- engine position
const bd = new Uint8Array(128);
const plist = new Uint8Array(16 * 16), pcnt = new Uint8Array(16), pidx = new Uint8Array(128);
const H = new Int32Array(4); // position hash (hi, lo), pawn-and-king hash (hi, lo)
let side = 0, castling = 0, ep = 0, half = 0, phase = 0, mgS = 0, egS = 0;
let sp = 0; // moves made since the root
const castleMask = new Uint8Array(128); // rights that survive a move from or to a square
const castleRook = new Uint8Array(4); // rook squares for K, Q, k, q
const STACK = MAX_PLY + 40;
const uCap = new Uint8Array(STACK), uCastle = new Uint8Array(STACK), uEp = new Uint8Array(STACK), uHalf = new Uint16Array(STACK);
const uPhase = new Uint8Array(STACK), uMg = new Int32Array(STACK), uEg = new Int32Array(STACK), uH = new Int32Array(STACK * 4);

// A move is packed as from | to << 7 | promotion << 14 | flags
const M_EP = 1 << 17, M_DOUBLE = 1 << 18, M_CASTLE = 1 << 19;

function put(pc, s) {
  const n = pcnt[pc]++;
  plist[pc * 16 + n] = s; pidx[s] = n; bd[s] = pc;
}
function take(pc, s) {
  const n = --pcnt[pc], base = pc * 16, last = plist[base + n], i = pidx[s];
  plist[base + i] = last; pidx[last] = i; bd[s] = 0;
}
// Add or remove a piece together with its hash and score
function toggle(pc, s, sign) {
  const z = pc * 128 + s, t = pc & 7;
  H[0] ^= Z_HI[z]; H[1] ^= Z_LO[z];
  if (t === 1 || t === 6) { H[2] ^= Z_HI[z]; H[3] ^= Z_LO[z]; }
  mgS += sign * PSQ_MG[z]; egS += sign * PSQ_EG[z]; phase += sign * PHASE_W[t];
}

function loadState(st) {
  bd.fill(0); pcnt.fill(0); H.fill(0);
  phase = mgS = egS = sp = 0;
  for (let s = 0; s < 64; s++) {
    const p = st.board[s];
    if (!p) continue;
    const pc = TYPE_IDX[p.t] | (p.c === 'w' ? 0 : 8), x = to88(s);
    put(pc, x); toggle(pc, x, 1);
  }
  side = st.turn === 'w' ? 0 : 1;
  const c = st.castle, cf = st.castleFiles || { wK: 7, wQ: 0, bK: 7, bQ: 0 };
  castling = (c.wK ? 1 : 0) | (c.wQ ? 2 : 0) | (c.bK ? 4 : 0) | (c.bQ ? 8 : 0);
  castleMask.fill(15);
  castleRook[0] = cf.wK; castleRook[1] = cf.wQ; castleRook[2] = 112 + cf.bK; castleRook[3] = 112 + cf.bQ;
  for (let i = 0; i < 4; i++) if (castling & (1 << i)) castleMask[castleRook[i]] &= ~(1 << i);
  if (pcnt[6]) castleMask[plist[6 * 16]] &= ~3;
  if (pcnt[14]) castleMask[plist[14 * 16]] &= ~12;
  ep = epRelevant(st) ? to88(st.ep) : 0;
  half = st.half;
  H[0] ^= Z_CASTLE_HI[castling] ^ Z_EP_HI[ep]; H[1] ^= Z_CASTLE_LO[castling] ^ Z_EP_LO[ep];
  if (side) { H[0] ^= Z_SIDE_HI; H[1] ^= Z_SIDE_LO; }
}

// The hash of a position from its posKey() text, to recognise positions the game has already seen
function hashOfKey(key) {
  let hi = 0, lo = 0, cr = 0;
  for (let s = 0; s < 64; s++) {
    const ch = key[s];
    if (ch === '.') continue;
    const low = ch.toLowerCase(), z = (TYPE_IDX[low] | (ch === low ? 8 : 0)) * 128 + to88(s);
    hi ^= Z_HI[z]; lo ^= Z_LO[z];
  }
  if (key[64] === 'b') { hi ^= Z_SIDE_HI; lo ^= Z_SIDE_LO; }
  let i = 65;
  for (; 'KQkq'.includes(key[i]); i++) cr |= 1 << 'KQkq'.indexOf(key[i]);
  const e = Number(key.slice(i)), x = e >= 0 ? to88(e) : 0;
  return [hi ^ Z_CASTLE_HI[cr] ^ Z_EP_HI[x], lo ^ Z_CASTLE_LO[cr] ^ Z_EP_LO[x]];
}

// Is square s attacked by side `by` (0 White, 1 Black)?
function attacked(s, by) {
  const c = by << 3, pawn = 1 | c;
  const a = by ? s + 15 : s - 15, b = by ? s + 17 : s - 17;
  if (!(a & 0x88) && bd[a] === pawn) return true;
  if (!(b & 0x88) && bd[b] === pawn) return true;
  const off = s + 128;
  if (ATT[off - plist[(6 | c) * 16]] & 8 && pcnt[6 | c]) return true;
  let base = (2 | c) * 16;
  for (let i = base, e = base + pcnt[2 | c]; i < e; i++) if (ATT[off - plist[i]] & 1) return true;
  for (let t = 3; t <= 5; t++) {
    const need = t === 3 ? 2 : t === 4 ? 4 : 6;
    base = (t | c) * 16;
    for (let i = base, e = base + pcnt[t | c]; i < e; i++) {
      const from = plist[i], d = off - from;
      if (!(ATT[d] & need)) continue;
      const step = STEP[d];
      let x = from + step;
      while (x !== s && bd[x] === 0) x += step;
      if (x === s) return true;
    }
  }
  return false;
}
const kingAttacked = (c) => attacked(plist[(6 | (c << 3)) * 16], c ^ 1);

function pushUndo(cap) {
  uCap[sp] = cap; uCastle[sp] = castling; uEp[sp] = ep; uHalf[sp] = half;
  uPhase[sp] = phase; uMg[sp] = mgS; uEg[sp] = egS;
  const h = sp * 4;
  uH[h] = H[0]; uH[h + 1] = H[1]; uH[h + 2] = H[2]; uH[h + 3] = H[3];
  sp++;
}

// Make a move. Returns false (with the move taken back) if it leaves the own king in check.
function make(m) {
  const from = m & 127, to = (m >> 7) & 127, us = side, c = us << 3;
  const pc = bd[from];
  const capSq = m & M_EP ? (us ? to + 16 : to - 16) : to;
  const cap = m & M_CASTLE ? 0 : bd[capSq];
  pushUndo(cap);
  if (ep) { H[0] ^= Z_EP_HI[ep]; H[1] ^= Z_EP_LO[ep]; ep = 0; }
  if (m & M_CASTLE) {
    const home = us ? 112 : 0, kingSide = (to & 7) === 6;
    const rFrom = castleRook[(us ? 2 : 0) + (kingSide ? 0 : 1)], rTo = home + (kingSide ? 5 : 3);
    toggle(pc, from, -1); toggle(4 | c, rFrom, -1);
    take(pc, from); take(4 | c, rFrom);
    put(pc, to); put(4 | c, rTo);
    toggle(pc, to, 1); toggle(4 | c, rTo, 1);
    half++;
  } else {
    if (cap) { toggle(cap, capSq, -1); take(cap, capSq); }
    toggle(pc, from, -1); take(pc, from);
    const promo = (m >> 14) & 7, np = promo ? promo | c : pc;
    put(np, to); toggle(np, to, 1);
    if (cap || (pc & 7) === 1) half = 0; else half++;
    if (m & M_DOUBLE) {
      const foe = 1 | (c ^ 8), l = to - 1, r = to + 1;
      if ((!(l & 0x88) && bd[l] === foe) || (!(r & 0x88) && bd[r] === foe)) {
        ep = (from + to) >> 1;
        H[0] ^= Z_EP_HI[ep]; H[1] ^= Z_EP_LO[ep];
      }
    }
  }
  const nc = castling & castleMask[from] & castleMask[to];
  if (nc !== castling) {
    H[0] ^= Z_CASTLE_HI[castling] ^ Z_CASTLE_HI[nc]; H[1] ^= Z_CASTLE_LO[castling] ^ Z_CASTLE_LO[nc];
    castling = nc;
  }
  H[0] ^= Z_SIDE_HI; H[1] ^= Z_SIDE_LO;
  side = us ^ 1;
  if (kingAttacked(us)) { unmake(m); return false; }
  return true;
}

function popUndo() {
  sp--;
  castling = uCastle[sp]; ep = uEp[sp]; half = uHalf[sp]; phase = uPhase[sp]; mgS = uMg[sp]; egS = uEg[sp];
  const h = sp * 4;
  H[0] = uH[h]; H[1] = uH[h + 1]; H[2] = uH[h + 2]; H[3] = uH[h + 3];
  side ^= 1;
}

function unmake(m) {
  popUndo();
  const from = m & 127, to = (m >> 7) & 127, c = side << 3;
  if (m & M_CASTLE) {
    const kingSide = (to & 7) === 6;
    const rFrom = castleRook[(side ? 2 : 0) + (kingSide ? 0 : 1)], rTo = (side ? 112 : 0) + (kingSide ? 5 : 3);
    take(6 | c, to); take(4 | c, rTo);
    put(6 | c, from); put(4 | c, rFrom);
    return;
  }
  const pc = bd[to];
  take(pc, to);
  put((m >> 14) & 7 ? 1 | c : pc, from);
  const cap = uCap[sp];
  if (cap) put(cap, m & M_EP ? (side ? to + 16 : to - 16) : to);
}

// Pass the turn (null-move pruning)
function makeNull() {
  pushUndo(0);
  if (ep) { H[0] ^= Z_EP_HI[ep]; H[1] ^= Z_EP_LO[ep]; ep = 0; }
  H[0] ^= Z_SIDE_HI; H[1] ^= Z_SIDE_LO;
  half++;
  side ^= 1;
}

// ---------------------------------------------------------------- move generation
const MOVES_PER_PLY = 256;
const mvs = new Int32Array((MAX_PLY + 2) * MOVES_PER_PLY), mvScore = new Int32Array((MAX_PLY + 2) * MOVES_PER_PLY);

function genPawn(n, from, to, flags) {
  if (to >= 112 || to < 16) {
    const m = from | (to << 7);
    mvs[n++] = m | (5 << 14); mvs[n++] = m | (2 << 14); mvs[n++] = m | (4 << 14); mvs[n++] = m | (3 << 14);
  } else mvs[n++] = from | (to << 7) | flags;
  return n;
}

// Write the pseudo-legal moves of a ply (all, or only captures and promotions); returns the end index
function gen(ply, loud) {
  let n = ply * MOVES_PER_PLY;
  const us = side, c = us << 3, foe = c ^ 8;
  const up = us ? -16 : 16, startRank = us ? 6 : 1, lastRank = us ? 1 : 6;
  let base = (1 | c) * 16;
  for (let i = base, e = base + pcnt[1 | c]; i < e; i++) {
    const from = plist[i], rank = from >> 4, one = from + up;
    if (bd[one] === 0 && (!loud || rank === lastRank)) {
      n = genPawn(n, from, one, 0);
      if (!loud && rank === startRank && bd[one + up] === 0) mvs[n++] = from | ((one + up) << 7) | M_DOUBLE;
    }
    for (let d = -1; d <= 1; d += 2) {
      const to = one + d;
      if (to & 0x88) continue;
      const q = bd[to];
      if (q !== 0) { if ((q & 8) === foe) n = genPawn(n, from, to, 0); }
      else if (to === ep && ep !== 0) mvs[n++] = from | (to << 7) | M_EP;
    }
  }
  base = (2 | c) * 16;
  for (let i = base, e = base + pcnt[2 | c]; i < e; i++) {
    const from = plist[i];
    for (let k = 0; k < 8; k++) {
      const to = from + KN_STEP[k];
      if (to & 0x88) continue;
      const q = bd[to];
      if (q === 0 ? !loud : (q & 8) === foe) mvs[n++] = from | (to << 7);
    }
  }
  for (let t = 3; t <= 5; t++) {
    base = (t | c) * 16;
    const k0 = t === 4 ? 4 : 0, k1 = t === 3 ? 4 : 8;
    for (let i = base, e = base + pcnt[t | c]; i < e; i++) {
      const from = plist[i];
      for (let k = k0; k < k1; k++) {
        const step = SLIDE[k];
        let to = from + step;
        while (!(to & 0x88)) {
          const q = bd[to];
          if (q !== 0) { if ((q & 8) === foe) mvs[n++] = from | (to << 7); break; }
          if (!loud) mvs[n++] = from | (to << 7);
          to += step;
        }
      }
    }
  }
  const from = plist[(6 | c) * 16];
  if (!pcnt[6 | c]) return n;
  for (let k = 0; k < 8; k++) {
    const to = from + SLIDE[k];
    if (to & 0x88) continue;
    const q = bd[to];
    if (q === 0 ? !loud : (q & 8) === foe) mvs[n++] = from | (to << 7);
  }
  if (!loud && castling & (us ? 12 : 3)) {
    const home = us ? 112 : 0;
    for (let i = 0; i < 2; i++) {
      if (!(castling & (1 << ((us ? 2 : 0) + i)))) continue;
      const rook = castleRook[(us ? 2 : 0) + i], kTo = home + (i ? 2 : 6), rTo = home + (i ? 3 : 5);
      let ok = true;
      for (let s = Math.min(from, kTo, rook, rTo), e = Math.max(from, kTo, rook, rTo); s <= e; s++) {
        if (s !== from && s !== rook && bd[s] !== 0) { ok = false; break; }
      }
      const d = kTo >= from ? 1 : -1;
      for (let s = from; ok; s += d) { if (attacked(s, us ^ 1)) ok = false; if (s === kTo) break; }
      if (ok) mvs[n++] = from | (kTo << 7) | M_CASTLE;
    }
  }
  return n;
}

// ---------------------------------------------------------------- static exchange evaluation
const SEE_VAL = [0, 100, 320, 330, 500, 950, 20000];
const seeGain = new Int32Array(40), seeSq = new Uint8Array(40), seePc = new Uint8Array(40);

// Square of the least valuable piece of side `by` that attacks s, or -1
function leastAttacker(s, by) {
  const c = by << 3;
  const a = by ? s + 15 : s - 15, b = by ? s + 17 : s - 17;
  if (!(a & 0x88) && bd[a] === (1 | c)) return a;
  if (!(b & 0x88) && bd[b] === (1 | c)) return b;
  const off = s + 128;
  for (let t = 2; t <= 6; t++) {
    const pc = t | c, base = pc * 16;
    const need = t === 2 ? 1 : t === 3 ? 2 : t === 4 ? 4 : t === 5 ? 6 : 8;
    for (let i = base, e = base + pcnt[pc]; i < e; i++) {
      const from = plist[i], d = off - from;
      if (!(ATT[d] & need) || bd[from] !== pc) continue;
      if (t === 2 || t === 6) return from;
      const step = STEP[d];
      let x = from + step;
      while (x !== s && bd[x] === 0) x += step;
      if (x === s) return from;
    }
  }
  return -1;
}

// Material won or lost by a move once every capture on its target square is played out
function see(m) {
  if (m & M_CASTLE) return 0;
  const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7;
  let n = 0, by = side ^ 1;
  const mover = bd[from], target = bd[to];
  seeSq[0] = from; seePc[0] = mover;
  bd[from] = 0;
  let onSq = SEE_VAL[promo || mover & 7];
  let epSq = -1;
  if (m & M_EP) { epSq = side ? to + 16 : to - 16; seeGain[0] = 100; bd[epSq] = 0; }
  else seeGain[0] = SEE_VAL[target & 7] + (promo ? SEE_VAL[promo] - 100 : 0);
  for (;;) {
    const a = leastAttacker(to, by);
    if (a < 0) break;
    n++;
    seeGain[n] = onSq - seeGain[n - 1];
    seeSq[n] = a; seePc[n] = bd[a];
    onSq = SEE_VAL[bd[a] & 7];
    bd[a] = 0;
    by ^= 1;
    if (Math.max(-seeGain[n - 1], seeGain[n]) < 0) break;
  }
  for (let i = 0; i <= n; i++) bd[seeSq[i]] = seePc[i];
  if (epSq >= 0) bd[epSq] = 1 | ((side ^ 1) << 3);
  while (n > 0) { seeGain[n - 1] = -Math.max(-seeGain[n - 1], seeGain[n]); n--; }
  return seeGain[0];
}

// ---------------------------------------------------------------- evaluation
// Pawn structure and king shelter change rarely, so they are cached by the pawns-and-kings hash.
// Entry: hash hi, lo, mg, eg, pawn attacks (white lo/hi, black lo/hi), passed pawns (4), squares
// pawns could ever attack (4). "lo/hi" are halves of a 64-square bit set.
const PAWN_SIZE = 1 << 13;
const pawnTT = new Int32Array(PAWN_SIZE * 16);
const PT = new Int32Array(16);
const lowRank = [new Int8Array(10), new Int8Array(10)], highRank = [new Int8Array(10), new Int8Array(10)];

const setBit = (at, s) => { const x = to64(s); PT[at + (x >> 5)] |= 1 << (x & 31); };
const hasBit = (arr, at, s) => { const x = (s + (s & 7)) >> 1; return (arr[at + (x >> 5)] >>> (x & 31)) & 1; };

function pawnEntry() {
  const at = (H[3] & (PAWN_SIZE - 1)) * 16;
  if (pawnTT[at] === H[2] && pawnTT[at + 1] === H[3] && pawnTT[at + 1] !== 0) return at;
  PT.fill(0);
  PT[0] = H[2]; PT[1] = H[3];
  let mg = 0, eg = 0;
  // highest and lowest pawn rank per file, seen from each side (file index shifted by one)
  for (let c = 0; c < 2; c++) {
    lowRank[c].fill(8); highRank[c].fill(-1);
    const base = (1 | (c << 3)) * 16;
    for (let i = base, e = base + pcnt[1 | (c << 3)]; i < e; i++) {
      const s = plist[i], f = (s & 7) + 1, r = c ? 7 - (s >> 4) : s >> 4;
      if (r < lowRank[c][f]) lowRank[c][f] = r;
      if (r > highRank[c][f]) highRank[c][f] = r;
    }
  }
  for (let c = 0; c < 2; c++) {
    const pc = 1 | (c << 3), base = pc * 16, up = c ? -16 : 16, sign = c ? -1 : 1, foe = 1 | ((c ^ 1) << 3);
    const lo = lowRank[c], hi = highRank[c], foeLow = lowRank[c ^ 1];
    const myK = plist[(6 | (c << 3)) * 16], theirK = plist[(6 | ((c ^ 1) << 3)) * 16];
    let m = 0, g = 0;
    for (let i = base, e = base + pcnt[pc]; i < e; i++) {
      const s = plist[i], f = (s & 7) + 1, r = c ? 7 - (s >> 4) : s >> 4;
      for (let d = -1; d <= 1; d += 2) {
        let x = s + up + d;
        if (x & 0x88) continue;
        setBit(4 + c * 2, x);
        for (; !(x & 0x88); x += up) setBit(12 + c * 2, x);
      }
      const l = s - 1, rr = s + 1, bl = s - up - 1, br = s - up + 1;
      const phalanx = (!(l & 0x88) && bd[l] === pc) || (!(rr & 0x88) && bd[rr] === pc);
      const guarded = (!(bl & 0x88) && bd[bl] === pc) || (!(br & 0x88) && bd[br] === pc);
      const noNeighbour = hi[f - 1] < 0 && hi[f + 1] < 0;
      // enemy pawns ahead: their lowest rank from their own side is the furthest from us
      const passed = 7 - foeLow[f] <= r && 7 - foeLow[f - 1] <= r && 7 - foeLow[f + 1] <= r;
      if (phalanx) { m += W_MG[F_PHALANX + r]; g += W_EG[F_PHALANX + r]; }
      if (guarded) { m += W_MG[F_GUARDED + r]; g += W_EG[F_GUARDED + r]; }
      if (hi[f] > r) { m += W_MG[F_DOUBLED]; g += W_EG[F_DOUBLED]; }
      if (noNeighbour) {
        const k = foeLow[f] === 8 ? F_ISOLATED + 1 : F_ISOLATED;
        m += W_MG[k]; g += W_EG[k];
      } else if (!phalanx && !guarded && lo[f - 1] > r && lo[f + 1] > r) {
        const x = s + 2 * up;
        if (!(x & 0x88) && ((!((x - 1) & 0x88) && bd[x - 1] === foe) || (!((x + 1) & 0x88) && bd[x + 1] === foe))) {
          m += W_MG[F_BACKWARD]; g += W_EG[F_BACKWARD];
        }
      }
      if (passed) {
        setBit(8 + c * 2, s);
        m += W_MG[F_PASSED + r]; g += W_EG[F_PASSED + r];
        if (r >= 3) {
          const a = F_PASS_OWNK + CHEB[myK - s - up + 128], b = F_PASS_FOEK + CHEB[theirK - s - up + 128];
          m += W_MG[a] + W_MG[b]; g += W_EG[a] + W_EG[b];
        }
      }
    }
    // king shelter: the nearest own pawn and the nearest enemy pawn in front of the king
    const kf = Math.max(1, Math.min(6, myK & 7)), kr = myK >> 4;
    for (let f = kf - 1; f <= kf + 1; f++) {
      let own = 0, storm = 0;
      for (let r = kr + (c ? -1 : 1), d = 1; r >= 0 && r < 8; r += c ? -1 : 1, d++) {
        const q = bd[r * 16 + f];
        if (q === pc && !own) own = Math.min(3, d);
        else if (q === foe && !storm) storm = d;
      }
      const a = F_SHIELD + own + (f === (myK & 7) ? 4 : 0), b = F_STORM + storm;
      m += W_MG[a] + W_MG[b]; g += W_EG[a] + W_EG[b];
    }
    mg += sign * m; eg += sign * g;
  }
  PT[2] = mg; PT[3] = eg;
  pawnTT.set(PT, at);
  return at;
}

let evMg = 0, evEg = 0; // the two halves of the last evaluation, before blending
const kingUnits = new Int32Array(2), kingAttackers = new Int32Array(2);

// Score of the position for the side to move, in hundredths of a pawn
function evaluate() {
  const pe = pawnEntry();
  let mg = mgS + pawnTT[pe + 2], eg = egS + pawnTT[pe + 3];
  for (let c = 0; c < 2; c++) {
    const cc = c << 3, foeC = cc ^ 8, sign = c ? -1 : 1;
    const theirK = plist[(6 | foeC) * 16] - 128;
    const foeAtt = pe + 4 + (c ^ 1) * 2, ownAtt = pe + 4 + c * 2, foeSpan = pe + 12 + (c ^ 1) * 2;
    let m = 0, g = 0, units = 0, attackers = 0;
    if (pcnt[3 | cc] >= 2) { m += W_MG[F_BISHOP_PAIR]; g += W_EG[F_BISHOP_PAIR]; }
    // knights
    let base = (2 | cc) * 16;
    for (let i = base, e = base + pcnt[2 | cc]; i < e; i++) {
      const s = plist[i];
      let mob = 0, hits = 0;
      for (let k = 0; k < 8; k++) {
        const x = s + KN_STEP[k];
        if (x & 0x88) continue;
        const q = bd[x];
        if (CHEB[x - theirK] <= 1) hits++;
        if (q !== 0) {
          if ((q & 8) === cc) continue;
          m += W_MG[F_MINOR_HITS + (q & 7)]; g += W_EG[F_MINOR_HITS + (q & 7)];
        }
        if (!hasBit(pawnTT, foeAtt, x)) mob++;
      }
      m += W_MG[F_MOB_N + mob]; g += W_EG[F_MOB_N + mob];
      if (hits) { attackers++; units += 2 * hits; }
      if (hasBit(pawnTT, foeAtt, s)) { m += W_MG[F_PAWN_HITS + 2]; g += W_EG[F_PAWN_HITS + 2]; }
      else if (hasBit(pawnTT, ownAtt, s) && !hasBit(pawnTT, foeSpan, s)) { m += W_MG[F_OUTPOST]; g += W_EG[F_OUTPOST]; }
    }
    // bishops, rooks, queens
    for (let t = 3; t <= 5; t++) {
      base = (t | cc) * 16;
      const k0 = t === 4 ? 4 : 0, k1 = t === 3 ? 4 : 8;
      const mobAt = t === 3 ? F_MOB_B : t === 4 ? F_MOB_R : F_MOB_Q;
      const hitAt = t === 3 ? F_MINOR_HITS : F_ROOK_HITS;
      for (let i = base, e = base + pcnt[t | cc]; i < e; i++) {
        const s = plist[i];
        let mob = 0, hits = 0;
        for (let k = k0; k < k1; k++) {
          const step = SLIDE[k];
          for (let x = s + step; !(x & 0x88); x += step) {
            const q = bd[x];
            if (CHEB[x - theirK] <= 1) hits++;
            if (q !== 0) {
              if ((q & 8) !== cc) {
                if (!hasBit(pawnTT, foeAtt, x)) mob++;
                if (t !== 5) { m += W_MG[hitAt + (q & 7)]; g += W_EG[hitAt + (q & 7)]; }
              }
              break;
            }
            if (!hasBit(pawnTT, foeAtt, x)) mob++;
          }
        }
        m += W_MG[mobAt + mob]; g += W_EG[mobAt + mob];
        if (hits) { attackers++; units += (t === 3 ? 2 : t === 4 ? 3 : 4) * hits; }
        if (hasBit(pawnTT, foeAtt, s)) { m += W_MG[F_PAWN_HITS + t]; g += W_EG[F_PAWN_HITS + t]; }
        else if (t === 3 && hasBit(pawnTT, ownAtt, s) && !hasBit(pawnTT, foeSpan, s)) { m += W_MG[F_OUTPOST + 1]; g += W_EG[F_OUTPOST + 1]; }
        if (t === 4) {
          // open file: no pawns at all; half-open: none of our own
          let own = false, foe = false;
          const f = s & 7;
          for (let x = f + 16; x < 112; x += 16) { const q = bd[x]; if (q === (1 | cc)) own = true; else if (q === (1 | foeC)) foe = true; }
          if (!own) { const k = foe ? F_ROOK_FILE + 1 : F_ROOK_FILE; m += W_MG[k]; g += W_EG[k]; }
        }
      }
    }
    // pressure on the enemy king
    if (attackers) {
      if (attackers === 1) units >>= 1;
      if (!pcnt[5 | cc]) units >>= 1;
      const k = F_KING_DANGER + Math.min(47, units);
      m += W_MG[k]; g += W_EG[k];
    }
    // passed pawns: is the road ahead free, is a rook helping from behind
    if (pawnTT[pe + 8 + c * 2] | pawnTT[pe + 9 + c * 2]) {
      const up = c ? -16 : 16;
      base = (1 | cc) * 16;
      for (let i = base, e = base + pcnt[1 | cc]; i < e; i++) {
        const s = plist[i];
        if (!hasBit(pawnTT, pe + 8 + c * 2, s)) continue;
        const r = c ? 7 - (s >> 4) : s >> 4;
        let x = s + up;
        if (bd[x] !== 0) { m += W_MG[F_PASS_BLOCKED + r]; g += W_EG[F_PASS_BLOCKED + r]; }
        else {
          while (!(x & 0x88) && bd[x] === 0) x += up;
          if (x & 0x88) { m += W_MG[F_PASS_FREE + r]; g += W_EG[F_PASS_FREE + r]; }
        }
        x = s - up;
        while (!(x & 0x88) && bd[x] === 0) x -= up;
        if (!(x & 0x88) && bd[x] === (4 | cc)) { m += W_MG[F_ROOK_BEHIND]; g += W_EG[F_ROOK_BEHIND]; }
      }
    }
    mg += sign * m; eg += sign * g;
  }
  evMg = mg; evEg = eg;
  const ph = phase > 24 ? 24 : phase;
  let v = ((mg * ph + eg * (24 - ph)) / 24) | 0;
  v = endgameScale(v);
  return (side ? -v : v) + TEMPO;
}

// Known drawish and known winning endgames (v is from White's point of view)
function endgameScale(v) {
  const strong = v >= 0 ? 0 : 8, weak = strong ^ 8;
  if (phase > 12) return v;
  const minorsS = pcnt[2 | strong] + pcnt[3 | strong], minorsW = pcnt[2 | weak] + pcnt[3 | weak];
  const heavyS = pcnt[4 | strong] * 5 + pcnt[5 | strong] * 9, heavyW = pcnt[4 | weak] * 5 + pcnt[5 | weak] * 9;
  if (!pcnt[1 | strong]) {
    // without pawns, being a minor piece (or less) ahead does not win
    if (heavyS + minorsS * 3 - heavyW - minorsW * 3 <= 3) return (v / 8) | 0;
    if (!heavyS && !pcnt[3 | strong] && minorsS === 2) return (v / 16) | 0; // two knights
  } else if (!heavyS && !heavyW && minorsS === 1 && minorsW === 1 && pcnt[3 | strong] && pcnt[3 | weak]) {
    const a = plist[(3 | strong) * 16], b = plist[(3 | weak) * 16];
    if ((((a >> 4) + a) ^ ((b >> 4) + b)) & 1) return (v / 2) | 0; // bishops on opposite colours
  }
  if (!pcnt[1 | weak] && minorsW + heavyW === 0 && (heavyS || minorsS >= 2)) {
    // lone king: drive it to the edge (to the bishop's corner with bishop and knight) and close in
    const wk = plist[(6 | weak) * 16], sk = plist[(6 | strong) * 16];
    const f = wk & 7, r = wk >> 4;
    let push = (Math.max(3 - f, f - 4) + Math.max(3 - r, r - 4)) * 12;
    if (!heavyS && !pcnt[1 | strong] && pcnt[2 | strong] === 1 && pcnt[3 | strong] === 1) {
      const b = plist[(3 | strong) * 16], light = ((b >> 4) + b) & 1;
      push = (14 - (light ? Math.min(f + 7 - r, 7 - f + r) : Math.min(f + r, 14 - f - r)) * 2) * 14;
    }
    push += (7 - CHEB[wk - sk + 128]) * 12 + 200;
    return v + (strong ? -push : push);
  }
  return v;
}

const EVAL_SIZE = 1 << 15;
const evKey = new Int32Array(EVAL_SIZE), evVal = new Int32Array(EVAL_SIZE);
function evalCached() {
  const i = H[1] & (EVAL_SIZE - 1);
  if (evKey[i] === H[0]) return evVal[i];
  const v = evaluate();
  evKey[i] = H[0]; evVal[i] = v;
  return v;
}

// ---------------------------------------------------------------- transposition table
// Allocated on the first search, since the page itself loads this file too and never searches.
const TT_SIZE = 1 << 20, TT_MASK = TT_SIZE - 2; // pairs: keep the deeper entry, always replace the other
let ttKey = null, ttMove = null, ttInfo = null, ttScore = null;
let ttAge = 0;
const F_EXACT = 1, F_LOWER = 2, F_UPPER = 3;
// mate scores are stored relative to the position, so they stay right at any distance from the root
const toTT = (s, ply) => (s > MATE_BOUND ? s + ply : s < -MATE_BOUND ? s - ply : s);
const fromTT = (s, ply) => (s > MATE_BOUND ? s - ply : s < -MATE_BOUND ? s + ply : s);

function ttFind() {
  const i = H[1] & TT_MASK, k = H[0];
  if (ttKey[i] === k && ttInfo[i] !== 0) return i;
  if (ttKey[i + 1] === k && ttInfo[i + 1] !== 0) return i + 1;
  return -1;
}
function ttStore(depth, flag, score, move, ply) {
  const k = H[0];
  let i = H[1] & TT_MASK;
  if (ttKey[i] !== k && ttInfo[i] !== 0 && ((ttInfo[i] >> 10) & 63) === ttAge && ((ttInfo[i] >> 2) & 255) > depth) i++;
  if (!move && ttKey[i] === k) move = ttMove[i];
  ttKey[i] = k; ttMove[i] = move; ttScore[i] = toTT(score, ply);
  ttInfo[i] = flag | (Math.max(0, depth) << 2) | (ttAge << 10) | (1 << 16);
}

// ---------------------------------------------------------------- search
// Iterative deepening principal variation search: aspiration windows, null-move, futility and
// late-move pruning, late-move reductions, singular extensions, and a quiescence search.
const killers = new Int32Array((MAX_PLY + 2) * 2);
const counterMove = new Int32Array(16 * 128);
const history = new Int32Array(16 * 128); // by piece and target square
const contHist = new Int16Array(768 * 768); // the same, given the move just answered
const evalAt = new Int32Array(MAX_PLY + 4), moveAt = new Int32Array(MAX_PLY + 4), pieceTo = new Int32Array(MAX_PLY + 4);
const excluded = new Int32Array(MAX_PLY + 4);
const pv = new Int32Array((MAX_PLY + 2) * (MAX_PLY + 2)), pvLen = new Int32Array(MAX_PLY + 2);
const LMR = new Uint8Array(64 * 64);
for (let d = 1; d < 64; d++) for (let n = 1; n < 64; n++) LMR[d * 64 + n] = Math.max(0, 0.6 + Math.log(d) * Math.log(n) / 2.1);

let nodes = 0, nodeLimit = Infinity, deadline = 0, aborted = false, mustFinish = false, hardDeadline = 0;
let rootDepth = 0;
let seen = []; // hashes of positions that already occurred twice in the game (a third time is a draw)

function tick() {
  if ((++nodes & 1023) === 0) {
    const t = now();
    // the first iteration always runs to the end (only a long safety cap stops it), so a move is
    // never chosen without a real search, even on a slow device
    if (mustFinish ? t >= hardDeadline : t >= deadline || nodes >= nodeLimit) aborted = true;
  }
  return aborted;
}

function isDraw() {
  if (half >= 100) return true;
  // back to a position of the current line
  const hi = H[0], lo = H[1];
  for (let i = sp - 4, stop = Math.max(0, sp - half); i >= stop; i -= 2) if (uH[i * 4] === hi && uH[i * 4 + 1] === lo) return true;
  if (half > sp) for (let i = 0; i < seen.length; i++) if (seen[i][0] === hi && seen[i][1] === lo) return true;
  // bare kings, or a single minor piece on the board
  if (phase <= 1 && !pcnt[1] && !pcnt[9]) return true;
  return false;
}

const cpt = (pc, s) => ((pc & 7) - 1 + (pc >> 3) * 6) * 64 + ((s + (s & 7)) >> 1);

function scoreMoves(ply, start, end, ttM) {
  const k0 = killers[ply * 2], k1 = killers[ply * 2 + 1];
  const prev = ply > 0 ? moveAt[ply - 1] : 0;
  const counter = prev ? counterMove[bd[(prev >> 7) & 127] * 128 + ((prev >> 7) & 127)] : 0;
  const ch1 = ply > 0 && prev ? pieceTo[ply - 1] * 768 : -1;
  const ch2 = ply > 1 && moveAt[ply - 2] ? pieceTo[ply - 2] * 768 : -1;
  for (let i = start; i < end; i++) {
    const m = mvs[i], from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7;
    let s;
    if (m === ttM) s = 1e9;
    else if (promo) s = promo === 5 ? 9e8 + SEE_VAL[bd[to] & 7] : -9e8 + promo;
    else if (m & M_EP) s = 5e8 + 1000;
    else if (bd[to] !== 0 && !(m & M_CASTLE)) {
      const v = SEE_VAL[bd[to] & 7], a = SEE_VAL[bd[from] & 7];
      s = (v >= a || see(m) >= 0 ? 5e8 : -5e8) + v * 16 - (a >> 3);
    } else if (m === k0) s = 4e8;
    else if (m === k1) s = 3.9e8;
    else if (m === counter) s = 3.8e8;
    else {
      const pc = bd[from], x = cpt(pc, to);
      s = history[pc * 128 + to];
      if (ch1 >= 0) s += contHist[ch1 + x];
      if (ch2 >= 0) s += contHist[ch2 + x];
    }
    mvScore[i] = s;
  }
}
// Bring the best remaining move to position i
function pick(i, end) {
  let b = i, bs = mvScore[i];
  for (let j = i + 1; j < end; j++) if (mvScore[j] > bs) { bs = mvScore[j]; b = j; }
  const m = mvs[b];
  if (b !== i) { mvs[b] = mvs[i]; mvScore[b] = mvScore[i]; mvs[i] = m; mvScore[i] = bs; }
  return m;
}

function quiesce(alpha, beta, ply, inChk) {
  pvLen[ply] = 0;
  if (tick()) return 0;
  if (isDraw()) return 0;
  if (ply >= MAX_PLY) return evalCached();
  const pvNode = beta - alpha > 1;
  const e = ttFind();
  let ttM = 0;
  if (e >= 0) {
    ttM = ttMove[e];
    if (!pvNode) {
      const s = fromTT(ttScore[e], ply), f = ttInfo[e] & 3;
      if (f === F_EXACT || (f === F_LOWER && s >= beta) || (f === F_UPPER && s <= alpha)) return s;
    }
  }
  let best = -MATE + ply, stand = -INF;
  if (!inChk) {
    best = stand = evalCached();
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
  }
  const start = ply * MOVES_PER_PLY, end = gen(ply, !inChk);
  scoreMoves(ply, start, end, ttM);
  let bestMove = 0;
  const alpha0 = alpha;
  for (let i = start; i < end; i++) {
    const m = pick(i, end);
    if (!inChk) {
      if (mvScore[i] < -1e8) break; // losing captures and underpromotions
      const gain = stand + SEE_VAL[bd[(m >> 7) & 127] & 7] + 180;
      if (gain <= alpha && !(m >> 14)) { if (gain > best) best = gain; continue; }
    } else if (best > -MATE_BOUND && mvScore[i] < -1e8) break;
    pieceTo[ply] = cpt(bd[m & 127], (m >> 7) & 127); moveAt[ply] = m;
    if (!make(m)) continue;
    const s = -quiesce(-beta, -alpha, ply + 1, kingAttacked(side));
    unmake(m);
    if (aborted) return 0;
    if (s > best) {
      best = s;
      if (s > alpha) { alpha = s; bestMove = m; if (s >= beta) break; }
    }
  }
  ttStore(0, best >= beta ? F_LOWER : best > alpha0 && pvNode ? F_EXACT : F_UPPER, best, bestMove, ply);
  return best;
}

function bumpHistory(arr, i, bonus, cap) { const v = arr[i]; arr[i] = v + bonus - ((v * Math.abs(bonus)) / cap | 0); }

const quietList = new Int32Array((MAX_PLY + 2) * 64);

function search(depth, alpha, beta, ply, inChk, cut) {
  if (depth <= 0) return quiesce(alpha, beta, ply, inChk);
  pvLen[ply] = 0;
  if (tick()) return 0;
  const pvNode = beta - alpha > 1, root = ply === 0, skip = excluded[ply];
  if (!root) {
    if (isDraw()) return 0;
    if (ply >= MAX_PLY) return evalCached();
    if (alpha < -MATE + ply) alpha = -MATE + ply;
    if (beta > MATE - ply - 1) beta = MATE - ply - 1;
    if (alpha >= beta) return alpha;
  }

  const e = skip ? -1 : ttFind();
  let ttM = 0, ttS = 0, ttF = 0, ttD = -1;
  if (e >= 0) {
    ttM = ttMove[e]; ttS = fromTT(ttScore[e], ply); ttF = ttInfo[e] & 3; ttD = (ttInfo[e] >> 2) & 255;
    if (!pvNode && ttD >= depth && half < 90 && (ttF === F_EXACT || (ttF === F_LOWER && ttS >= beta) || (ttF === F_UPPER && ttS <= alpha))) return ttS;
  }

  let ev = -INF;
  if (!inChk) {
    ev = evalCached();
    evalAt[ply] = ev;
    if (e >= 0 && Math.abs(ttS) < MATE_BOUND && (ttF === F_EXACT || (ttF === F_LOWER ? ttS > ev : ttS < ev))) ev = ttS;
  } else evalAt[ply] = -INF;
  const improving = !inChk && ply >= 2 && evalAt[ply] > evalAt[ply - 2];
  const nonPawn = phase > 0 && (pcnt[2 | (side << 3)] + pcnt[3 | (side << 3)] + pcnt[4 | (side << 3)] + pcnt[5 | (side << 3)]) > 0;

  if (!pvNode && !inChk && !skip && Math.abs(beta) < MATE_BOUND) {
    // far enough ahead that a shallow search won't change it
    if (depth <= 8 && ev - 75 * (depth - (improving ? 1 : 0)) >= beta && ev < MATE_BOUND) return ev;
    // hopeless: see whether captures alone can save it
    if (depth <= 3 && ev + 250 * depth < alpha) {
      const s = quiesce(alpha, alpha + 1, ply, false);
      if (aborted) return 0;
      if (s <= alpha) return s;
    }
    // so good that even passing the turn holds
    if (depth >= 3 && ev >= beta && nonPawn && moveAt[ply - 1] !== 0) {
      const R = 3 + (depth >> 2) + Math.min(3, ((ev - beta) / 200) | 0);
      moveAt[ply] = 0;
      makeNull();
      const s = -search(depth - R, -beta, -beta + 1, ply + 1, false, !cut);
      popUndo();
      if (aborted) return 0;
      if (s >= beta) {
        if (depth < 10) return s > MATE_BOUND ? beta : s;
        // verify deep cutoffs, against positions where having to move is the problem
        moveAt[ply - 1] = 0;
        const v = search(depth - R, beta - 1, beta, ply, false, false);
        if (aborted) return 0;
        if (v >= beta) return v;
      }
    }
  }
  if (depth >= 4 && !ttM && !skip && (pvNode || cut)) depth--;

  const start = ply * MOVES_PER_PLY, end = gen(ply, false);
  scoreMoves(ply, start, end, ttM);
  killers[ply * 2 + 2] = killers[ply * 2 + 3] = 0;
  excluded[ply + 1] = 0;
  const alpha0 = alpha;
  let best = -INF, bestMove = 0, count = 0, quiets = 0, nQuiet = 0;
  const qBase = ply * 64;

  for (let i = start; i < end; i++) {
    const m = pick(i, end);
    if (m === skip) continue;
    const from = m & 127, to = (m >> 7) & 127, pc = bd[from];
    const quiet = !(m & (M_EP | (7 << 14))) && (bd[to] === 0 || (m & M_CASTLE) !== 0);
    const score = mvScore[i];

    if (!root && best > -MATE_BOUND && nonPawn && !inChk) {
      if (quiet) {
        if (depth <= 7 && quiets >= (improving ? 4 + depth * depth : 3 + ((depth * depth) >> 1))) continue;
        if (depth <= 7 && ev + 110 + 85 * depth <= alpha) { quiets++; continue; }
        if (depth <= 4 && score < -3500 * depth) continue;
        if (depth <= 7 && see(m) < -45 * depth) continue;
      } else if (depth <= 6 && score < -1e8 && see(m) < -90 * depth) continue;
    }

    // singular extension: the remembered move is far better than all others
    let ext = 0;
    if (!root && depth >= 7 && m === ttM && !skip && ttD >= depth - 3 && ttF !== F_UPPER && Math.abs(ttS) < MATE_BOUND && ply < 2 * rootDepth) {
      const target = ttS - 2 * depth;
      excluded[ply] = m;
      const s = search((depth - 1) >> 1, target - 1, target, ply, inChk, cut);
      excluded[ply] = 0;
      if (aborted) return 0;
      if (s < target) ext = 1;
      else if (target >= beta) return target;
      // the inner search used this ply's move list
      gen(ply, false);
      scoreMoves(ply, start, end, ttM);
      pick(start, end);
      quiets = nQuiet = 0;
    }

    pieceTo[ply] = cpt(pc, to); moveAt[ply] = m;
    if (!make(m)) continue;
    count++;
    const chk = kingAttacked(side);
    if (chk && !ext && ply < 2 * rootDepth && (depth <= 4 || pvNode)) ext = 1;
    const nd = depth - 1 + ext;
    let s;
    if (count === 1) s = -search(nd, -beta, -alpha, ply + 1, chk, pvNode ? false : !cut);
    else {
      let r = 0;
      if (depth >= 3 && count > (root ? 3 : 2) && (quiet || score < -1e8)) {
        r = LMR[Math.min(63, depth) * 64 + Math.min(63, count)];
        if (quiet) r -= Math.max(-2, Math.min(2, (score > 1e8 ? 6000 : score) / 6000 | 0));
        if (pvNode) r--;
        if (cut) r++;
        if (!improving) r++;
        if (chk || inChk) r--;
        r = Math.max(0, Math.min(nd - 1, r));
      }
      s = -search(nd - r, -alpha - 1, -alpha, ply + 1, chk, true);
      if (r > 0 && s > alpha && !aborted) s = -search(nd, -alpha - 1, -alpha, ply + 1, chk, !cut);
      if (pvNode && s > alpha && !aborted) s = -search(nd, -beta, -alpha, ply + 1, chk, false);
    }
    unmake(m);
    if (aborted) return 0;

    if (s > best) {
      best = s;
      if (s > alpha) {
        bestMove = m;
        if (pvNode) {
          const w = MAX_PLY + 2, n = pvLen[ply + 1];
          pv[ply * w] = m;
          for (let k = 0; k < n; k++) pv[ply * w + k + 1] = pv[(ply + 1) * w + k];
          pvLen[ply] = n + 1;
          if (root) { rootBest = m; rootScore = s; }
        }
        alpha = s;
        if (alpha >= beta) {
          if (quiet) {
            if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
            const prev = ply > 0 ? moveAt[ply - 1] : 0, prev2 = ply > 1 ? moveAt[ply - 2] : 0;
            const bonus = Math.min(1600, 16 * depth * depth + 100 * depth);
            if (prev) counterMove[bd[(prev >> 7) & 127] * 128 + ((prev >> 7) & 127)] = m;
            for (let k = -1; k < nQuiet; k++) {
              const q = k < 0 ? m : quietList[qBase + k], b = k < 0 ? bonus : -bonus;
              const p = bd[q & 127], t = (q >> 7) & 127, x = cpt(p, t);
              bumpHistory(history, p * 128 + t, b, 16384);
              if (prev) bumpHistory(contHist, pieceTo[ply - 1] * 768 + x, b, 16384);
              if (prev2) bumpHistory(contHist, pieceTo[ply - 2] * 768 + x, b, 16384);
            }
          }
          break;
        }
      }
    }
    if (quiet) { quiets++; if (nQuiet < 64) quietList[qBase + nQuiet++] = m; }
  }

  if (best === -INF) return skip ? alpha : inChk ? -MATE + ply : 0;
  if (!skip) ttStore(depth, best >= beta ? F_LOWER : best > alpha0 ? F_EXACT : F_UPPER, best, bestMove, ply);
  return best;
}
let rootBest = 0, rootScore = 0;

const unpack = (m) => ({ from: to64(m & 127), to: to64((m >> 7) & 127), promo: (m >> 14) & 7 ? TYPE_CH[(m >> 14) & 7] : null });

// Set up the engine for a new search of a game position
function beginSearch(st, posCounts) {
  if (!ttKey) {
    ttKey = new Int32Array(TT_SIZE); ttMove = new Int32Array(TT_SIZE);
    ttInfo = new Int32Array(TT_SIZE); ttScore = new Int32Array(TT_SIZE);
  }
  ttAge = (ttAge + 1) & 63;
  loadState(st);
  seen = [];
  if (posCounts) for (const k of Object.keys(posCounts)) if (posCounts[k] >= 2) seen.push(hashOfKey(k));
  killers.fill(0); excluded.fill(0);
  for (let i = 0; i < history.length; i++) history[i] >>= 1;
  nodes = 0; aborted = false; nodeLimit = Infinity;
}

// ================================================================ AI levels
// Archmage and the Tactician think for `timeMs` and play the best move they find. The other levels
// are modelled on how people go wrong. Each one looks `depth` half-moves ahead at every legal move,
// and then:
//   miss   chance of overlooking the enemy's answer (or the point of its own tactic) and judging the
//          move by how the board looks right after it. Recaptures and short captures are easy to
//          see; long-range replies, uncovered attacks and quiet refutations are easy to miss.
//   skip   chance of not noticing a move at all, higher for retreats and long moves
//   blur   how roughly it judges positions (standard deviation, hundredths of a pawn)
//   book   how many half-moves of opening theory it knows
// `elo` is a measured estimate, from matches against Stockfish set to a fixed rating (its lowest is
// 1320; the levels below that were measured against each other).
// Depth is fixed rather than timed, so a level plays the same on a phone as on a desktop.
export const AI_LEVELS = {
  peasant: { name: 'Peasant', elo: 600, depth: 2, miss: 0.32, skip: 0.16, blur: 74, book: 2 },
  squire: { name: 'Squire', elo: 800, depth: 2, miss: 0.185, skip: 0.09, blur: 52, book: 4 },
  knight: { name: 'Knight', elo: 1000, depth: 3, miss: 0.09, skip: 0.045, blur: 34, book: 6 },
  champion: { name: 'Champion', elo: 1250, depth: 4, miss: 0.05, skip: 0.02, blur: 22, book: 8 },
  warlord: { name: 'Warlord', elo: 1600, depth: 6, miss: 0.01, skip: 0.005, blur: 10, book: 12 },
  archmage: { name: 'Archmage', elo: 2600, timeMs: 2500, book: 40 },
  hint: { name: 'Tactician', timeMs: 1000, book: 40, mainLine: true },
};
export const LEVEL_ORDER = ['peasant', 'squire', 'knight', 'champion', 'warlord', 'archmage'];
const LEVEL_ALIASES = { easy: 'squire', normal: 'knight', hard: 'warlord' };
export const normalizeLevel = (l) => (AI_LEVELS[l] ? l : LEVEL_ALIASES[l] || 'knight');

const strip = (m, extra = {}) => ({ from: m.from, to: m.to, promo: m.promo || null, ...extra });

// Search the loaded position deeper and deeper until time runs out
function deepen(cfg, start) {
  let best = 0, score = 0, depthDone = 0, stable = 0, line = [];
  rootBest = 0;
  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    rootDepth = depth;
    mustFinish = depth === 1;
    let window = 18, alpha = -INF, beta = INF;
    if (depth >= 5 && Math.abs(score) < 2000) { alpha = score - window; beta = score + window; }
    const inChk = kingAttacked(side);
    let s;
    for (;;) {
      s = search(depth, alpha, beta, 0, inChk, false);
      if (aborted) break;
      if (s <= alpha) { beta = (alpha + beta) >> 1; alpha = window > 400 ? -INF : s - window; }
      else if (s >= beta) beta = window > 400 ? INF : s + window;
      else break;
      window *= 2;
    }
    if (aborted) {
      // a new best move from the unfinished iteration is still better than the old one
      if (rootBest && depthDone && rootBest !== best) { best = rootBest; score = rootScore; line = [best]; }
      break;
    }
    const dropped = depthDone && s < score - 30;
    stable = rootBest === best ? stable + 1 : 0;
    best = rootBest; score = s | 0; depthDone = depth;
    line = Array.from(pv.subarray(0, pvLen[0]));
    // a forced mate, searched deep enough that a shorter one would have shown up
    if (Math.abs(score) > MATE_BOUND && depth > MATE - Math.abs(score)) break;
    // The next iteration takes longer than everything so far. Stop early when the choice has been
    // steady for a while, and think on when it has just changed or the position turned worse.
    const share = !cfg.adaptive ? 0.6 : dropped || !stable ? 0.8 : stable >= 5 ? 0.35 : 0.55;
    if (now() - start > cfg.timeMs * share) break;
  }
  return { best, score, depth: depthDone, line };
}

// Search a position. Returns { from, to, promo, score, depth, line } with the score from the
// side-to-move's perspective (centipawns; |score| > 99000 means a forced mate) and the expected
// line of play, or null if there are no moves.
export function searchPosition(st, opts = {}, posCounts = null) {
  const cfg = { maxDepth: 64, timeMs: 800, nodes: Infinity, book: 0, ...opts };
  const legal = legalMoves(st);
  if (!legal.length) return null;
  if (legal.length === 1 && !cfg.forceSearch) return strip(legal[0], { score: 0, bestScore: 0, depth: 0, forced: true });
  const bm = bookMove(st, cfg.book, cfg.mainLine);
  if (bm) return strip(bm, { score: 0, bestScore: 0, depth: 0, book: true });

  const start = now();
  beginSearch(st, posCounts);
  hardDeadline = start + Math.max(cfg.timeMs, cfg.hardMs || 10000);
  if (cfg.depth) return humanMove(cfg, legal, start);
  deadline = start + cfg.timeMs;
  nodeLimit = cfg.nodes;
  const r = deepen(cfg, start);
  const u = r.best ? unpack(r.best) : legal[0];
  return strip(u, { score: r.score, bestScore: r.score, depth: r.depth, nodes, line: r.line.map(unpack) });
}

// Exact scores for every legal move at a fixed depth, each with the look of the board right after it
// and the enemy's best answer
function scoreRootMoves(depth) {
  const end = gen(0, false), out = [];
  for (let i = 0; i < end; i++) {
    const m = mvs[i], captured = bd[(m >> 7) & 127];
    pieceTo[0] = cpt(bd[m & 127], (m >> 7) & 127); moveAt[0] = m;
    if (!make(m)) continue;
    const chk = kingAttacked(side);
    const looks = -evaluate();
    const score = -search(depth - 1, -INF, INF, 1, chk, false);
    const reply = pvLen[1] ? pv[MAX_PLY + 2] : 0;
    unmake(m);
    if (aborted) return null;
    out.push({ m, score, looks, reply, captured, chk });
  }
  return out;
}

// How easy the enemy's answer to move m is to overlook: about 0.2 (obvious) to 1.4 (well hidden)
function subtlety(m, reply) {
  if (!reply) return 1;
  const from = reply & 127, to = (reply >> 7) & 127, dest = (m >> 7) & 127;
  if (bd[to] === 0 && to !== dest) return 1.3; // a quiet answer: a fork, a trap, a mating net
  const far = CHEB[to - from + 128] >= 4 ? 0.25 : 0;
  if (to === dest) return (bd[dest] !== 0 ? 0.2 : 0.45) + far; // takes the piece that just moved
  // takes something else: easier to notice if that threat was already on the board
  return (attacked(to, side ^ 1) ? 0.75 : 1.05) + far;
}

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

function humanMove(cfg, legal, start) {
  let scored = null, done = 0;
  // against a bare king the plan is clear: everyone looks further ahead and judges more steadily
  const foe = (side ^ 1) << 3;
  const bare = !(pcnt[1 | foe] + pcnt[2 | foe] + pcnt[3 | foe] + pcnt[4 | foe] + pcnt[5 | foe]);
  const maxDepth = bare ? Math.max(4, cfg.depth) : cfg.depth;
  deadline = start + Math.max(cfg.timeMs, 1);
  for (let depth = 1; depth <= maxDepth; depth++) {
    rootDepth = depth;
    mustFinish = depth === 1;
    const r = scoreRootMoves(depth);
    if (!r) break;
    scored = r; done = depth;
  }
  if (!scored) return strip(legal[Math.floor(Math.random() * legal.length)], { score: 0, bestScore: 0, depth: 0 });
  const bestScore = Math.max(...scored.map((x) => x.score));
  const back = side ? 1 : -1;
  const blur = bare ? cfg.blur / 12 : cfg.blur;
  let choice = null, choiceV = -Infinity;
  for (const x of scored) {
    const from = x.m & 127, to = (x.m >> 7) & 127;
    let v = x.score;
    if (v === MATE - 1) { // checkmate on the board
      v = Math.random() < cfg.miss * 0.5 ? x.looks : 1e6;
    } else if (x.looks > x.score) {
      if (Math.random() < Math.min(0.95, cfg.miss * subtlety(x.m, x.reply))) v = x.looks;
    } else if (x.score > x.looks + 60 && Math.random() < cfg.miss) v = x.looks;
    v = Math.max(-3000, Math.min(v, v > 9e5 ? v : 3000)) + gauss() * blur;
    // some moves are simply not noticed, retreats and long moves above all
    let skip = cfg.skip;
    if (((to >> 4) - (from >> 4)) * back > 0) skip *= 1.5;
    if (CHEB[to - from + 128] >= 4) skip *= 1.3;
    if (x.captured) skip *= 0.6;
    if (Math.random() < skip) v -= 5000;
    if (v > choiceV) { choiceV = v; choice = x; }
  }
  return strip(unpack(choice.m), { score: choice.score, bestScore, depth: done, nodes });
}

// clock: { left, inc } in seconds for the side to move, or null without a clock. A level never
// thinks longer than about a thirtieth of its remaining time plus most of the increment, so it
// can't lose on time by thinking at its usual pace in a fast game.
export function chooseMove(st, level = 'knight', posCounts = null, clock = null) {
  let cfg = { timeMs: 3000, adaptive: true, ...AI_LEVELS[normalizeLevel(level)] };
  if (clock && clock.left > 0) {
    const budget = Math.max(100, (clock.left / 30 + (clock.inc || 0) * 0.6) * 1000);
    if (budget < cfg.timeMs) {
      // the first iteration still always finishes, but within a fifth of the time left
      cfg = { ...cfg, timeMs: budget, hardMs: Math.max(budget, Math.min(10000, clock.left * 200)) };
    }
  }
  return searchPosition(st, cfg, posCounts);
}

// Fixed-time evaluation used by post-game analysis
export function analyzePosition(st, timeMs = 400, posCounts = null) {
  const status = gameStatus(st, posCounts);
  if (status.over) {
    const score = status.type === 'checkmate'
      ? (status.winner === st.turn ? MATE : -MATE) : 0;
    return { score, over: status.type, best: null };
  }
  const r = searchPosition(st, { timeMs, forceSearch: true }, posCounts);
  return { score: r.score, best: r, depth: r.depth };
}

export const MATE_SCORE = MATE;
export const isMateScore = (s) => Math.abs(s) > MATE_BOUND;
// Run a perft node count (for tests)
export function perft(st, depth) {
  if (depth === 0) return 1;
  let total = 0;
  for (const m of legalMoves(st)) total += depth === 1 ? 1 : perft(makeMove(st, m), depth - 1);
  return total;
}
