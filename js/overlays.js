// Board overlays: legal-move markers (with distinct castling / en passant / promotion markers),
// last move, check, hints and drag previews.
import * as THREE from 'three';
import * as Chess from './chess.js';
import { PAL } from './attacks.js';
import {
  sqPos, col, flatMesh, clearGroup, makeArcMesh, frameTex, radialTex, markers, lastGroup, checkGroup,
  hintGroup, premoveGroup, previewGroup,
} from './scene.js';

const PI = Math.PI;
const SPECIAL = { castle: 0xffd27a, ep: 0xff5a8a, promo: 0xc9a2ff, capture: 0xff2a2a };

// Small line-art icons drawn on canvas (font glyphs smear under bloom)
function iconTex(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 7;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const TEX = {
  // tower with battlements
  castle: iconTex((g) => {
    g.beginPath();
    g.moveTo(36, 100); g.lineTo(92, 100); g.lineTo(86, 52); g.lineTo(92, 52); g.lineTo(92, 30);
    g.lineTo(80, 30); g.lineTo(80, 40); g.lineTo(70, 40); g.lineTo(70, 30); g.lineTo(58, 30); g.lineTo(58, 40);
    g.lineTo(48, 40); g.lineTo(48, 30); g.lineTo(36, 30); g.lineTo(36, 52); g.lineTo(42, 52); g.closePath();
    g.stroke();
    g.beginPath(); g.moveTo(58, 100); g.lineTo(58, 82); g.arc(64, 82, 6, PI, 0); g.lineTo(70, 100); g.stroke();
  }),
  ep: iconTex((g) => {
    g.lineWidth = 10;
    g.beginPath(); g.moveTo(34, 34); g.lineTo(94, 94); g.moveTo(94, 34); g.lineTo(34, 94); g.stroke();
  }),
  // crown
  promo: iconTex((g) => {
    g.beginPath();
    g.moveTo(30, 92); g.lineTo(98, 92); g.lineTo(104, 40); g.lineTo(82, 62); g.lineTo(64, 30); g.lineTo(46, 62);
    g.lineTo(24, 40); g.closePath();
    g.stroke();
    for (const [x, y] of [[24, 36], [64, 26], [104, 36]]) { g.beginPath(); g.arc(x, y, 6, 0, 2 * PI); g.fill(); }
  }),
};

function glyphMarker(kind, s, size = 0.5, y = 0.02) {
  const m = flatMesh(new THREE.PlaneGeometry(size, size), col(SPECIAL[kind], 1.25), TEX[kind], 0.9);
  m.position.copy(sqPos(s)).setY(y);
  return m;
}
function ringMarker(s, hex, r0 = 0.36, r1 = 0.47, y = 0.014, bright = 2.6) {
  const m = flatMesh(new THREE.RingGeometry(r0, r1, 48), col(hex, bright));
  m.position.copy(sqPos(s)).setY(y);
  return m;
}

// Kind of a move for display purposes
export function moveKind(m) {
  if (!m) return null;
  if (m.castle) return 'castle';
  if (m.ep) return 'ep';
  if (m.promo) return 'promo';
  if (m.capSq >= 0) return 'capture';
  return 'quiet';
}

// Quiet-move pip: a dark backing disc under a crisp bright core and ring, so it reads on light
// and dark tiles alike (a purely additive glow washed out on light tiles)
function quietPip(s, hex) {
  const out = [];
  const back = flatMesh(new THREE.CircleGeometry(0.19, 32), new THREE.Color(0x000000), null, 0.5, false);
  back.position.copy(sqPos(s)).setY(0.016);
  out.push(back);
  const core = flatMesh(new THREE.CircleGeometry(0.095, 32), col(hex, 2.8));
  core.position.copy(sqPos(s)).setY(0.018);
  core.userData.pulse = 0.35;
  out.push(core);
  const rim = flatMesh(new THREE.RingGeometry(0.125, 0.15, 40), col(hex, 2.2));
  rim.position.copy(sqPos(s)).setY(0.018);
  out.push(rim);
  return out;
}

// moves: entries from the controller (each may carry displayTo for alternate click squares)
export function showMoveMarkers(from, moves, color) {
  clearGroup(markers);
  clearGroup(previewGroup);
  const sel = flatMesh(new THREE.PlaneGeometry(0.98, 0.98), col(PAL[color].main, 2.2), frameTex);
  sel.position.copy(sqPos(from)).setY(0.012);
  markers.add(sel);

  const seen = new Set();
  for (const m of moves) {
    const target = m.displayTo !== undefined ? m.displayTo : m.to;
    if (seen.has(target)) continue;
    seen.add(target);
    const kind = moveKind(m);
    let mk;
    if (kind === 'castle') {
      mk = ringMarker(target, SPECIAL.castle, 0.42, 0.47, 0.014, 1.7);
      if (m.displayTo === undefined) markers.add(glyphMarker('castle', target, 0.58));
    } else if (kind === 'ep') {
      mk = ringMarker(target, SPECIAL.ep);
      // the pawn that will be taken sits beside the target: ring it
      const v = ringMarker(m.capSq, SPECIAL.ep, 0.44, 0.5, 0.013, 2.2);
      v.userData.pulse = 1;
      markers.add(v);
    } else if (kind === 'promo') {
      mk = m.capSq >= 0 ? ringMarker(target, SPECIAL.capture) : ringMarker(target, SPECIAL.promo, 0.42, 0.47, 0.014, 1.7);
      markers.add(glyphMarker('promo', target, 0.56));
    } else if (kind === 'capture') {
      mk = ringMarker(target, SPECIAL.capture);
    } else {
      for (const m2 of quietPip(target, PAL[color].main)) markers.add(m2);
      continue;
    }
    mk.userData.pulse = 1;
    markers.add(mk);
  }
  // the markers ripple outward from the piece, nearest squares first (animated in scene.js)
  if (!document.body.classList.contains('reduced-motion')) {
    const o = sqPos(from);
    for (const m of markers.children) {
      const d = Math.hypot(m.position.x - o.x, m.position.z - o.z);
      m.userData.appear = { at: d * 0.045, t: 0, s0: m.scale.x };
      m.scale.setScalar(0.001);
    }
  }
}

export function clearMarkers() {
  clearGroup(markers);
  clearGroup(previewGroup);
}

export function showLastMove(move) {
  clearGroup(lastGroup);
  if (!move) return;
  const squares = [move.from, move.to];
  if (move.castle) squares.push(move.rookFrom, move.rookTo);
  for (const s of new Set(squares)) {
    const m = flatMesh(new THREE.PlaneGeometry(1, 1), col(0x6a7cff, 1), null, 0.16);
    m.position.copy(sqPos(s)).setY(0.008);
    lastGroup.add(m);
  }
  if (move.ep) {
    const m = flatMesh(new THREE.PlaneGeometry(0.9, 0.9), col(SPECIAL.ep, 1.2), TEX.ep, 0.35);
    m.position.copy(sqPos(move.capSq)).setY(0.009);
    lastGroup.add(m);
  }
}

export function showCheck(state) {
  clearGroup(checkGroup);
  if (!state) return;
  const c = state.turn;
  if (!Chess.inCheck(state.board, c)) return;
  const k = Chess.kingSq(state.board, c);
  if (k < 0) return;
  const km = flatMesh(new THREE.PlaneGeometry(1.5, 1.5), col(0xff1a1a, 3), radialTex);
  km.position.copy(sqPos(k)).setY(0.016);
  km.userData.pulseCheck = true;
  checkGroup.add(km);
  // highlight the piece(s) delivering check
  for (const atkSq of Chess.attackersOf(state.board, k, Chess.opp(c))) {
    const am = flatMesh(new THREE.RingGeometry(0.38, 0.48, 36), col(0xff7a1a, 2.6));
    am.position.copy(sqPos(atkSq)).setY(0.015);
    am.userData.pulseCheck = true;
    checkGroup.add(am);
  }
}

export function showHint(move) {
  clearGroup(hintGroup);
  if (!move) return;
  for (const s of [move.from, move.to]) {
    const m = flatMesh(new THREE.RingGeometry(0.36, 0.47, 48), col(0x67d6ff, 2.6));
    m.position.copy(sqPos(s)).setY(0.017);
    m.userData.pulse = 1;
    hintGroup.add(m);
  }
  hintGroup.add(makeArcMesh(move.from, move.to, 0x67d6ff, 2.6));
}
export const clearHint = () => clearGroup(hintGroup);
// Second hint step: only the piece to move is ringed, its destination stays hidden
export function showHintPiece(sq) {
  clearGroup(hintGroup);
  const m = flatMesh(new THREE.RingGeometry(0.36, 0.47, 48), col(0x67d6ff, 2.6));
  m.position.copy(sqPos(sq)).setY(0.017);
  m.userData.pulse = 1;
  hintGroup.add(m);
}

// Queued premove: a violet ring on the chosen piece, then the path once a target is picked
export function showPremove(pm) {
  clearGroup(premoveGroup);
  if (!pm) return;
  const hex = 0xc9a2ff;
  for (const s of pm.to === undefined ? [pm.from] : [pm.from, pm.to]) {
    const m = flatMesh(new THREE.RingGeometry(0.34, 0.46, 48), col(hex, 2.4));
    m.position.copy(sqPos(s)).setY(0.018);
    m.userData.pulse = 1;
    premoveGroup.add(m);
  }
  if (pm.to !== undefined) premoveGroup.add(makeArcMesh(pm.from, pm.to, hex, 2.2));
}

// Hover / drag preview of one candidate move: the path, plus what else the move does
let lastPreviewKey = '';
export function showMovePreview(move, color) {
  const key = move ? `${move.from}-${move.to}` : '';
  if (key === lastPreviewKey) return;
  lastPreviewKey = key;
  clearGroup(previewGroup);
  if (!move) return;
  const hot = PAL[color].hot;
  previewGroup.add(makeArcMesh(move.from, move.to, hot, 2.1));
  if (move.castle) previewGroup.add(makeArcMesh(move.rookFrom, move.rookTo, SPECIAL.castle, 1.8));
  if (move.ep) {
    previewGroup.add(ringMarker(move.capSq, SPECIAL.ep, 0.4, 0.52, 0.02, 3));
    previewGroup.add(makeArcMesh(move.capSq, move.to, SPECIAL.ep, 1.6));
  }
}
export function resetPreview() {
  lastPreviewKey = '';
  clearGroup(previewGroup);
}

