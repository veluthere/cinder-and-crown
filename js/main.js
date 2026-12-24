// Game controller: game state, turn flow, AI, clocks, saving, analysis and all UI wiring.
// Rendering lives in scene.js / overlays.js, rules in chess.js, DOM helpers in ui.js.
import * as THREE from 'three';
import * as Chess from './chess.js';
import { PIECE_NAMES, ROLE_NAMES } from './models.js';
import { animateMove, finisher, warmEffects, checkReaction, tableau, deploy, rewindAnim, defaultYaw, readyWave, drawBow,
  makeGhost, setGhostOpacity, removeGhost, hintGhost, sandCollapse } from './attacks.js';
import { Edges } from './edges.js';
import { Frost } from './frost.js';
import { sfx, audio, unlockAudio, setVolume, setEnabled, setTension, onUnlock, settleSounds } from './audio.js';
import { music, startMusic, setMusicOn, setMusicVolume, setIntensity, setMusicScene, setDuel, duckMusic, syncMusicGain } from './music.js';
import {
  scene, camera, controls, visuals, fx, resize, sqPos, pieces, spawnPiece, removePiece, syncPieces,
  setCameraSide, actionCam, startLoop, motion, titleCam, hallMood, tiles,
  renderer,
} from './scene.js';
import * as SceneMod from './scene.js';
import * as Ov from './overlays.js';
import * as Clock from './clock.js';
import { aiChannel, hintChannel, drawChannel, puzzleChannel, evalChannel } from './ai-client.js';
import * as Camp from './campaign.js';
import { mapSVG, placeStyle } from './war-map.js';
import { analyzeGame, chartSVG, plyFromChart, MARKS, QUALITY, QUALITY_ORDER, gradeMove, winChance, pct } from './analysis.js';
import {
  $, toast, announce, showTooltip, hideTooltip, describeMove, askPromotion, cancelPromotion,
  updateRoleBadges, pieceIcon, icon, FACTION, toggleKeys,
} from './ui.js';
import { initPointer } from './input.js';
import { rand } from './effects.js';
import { openingName, isBookLine, openingNote } from './openings.js';
import * as Rec from './records.js';
import { net, onOnline, browse, createRoom, joinRoom, leaveRoom, setTerms, setReady, setName, cleanCode, cleanName, encodeMove, findMove, packMatch, resumeMatch, tryRematch } from './online.js';
import { hintInfo } from './hints.js';
// heraldic icons from the SVG sprite in index.html (Holy sun, Dragon head)
const ICON = { w: icon('i-sun'), b: icon('i-dragon') };

const SAVE_KEY = 'crown_cinder_save_v3';
const OLD_SAVE_KEYS = ['crown_cinder_save_v2'];
const PREFS_KEY = 'crown_cinder_prefs_v1';
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START_FEN = Chess.toFEN(Chess.initialState());

// ================================================================ state
let game = null;
const prefs = loadPrefs();
let mode = !prefs.mode || prefs.mode === 'pvp' ? (prefs.mode ? 'online' : 'ai-w') : prefs.mode, level = Chess.normalizeLevel(prefs.level), clockType = prefs.clockType || 'none';
// the Coach is one switch now; anyone who had either half of it on keeps it
if (prefs.coach === undefined) prefs.coach = !!(prefs.liveBar || prefs.liveGrades);
let human = { w: true, b: false };
let selected = -1, legal = [], busy = false, aiThinking = false;
let viewPly = null; // null = live, number = inspecting game.timeline[viewPly]
let overhead = false; // looking straight down on the board (T)
let thinking = null; // { side, text } while a side is working on its move
let lastClockTickSec = -1;
let cancelAnalysis = null;
let premove = null; // { from, to? } queued by the player while the AI is to move
let puzzle = null; // War Council puzzle in progress: { p, fails, done, checking }
let quest = null; // campaign battle in progress: { b, undone, result, keep } (`keep` holds the title screen's choices)
let drawPending = false;
let movingSide = null; // side whose move is animating right now

function loadPrefs() {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { return { reducedMotion: reduce, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return { reducedMotion: reduce }; }
}
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ } }

// Two Warlords is 'online' (each player on their own computer) or, from the lobby's own link, 'pvp':
// two people sharing one screen.
const humanFor = (m) => (m === 'online' ? { w: !net.match || net.match.side === 'w', b: !!net.match && net.match.side === 'b' } : m === 'pvp' ? { w: true, b: true } : m === 'ai-ai' ? { w: false, b: false } : m === 'ai-w' ? { w: true, b: false } : { w: false, b: true });
const displayedState = () => (!game ? null : viewPly !== null && game.timeline[viewPly] ? game.timeline[viewPly].state : game.state);
const canAct = () => !busy && !!game && !game.over && !aiThinking && viewPly === null && human[game.state.turn];
const levelName = () => Chess.AI_LEVELS[level].name;

// ================================================================ animation context
const ctx = { fx, dragonParts: () => (SceneMod.guardians.api ? SceneMod.guardians.api.dragonParts : null), scene, pieces, sqPos, removePiece, spawnPiece, actionCam, tiles, get reducedMotion() { return prefs.reducedMotion; } };
actionCam.bystanders = () => [...pieces.values()].map((o) => o.position);
const frost = new Frost(scene); // stalemate: frost creeps over the board
const edges = new Edges(scene); // turn-handoff sweep along each army's board edge
// Animation context bound to one game: if a new game starts while the move is still playing out,
// the stale animation can no longer spawn pieces or swing the camera.
function moveCtx(g) {
  const live = () => game === g;
  return {
    ...ctx,
    spawnPiece: (id, t, c, s) => (live() ? spawnPiece(id, t, c, s) : new THREE.Group()),
    actionCam: {
      focus: (...a) => { if (live()) actionCam.focus(...a); },
      release: () => { if (live()) actionCam.release(); },
      punch: (f) => { if (live()) actionCam.punch(f); },
    },
  };
}

// ================================================================ move lookup
// Moves the player can make from `from`. Castling entries also appear with `displayTo` set to the
// rook's square, so clicking the rook castles too.
function getMovesForSquare(from) {
  if (!game || !legal.length) return [];
  const p = game.state.board[from];
  if (!p) return [];
  const out = [];
  for (const m of legal) {
    if (m.from !== from) continue;
    out.push(m);
    if (m.castle && m.rookFrom !== m.to) out.push({ ...m, displayTo: m.rookFrom });
  }
  return out;
}

function findMatchingMoves(from, to) {
  const direct = legal.filter((m) => m.from === from && m.to === to);
  if (direct.length) return direct;
  return legal.filter((m) => m.castle && m.from === from && m.rookFrom === to);
}

// ================================================================ screen shape
// Two layouts beside the desktop one: `stack` (phones and narrow windows: army strips above and below
// the board, buttons along the bottom) and `rail` (a phone on its side: buttons down the right edge).
// style.css keys off these body classes.
const railMQ = matchMedia('(max-height: 500px) and (min-aspect-ratio: 5/4)');
const narrowMQ = matchMedia('(max-width: 920px)');
const touchMQ = matchMedia('(hover: none)');
const isCompact = () => railMQ.matches || narrowMQ.matches;
const { playView, VIEWS } = SceneMod; // the resting view, read by setCameraSide

// The army at the bottom of the screen: its strip sits below the board on phones
let nearSide = 'w';
function faceSide(c, opts) {
  nearSide = c;
  document.body.classList.toggle('view-b', c === 'b');
  setCameraSide(c, opts);
}

// On small screens the board is shifted and scaled into the space the panels leave free. The fit is
// worked out for the resting view, so orbiting and the Action Cam behave as they do on a desktop.
const fitCam = new THREE.PerspectiveCamera(), fitP = new THREE.Vector3();
const view = { x: 0, y: 0, s: 1 }, viewGoal = { x: 0, y: 0, s: 1 };
const shown = (el) => !!el && el.offsetParent !== null || !!el && getComputedStyle(el).position === 'fixed' && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
function fitBoard() {
  const W = innerWidth, H = innerHeight;
  viewGoal.x = 0; viewGoal.y = 0; viewGoal.s = 1;
  if (!game || titleOpen()) return;
  const compact = isCompact();
  // a page along the left (menu, settings, results): the hall moves over to the space beside it
  if (document.body.classList.contains('side-open')) {
    if (W > 760) viewGoal.x = titleCam.active ? 0 : Math.min(330, W * 0.2); // the results have a camera of their own
    else { viewGoal.y = -H * 0.25; viewGoal.s = 0.8; }
    return;
  }
  let x0 = 0, x1 = W, y0 = 0, y1 = H;
  const rect = (id) => { const el = $(id); return shown(el) ? el.getBoundingClientRect() : null; };
  const log = rect('logPanel');
  const slips = ['hintCard', 'drawOfferBanner', 'puzzleBanner', 'reviewBanner'].map(rect).filter((r) => r && r.height);
  if (!compact) {
    x0 = $('sides').getBoundingClientRect().right;
    if (log) x1 = log.left;
  } else if (document.body.classList.contains('rail')) {
    x0 = $('sides').getBoundingClientRect().right;
    x1 = $('tools').getBoundingClientRect().left;
    if (log) x1 = Math.min(x1, log.left);
    const goal = rect('goal'); if (goal && goal.height) y0 = goal.bottom;
  } else {
    const near = rect(nearSide === 'w' ? 'cardW' : 'cardB'), far = rect(nearSide === 'w' ? 'cardB' : 'cardW');
    for (const r of [far, rect('tide'), rect('goal')]) if (r && r.height) y0 = Math.max(y0, r.bottom);
    for (const r of [near, log, $('tools').getBoundingClientRect(), ...slips]) if (r) y1 = Math.min(y1, r.top);
  }
  const PAD = 6;
  x0 += PAD; x1 -= PAD; y0 += PAD; y1 -= PAD;
  if (x1 - x0 < 80 || y1 - y0 < 80) return;
  // where the board and its back rank of pieces fall on screen in the resting view, without any shift
  fitCam.fov = SceneMod.lensFov(playView.lens); fitCam.aspect = W / H; fitCam.near = camera.near; fitCam.far = camera.far;
  fitCam.updateProjectionMatrix();
  fitCam.position.setFromSphericalCoords(playView.r, playView.phi, 0);
  fitCam.position.z -= playView.ahead;
  fitCam.lookAt(0, 0, -playView.ahead);
  fitCam.updateMatrixWorld();
  const edge = compact ? 4.75 : 4.05; // with the letters along the rim, or just the squares
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  for (const [x, y, z] of [[-edge, 0, edge], [edge, 0, edge], [-4.3, 0, -4.3], [4.3, 0, -4.3], [-3.5, 1.6, -3.5], [3.5, 1.6, -3.5]]) {
    fitP.set(x, y, z).project(fitCam);
    const px = (fitP.x + 1) / 2 * W, py = (1 - fitP.y) / 2 * H;
    bx0 = Math.min(bx0, px); bx1 = Math.max(bx1, px); by0 = Math.min(by0, py); by1 = Math.max(by1, py);
  }
  if (!compact) { // in a desktop window the board only steps aside when an open panel would cover it
    if (bx0 >= x0 && bx1 <= x1) return;
    const s = Math.min(1, (x1 - x0) / (bx1 - bx0));
    viewGoal.s = s;
    viewGoal.x = Math.min(x1, Math.max((bx0 - W / 2) * s + W / 2, x0) + (bx1 - bx0) * s) - ((bx1 - W / 2) * s + W / 2);
    return;
  }
  const s = Math.min(1.7, (x1 - x0) / (bx1 - bx0), (y1 - y0) / (by1 - by0));
  viewGoal.s = s;
  viewGoal.x = (x0 + x1) / 2 - (W / 2 + ((bx0 + bx1) / 2 - W / 2) * s);
  viewGoal.y = (y0 + y1) / 2 - (H / 2 + ((by0 + by1) / 2 - H / 2) * s);
}
let viewKey = '', fitAt = 0;
function updateView(dt) {
  if ((fitAt -= dt) <= 0) { fitAt = 0.15; fitBoard(); }
  const k = prefs.reducedMotion ? 1 : Math.min(1, dt * 7);
  for (const a of ['x', 'y', 's']) {
    view[a] += (viewGoal[a] - view[a]) * k;
    if (Math.abs(viewGoal[a] - view[a]) < (a === 's' ? 0.0005 : 0.2)) view[a] = viewGoal[a];
  }
  const W = innerWidth, H = innerHeight, key = [view.x, view.y, view.s, W, H, camera.fov].join();
  if (key === viewKey) return;
  viewKey = key;
  if (!view.x && !view.y && view.s === 1) camera.clearViewOffset();
  else camera.setViewOffset(W, H, W / 2 - (W / 2 + view.x) / view.s, H / 2 - (H / 2 + view.y) / view.s, W / view.s, H / view.s);
  fx.setViewport(H * renderer.getPixelRatio() * view.s, camera.fov);
}

const titleOpen = () => !$('startModal').classList.contains('hidden');
// the resting view: straight down in the view from above, else as steep as the screen's shape asks for
let restView = VIEWS.wide;
function applyLayout() {
  const rail = railMQ.matches, stack = !rail && narrowMQ.matches, was = document.body.classList.contains('compact');
  document.body.classList.toggle('rail', rail);
  document.body.classList.toggle('stack', stack);
  document.body.classList.toggle('compact', rail || stack);
  document.body.classList.toggle('touch', touchMQ.matches);
  // a tall screen has height to spare: look down more steeply, so the squares are deeper and easier to tap
  const tall = stack ? Math.max(0, Math.min(1, (innerHeight / innerWidth - 0.9) / 0.6)) : 0;
  restView = rail || stack ? { ...VIEWS.small, phi: rail ? 0.74 : 0.82 - 0.27 * tall } : VIEWS.wide;
  if (!overhead && (Math.abs(restView.phi - playView.phi) > 0.01 || restView.r !== playView.r)) {
    Object.assign(playView, restView);
    if (game && !titleOpen()) faceSide(nearSide);
  }
  if ((rail || stack) !== was) setLogOpen(false);
  fitAt = 0;
}

// ================================================================ saving
function saveGame() {
  if (!game || puzzle || quest) return;
  try {
    if (game.over) { localStorage.removeItem(SAVE_KEY); return; }
    if (game.clocks) Clock.settle(game.clocks);
    // on the title screen the choices may already be for another war than the one behind it
    const terms = titleOpen() && behind ? behind : { mode, level, clockType }, online = terms.mode === 'online';
    if (online && !net.match) return;
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      ...terms, savedAt: Date.now(), net: online ? packMatch() : undefined,
      clocks: game.clocks, timeline: game.timeline, sans: game.sans, descs: game.descs,
      captured: game.captured, posCounts: game.posCounts, startFen: game.startFen,
      hintsUsed: game.hintsUsed, recordId: game.recordId, recorded: game.recorded, coached: game.coached,
    }));
  } catch { /* quota or disabled */ }
}

function readSave() {
  try {
    for (const key of [SAVE_KEY, ...OLD_SAVE_KEYS]) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const data = JSON.parse(raw);
      // skip saves from removed modes (LAN play) and removed rule variants
      if (data && data.timeline && data.timeline.length && data.mode !== 'lan' && (data.variant || 'classic') === 'classic') return data;
    }
  } catch { /* ignore */ }
  return null;
}

// The title screen's Continue: the war on the board behind it, or else the one on file
let canReturn = false;
function checkSavedGame() {
  const data = readSave();
  $('btnResume').classList.toggle('hidden', !data && !canReturn);
  if (data) $('resumeSummary').textContent = describeSave(data);
  return data;
}

// A small flat picture of a position, seen from the bottom army's side
function miniBoard(st, flip) {
  let html = '';
  for (let row = 0; row < 8; row++) {
    const r = flip ? row : 7 - row;
    for (let ci = 0; ci < 8; ci++) {
      const f = flip ? 7 - ci : ci;
      const p = st.board[r * 8 + f];
      html += `<i class="mm-sq ${((r + f) & 1) ? 'light' : 'dark'}">${p ? `<span class="p${p.c}">${pieceIcon(p.t)}</span>` : ''}</i>`;
    }
  }
  return html;
}

// "Move 14 against the Knight, you to move, 4:12 left"
function describeSave(data) {
  const st = data.timeline[data.timeline.length - 1].state, m = data.mode || 'ai-w';
  const lvl = (Chess.AI_LEVELS[Chess.normalizeLevel(data.level)] || {}).name || 'Knight';
  const you = m === 'ai-w' ? 'w' : m === 'ai-b' ? 'b' : m === 'online' && data.net ? data.net.side : null;
  const bits = [`Move ${Math.floor(data.sans.length / 2) + 1}${m === 'online' ? ` against ${data.net && data.net.vsName ? data.net.vsName : 'another warlord'}` : you ? ` against the ${lvl}` : m === 'pvp' ? ', two players' : `, ${lvl} against ${lvl}`}`];
  if (you) bits.push(st.turn === you ? 'you to move' : m === 'online' ? 'they are to move' : 'the enemy to move');
  if (you && data.clocks) bits.push(`${Clock.fmtClock(data.clocks[you])} left`);
  return bits.join(', ');
}

function resumeSavedGame() {
  const data = checkSavedGame();
  if (!data) return;
  stopBackgroundWork();
  leavePuzzleState();
  busy = false; // any move still animating belongs to the game being replaced
  mode = data.mode || 'ai-w';
  level = Chess.normalizeLevel(data.level);
  clockType = data.clockType || 'none';
  if (mode === 'online') resumeMatch(data.net, data.timeline.slice(1).map((t) => encodeMove(t.last)).join(''));
  else leaveRoom();
  human = humanFor(mode);
  const latest = data.timeline[data.timeline.length - 1];
  for (const t of data.timeline) if (data.clocks && !t.clocks) t.clocks = { ...data.clocks };
  game = {
    state: latest.state,
    posCounts: data.posCounts,
    captured: data.captured,
    sans: data.sans,
    descs: data.descs || data.sans.slice(),
    last: latest.last,
    timeline: data.timeline,
    clocks: data.clocks || null,
    over: null,
    startFen: data.startFen || Chess.toFEN(data.timeline[0].state),
    analysis: null,
    hintsUsed: data.hintsUsed || 0,
    recordId: data.recordId || null,
    recorded: !!data.recorded,
    coached: !!data.coached,
    live: {}, liveMarks: {}, evalFloor: Math.max(0, data.timeline.length - 2),
  };
  viewPly = null;
  syncPieces(game.state);
  legal = Chess.legalMoves(game.state);
  clearSelection();
  clearHintFx();
  Ov.showLastMove(game.last);
  Ov.showCheck(game.state);
  for (const id of ['startModal', 'overModal', 'drawOfferBanner']) $(id).classList.add('hidden');
  renderAnalysis();
  updateUI();
  faceSide(humanSide() || 'w');
  Clock.run(game.clocks, game.state.turn);
  pumpEval();
  maybeAI();
}

// ================================================================ new game
function stopBackgroundWork() {
  aiChannel.cancel();
  hintChannel.cancel();
  drawChannel.cancel();
  puzzleChannel.cancel();
  evalChannel.cancel();
  drawPending = false;
  if (cancelAnalysis) { cancelAnalysis(); cancelAnalysis = null; }
  aiThinking = false;
  thinking = null;
  clearPremove();
}

function initGameFromState(state, { sideForCam = 'w', noClock = false, intro = null } = {}) {
  stopBackgroundWork();
  busy = false; // a move from the previous game may still be animating; it no longer owns the board
  if (isCompact()) setLogOpen(false);
  cancelReviewAnim();
  showPremoveFx(null);
  movingSide = null;
  viewPly = null;
  const clocks = noClock ? null : Clock.createClocks(clockType);
  game = {
    state,
    posCounts: { [Chess.posKey(state)]: 1 },
    captured: { w: [], b: [] },
    sans: [],
    descs: [],
    last: null,
    timeline: [{ state, last: null, clocks: clocks ? { ...clocks } : null }],
    clocks,
    over: null,
    startFen: Chess.toFEN(state),
    analysis: null,
    hintsUsed: 0,
    recordId: null,
    recorded: false,
    coached: false,
    live: {}, liveMarks: {}, evalFloor: 0, // live win chance per timeline index, and grades per ply
  };
  Clock.stop(null);
  for (const o of [...pieces.values()]) removePiece(o);
  syncPieces(state);
  legal = Chess.legalMoves(state);
  clearSelection();
  clearHintFx();
  Ov.showLastMove(null);
  Ov.showCheck(state); // a set-up position (War Council puzzle) may start in check
  for (const id of ['overModal', 'drawOfferBanner', 'reviewBanner']) $(id).classList.add('hidden');
  renderAnalysis();
  updateUI();
  faceSide(sideForCam, { sweep: !prefs.reducedMotion });
  pumpEval();
  announce(intro || `New war begins. ${human.w && !human.b ? 'You lead the Holy Kingdom.' : human.b && !human.w ? 'You lead the Dragon Legion.' : ''}`);
  edges.clear();
  frost.clear(true);
  lastAct = performance.now();
  heat = 0; setIntensity(0); setTension(0);
  hallMood.end(null);
  if (SceneMod.guardians.api) for (const c of ['w', 'b']) SceneMod.guardians.api.react(c, 'rest');
  introDrop().then(() => {
    lastAct = performance.now(); // the 20 s idle wait starts once the armies have deployed
    if (game && game.state === state) { Clock.run(game.clocks, state.turn); handoff(state.turn); }
    maybeAI();
  });
}

function newGame() {
  leavePuzzleState();
  if (mode !== 'online') leaveRoom();
  human = humanFor(mode);
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  initGameFromState(Chess.initialState(), { sideForCam: humanSide() || 'w' });
}

async function introDrop() {
  if (prefs.reducedMotion) return;
  busy = true;
  const arr = [...pieces.values()];
  let landed = 0;
  // rank by rank from each army's back line, sweeping across the files
  await Promise.all(arr.map((o) => {
    const p = o.position;
    const fromBack = Math.min(3, o.userData.color === 'w' ? 3.5 - p.z : p.z + 3.5);
    const delay = 0.25 + fromBack * 0.4 + (p.x + 3.5) * 0.06 + rand(0, 0.06);
    return deploy(ctx, o, delay).then(() => { if (landed++ % 4 === 0) sfx.move(); });
  }));
  fx.shake(0.06);
  busy = false;
  updateUI();
}

// ================================================================ turn handoff, trophies, nerves
function handoff(turn) {
  if (prefs.reducedMotion || !game || game.over) return;
  edges.sweep(turn);
  readyWave(ctx, turn);
}

// Hovering a capture makes the target tremble and glance at the attacker; with under ten seconds
// on a player's clock, that side's king looks around nervously
const lookMotion = new Map(); // piece -> blend weight
let hoverCapture = null;
function updateLookMotion(dt, t) {
  const st = game && viewPly === null && !game.over ? game.state : null;
  let victim = null, attacker = null, king = null;
  if (st && hoverCapture && selected >= 0 && !busy) {
    const vp = st.board[hoverCapture.capSq], ap = st.board[hoverCapture.from];
    victim = vp ? pieces.get(vp.id) : null;
    attacker = ap ? pieces.get(ap.id) : null;
  }
  if (st && game.clocks && $('startModal').classList.contains('hidden')) {
    const side = Clock.runningSide();
    const left = side ? game.clocks[side] : 0;
    if (side && human[side] && left <= 10 && left > 0) {
      const k = Chess.kingSq(st.board, side);
      if (k >= 0 && !prefs.reducedMotion) king = pieces.get(st.board[k].id) || null;
    }
  }
  edges.update(dt, t);
  frost.update(dt, fx);
  if (prefs.reducedMotion) victim = null;
  for (const o of [victim, king]) if (o && !lookMotion.has(o)) lookMotion.set(o, 0);
  for (const [o, w0] of lookMotion) {
    const ud = o.userData, f = ud.fig;
    if (ud.busy || !o.parent || selMotion.has(o)) {
      if (!ud.busy) f.rotation.z = 0;
      lookMotion.delete(o);
      continue;
    }
    const on = o === victim || o === king;
    const w = on ? Math.min(1, w0 + dt * 5) : Math.max(0, w0 - dt * 5);
    lookMotion.set(o, w);
    let yaw = defaultYaw(ud.color);
    if (o === victim && attacker) {
      let d = Math.atan2(attacker.position.x - o.position.x, attacker.position.z - o.position.z) - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += d * 0.55 * w;
      f.rotation.z = Math.sin(t * 38) * 0.014 * w;
    } else if (o === king) {
      const g = Math.sin(t * 1.6);
      yaw += 0.55 * w * Math.sign(g) * Math.pow(Math.abs(g), 0.35);
      f.rotation.z = 0;
    } else {
      f.rotation.z *= w;
    }
    let d = yaw - o.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    o.rotation.y += d * Math.min(1, dt * 10);
    if (!on && w === 0 && Math.abs(d) < 0.003) {
      o.rotation.y = defaultYaw(ud.color);
      f.rotation.z = 0;
      lookMotion.delete(o);
    }
  }
}

// ================================================================ selection & clicks
// The selected piece bobs gently and turns to look at the legal square under the cursor; once
// deselected it settles back to its square and faces the enemy again
const selMotion = new Map(); // piece -> blend weight
let hoverTarget = -1;
function updateSelectionMotion(dt, t) {
  const p = selected >= 0 && game && viewPly === null ? game.state.board[selected] : null;
  const cur = p ? pieces.get(p.id) : null;
  const hp = hoverOwn >= 0 && game && viewPly === null && hoverOwn !== selected ? game.state.board[hoverOwn] : null;
  const hov = hp && !busy ? pieces.get(hp.id) : null;
  for (const o of [cur, hov]) if (o && !selMotion.has(o)) selMotion.set(o, 0);
  for (const [o, w0] of selMotion) {
    const ud = o.userData;
    if (ud.busy || !o.parent) { selMotion.delete(o); continue; }
    const on = o === cur && !prefs.reducedMotion;
    const hovered = o === hov && !on && !prefs.reducedMotion;
    // selected: lifted and bobbing; hovered (own piece, before clicking): a smaller lift
    const goal = on ? 1 : hovered ? 0.55 : 0;
    const w = w0 < goal ? Math.min(goal, w0 + dt * 5) : Math.max(goal, w0 - dt * 6);
    selMotion.set(o, w);
    o.position.y = w * 0.05 + (on ? Math.sin(t * 2.6) * 0.025 * w : 0);
    // an own piece that's attacked and undefended trembles under the cursor, with red sparks
    const shaky = hovered && hoverHanging;
    ud.fig.rotation.z = shaky ? Math.sin(t * 42) * 0.022 * w : 0;
    if (hovered && Math.random() < 0.6) {
      const a = rand(0, Math.PI * 2);
      hoverSpark.set(o.position.x + Math.cos(a) * 0.36, 0.05, o.position.z + Math.sin(a) * 0.36);
      fx.glow.spawn(hoverSpark, hoverRise, shaky ? hangCol : hoverCol, shaky ? hangCol2 : hoverCol2, 0.05, 0.005, 0.6, 0, 0.5);
    }
    let yaw = defaultYaw(ud.color);
    if (on && hoverTarget >= 0 && hoverTarget !== selected) {
      const q = sqPos(hoverTarget);
      yaw = Math.atan2(q.x - o.position.x, q.z - o.position.z);
    }
    let d = yaw - o.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    o.rotation.y += d * Math.min(1, dt * 9);
    if (!on && !hovered && w === 0 && Math.abs(d) < 0.003) { o.rotation.y = yaw; o.position.y = 0; selMotion.delete(o); }
  }
}
const hoverSpark = new THREE.Vector3(), hoverRise = new THREE.Vector3(0, 0.5, 0);
const hoverCol = new THREE.Color(0xffe6a0).multiplyScalar(2), hoverCol2 = new THREE.Color(0xffb040).multiplyScalar(0.4);
const hangCol = new THREE.Color(0xff5a40).multiplyScalar(2), hangCol2 = new THREE.Color(0xa01000).multiplyScalar(0.4);
let hoverOwn = -1, hoverHanging = false;
// attacked by the enemy and defended by nothing (kings are left out: that's check)
function isHanging(st, sq) {
  const p = st.board[sq];
  if (!p || p.t === 'k') return false;
  const foe = p.c === 'w' ? 'b' : 'w';
  return Chess.isAttacked(st.board, sq, foe) && !Chess.isAttacked(st.board, sq, p.c);
}

// ---------------------------------------------------------------- idle crowd
// After 20 seconds without a move the armies get restless: now and then a piece glances to one
// side and back, or shifts its weight with a little hop
let lastAct = performance.now(), idleNext = 0;
const idleMotion = new Map(); // piece -> { t, dur, kind, amp }
const smooth = (x) => x * x * (3 - 2 * x);
function updateIdleCrowd(dt) {
  const now = performance.now();
  const on = game && !game.over && !busy && !puzzle && viewPly === null && !prefs.reducedMotion && !document.hidden &&
    $('startModal').classList.contains('hidden') && now - lastAct > 20000;
  if (on && now > idleNext) {
    idleNext = now + rand(700, 1600);
    const free = [...pieces.values()].filter((o) => o.parent && o.visible && !o.userData.busy &&
      !selMotion.has(o) && !lookMotion.has(o) && !promoMotion.has(o) && !idleMotion.has(o));
    if (free.length) {
      const o = free[Math.floor(Math.random() * free.length)];
      const glance = Math.random() < 0.6;
      idleMotion.set(o, { t: 0, dur: glance ? rand(1.4, 2.2) : rand(0.6, 0.9), glance, amp: (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.8) });
    }
  }
  for (const [o, m] of idleMotion) {
    const ud = o.userData;
    // a move, the cursor or a threat takes the piece over from wherever it is
    if (ud.busy || !o.parent || selMotion.has(o) || lookMotion.has(o)) { idleMotion.delete(o); continue; }
    m.t += dt;
    const k = Math.min(1, m.t / m.dur), yaw = defaultYaw(ud.color);
    if (m.glance) {
      o.rotation.y = yaw + m.amp * (k < 0.3 ? smooth(k / 0.3) : k > 0.7 ? smooth((1 - k) / 0.3) : 1);
    } else {
      ud.fig.rotation.z = m.amp * 0.08 * Math.sin(k * Math.PI * 2);
      o.position.y = 0.035 * Math.pow(Math.sin(Math.PI * k), 2);
    }
    if (k >= 1) { o.rotation.y = yaw; ud.fig.rotation.z = 0; o.position.y = 0; idleMotion.delete(o); }
  }
}

// ---------------------------------------------------------------- pawns about to promote
// A pawn one step from the far rank glows faintly and shivers now and then, eager to ascend
const promoMotion = new Map(); // piece -> phase
const promoSpark = new THREE.Vector3(), promoRise = new THREE.Vector3(0, 0.35, 0);
const promoCols = {
  w: [new THREE.Color(0xfff0c0).multiplyScalar(1.6), new THREE.Color(0xffc060).multiplyScalar(0.3)],
  b: [new THREE.Color(0xffa050).multiplyScalar(1.6), new THREE.Color(0xa02000).multiplyScalar(0.3)],
};
function updatePromoMotion(dt, t) {
  const st = game && viewPly === null && !game.over && !prefs.reducedMotion ? game.state : null;
  const want = new Set();
  if (st) {
    for (const [lo, c] of [[48, 'w'], [8, 'b']]) {
      for (let s = lo; s < lo + 8; s++) {
        const p = st.board[s];
        if (p && p.t === 'p' && p.c === c) { const o = pieces.get(p.id); if (o) want.add(o); }
      }
    }
  }
  for (const o of want) if (!promoMotion.has(o)) promoMotion.set(o, rand(0, 6));
  for (const [o, ph] of promoMotion) {
    const ud = o.userData;
    if (!want.has(o) || !o.parent) { if (!ud.busy && !selMotion.has(o) && !lookMotion.has(o)) ud.fig.rotation.z = 0; promoMotion.delete(o); continue; }
    if (ud.busy || selMotion.has(o) || lookMotion.has(o)) continue;
    // a short tremor every couple of seconds
    const burst = Math.pow(Math.max(0, Math.sin(t * 2.1 + ph)), 8);
    ud.fig.rotation.z = Math.sin(t * 46 + ph) * 0.02 * burst;
    if (Math.random() < dt * (5 + 14 * burst)) {
      const a = rand(0, Math.PI * 2), r = rand(0.15, 0.32);
      promoSpark.set(o.position.x + Math.cos(a) * r, rand(0.05, 0.5), o.position.z + Math.sin(a) * r);
      const [c0, c1] = promoCols[ud.color];
      fx.glow.spawn(promoSpark, promoRise, c0, c1, 0.045, 0.005, 0.9, 0, 0.4);
    }
  }
}

// ---------------------------------------------------------------- previews: hint and premove ghosts
let stopHintGhost = null;
function showHintFx(move) {
  Ov.showHint(move);
  if (stopHintGhost) { stopHintGhost(); stopHintGhost = null; }
  if (!move || prefs.reducedMotion || !game) return;
  const p = game.state.board[move.from];
  const o = p && pieces.get(p.id);
  if (o) stopHintGhost = hintGhost(ctx, o, sqPos(move.to));
}
function clearHintFx() {
  Ov.clearHint();
  if (stopHintGhost) { stopHintGhost(); stopHintGhost = null; }
}
let premoveGhost = null;
function showPremoveFx(pm) {
  Ov.showPremove(pm);
  if (premoveGhost) { removeGhost(premoveGhost); premoveGhost = null; }
  if (!pm || pm.to === undefined || prefs.reducedMotion || !game) return;
  const p = game.state.board[pm.from];
  const o = p && pieces.get(p.id);
  if (!o) return;
  const g = makeGhost(o, 0xc9a2ff, 0.3);
  g.position.copy(sqPos(pm.to));
  g.rotation.set(0, defaultYaw(p.c), 0);
  scene.add(g);
  premoveGhost = g;
  let t = 0;
  fx.run((dt) => {
    if (g.userData.gone) return false;
    t += dt;
    setGhostOpacity(g, 0.22 + 0.12 * Math.sin(t * 4));
    g.position.y = 0.04 + Math.sin(t * 2.2) * 0.02;
  });
}

// ---------------------------------------------------------------- review: pieces glide between plies
let reviewToken = null;
function cancelReviewAnim() {
  if (reviewToken) { reviewToken.cancelled = true; reviewToken = null; }
}
function reviewSync(state) {
  cancelReviewAnim();
  if (prefs.reducedMotion) { syncPieces(state); return; }
  const token = { cancelled: false };
  reviewToken = token;
  rewindAnim(ctx, state, { token, fast: true }).then(() => {
    if (reviewToken !== token) return;
    reviewToken = null;
    syncPieces(state);
  });
}

function clearSelection() {
  if (selected >= 0 && game) {
    const p = displayedState().board[selected];
    const o = p && pieces.get(p.id);
    if (o) fx.tween(0.2, (e) => { o.userData.lift = 0.1 * (1 - e); });
  }
  selected = -1;
  Ov.clearMarkers();
  Ov.resetPreview();
}

function select(s) {
  clearSelection();
  selected = s;
  const p = game.state.board[s];
  const o = p && pieces.get(p.id);
  if (o) fx.tween(0.2, (e) => { o.userData.lift = 0.1 * e; }, (k) => 1 - (1 - k) * (1 - k));
  Ov.showMoveMarkers(s, getMovesForSquare(s), game.state.turn);
  sfx.select();
}

// ================================================================ premoves
// While the AI is to move (thinking or animating), the player may queue one move. It is played the
// moment the turn comes back if it is still legal; otherwise it is dropped.
const humanSide = () => (human.w && !human.b ? 'w' : human.b && !human.w ? 'b' : null);
// (also while the player's own move is still animating: the AI moves next)
const canPremove = () => !!game && !game.over && !puzzle && viewPly === null && (mode === 'ai-w' || mode === 'ai-b' || mode === 'online') &&
  (!human[game.state.turn] || (busy && movingSide === game.state.turn)) && $('startModal').classList.contains('hidden');

function clearPremove() {
  if (!premove) return;
  premove = null;
  showPremoveFx(null);
}

function premoveClick(s) {
  const side = humanSide();
  const p = game.state.board[s];
  const own = p && p.c === side;
  if (premove && premove.to === undefined) {
    if (s === premove.from) { clearPremove(); return; }
    if (!own) {
      premove.to = s;
      showPremoveFx(premove);
      sfx.select();
      announce(`Premove queued: ${Chess.sqName(premove.from)} to ${Chess.sqName(s)}`);
      return;
    }
  }
  if (own) {
    premove = { from: s };
    showPremoveFx(premove);
    sfx.select();
  } else clearPremove();
}

// Returns true if a queued premove was played
function tryPremove() {
  if (!premove || premove.to === undefined || !canAct()) { clearPremove(); return false; }
  const { from, to } = premove;
  clearPremove();
  const ms = findMatchingMoves(from, to);
  if (!ms.length) {
    toast('Premove cancelled: no longer legal', 'info');
    announce('Your premove is no longer legal.');
    return false;
  }
  commitMove(ms.find((m) => m.promo === 'q') || ms[0]);
  return true;
}

async function onSquareClick(s) {
  if (!canAct()) {
    if (canPremove()) premoveClick(s);
    return;
  }
  const p = game.state.board[s];
  if (selected >= 0) {
    const ms = findMatchingMoves(selected, s);
    if (ms.length) {
      let mv = ms[0];
      if (ms.length > 1) {
        busy = true;
        const choice = await askPromotion(game.state.turn);
        busy = false;
        if (!choice) { clearSelection(); return; }
        mv = ms.find((m) => m.promo === choice);
      }
      await commitMove(mv);
      return;
    }
  }
  const selectable = p && p.c === game.state.turn;
  if (selectable) {
    if (selected === s) { clearSelection(); return; }
    select(s);
  } else {
    clearSelection();
  }
}

// The guardians of the hall follow the battle: they look where things happen and answer great moments
const watch = (sq) => {
  if (sq < 0) return;
  const at = sqPos(sq).setY(0.35);
  audio.pan = Math.max(-1, Math.min(1, at.clone().project(camera).x)); // effects sound from where they happen
  if (SceneMod.guardians.api) SceneMod.guardians.api.look(at);
};
const guardian = (side, kind) => { const g = SceneMod.guardians.api; if (g && !prefs.reducedMotion) g.react(side, kind); };
SceneMod.guardians.sound = (name, power) => { if (sfx[name]) sfx[name](power); };

// ================================================================ committing moves
async function commitMove(move) {
  const g = game;
  busy = true;
  clearSelection();
  clearHintFx();
  hideTooltip();
  if (viewPly !== null) exitReview({ instant: true });
  Ov.showCheck(null); // any check is answered by this move; a new one is shown once it lands
  $('drawOfferBanner').classList.add('hidden'); // an unanswered truce offer lapses once a move is played

  const prev = game.state;
  const san = Chess.toSAN(prev, move, legal);
  const desc = describeMove(prev, move, san);
  const captured = move.capSq >= 0 ? prev.board[move.capSq] : null;
  const next = Chess.makeMove(prev, move);

  // the mover's clock stops here (and gets its increment); both clocks stay paused while the move
  // plays out on the board, so nobody loses time watching an animation
  Clock.press(game.clocks, prev.turn);
  Clock.stop(game.clocks);
  const online = mode === 'online' && !puzzle && !quest && net.match, moveSeen = performance.now();
  if (online) tellMove(move, prev.turn);

  updateUI(prev.turn, true);
  announce(desc);
  if (move.castle) toast('Castled', prev.turn === 'w' ? 'holy' : 'dark', `${PIECE_NAMES[prev.turn].k} shelters ${move.castle === 'K' ? 'kingside' : 'queenside'}`);
  else if (move.ep) toast('En passant', prev.turn === 'w' ? 'holy' : 'dark', `the pawn on ${Chess.sqName(move.capSq)} falls as it passes`);
  if (document.hidden && human[next.turn] && !human[prev.turn]) setTabAlert(true); // the AI answered while the player is in another tab
  movingSide = prev.turn;
  // checkmate: the final blow plays in slow motion, framed wide
  const finale = !puzzle && Chess.gameStatus(next, {}).type === 'checkmate';
  // the queen's first move of the war gets an entrance
  const mp = prev.board[move.from];
  const queenDebut = mp.t === 'q' && !game.timeline.some((e) => e.last && e.state.board[e.last.to] && e.state.board[e.last.to].id === mp.id);
  lastAct = performance.now();
  sfx.weigh(captured ? VAL[captured.t] || 0 : 0); // the capture's impact lands as heavy as the piece taken
  settleSounds();
  setDuel(!!captured);
  watch(move.to);
  await animateMove({ ...moveCtx(g), finale, queenDebut }, prev, move);
  setDuel(false);
  const unspent = sfx.weigh(0);
  if (unspent >= 3 && game === g) sfx.fall(unspent); // a capture style without a blow still lands its weight
  lastAct = performance.now();
  fx.hurry = 1; // a hurried animation only speeds up the move it was asked for
  if (game === g) movingSide = null;
  if (game !== g) return; // a new game was started while this move was animating
  if (game.over) { busy = false; return; } // the game ended during the animation

  game.state = next;
  game.last = move;
  if (captured) game.captured[prev.turn].push(captured.t);
  game.sans.push(san);
  game.descs.push(desc);
  const key = Chess.posKey(next);
  game.posCounts[key] = (game.posCounts[key] || 0) + 1;
  if (human[prev.turn] && !puzzle && coachOn()) game.coached = true;
  game.timeline.push({
    state: next,
    last: move,
    clocks: game.clocks ? { ...game.clocks } : null,
  });

  syncPieces(next);
  Ov.showLastMove(move);
  if (captured) updateUI();
  if (captured && !finale) { // the guardians answer the fall of a strong piece
    const v = VAL[captured.t] || 0;
    if (v >= 9) guardian(prev.turn, 'roar'); else if (v >= 3) guardian(prev.turn, 'hunt');
    if (v >= 3) guardian(next.turn, 'loss');
  }

  const st = Chess.gameStatus(next, game.posCounts);
  legal = st.legal || [];
  updateTensionAudio(next, st.check, captured);
  // check is announced as it lands, and the board plays the threat out before the clock restarts
  if (st.check && !st.over) {
    Ov.showCheck(next);
    updateUI();
    toast('Check', prev.turn === 'w' ? 'holy' : 'dark', checkText(next));
    sfx.check();
    guardian(prev.turn, 'check');
    await playCheckReaction(next);
    if (game !== g) return;
  }
  if (online && human[next.turn] && game.clocks) { // time spent in another tab while the opponent's move waits to be shown
    game.clocks[next.turn] = Math.max(0, game.clocks[next.turn] - Math.max(0, (performance.now() - moveSeen) / 1000 - 20));
  }
  if (!st.over) Clock.run(game.clocks, next.turn);
  updateUI();
  saveGame();
  pumpEval();

  if (puzzle) {
    busy = false;
    updateUI();
    judgePuzzle(prev, move, next, st, san);
    return;
  }

  const verdict = quest && Camp.judge(quest.b, game.timeline, { helped: questHelped(), status: st });
  if (quest && !verdict) setQuestBanner();
  if (verdict || st.over) {
    if (verdict) await finishQuest(verdict, st); else await finishGame(st);
    if (game !== g) return;
    busy = false;
    updateUI();
    return;
  }
  busy = false;
  updateUI();
  handoff(next.turn);
  if (mode === 'pvp') faceSide(next.turn);
  if (game.pendingDraw) { game.pendingDraw = false; finishGame({ over: true, type: 'agreement' }); return; }
  if (human[next.turn] && tryPremove()) return;
  maybeAI();
}

// "Templar Priest on b5 attacks the Dragon Lord"
function checkText(st) {
  const k = Chess.kingSq(st.board, st.turn), king = PIECE_NAMES[st.turn].k;
  const at = Chess.attackersOf(st.board, k, Chess.opp(st.turn));
  if (at.length !== 1) return `Two attackers on the ${king}`;
  const p = st.board[at[0]];
  return `${PIECE_NAMES[p.c][p.t]} on ${Chess.sqName(at[0])} attacks the ${king}`;
}

// Browser tab: "Your move" with a red dot on the icon until the player comes back
const TITLE = document.title, FAVICON = $('favicon').href;
function setTabAlert(on, what = 'Your move') {
  document.title = on ? `${what} · Cinder & Crown` : TITLE;
  $('favicon').href = on ? FAVICON.replace('%3C/svg%3E', "%3Ccircle cx='25' cy='7' r='6.5' fill='%23ff3b24'/%3E%3C/svg%3E") : FAVICON;
}

function playCheckReaction(state) {
  if (prefs.reducedMotion) return Promise.resolve();
  const k = Chess.kingSq(state.board, state.turn);
  if (k < 0) return Promise.resolve();
  const king = pieces.get(state.board[k].id);
  const atk = Chess.attackersOf(state.board, k, Chess.opp(state.turn)).map((s) => pieces.get(state.board[s].id)).filter(Boolean);
  // the same side checking again right after its previous check (a run of checks): flash only
  const tl = game.timeline, prev = tl.length >= 3 ? tl[tl.length - 3].state : null;
  const quick = !!prev && Chess.inCheck(prev.board, prev.turn);
  return king ? checkReaction(ctx, king, atk, { quick }) : Promise.resolve();
}

// How dangerous the board feels, 0 (calm) to 1 (open battle): recent captures heat it up and quiet
// moves cool it, thinned-out armies and low clocks keep it from settling, and a check is a peak
let heat = 0;
function updateTensionAudio(state, isCheck, captured = null) {
  let n = 0;
  for (const p of state.board) if (p) n++;
  heat = captured ? Math.min(1, heat + 0.2 + 0.06 * (VAL[captured.t] || 0)) : heat * 0.82;
  const late = n <= 8 ? 0.42 : n <= 14 ? 0.3 : n <= 22 ? 0.14 : 0;
  const low = game && game.clocks && Math.min(game.clocks.w, game.clocks.b) < 30000 ? 0.25 : 0;
  const level = isCheck ? Math.max(0.8, Math.min(1, heat + 0.4)) : Math.min(1, heat + late + low);
  setTension(level);
  setIntensity(level);
}

function undo() {
  if (busy || !game || puzzle || mode === 'online' || (quest && quest.result) || game.timeline.length <= 1) return;
  if (quest) quest.undone = true;
  $('drawOfferBanner').classList.add('hidden');
  stopBackgroundWork();
  viewPly = null;
  $('reviewBanner').classList.add('hidden');
  let steps = 1;
  if ((mode === 'ai-w' || mode === 'ai-b') && human[game.state.turn] && game.timeline.length >= 3) steps = 2;
  rewindTo(game.timeline.length - steps);
  if (quest) setQuestBanner();
  announce(`Move taken back. ${FACTION[game.state.turn]} to move.`);
}

// Return the game to the position after `len - 1` moves (the timeline keeps `len` entries)
function rewindTo(len) {
  stopBackgroundWork();
  cancelReviewAnim();
  viewPly = null;
  $('reviewBanner').classList.add('hidden');
  while (game.timeline.length > Math.max(1, len)) {
    const popped = game.timeline.pop();
    const k = Chess.posKey(popped.state);
    if (game.posCounts[k]) game.posCounts[k]--;
    game.sans.pop();
    game.descs.pop();
    if (popped.last && popped.last.capSq >= 0) game.captured[Chess.opp(popped.state.turn)].pop();
  }
  for (const k of Object.keys(game.live)) if (Number(k) >= game.timeline.length) delete game.live[k];
  for (const k of Object.keys(game.liveMarks)) if (Number(k) >= game.timeline.length) delete game.liveMarks[k];
  const cur = game.timeline[game.timeline.length - 1];
  game.state = cur.state;
  game.last = cur.last;
  if (game.clocks && cur.clocks) Object.assign(game.clocks, cur.clocks);
  game.over = null;
  game.analysis = null;
  // pieces slide back (and captured ones reform) before play resumes
  const g = game, target = game.state;
  busy = true;
  frost.clear();
  hallMood.end(null);
  lastAct = performance.now();
  rewindAnim(ctx, target, { streak: !prefs.reducedMotion }).then(() => {
    if (game !== g || game.state !== target) return;
    syncPieces(target);
    busy = false;
    updateUI();
    Clock.run(game.clocks, game.state.turn);
    if (mode === 'pvp') faceSide(game.state.turn);
    maybeAI();
  });
  legal = Chess.legalMoves(game.state);
  clearSelection();
  clearHintFx();
  Ov.showLastMove(game.last);
  Ov.showCheck(game.state);
  $('overModal').classList.add('hidden');
  renderAnalysis();
  updateUI();
  saveGame();
  pumpEval();
}

// The human's costliest move in an analysed game vs the AI (a mistake or blunder), or null
function worstHumanMove(res) {
  if (mode !== 'ai-w' && mode !== 'ai-b') return null;
  let worst = null;
  for (const m of res.moves) {
    if (!human[m.mover] || (m.mark !== 'mistake' && m.mark !== 'blunder')) continue;
    if (!worst || m.loss > worst.loss) worst = m;
  }
  return worst;
}

function retryFrom(m) {
  if (!game || !m) return;
  const san = game.sans[m.ply - 1];
  busy = false;
  $('overModal').classList.add('hidden');
  rewindTo(m.ply);
  toast('Second chance', human.w ? 'holy' : 'dark', `you played ${san} here; find better`);
  announce(`Back to move ${game.timeline[game.timeline.length - 1].state.full}. You played ${san} here; find a stronger move.`);
}

// ================================================================ replay inspection
function inspectPly(ply, { auto = false } = {}) {
  if (!game || busy) return;
  if (!auto) stopAutoplay();
  const maxPly = game.timeline.length - 1;
  const clamped = Math.max(0, Math.min(maxPly, ply));
  if (clamped === maxPly) { exitReview(); return; }
  viewPly = clamped;
  clearSelection();
  const snap = game.timeline[viewPly];
  reviewSync(snap.state);
  Ov.showLastMove(snap.last);
  Ov.showCheck(snap.state);
  let text = viewPly === 0 ? 'Inspecting starting position' : `Inspecting move ${plyNo(viewPly)} ${game.sans[viewPly - 1]}`;
  const a = game.analysis;
  if (a && a.evals[viewPly] !== undefined) {
    const mv = viewPly > 0 ? a.moves[viewPly - 1] : null;
    if (mv) text += ` · ${mv.mover === 'w' ? 'Holy Kingdom' : 'Dragon Legion'} win chance ${pct(mv.before)} → ${pct(mv.after)}`;
    else text += ` · Holy Kingdom win chance ${pct(winChance(a.evals[0]))}`;
    if (mv) text += ` · ${QUALITY[mv.quality].label}${mv.bestSan && !mv.isBest && mv.quality !== 'book' ? ` (best: ${mv.bestSan})` : ''}`;
  }
  $('reviewText').innerHTML = viewPly === 0 ? 'Starting position'
    : `Move <b>${esc(plyLabel(viewPly))}</b> <span class="rv-of">· ${viewPly} of ${maxPly}</span>`;
  $('reviewBanner').title = text;
  $('btnReviewPrev').disabled = viewPly <= 0;
  $('btnBackLive').textContent = game.over ? 'Results' : 'Back to the game';
  $('reviewBanner').classList.remove('hidden');
  announce(text);
  updateUI();
}

function exitReview({ instant = false } = {}) {
  stopAutoplay();
  if (viewPly === null || !game) return;
  viewPly = null;
  $('reviewBanner').classList.add('hidden');
  if (instant) { cancelReviewAnim(); syncPieces(game.state); } else reviewSync(game.state);
  Ov.showLastMove(game.last);
  Ov.showCheck(game.state);
  updateUI();
}

// ================================================================ game end
async function finishGame(st) {
  game.over = st;
  Clock.stop(game.clocks);
  clearPremove();
  recordResult(st);
  saveGame();
  await endGame(st);
}

// ================================================================ records (stats & puzzles)
// Estimated playing strength per level: gaps from engine-vs-engine matches between neighbouring
// levels (shrunk a little, since self-play exaggerates gaps); the absolute anchor is a rough guess.
const LEVEL_ELO = Object.fromEntries(Chess.LEVEL_ORDER.map((l) => [l, Chess.AI_LEVELS[l].elo]));

// Only the first result of a game counts: taking moves back after it ends doesn't rewrite history
function recordResult(st) {
  const side = humanSide();
  if (!side || puzzle || quest || game.recorded || mode === 'pvp' || mode === 'online' || mode === 'ai-ai') return;
  if (game.sans.length < 2 && st.type === 'resign') return; // an instant resignation isn't a game
  const result = !st.winner ? 'd' : st.winner === side ? 'w' : 'l';
  game.recorded = true;
  game.recordId = Rec.recordGame({
    level, levelName: levelName(), oppElo: LEVEL_ELO[level], side, result, endType: st.type,
    moves: Math.ceil(game.sans.length / 2), hints: game.hintsUsed, coached: game.coached,
  });
  game.ratingNote = Rec.findGame(game.recordId);
  if (series.level !== level) { series.level = level; series.w = series.l = series.d = 0; }
  series[result]++;
  refreshStartBadges();
}

// Score across rematches against the same AI level; starting a war from the title screen resets it
const series = { level: null, w: 0, l: 0, d: 0 };

// Under the verdict: what the war did to the rating, and the score of the series so far
function renderOverScore() {
  const g = game.ratingNote, bits = [];
  if (g) {
    if (!g.unrated) bits.push(`Rating <b>${g.ratingAfter}</b> <span class="${g.delta >= 0 ? 'up' : 'down'}">${g.delta >= 0 ? '+' : '−'}${Math.abs(g.delta)}</span>`);
    else bits.push('Unrated, because a hint was used');
    if (series.w + series.l + series.d > 1) bits.push(`Against the ${esc(g.levelName)} <b>${series.w}–${series.l}</b>${series.d ? `, ${series.d} ${series.d === 1 ? 'draw' : 'draws'}` : ''}`);
  }
  $('overScore').innerHTML = bits.map((b) => `<span>${b}</span>`).join('');
  $('overScore').classList.toggle('hidden', !bits.length);
  $('btnSwap').classList.toggle('hidden', !humanSide() || !!puzzle || mode === 'online');
  syncRematch();
}

// After analysis: store the player's accuracy and turn their mistakes into War Council puzzles
function harvestAnalysis(g, res) {
  const side = humanSide();
  if (!side || mode === 'pvp' || mode === 'online' || mode === 'ai-ai' || puzzle) return 0;
  if (g.recordId && !g.accuracyStored) { Rec.setGameAccuracy(g.recordId, res.sides[side].accuracy); g.accuracyStored = true; }
  const list = [];
  for (const m of res.moves) {
    if (m.mover !== side || (m.mark !== 'mistake' && m.mark !== 'blunder') || !m.best || !m.bestSan) continue;
    list.push({
      fen: Chess.toFEN(g.timeline[m.ply - 1].state), side, best: m.best, bestSan: m.bestSan,
      playedSan: g.sans[m.ply - 1], before: m.before, mark: m.mark, levelName: levelName(), moveNo: g.timeline[m.ply - 1].state.full,
    });
  }
  const added = Rec.addPuzzles(list);
  refreshStartBadges();
  return added;
}

function refreshStartBadges() {
  const s = Rec.getStats(), t = s.total;
  $('ratingBadge').textContent = Rec.ratedCount() ? `Rated about ${Math.round(s.rating)}, ${t.w} won, ${t.l} lost` : 'Your rating and past wars';
  const list = Rec.getPuzzles(), open = list.filter((p) => !p.solved).length;
  $('councilCount').textContent = open ? `${open} to solve from your own games` : list.length ? 'All solved' : 'Made from your own mistakes';
  refreshCampaignButton();
}

const RESULT = { w: ['Victory', 'up'], l: ['Defeat', 'down'], d: ['Draw', 'flat'] };

const END_TEXT = {
  w: {
    timeout: 'The Dragon Legion ran out of time. Dawn claims the battlefield.',
    resign: 'The Dragon host yields the field. Victory for the Holy Kingdom.',
    checkmate: 'The Dragon Lord falls. Dawn breaks over the Holy Kingdom and the dragons flee back to the Ashen Wastes.',
  },
  b: {
    timeout: 'The Holy Kingdom ran out of time. Dragonfire claims the realm.',
    resign: 'The Holy Kingdom lays down its banners. The Dragon Legion claims the throne.',
    checkmate: 'The High King has fallen. Dragonfire consumes the last cathedral, and the monsters claim the throne.',
  },
};
const DRAW_TEXT = {
  stalemate: 'Stalemate. Neither army can move without ruin; the war grinds to a halt.',
  fifty: 'Fifty moves without bloodshed. Both armies withdraw, exhausted.',
  insufficient: 'Too few warriors remain to finish the war. A draw.',
  repetition: 'The same battle lines, again and again. A draw by repetition.',
  agreement: 'Both warlords agreed to a truce.',
  'timeout-draw': 'Time ran out, but the other side has too few warriors left to ever win. A draw.',
};

async function endGame(st) {
  const g = game;
  let title, text, cls = 'holy';
  const humanWon = st.winner && (mode === 'pvp' || mode === 'ai-ai' || human[st.winner]);
  if (st.winner) {
    const loser = Chess.opp(st.winner);
    const kSq = Chess.kingSq(game.state.board, loser);
    const king = kSq >= 0 ? pieces.get(game.state.board[kSq].id) : null;
    const word = { timeout: 'Out of time', resign: 'Surrender' }[st.type] || 'Checkmate';
    toast(word, st.winner === 'w' ? 'holy' : 'dark');
    guardian(loser, 'lose');
    hallMood.end(st.winner); // morning, or fire
    fx.wait(king && st.type === 'checkmate' ? 1.4 : 0.2).then(() => { if (game === g) guardian(st.winner, 'win'); });
    if (king && st.type === 'checkmate') await finisher(moveCtx(g), king, st.winner);
    if (st.type === 'timeout' && !prefs.reducedMotion) await sandCollapse(moveCtx(g), loser);
    if (game !== g) return;
    if (!prefs.reducedMotion) await tableau(ctx, st.winner);
    if (game !== g) return;
    title = st.winner === 'w' ? 'Victory of Light' : 'The Realm Burns';
    text = END_TEXT[st.winner][st.type] || END_TEXT[st.winner].checkmate;
    cls = st.winner === 'w' ? 'holy' : 'dark';
    if (mode === 'ai-w' || mode === 'ai-b' || mode === 'online') text = `${humanWon ? 'You won.' : 'You lost.'} ${text}`;
    duckMusic(humanWon ? 8 : 10);
    humanWon ? sfx.victory(st.winner) : sfx.defeat();
    heat = 0; setIntensity(0);
  } else {
    if (st.type === 'stalemate' && !prefs.reducedMotion) {
      const k = Chess.kingSq(game.state.board, game.state.turn);
      if (k >= 0) frost.start(sqPos(k));
    }
    if (!prefs.reducedMotion) await drawBow(ctx);
    if (game !== g) return;
    title = 'An Uneasy Truce';
    text = DRAW_TEXT[st.type] || 'The war ends in a draw.';
    sfx.promote();
  }
  announce(`${title}. ${text}`);
  await fx.wait(0.5);
  if (game !== g) return;
  $('overTitle').textContent = title;
  $('overText').textContent = text;
  renderOverScore();
  $('overModal').querySelector('.page').className = `page over ${cls}`;
  closeWarMenu();
  closeSettings();
  $('overModal').classList.remove('hidden');
  $('overModal').scrollTop = 0;
  $('btnRetry').classList.add('hidden');
  $('btnRematch').focus({ preventScroll: true });
  updateUI();
  startAnalysis();
}

// ================================================================ post-game analysis
function startAnalysis() {
  if (!game || game.timeline.length < 3) { $('overAnalysis').innerHTML = ''; return; }
  if (cancelAnalysis) cancelAnalysis();
  evalChannel.cancel();
  const g = game;
  $('overAnalysis').innerHTML = '<div class="an-progress">Reading the game back… <b id="anPct">0%</b><div class="an-bar"><i id="anBar"></i></div></div>';
  cancelAnalysis = analyzeGame(g, {
    onProgress: (f) => {
      const pct = `${Math.round(f * 100)}%`;
      if ($('anPct')) $('anPct').textContent = pct;
      if ($('anBar')) $('anBar').style.width = pct;
    },
    onDone: (res) => {
      cancelAnalysis = null;
      if (game !== g) return;
      // SAN for the engine's preferred moves
      res.moves.forEach((m) => {
        if (!m.best) return;
        const st = g.timeline[m.ply - 1].state;
        const lg = Chess.legalMoves(st);
        const bm = lg.find((x) => x.from === m.best.from && x.to === m.best.to && (x.promo || null) === (m.best.promo || null));
        if (bm) m.bestSan = Chess.toSAN(st, bm, lg);
      });
      g.analysis = res;
      g.newPuzzles = harvestAnalysis(g, res);
      renderAnalysis();
      updateUI();
      announce('Battle review complete.');
    },
  });
}

const GRADES = { inaccuracy: 'inaccuracies', mistake: 'mistakes', blunder: 'blunders' };
function sideSummary(res, c) {
  const s = res.sides[c];
  const acc = s.accuracy === null ? '—' : `${Math.round(s.accuracy)}%`;
  const chips = QUALITY_ORDER.filter((k) => s[k]).map((k) => `<span class="an-chip" title="${QUALITY[k].tip}"><i class="q-${k}">${QUALITY[k].glyph}</i>${s[k]} ${s[k] > 1 && GRADES[k] || QUALITY[k].label.toLowerCase()}</span>`);
  return `<div class="an-side ${c === 'w' ? 'holy' : 'dark'}"><b>${c === 'w' ? 'Holy Kingdom' : 'Dragon Legion'}</b>
    <span class="an-acc" aria-label="Accuracy ${acc}">${s.accuracy === null ? '–' : Math.round(s.accuracy)}<small>accuracy</small></span>
    <div class="an-chips">${chips.join('') || 'No graded moves'}</div></div>`;
}

function renderAnalysis() {
  const panel = $('analysisPanel');
  const res = game && game.analysis;
  if (!res) {
    panel.classList.add('hidden');
    if (!game || !game.over) $('overAnalysis').innerHTML = '';
    return;
  }
  panel.classList.remove('hidden');
  $('evalChart').innerHTML = chartSVG(res, viewPly !== null ? viewPly : game.timeline.length - 1);
  const worst = game.over ? worstHumanMove(res) : null;
  $('btnRetry').classList.toggle('hidden', !worst);
  if (worst) {
    $('btnRetry').textContent = `Play again from move ${game.timeline[worst.ply - 1].state.full}, ${game.sans[worst.ply - 1]}${worst.mark === 'blunder' ? '??' : '?'}`;
    $('btnRetry').onclick = () => retryFrom(worst);
  }
  const turning = res.turning.length ? `<div class="an-turning"><h3>Turning points</h3>${res.turning.map((m) => {
    return `<button data-ply="${m.ply}"><span>${moveLabel(m.ply)}</span><span class="mk-${m.mark}">${MARKS[m.mark].label}</span>
      <span class="swing">${pct(m.before)} → ${pct(m.after)}</span></button>`;
  }).join('')}</div>` : '';
  const council = game.newPuzzles
    ? `<p class="an-council">${game.newPuzzles} new ${game.newPuzzles === 1 ? 'puzzle' : 'puzzles'} waiting for you, made from your mistakes.</p>` : '';
  $('overAnalysis').innerHTML = `<div class="an-summary">${sideSummary(res, 'w')}${sideSummary(res, 'b')}</div>${turning}${council}
`;
  for (const b of $('overAnalysis').querySelectorAll('.an-turning button')) {
    b.onclick = () => { $('overModal').classList.add('hidden'); inspectPly(Number(b.dataset.ply)); };
  }
  renderStepCard();
}

// "4." or "4…" for the move that led to timeline[ply], counted from the game's real starting move
const plyNo = (ply) => { const s = game.timeline[ply - 1].state; return `${s.full}${s.turn === 'w' ? '.' : '…'}`; };
const moveLabel = (ply) => `${plyNo(ply)} <span class="san">${game.sans[ply - 1]}</span>`;

// The card under the chart: how the move at the inspected ply changed the mover's win chance
function renderStepCard() {
  const card = $('stepCard');
  const res = game && game.analysis;
  if (!card || !res) return;
  const p = viewPly !== null ? viewPly : game.sans.length;
  const marked = res.moves.filter((m) => m.mark);
  const prevMark = [...marked].reverse().find((m) => m.ply < p);
  const nextMark = marked.find((m) => m.ply > p);
  const nav = marked.length ? `<div class="sc-nav"><button class="link" data-go="${prevMark ? prevMark.ply : ''}" ${prevMark ? '' : 'disabled'}>Last mistake</button>
    <button class="link" data-go="${nextMark ? nextMark.ply : ''}" ${nextMark ? '' : 'disabled'}>Next mistake</button></div>` : '';
  if (p === 0) card.innerHTML = `<div class="sc-head"><span class="sc-move">Starting position</span></div>${nav}`;
  else {
    const m = res.moves[p - 1];
    const d = Math.round(m.after * 100) - Math.round(m.before * 100);
    const best = !m.isBest && m.bestSan && m.loss >= 0.02 ? `<div class="sc-best">Best was <b>${esc(m.bestSan)}</b></div>` : '';
    card.innerHTML = `<div class="sc-head"><span class="sc-move">${moveLabel(p)}</span><span class="sc-mark q-${m.quality}" title="${QUALITY[m.quality].tip}">${QUALITY[m.quality].glyph} ${QUALITY[m.quality].label}</span></div>
      <div class="sc-win">Win chance ${pct(m.before)} → <b class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${pct(m.after)}</b></div>${best}${nav}`;
  }
  for (const b of card.querySelectorAll('[data-go]')) b.onclick = () => { if (b.dataset.go) inspectPly(Number(b.dataset.go)); };
}

// ================================================================ AI & hints
function maybeAI() {
  if (mode === 'online' && !puzzle && !quest) { pumpOnline(); return; }
  if (!game || game.over || puzzle || human[game.state.turn] || busy) return;
  if (!$('startModal').classList.contains('hidden')) return; // paused while the start screen is open
  if (mode === 'ai-ai' && !$('warMenu').classList.contains('hidden')) return; // the war menu pauses a spectacle
  aiThinking = true;
  const state = game.state;
  thinking = { side: state.turn, text: 'Thinking' };
  updateUI();
  // the AI's move is played as soon as the engine answers (no artificial minimum delay)
  // with a clock running, the AI budgets its thinking time from what it has left
  if (game.clocks) Clock.settle(game.clocks);
  const clock = game.clocks ? { left: game.clocks[state.turn], inc: game.clocks.inc || 0 } : null;
  aiChannel.request({ type: 'move', state, level, posCounts: game.posCounts, clock }, (msg) => {
    if (!game || game.over || game.state !== state) return;
    aiThinking = false;
    thinking = null;
    if (!$('startModal').classList.contains('hidden')) return;
    const mv = msg.move;
    const m = mv && legal.find((l) => l.from === mv.from && l.to === mv.to && (l.promo || null) === (mv.promo || null));
    if (!m) return;
    commitMove(m);
  });
}

// The hint as a card, in three steps: a nudge naming the idea, then the piece to move, then the move
// itself with the reason it works (Play it / Dismiss). It goes away once the position changes.
let hintCard = null; // { state, move, san, info, stage: 1..3 }
function showHintCard(state, move, san, info) {
  hintCard = { state, move, san, info, stage: info ? 1 : 3 };
  renderHintCard();
  $('hintCard').classList.remove('hidden');
}
function renderHintCard() {
  if (!hintCard) return;
  const { stage, move, san, info } = hintCard;
  $('hintSan').textContent = stage === 3 ? san : '';
  $('hintDesc').textContent = !info ? (move ? describeMove(hintCard.state, move, san) : '') : stage === 1 ? info.nudge : stage === 2 ? info.piece : info.why;
  $('btnHintPlay').classList.toggle('hidden', stage < 3);
  $('btnHintPlay').disabled = !move;
  $('btnHintMore').classList.toggle('hidden', stage >= 3 || !move);
  $('btnHintMore').textContent = stage === 1 ? 'Show piece' : 'Show move';
  if (stage === 2 && move) { clearHintFx(); Ov.showHintPiece(move.from); }
  if (stage === 3) showHintFx(move);
  announce(stage === 3 ? `Hint: ${san}. ${info ? info.why : ''}` : `Hint: ${$('hintDesc').textContent}`);
}
function advanceHint() {
  if (!hintCard || hintCard.stage >= 3) return false;
  if (!game || game.state !== hintCard.state) { hideHintCard(); clearHintFx(); return true; }
  hintCard.stage++;
  renderHintCard();
  sfx.select();
  return true;
}
function hideHintCard() { hintCard = null; $('hintCard').classList.add('hidden'); }
function syncHintCard() { if (hintCard && (!game || game.state !== hintCard.state || viewPly !== null || game.over)) { hideHintCard(); clearHintFx(); } }
$('btnHintDismiss').onclick = () => { hideHintCard(); clearHintFx(); };
$('btnHintMore').onclick = () => { advanceHint(); };
$('btnHintPlay').onclick = () => {
  if (!hintCard || !game || game.state !== hintCard.state || !canAct() || !hintCard.move) { hideHintCard(); return; }
  const m = legal.find((l) => l.from === hintCard.move.from && l.to === hintCard.move.to && (l.promo || null) === (hintCard.move.promo || null));
  hideHintCard();
  clearHintFx();
  if (m) commitMove(m);
};

function askHint() {
  if (hintCard) { // H again shows the next step, and hides the hint once the move is shown
    if (!advanceHint()) { hideHintCard(); clearHintFx(); }
    return;
  }
  if (!canAct() || puzzle || mode === 'online' || hintChannel.busy) return;
  toast('Looking for a hint…', 'info');
  const state = game.state;
  const g = game;
  hintChannel.request({ type: 'move', state, level: 'hint', posCounts: game.posCounts }, (msg) => {
    const move = msg.move;
    if (!game || game !== g || game.state !== state || !move) return;
    game.hintsUsed++;
    if (quest) setQuestBanner();
    if (!quest && game.hintsUsed === 1 && (mode === 'ai-w' || mode === 'ai-b')) {
      toast('With a hint, this game is no longer rated', 'info');
      announce('A hint was used, so this war will not count toward your estimated rating.');
    }
    saveGame();
    updateUI();
    const lg = legal.find((l) => l.from === move.from && l.to === move.to && (l.promo || null) === (move.promo || null));
    const san = lg ? Chess.toSAN(state, lg, legal) : `${Chess.sqName(move.from)}-${Chess.sqName(move.to)}`;
    let info = null;
    try { info = lg ? hintInfo(state, lg, san, move.bestScore ?? move.score ?? 0) : null; } catch (err) { console.warn('hint words failed', err); }
    showHintCard(state, lg, san, info);
    sfx.select();
  });
}

// ================================================================ live win chance & move grades
// With the Coach on, every position of the game is evaluated in a worker as it appears
// (one at a time, oldest first), so the win-chance bar follows the game and each move can be graded
// against the position before it. After the game the full analysis takes over.
const coachOn = () => prefs.coach && mode !== 'online'; // no help while playing somebody
const liveWanted = () => !!game && !puzzle && !game.analysis && coachOn();

function pumpEval() {
  if (!liveWanted() || evalChannel.busy) return;
  const g = game, tl = g.timeline;
  let target = -1;
  for (let i = g.evalFloor || 0; i < tl.length; i++) if (!g.live[i]) { target = i; break; }
  if (target < 0) return;
  const st = tl[target].state;
  const counts = {}; // repetition history up to and including this position
  for (let i = 0; i <= target; i++) { const k = Chess.posKey(tl[i].state); counts[k] = (counts[k] || 0) + 1; }
  evalChannel.request({ type: 'analyze', items: [{ state: st, posCounts: counts }], timeMs: 450 }, (msg) => {
    if (msg.type === 'done') { setTimeout(pumpEval, 0); return; }
    if (game !== g || !g.timeline[target] || g.timeline[target].state !== st) return;
    const r = msg.result;
    g.live[target] = { cp: st.turn === 'w' ? r.score : -r.score, best: r.best ? { from: r.best.from, to: r.best.to, promo: r.best.promo || null } : null };
    gradeLive(target);
    gradeLive(target + 1);
    updateUI();
  });
}

// Grade the move that led to timeline[p], once both positions around it are evaluated
function gradeLive(p) {
  const g = game, tl = g.timeline;
  if (p < 1 || p >= tl.length || g.liveMarks[p] || !g.live[p - 1] || !g.live[p]) return;
  const prevSt = tl[p - 1].state, mover = prevSt.turn;
  const mine = (cp) => (mover === 'w' ? winChance(cp) : 1 - winChance(cp));
  const before = mine(g.live[p - 1].cp), after = mine(g.live[p].cp);
  const loss = Math.max(0, before - after);
  const played = tl[p].last, best = g.live[p - 1].best;
  const isBest = !!(best && played && best.from === played.from && best.to === played.to && (best.promo || null) === (played.promo || null));
  const book = g.startFen === START_FEN && isBookLine(g.sans.slice(0, p));
  let bestSan = null;
  if (best && !isBest) {
    const lg = Chess.legalMoves(prevSt);
    const bm = lg.find((x) => x.from === best.from && x.to === best.to && (x.promo || null) === (best.promo || null));
    if (bm) bestSan = Chess.toSAN(prevSt, bm, lg);
  }
  g.liveMarks[p] = { ply: p, mover, before, after, loss, isBest, bestSan, quality: gradeMove({ loss, isBest, book }) };
  if (coachOn() && p === tl.length - 1 && viewPly === null) {
    const q = g.liveMarks[p].quality;
    if ((q === 'mistake' || q === 'blunder') && human[mover]) sfx.blunder();
  }
}

// Grade of the move that led to timeline[ply]: from the full analysis, else from live grading
function markAt(ply) {
  if (!game || ply < 1) return null;
  if (game.analysis) return game.analysis.moves[ply - 1] || null;
  return coachOn() && !puzzle ? game.liveMarks[ply] || null : null;
}
const reviewing = () => !!game && !!game.analysis && (viewPly !== null || !!game.over);
const shownPly = () => (viewPly !== null ? viewPly : game.timeline.length - 1);
const plyLabel = (ply) => `${plyNo(ply)} ${game.sans[ply - 1]}`;

function updateTide() {
  const showBar = !!game && !puzzle && (reviewing() || coachOn());
  $('tide').classList.toggle('hidden', !showBar);
  const ply = game ? shownPly() : 0;
  // in review the step card says all this, so the note is for a game in progress
  const m = game && !puzzle && ply >= 1 && !reviewing() ? markAt(ply) : null, note = $('tideNote');
  note.classList.toggle('hidden', !m);
  if (!game) return;
  const cp = game.analysis ? game.analysis.evals[ply] : game.live[ply] ? game.live[ply].cp : undefined;
  const known = cp !== undefined && cp !== null;
  $('tide').classList.toggle('pending', !known);
  if (known) {
    const w = winChance(cp), share = `${(w * 100).toFixed(1)}%`;
    $('tideFill').style.height = share; // upright beside the board, lying down on a phone
    $('tideFill').style.setProperty('--w', share);
    $('tideW').textContent = pct(w);
    $('tideB').textContent = pct(1 - w);
    $('tideBar').setAttribute('aria-label', `Holy Kingdom ${pct(w)}, Dragon Legion ${pct(1 - w)}`);
  }
  if (m) {
    const Q = QUALITY[m.quality];
    const showBest = m.bestSan && !m.isBest && ['good', 'inaccuracy', 'mistake', 'blunder'].includes(m.quality);
    const html = `<span class="q q-${m.quality}" title="${Q.tip}">${Q.label}</span>${esc(plyLabel(ply))}, ${pct(m.before)} → ${pct(m.after)}${showBest ? `<span class="best">Best was <b>${esc(m.bestSan)}</b></span>` : ''}`;
    if (note.dataset.html !== html) { note.innerHTML = html; note.dataset.html = html; }
  }
}

// Grade glyph floating over the piece that made the shown move (positioned every frame)
const badgeVec = new THREE.Vector3();
function updateMoveBadge() {
  const el = $('moveBadge');
  const ply = game ? shownPly() : 0;
  const m = game && !puzzle && ply >= 1 && !busy ? markAt(ply) : null;
  const last = m && game.timeline[ply].last;
  if (!m || !last || m.quality === 'good' || m.quality === 'excellent') { el.classList.add('hidden'); return; }
  badgeVec.copy(sqPos(last.to)).setY(1.6).project(camera);
  if (badgeVec.z > 1) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const cls = `q-${m.quality}`;
  if (el.dataset.q !== cls) { el.className = cls; el.dataset.q = cls; el.textContent = QUALITY[m.quality].glyph; el.title = QUALITY[m.quality].label; }
  el.style.left = `${(badgeVec.x * 0.5 + 0.5) * innerWidth}px`;
  el.style.top = `${(-badgeVec.y * 0.5 + 0.5) * innerHeight}px`;
}

function syncCoachUI() {
  $('btnCoach').classList.toggle('toggled', prefs.coach);
  $('btnCoach').setAttribute('aria-pressed', String(prefs.coach));
}
function setCoach(on) {
  prefs.coach = on;
  savePrefs();
  syncCoachUI();
  // switched on mid-game: start from the last two positions rather than the whole history
  if (on && game && !game.live[game.timeline.length - 1]) game.evalFloor = Math.max(game.evalFloor || 0, game.timeline.length - 2);
  pumpEval();
  updateUI();
  toast(`Coach ${on ? 'on' : 'off'}`, 'info', mode === 'online' && game && !game.over ? 'It rests while you play online' : undefined);
}
$('btnCoach').onclick = () => setCoach(!prefs.coach);

// Autoplay through the game during review
let autoplay = 0;
const setPlayIcon = (on) => $('btnStepPlay').querySelector('use').setAttribute('href', on ? '#t-pause' : '#t-play');
function stopAutoplay() {
  if (!autoplay) return;
  clearInterval(autoplay);
  autoplay = 0;
  setPlayIcon(false);
  $('btnStepPlay').setAttribute('aria-pressed', 'false');
}
function toggleAutoplay() {
  if (autoplay) { stopAutoplay(); return; }
  if (!game || busy || game.timeline.length < 2) return;
  if (viewPly === null) inspectPly(0);
  autoplay = setInterval(() => {
    if (!game || viewPly === null) { stopAutoplay(); return; }
    inspectPly(viewPly + 1, { auto: true });
  }, 1300);
  setPlayIcon(true);
  $('btnStepPlay').setAttribute('aria-pressed', 'true');
}
$('btnStepPlay').onclick = toggleAutoplay;

// ================================================================ War Council puzzles
function leavePuzzleState() {
  leaveQuestState();
  if (!puzzle) return;
  puzzle = null;
  puzzleChannel.cancel();
  $('puzzleBanner').classList.add('hidden');
}

function setPuzzleBanner(text, { solved = false } = {}) {
  $('puzzleText').textContent = text;
  $('btnPuzzleAnswer').classList.toggle('hidden', solved);
  $('btnPuzzleNext').classList.toggle('hidden', !solved);
  $('puzzleBanner').classList.remove('hidden');
}

function startPuzzle(id) {
  const p = Rec.getPuzzles().find((x) => x.id === id);
  if (!p) return;
  stopBackgroundWork();
  if (game && !game.over) { Clock.stop(game.clocks); saveGame(); } // keep an unfinished war resumable
  puzzle = { p, fails: 0, done: false };
  human = { w: p.side === 'w', b: p.side === 'b' };
  for (const id2 of ['startModal', 'councilModal', 'overModal']) $(id2).classList.add('hidden');
  const prompt = `${FACTION[p.side]} to move. You played ${p.playedSan} here. Find a stronger move.`;
  initGameFromState(Chess.fromFEN(p.fen), { sideForCam: p.side, noClock: true, intro: `Puzzle. ${prompt}` });
  setPuzzleBanner(prompt);
}

function judgePuzzle(prev, move, next, st, san) {
  const pz = puzzle;
  const p = pz.p;
  const exact = p.best && move.from === p.best.from && move.to === p.best.to && (move.promo || null) === (p.best.promo || null);
  if (exact || (st.over && st.winner === p.side)) { puzzleSolved(san, exact); return; }
  if (st.over) { puzzleFailed(san); return; }
  // Not the stored move: accept it if it keeps about as much winning chance as the best one did
  pz.checking = true;
  setPuzzleBanner(`Checking ${san}…`);
  puzzleChannel.request({ type: 'analyze', items: [{ state: next, posCounts: { ...game.posCounts } }], timeMs: 600 }, (msg) => {
    if (msg.type !== 'step' || puzzle !== pz || game.state !== next) return;
    pz.checking = false;
    const mine = 1 - winChance(msg.result.score); // the opponent is to move in `next`
    if (mine >= p.before - 0.04) puzzleSolved(san, false);
    else puzzleFailed(san);
  });
}

function puzzleSolved(san, exact) {
  const pz = puzzle;
  pz.done = true;
  Rec.updatePuzzle(pz.p.id, { solved: true, tries: (pz.p.tries || 0) + 1 });
  refreshStartBadges();
  toast('Solved', pz.p.side === 'w' ? 'holy' : 'dark');
  sfx.promote();
  const why = exact ? 'the best move.' : `as strong as ${pz.p.bestSan}.`;
  setPuzzleBanner(`Solved: ${san} is ${why}`, { solved: true });
  announce(`Solved. ${san} is ${why}`);
  updateUI();
}

function puzzleFailed(san) {
  const pz = puzzle;
  pz.fails++;
  Rec.updatePuzzle(pz.p.id, { tries: (pz.p.tries || 0) + 1 });
  toast('Not quite', 'info');
  sfx.blunder();
  const msg = `${san} gives too much away. ${pz.fails >= 2 ? 'Stuck? Show the answer.' : 'Try again.'}`;
  announce(msg);
  fx.wait(0.7).then(() => {
    if (puzzle !== pz) return;
    rewindTo(1);
    setPuzzleBanner(msg);
  });
}

function showPuzzleAnswer() {
  if (!puzzle || !puzzle.p.best || busy) return;
  if (game.timeline.length > 1) rewindTo(1);
  showHintFx(puzzle.p.best);
  setPuzzleBanner(`The answer is ${puzzle.p.bestSan}. Play it to finish.`);
  announce(`The answer is ${puzzle.p.bestSan}.`);
}

function nextPuzzle() {
  const cur = puzzle && puzzle.p.id;
  const next = Rec.getPuzzles().find((x) => !x.solved && x.id !== cur);
  if (next) startPuzzle(next.id);
  else { leavePuzzle(); openCouncil(); }
}

function leavePuzzle() {
  leavePuzzleState();
  stopBackgroundWork();
  clearHintFx();
  openTitle();
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).replace(' ', '\u00a0');

function openCouncil() {
  const list = Rec.getPuzzles();
  $('councilList').className = list.length ? 'puz-list' : '';
  $('councilList').innerHTML = list.length ? list.map((p) => `
    <div class="puz${p.solved ? ' solved' : ''}">
      <div class="rs-board" aria-hidden="true">${miniBoard(Chess.fromFEN(p.fen), p.side === 'b')}</div>
      <b>${p.side === 'w' ? 'White' : 'Black'} to move</b>
      <p>${p.solved ? 'Solved. ' : p.tries ? `${p.tries} ${p.tries === 1 ? 'try' : 'tries'} so far. ` : ''}You played ${esc(p.playedSan)} on move ${esc(p.moveNo || '?')} against the ${esc(p.levelName || 'AI')}.</p>
      <div class="acts"><button class="btn" data-solve="${esc(p.id)}">${p.solved ? 'Solve again' : 'Solve'}</button>
        <button class="tool" data-drop="${esc(p.id)}" aria-label="Remove puzzle" title="Remove">${icon('t-close', '')}</button></div>
    </div>`).join('')
    : `<div class="empty-state"><p>Nothing here yet. Finish a game against the AI, and every mistake you made comes back as a position to solve.</p>
        <button class="begin" data-empty-begin="councilModal">Play</button></div>`;
  $('councilModal').classList.remove('hidden');
}
$('councilList').addEventListener('click', (e) => {
  const solve = e.target.closest('[data-solve]');
  const drop = e.target.closest('[data-drop]');
  if (solve) { unlockAudio(); startPuzzle(solve.dataset.solve); }
  if (drop) { Rec.removePuzzle(drop.dataset.drop); refreshStartBadges(); openCouncil(); }
});

// Rating after every rated war as one line: filled dots are wins, hollow ones losses, dashes draws.
// Hovering or focusing a dot names the war. Drawn once there are three wars to join up.
function ratingChart() {
  const { start, games } = Rec.ratingHistory();
  if (games.length < 3) return '';
  const pts = [start, ...games.map((g) => g.ratingAfter)];
  const W = innerWidth < 600 ? 330 : 560, H = 132, L = 8, R = 42, T = 14, B = 12; // drawn near its real size, so the labels stay readable
  const lo = Math.min(...pts), hi = Math.max(...pts), span = Math.max(40, hi - lo);
  const step = [20, 50, 100, 200, 500].find((s) => span / s <= 4) || 1000;
  const y0 = Math.floor((lo - span * 0.08) / step) * step, y1 = Math.max(y0 + step, Math.ceil((hi + span * 0.08) / step) * step);
  const x = (i) => L + (i / (pts.length - 1)) * (W - L - R), y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  let grid = '';
  for (let v = y0; v <= y1; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${W - R + 8}" y="${(y(v) + 3.5).toFixed(1)}">${v}</text>`;
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const dots = games.map((g, i) => {
    const cx = x(i + 1).toFixed(1), cy = y(g.ratingAfter).toFixed(1);
    const tip = `${fmtDate(g.date)}: ${RESULT[g.result][0].toLowerCase()} vs ${esc(g.levelName)}, rating ${g.ratingAfter} (${g.delta >= 0 ? '+' : '−'}${Math.abs(g.delta)})`;
    const mark = g.result === 'd' ? `<rect class="d" x="${cx - 5}" y="${cy - 1.5}" width="10" height="3" rx="1.5"/>` : `<circle class="${g.result}" cx="${cx}" cy="${cy}" r="4"/>`;
    return `<g tabindex="0" role="img" aria-label="${tip}" data-tip="${tip}"><circle class="hit" cx="${cx}" cy="${cy}" r="13"/>${mark}</g>`;
  }).join('');
  const diff = pts[pts.length - 1] - start;
  return `<figure class="rate-chart"><figcaption><b>Rating</b><span id="rateTip">${diff >= 0 ? '+' : '−'}${Math.abs(diff)} over ${games.length} rated wars</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" aria-label="Estimated rating after each rated war"><g class="grid">${grid}</g><path d="${line}"/>${dots}</svg>
    <div class="rate-key" aria-hidden="true"><span><i class="w"></i>Win</span><span><i class="l"></i>Loss</span><span><i class="d"></i>Draw</span></div></figure>`;
}

let resetArmed = false;
function openRecords() {
  const s = Rec.getStats();
  resetArmed = false;
  const t = s.total;
  const levels = Chess.LEVEL_ORDER.filter((l) => s.byLevel[l]).map((l) => {
    const r = s.byLevel[l];
    const n = r.w + r.l + r.d;
    return `<tr><td>${esc(Chess.AI_LEVELS[l].name)}</td><td class="num">${r.w}</td><td class="num">${r.d}</td><td class="num">${r.l}</td><td class="num">${Math.round(((r.w + r.d / 2) / n) * 100)}%</td></tr>`;
  }).join('');
  const games = s.games.map((g) => `<div class="rec-row ${g.side === 'w' ? 'holy' : 'dark'}">
      <span class="rec-icon" aria-hidden="true">${ICON[g.side]}</span>
      <span class="rec-main"><b class="${RESULT[g.result][1]}">${RESULT[g.result][0]}</b>
        <span>vs ${esc(g.levelName)} · ${g.moves} ${g.moves === 1 ? 'move' : 'moves'}${g.accuracy !== null ? ` · ${g.accuracy}% accuracy` : ''}${g.hints ? ` · ${g.hints} ${g.hints === 1 ? 'hint' : 'hints'}` : ''}${g.coached ? ' · coached' : ''} · ${fmtDate(g.date)}</span></span>
      ${g.unrated ? '<span class="rec-state flat" title="A hint was used, so this war did not change your rating">unrated</span>'
        : `<span class="rec-state ${g.delta >= 0 ? 'up' : 'down'}">${g.delta >= 0 ? '+' : ''}${g.delta}</span>`}
    </div>`).join('');
  const rated = Rec.ratedCount();
  $('recordsBody').innerHTML = s.played ? `
    <div class="rec-stats">
      <div><span>Est. rating</span><b>${Math.round(s.rating)}</b><i>${rated < 10 ? 'provisional' : `${rated} rated games`}</i></div>
      <div><span>Record</span><b>${t.w}–${t.d}–${t.l}</b><i>win · draw · loss</i></div>
      <div><span>Best accuracy</span><b>${s.bestAccuracy !== null ? `${s.bestAccuracy}%` : '—'}</b><i>in one war</i></div>
    </div>
    ${ratingChart()}
    ${levels ? `<table class="rec-table"><thead><tr><th>AI level</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">Score</th></tr></thead><tbody>${levels}</tbody></table>` : ''}
    <h3>Recent wars</h3><div class="rec-list">${games}</div>
    <button id="btnResetStats" class="link">Erase all records</button>`
    : `<div class="empty-state"><p>No wars fought yet. Finish a game against the AI and your rating, your results at each level and your best accuracy appear here.</p>
        <button class="begin" data-empty-begin="recordsModal">Play</button></div>`;
  const rb = $('btnResetStats');
  if (rb) rb.onclick = () => {
    if (!resetArmed) { resetArmed = true; rb.textContent = 'Click again to erase them for good'; return; }
    Rec.resetStats();
    refreshStartBadges();
    openRecords();
  };
  const tip = $('rateTip');
  if (tip) {
    const rest = tip.textContent;
    for (const g of $('recordsBody').querySelectorAll('.rate-chart g[data-tip]')) {
      const on = () => { tip.textContent = g.dataset.tip; }, off = () => { tip.textContent = rest; };
      g.addEventListener('pointerenter', on); g.addEventListener('focus', on);
      g.addEventListener('pointerleave', off); g.addEventListener('blur', off);
    }
  }
  $('recordsModal').classList.remove('hidden');
}

$('btnCouncil').onclick = () => openCouncil();
$('btnRecords').onclick = () => openRecords();
$('btnPuzzleAnswer').onclick = showPuzzleAnswer;
$('btnPuzzleNext').onclick = nextPuzzle;
$('btnPuzzleLeave').onclick = () => (quest ? leaveQuest() : leavePuzzle());
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => $(b.dataset.close).classList.add('hidden');

// ================================================================ campaign: The Ashen Crown
const questHelped = () => quest.undone || game.hintsUsed > 0;
const STAR = icon('i-star', '');
const starRow = (stars, cls = '') => `<span class="stars ${cls}" aria-hidden="true">${stars.map((s) => `<i class="${s ? 'on' : ''}">${STAR}</i>`).join('')}</span>`;
const starCount = (stars) => { const n = stars.filter(Boolean).length; return `${n} of 3 stars`; };

function refreshCampaignButton() {
  const next = Camp.current(), total = Camp.totalStars();
  $('campaignSub').textContent = !next ? `All twelve battles won, ${total} of ${Camp.BATTLES.length * 3} stars` : total ? `Next, ${next.title}` : 'Twelve battles, from both sides of the war';
}

function openMap(id) {
  $('mapStars').innerHTML = `${STAR} ${Camp.totalStars()} of ${Camp.BATTLES.length * 3}`;
  const firstLocked = Camp.BATTLES.findIndex((b) => !Camp.wonBattle(b.id));
  $('mapArt').innerHTML = mapSVG(firstLocked < 0 ? Camp.BATTLES.length : firstLocked) + Camp.BATTLES.map((b, i) => {
    const open = Camp.isOpen(b.id), won = Camp.wonBattle(b.id), stars = Camp.starsOf(b.id);
    const label = `Battle ${i + 1}, ${b.title}. ${won ? `Won, ${starCount(stars)}` : open ? 'Ready to fight' : 'Locked'}`;
    return `<button class="map-pin ${b.side === 'w' ? 'holy' : 'dark'}${won ? ' won' : open ? ' next' : ' locked'}" data-battle="${b.id}" style="${placeStyle(i)}" aria-label="${esc(label)}">
      <span class="pin-n">${i + 1}</span>${won ? starRow(stars) : ''}</button>`;
  }).join('');
  for (const b of $('mapArt').querySelectorAll('[data-battle]')) {
    b.onclick = () => { sfx.select(); pickBattle(b.dataset.battle); };
    b.ondblclick = () => { if (Camp.isOpen(b.dataset.battle)) startQuest(b.dataset.battle); };
  }
  $('mapModal').classList.remove('hidden');
  pickBattle(id || (Camp.current() || Camp.BATTLES[Camp.BATTLES.length - 1]).id);
  const go = $('mapDetail').querySelector('.begin');
  if (go) go.focus({ preventScroll: true });
}

function pickBattle(id) {
  const b = Camp.byId(id), i = Camp.BATTLES.indexOf(b), act = Camp.ACTS[b.act], open = Camp.isOpen(id), stars = Camp.starsOf(id);
  for (const el of $('mapArt').querySelectorAll('[data-battle]')) {
    el.classList.toggle('picked', el.dataset.battle === id);
    el.setAttribute('aria-pressed', String(el.dataset.battle === id));
  }
  const texts = Camp.starTexts(b);
  $('mapDetail').className = `map-detail ${b.side === 'w' ? 'holy' : 'dark'}`;
  $('mapDetail').innerHTML = `
    <div class="md-act">Act ${['I', 'II', 'III'][b.act]}, ${esc(act.title)}</div>
    <h3>${esc(b.title)}</h3>
    <div class="md-row">
      <div class="rs-board" aria-hidden="true">${miniBoard(Chess.fromFEN(b.fen), b.side === 'b')}</div>
      <div class="md-facts"><div class="md-side">${ICON[b.side]} You lead the ${b.side === 'w' ? 'Holy Kingdom' : 'Dragon Legion'}</div>
        <div class="md-goal">${esc(Camp.goalText(b))}</div><div class="md-foe">Against the ${esc(Chess.AI_LEVELS[b.level].name)}</div></div>
    </div>
    <p class="md-story">${esc(b.story)}</p>
    <ul class="md-stars">${texts.map((t, k) => `<li class="${stars[k] ? 'on' : ''}">${STAR}<span>${esc(t)}</span><span class="sr-only">${stars[k] ? ' (earned)' : ''}</span></li>`).join('')}</ul>
    ${open ? `<button class="begin" data-fight>${Camp.wonBattle(id) ? 'Fight again' : 'To battle'}</button>`
      : `<p class="md-locked">Win ${esc(Camp.BATTLES[i - 1].title)} to open this battle.</p>`}`;
  const go = $('mapDetail').querySelector('[data-fight]');
  if (go) go.onclick = () => startQuest(id);
}

function startQuest(id) {
  const b = Camp.byId(id);
  unlockAudio();
  stopBackgroundWork();
  if (game && !game.over) { Clock.stop(game.clocks); saveGame(); } // an unfinished war stays on file
  leavePuzzleState();
  quest = { b, undone: false, result: null, keep: { mode, level } };
  mode = b.side === 'w' ? 'ai-w' : 'ai-b';
  level = b.level;
  human = humanFor(mode);
  for (const m of ['startModal', 'mapModal', 'questModal', 'overModal', 'councilModal']) $(m).classList.add('hidden');
  initGameFromState(Chess.fromFEN(b.fen), { sideForCam: b.side, noClock: true, intro: `${b.title}. ${b.story} Your goal: ${Camp.goalText(b)}.` });
  setQuestBanner();
}

// the goal stands over the board for the whole battle
function setQuestBanner() {
  const b = quest.b, left = Camp.movesLeft(b, game.timeline);
  const mine = game.timeline.filter((e, i) => i && game.timeline[i - 1].state.turn === b.side).length;
  const count = left !== null ? (left === 1 ? 'last move' : `${left} moves ${b.goal.kind === 'survive' ? 'to go' : 'left'}`)
    : mine < b.par ? `move ${mine + 1}, second star by ${b.par}` : `move ${mine + 1}`;
  $('goal').innerHTML = `<b>${esc(Camp.goalText(b))}</b> <span>${esc(b.title)},</span> <span class="q-count">${count}</span>`;
  $('goal').title = questHelped() ? 'A hint or a takeback was used, so the third star is out of reach this time.' : 'No hints or takebacks so far.';
  $('goal').classList.remove('hidden');
}

function leaveQuestState() {
  if (!quest) return;
  ({ mode, level } = quest.keep);
  quest = null;
  $('goal').classList.add('hidden');
  $('questModal').classList.add('hidden');
}

// back to the title screen with the war map open on the battle just left
function leaveQuest() {
  const id = quest.b.id, won = quest.result && quest.result.won, next = Camp.nextBattle(id);
  leaveQuestState();
  stopBackgroundWork();
  clearHintFx();
  exitReview({ instant: true });
  game.over = game.over || { over: true, type: 'left' }; // the battle can't be returned to
  Clock.stop(null);
  updateUI();
  openTitle();
  openMap(won && next ? next.id : id);
}

async function finishQuest(result, st) {
  const g = game, q = quest, b = q.b, foe = Chess.opp(b.side);
  q.result = result;
  const wasDone = !Camp.current();
  result.fresh = result.won ? Camp.record(b.id, result.stars) : [false, false, false];
  result.crowned = result.won && !wasDone && !Camp.current();
  game.over = st.over ? st : { over: true, type: 'quest', winner: result.won ? b.side : foe };
  clearPremove();
  refreshStartBadges();
  $('goal').classList.add('hidden');
  updateUI();
  const winner = result.won ? b.side : foe, loser = Chess.opp(winner);
  const mate = st.over && st.type === 'checkmate';
  toast(result.won ? (mate ? 'Checkmate' : 'Goal reached') : mate ? 'Checkmate' : 'Battle lost', winner === 'w' ? 'holy' : 'dark');
  guardian(loser, 'lose');
  hallMood.end(winner);
  fx.wait(mate ? 1.4 : 0.3).then(() => { if (game === g) guardian(winner, 'win'); });
  if (mate) {
    const kSq = Chess.kingSq(game.state.board, loser), king = kSq >= 0 ? pieces.get(game.state.board[kSq].id) : null;
    if (king) await finisher(moveCtx(g), king, winner);
    if (game !== g) return;
  }
  duckMusic(result.won ? 8 : 6);
  result.won ? sfx.victory(b.side) : sfx.defeat();
  heat = 0; setIntensity(0);
  if (result.won && !prefs.reducedMotion) await tableau(ctx, winner);
  if (game !== g) return;
  await fx.wait(0.5);
  if (game !== g || quest !== q) return;
  busy = false;
  updateUI();
  showQuestResult(true);
}

function showQuestResult(first = false) {
  const { b, result } = quest, next = Camp.nextBattle(b.id), texts = Camp.starTexts(b), i = Camp.BATTLES.indexOf(b);
  const endAct = result.won && next && next.act !== b.act;
  const title = result.crowned ? 'The Crown Is Yours' : result.won ? 'Battle Won' : 'Battle Lost';
  const line = result.crowned ? 'The fires go out one by one, and the hall is quiet. All twelve battles are behind you.'
    : endAct ? `Act ${['I', 'II', 'III'][b.act]} is over. ${Camp.ACTS[next.act].line}`
    : result.won ? `You won in ${result.moves} ${result.moves === 1 ? 'move' : 'moves'}.` : `${result.reason} The goal was: ${Camp.goalText(b).toLowerCase()}.`;
  $('questModal').querySelector('.page').className = `page over ${b.side === 'w' ? 'holy' : 'dark'}`;
  $('questKicker').textContent = `Battle ${i + 1}, ${b.title}`;
  $('questTitle').textContent = title;
  $('questLine').textContent = line;
  $('questStars').className = `quest-stars${result.won ? '' : ' hidden'}`;
  $('questStars').innerHTML = result.stars.map((on, k) => `<li class="${on ? 'on' : ''}" style="--i:${k}">${STAR}<span>${esc(texts[k])}</span><span class="sr-only">${on ? ' (earned)' : ' (not earned)'}</span></li>`).join('');
  $('btnQuestNext').classList.toggle('hidden', !(result.won && next));
  $('btnQuestRetry').className = result.won ? 'btn' : 'begin';
  $('btnQuestRetry').textContent = result.won ? 'Fight again' : 'Try again';
  $('questModal').classList.toggle('fresh', first && !prefs.reducedMotion);
  $('questModal').classList.remove('hidden');
  (result.won && next ? $('btnQuestNext') : $('btnQuestRetry')).focus({ preventScroll: true });
  announce(`${title}. ${line}${result.won ? ` ${starCount(result.stars)}.` : ''}`);
  if (first && result.won) result.stars.forEach((on, k) => { if (on) setTimeout(() => { if (quest && !$('questModal').classList.contains('hidden')) sfx.star(k); }, 350 + k * 420); });
}

$('btnCampaign').onclick = () => { unlockAudio(); openMap(); };
$('btnQuestNext').onclick = () => { const n = quest && Camp.nextBattle(quest.b.id); if (n) startQuest(n.id); };
$('btnQuestRetry').onclick = () => { if (quest) startQuest(quest.b.id); };
$('btnQuestMap').onclick = () => { if (quest) leaveQuest(); };
$('btnQuestBoard').onclick = () => $('questModal').classList.add('hidden');

// ================================================================ hover feedback
function moveNote(m) {
  const notes = [];
  if (m.castle) notes.push(`Castle ${m.castle === 'K' ? 'kingside' : 'queenside'} · the rook vaults over`);
  if (m.ep) notes.push('En passant · takes the pawn that just passed');
  if (m.promo) notes.push('Ascension · choose a new form');
  return notes;
}

function onHover(s, e, move, dragging = false) {
  if (!game) return;
  hoverTarget = move && viewPly === null ? (move.displayTo !== undefined ? move.displayTo : move.to) : -1;
  hoverCapture = move && viewPly === null && move.capSq >= 0 ? move : null;
  { const hp = !move && s >= 0 && viewPly === null ? game.state.board[s] : null; hoverOwn = hp && hp.c === game.state.turn && canAct() ? s : -1;
    hoverHanging = hoverOwn >= 0 && isHanging(game.state, hoverOwn); }
  const st = displayedState();
  if (move && viewPly === null) Ov.showMovePreview(move, game.state.turn);
  else if (!dragging || !move) Ov.showMovePreview(null);
  if (s < 0 || !e || dragging && !move) { if (s < 0 || !e) hideTooltip(); return; }
  if (busy) { hideTooltip(); return; }
  const p = st.board[s];
  if (move) {
    const mover = st.board[move.from];
    const notes = moveNote(move);
    const head = `${PIECE_NAMES[mover.c][mover.t]} → ${Chess.sqName(move.to)}`;
    showTooltip(mover.c === 'w' ? 'holy' : 'dark', `<b>${head}</b>${notes.map((n) => `<span class="tt-line">${n}</span>`).join('')}`, e.clientX, e.clientY);
  } else if (p) {
    showTooltip(p.c === 'w' ? 'holy' : 'dark', `<b>${PIECE_NAMES[p.c][p.t]}</b><span>${ROLE_NAMES[p.t]} (${Chess.sqName(s)})</span>`, e.clientX, e.clientY);
  } else hideTooltip();
}

// Click or Space while a move is playing out: run the rest of that move's animation at 4x
function hurryAnimation() {
  if (movingSide === null || !game) return false;
  if (fx.hurry === 1) fx.hurry = 4;
  return true;
}

initPointer({
  canAct,
  displayed: displayedState,
  ownPieceAt: (s) => {
    const p = game && game.state.board[s];
    return !!p && p.c === game.state.turn;
  },
  selected: () => selected,
  select: (s) => { if (canAct()) select(s); },
  clear: () => { clearPremove(); if (!busy) clearSelection(); },
  click: onSquareClick,
  targetMove: (from, to) => findMatchingMoves(from, to)[0] || null,
  hover: onHover,
  unlockAudio,
  hurry: hurryAnimation,
  closePopovers: () => closeSettings(),
});

// ================================================================ panels
function updateClocksUI() {
  const show = !!(game && game.clocks);
  $('clockW').classList.toggle('hidden', !show);
  $('clockB').classList.toggle('hidden', !show);
  if (!show) return;
  for (const c of ['w', 'b']) {
    const el = $(c === 'w' ? 'clockW' : 'clockB');
    const t = game.clocks[c];
    const txt = Clock.fmtClock(t);
    if (el.textContent !== txt) el.textContent = txt;
    el.classList.toggle('warn', t <= 30 && t > 15 && !game.over);
    el.classList.toggle('low', t <= 15 && !game.over);
    el.classList.toggle('running', Clock.runningSide() === c);
  }
}

function updateUI(turnOverride, moving) {
  if (!game) return;
  const turn = turnOverride || game.state.turn;
  const checked = !game.over && !moving && Chess.inCheck(game.state.board, turn);
  // each commander's line says what they are doing now, or who they are
  const name = (c) => (quest && human[c] ? 'You' : puzzle ? (human[c] ? 'You' : 'The position') : mode === 'pvp' ? (c === 'w' ? 'First player' : 'Second player') : human[c] ? 'You' : mode === 'online' ? (foeAway ? `${foeName()}, away` : foeName()) : `AI, ${levelName()}`);
  const doing = (c) => {
    if (game.over) return game.over.winner === c ? 'Victorious' : name(c);
    if (thinking && thinking.side === c) return thinking.text;
    if (c !== turn || moving) return name(c);
    return checked ? 'In check' : human[c] ? (mode === 'pvp' ? 'To move' : 'Your move') : mode === 'online' && !puzzle && !quest && !foeAway ? `${foeName()} is thinking` : name(c);
  };
  for (const c of ['w', 'b']) {
    const plate = $(c === 'w' ? 'cardW' : 'cardB'), role = $(c === 'w' ? 'roleW' : 'roleB'), text = doing(c);
    plate.classList.toggle('active', game.over ? game.over.winner === c : turn === c);
    plate.classList.toggle('check', checked && turn === c);
    plate.classList.toggle('busy', !!thinking && thinking.side === c);
    if (role.textContent !== text) role.textContent = text;
    plate.title = `${FACTION[c]}: ${name(c)}`;
  }

  const order = 'qrbnp';
  for (const [id, c] of [['capW', 'w'], ['capB', 'b']]) {
    const el = $(id), arr = game.captured[c], n = Number(el.dataset.n || 0);
    if (n === arr.length) continue;
    const fresh = arr.length === n + 1 ? arr[arr.length - 1] : null; // the newest trophy pops in
    el.innerHTML = [...order].map((t) => {
      const k = arr.filter((x) => x === t).length;
      return k ? `<span class="grp">${Array.from({ length: k }, (_, i) => (t === fresh && i === k - 1 ? pieceIcon(t).replace('"pc"', '"pc new"') : pieceIcon(t))).join('')}</span>` : '';
    }).join('');
    el.dataset.n = arr.length;
    el.setAttribute('aria-label', arr.length ? `Captured: ${arr.map((t) => ROLE_NAMES[t]).join(', ')}` : 'No captures');
  }

  const st = displayedState();
  let mat = 0;
  for (const p of st.board) if (p) mat += (p.c === 'w' ? 1 : -1) * VAL[p.t];
  $('advW').textContent = mat > 0 ? `+${mat}` : '';
  $('advB').textContent = mat < 0 ? `+${-mat}` : '';
  hallMood.balance(titleOpen() ? 0 : mat / 9); // the windows of the army that is ahead burn brighter

  renderLog();
  const op = !puzzle && game.startFen === START_FEN && game.sans.length ? openingName(game.sans) : null;
  $('openingName').classList.toggle('hidden', !op);
  if (op && $('openingName').dataset.op !== op) {
    $('openingName').dataset.op = op;
    const note = openingNote(op);
    $('openingName').innerHTML = `<span class="on">${esc(op)}</span>${note ? `<span class="od">${esc(note)}</span>` : ''}`;
  }
  syncHintCard();

  $('btnUndo').disabled = game.timeline.length <= 1 || busy || !!puzzle || !!(quest && quest.result) || mode === 'ai-ai' || mode === 'online';
  $('btnHint').disabled = !canAct() || !!puzzle || mode === 'online';
  document.body.classList.toggle('online', mode === 'online' && !puzzle && !quest);
  document.body.classList.toggle('reviewing', viewPly !== null || !!game.over);
  const activePly = viewPly !== null ? viewPly : game.sans.length;
  $('btnStepStart').disabled = activePly <= 0;
  $('btnStepPrev').disabled = activePly <= 0;
  $('btnStepNext').disabled = activePly >= game.sans.length;
  $('btnStepLive').disabled = viewPly === null;
  $('moveInput').disabled = !canAct();
  updateClocksUI();
  if (game.analysis) { $('evalChart').innerHTML = chartSVG(game.analysis, activePly); renderStepCard(); }
  $('btnStepPlay').disabled = game.timeline.length < 2 || busy;
  updateTide();
}

// The summary of a finished war can be opened again after it was put away
const canShowResults = () => !!game && !!game.over && !puzzle && !busy && !!(quest ? quest.result : game.over.type !== 'left');
function showResults() {
  if (!canShowResults()) return;
  exitReview();
  if (quest) { showQuestResult(); return; }
  $('overModal').classList.remove('hidden');
  $('btnRematch').focus({ preventScroll: true });
}

// SAN with the piece letter as an army-coloured figure, captures and checks marked
function figurine(san) {
  const m = /^([KQRBN])(.*)$/.exec(san);
  let s = m ? `${pieceIcon(m[1].toLowerCase())}${m[2]}` : san;
  s = s.replace('x', '<span class="x">x</span>').replace(/([+#])$/, '<span class="ck">$1</span>');
  return `<span class="sn">${s}</span>`;
}

function renderLog() {
  const log = $('moveLog');
  const activePly = viewPly !== null ? viewPly : game.sans.length;
  const SHOWN = ['book', 'best', 'inaccuracy', 'mistake', 'blunder']; // the rest stay unmarked in the list
  const cell = (ply, cls) => {
    const san = game.sans[ply - 1];
    const a = markAt(ply);
    const q = a && SHOWN.includes(a.quality) ? a.quality : null;
    const tip = q ? `${QUALITY[q].label}${a.bestSan && !a.isBest && q !== 'book' ? ' · best was ' + a.bestSan : ''}` : '';
    const mark = q ? `<i class="mk q-${q}" title="${tip}">${QUALITY[q].glyph}</i>` : '';
    const label = `${game.descs[ply - 1] || san}${a ? '. ' + QUALITY[a.quality].label : ''}`;
    return `<button type="button" class="ply ${cls}${activePly === ply ? ' active' : ''}" data-ply="${ply}" aria-label="${label.replace(/"/g, '&quot;')}">${figurine(san)}${mark}</button>`;
  };
  // games from a set-up position (War Council puzzles) keep that position's move number and may
  // start with Black to move
  const fenParts = game.startFen.split(' ');
  const base = Number(fenParts[5]) || 1;
  const off = fenParts[1] === 'b' ? 1 : 0;
  let html = '';
  for (let v = 0; v < game.sans.length + off; v += 2) {
    const wi = v - off; // index into sans of this row's White move (-1: Black started)
    const wCell = wi >= 0 ? cell(wi + 1, 'w') : '<span>…</span>';
    const bCell = game.sans[wi + 1] ? cell(wi + 2, 'b') : '<span></span>';
    html += `<li><span class="n" aria-hidden="true">${base + v / 2}.</span>${wCell}${bCell}</li>`;
  }
  if (log.dataset.html !== html) {
    log.innerHTML = html;
    log.dataset.html = html;
    log.classList.toggle('long', log.scrollHeight > log.clientHeight + 4);
    if (viewPly === null) log.scrollTop = log.scrollHeight;
  }
}

// ================================================================ clocks
function tickClocks() {
  if (!game || !game.clocks || game.over) return;
  if (!$('startModal').classList.contains('hidden')) return;
  Clock.settle(game.clocks);
  updateClocksUI();
  const side = Clock.runningSide();
  if (!side) return;
  const left = game.clocks[side];
  // tick the last ten seconds, only on a clock a person is playing (never on the AI's)
  if (left <= 10 && left > 0 && human[side]) {
    const sec = Math.ceil(left);
    if (sec !== lastClockTickSec) { lastClockTickSec = sec; sfx.tick(); }
  }
  if (left <= 0) {
    if (mode === 'online') {
      if (!human[side]) return; // the opponent's own clock decides, and their game says so
      net.set({ end: 'timeout' });
    }
    sfx.flag();
    const winner = Chess.opp(side);
    const st = Chess.hasMatingMaterial(game.state.board, winner)
      ? { over: true, type: 'timeout', winner }
      : { over: true, type: 'timeout-draw' };
    stopBackgroundWork();
    finishGame(st);
  }
}
// also runs while the tab is in the background, where animation frames stop
setInterval(tickClocks, 250);

// ================================================================ playing online
// online.js keeps both players' halves of the match in step; here they meet the board. Everything the
// opponent did is read from their latest state when the board is free, so nothing depends on timing.
let foeAway = false, awaySince = 0;
const foeName = () => (net.match && net.match.vsName) || 'Your opponent';

// Both players are in: the war begins on both screens
function startOnline(m) {
  for (const id of ['startModal', 'overModal', 'warMenu', 'recordsModal', 'councilModal', 'mapModal', 'questModal', 'keysModal', 'copyModal']) $(id).classList.add('hidden');
  closeSettings();
  leavePuzzleState();
  mode = 'online';
  clockType = m.clock;
  foeAway = false; awaySince = 0;
  browse(false);
  newGame();
  toast(`You lead ${FACTION[m.side].replace('The', 'the')}`, m.side === 'w' ? 'holy' : 'dark', `Against ${m.vsName || 'your opponent'}, ${CLOCK_WORDS[m.clock]}`);
  if (document.hidden) setTabAlert(true, 'The war begins');
}

// A move is being played: my own goes out to the opponent, theirs brings their clock along
function tellMove(move, mover) {
  const m = net.match, mv = m.mv + encodeMove(move);
  if (human[mover]) {
    net.set({ mv, ck: game.clocks ? game.clocks[mover] : null });
    saveGame(); // sent is sent, even if the page closes before the move has played out
  } else {
    const f = net.foe;
    if (game.clocks && f && f.ck !== null && f.mv === mv) game.clocks[mover] = f.ck;
    net.set({ mv });
  }
}

function pumpOnline() {
  if (mode !== 'online' || !game || puzzle || quest || !net.match || titleOpen()) return;
  const m = net.match, f = net.foe;
  if (game.over) {
    if (f && f.rm && f.id === m.id && !m.rm && !game.rematchAsked) { game.rematchAsked = true; toast(`${foeName()} wants a rematch`, 'info'); }
    syncRematch();
    tryRematch();
    return;
  }
  if (busy) return;
  const same = f && f.id === m.id ? f : null;
  // the next move this board has not seen: the opponent's, or one of mine from before a reload
  const ahead = [same && same.mv, m.log].find((s) => s && s.length > m.mv.length && s.startsWith(m.mv));
  if (ahead) {
    const move = findMove(legal, ahead.slice(m.mv.length, m.mv.length + 3));
    if (move) commitMove(move);
    return;
  }
  if (!same) return;
  const mine = humanSide(), lost = Chess.opp(mine);
  let end = null;
  if (same.end === 'resign') end = { over: true, type: 'resign', winner: mine };
  else if (same.end === 'timeout') end = Chess.hasMatingMaterial(game.state.board, mine) ? { over: true, type: 'timeout', winner: mine } : { over: true, type: 'timeout-draw' };
  else if (m.dr && same.ac === m.dr) end = { over: true, type: 'agreement' };
  if (end) {
    if (viewPly !== null) exitReview({ instant: true });
    if (same.end === 'timeout' && game.clocks) game.clocks[lost] = 0;
    stopBackgroundWork();
    finishGame(end);
    return;
  }
  if (same.dr > m.seen) {
    net.set({ seen: same.dr });
    if (same.mv === m.mv) {
      $('drawOfferText').textContent = `${foeName()} offers a draw.`;
      $('drawOfferBanner').classList.remove('hidden');
      announce(`${foeName()} offers a draw.`);
    }
  }
  if (m.dr && same.dn === m.dr && m.answered !== m.dr) { m.answered = m.dr; toast('Draw declined', 'info', `${foeName()} fights on`); }
}

function syncRematch() {
  const m = mode === 'online' && !puzzle && !quest ? net.match : null, f = m && net.foe;
  $('btnRematch').disabled = !!m && m.rm;
  $('btnRematch').textContent = !m ? 'Rematch' : m.rm ? (f ? 'Waiting for them…' : 'They have left') : f && f.rm ? 'Accept the rematch' : 'Rematch';
}

function onlineChanged() {
  if (titleOpen()) syncLobby();
  pumpOnline();
}

// Is the opponent still there? Short gaps are normal, so only a lasting one is mentioned.
function watchFoe() {
  if (!net.match) return;
  const here = !titleOpen() && mode === 'online' && !puzzle && !quest;
  net.set({ away: !here });
  if (!here) return;
  const f = net.foe, gone = !f || f.id !== net.match.id || f.away;
  if (!gone) awaySince = 0; else if (!awaySince) awaySince = performance.now();
  const away = gone && performance.now() - awaySince > 4000;
  if (away !== foeAway) {
    foeAway = away;
    if (game && !game.over) toast(`${foeName()} is ${away ? 'away' : 'back'}`, 'info', away ? 'The game waits for them' : undefined);
    updateUI();
  }
  pumpOnline();
}
setInterval(watchFoe, 500);

// ================================================================ title screen
// Two pages over the living hall: the menu, and the four windows where a game is set up. The camera
// has a place of its own for each, and on the second it moves with the chosen window.
let titlePage = 'home';
function showTitlePage(page) {
  titlePage = page;
  $('pgHome').classList.toggle('hidden', page !== 'home');
  $('pgPlay').classList.toggle('hidden', page !== 'play');
  $('pgLobby').classList.toggle('hidden', page !== 'lobby');
  browse(page === 'lobby');
  aimTitleCam();
}
function aimTitleCam() { titleCam.go(titlePage === 'home' ? 'home' : mode === 'online' ? 'pvp' : mode); }

let behind = null; // the terms of the war behind the title screen, kept while others are looked at
function openTitle({ back = false } = {}) {
  canReturn = back;
  behind = back ? { mode, level, clockType } : null;
  if (mode === 'pvp') mode = 'online'; // the Two Warlords window
  checkSavedGame();
  syncStartModalControls();
  disarmBegin();
  closeSettings();
  showTitlePage('home');
  $('startModal').classList.remove('hidden');
  ($('btnResume').classList.contains('hidden') ? $('btnPlay') : $('btnResume')).focus({ preventScroll: true });
}
// Leaving a war for the title screen keeps it where it is; Continue comes back to it
function leaveForTitle() {
  if (quest) { leaveQuest(); return; }
  if (puzzle) { leavePuzzle(); return; }
  stopBackgroundWork();
  if (game) { Clock.stop(game.clocks); saveGame(); }
  if (mode === 'online' && game && game.over) leaveRoom();
  openTitle({ back: !!game && !game.over });
}

function syncStartModalControls() {
  const lb = document.querySelector(`#difficulty button[data-level="${level}"]`);
  $('levelHint').textContent = lb ? `${lb.title}. About ${LEVEL_ELO[level] || '?'} Elo.` : '';
  refreshStartBadges();
  for (const [row, key, val] of [['.windows', 'mode', mode], ['#difficulty', 'level', level]]) {
    for (const b of document.querySelectorAll(`${row} button`)) {
      b.classList.toggle('selected', b.dataset[key] === val);
      b.setAttribute('aria-pressed', String(b.dataset[key] === val));
    }
  }
  syncLobby();
}

// ---------------------------------------------------------------- the lobby of Two Warlords
// Create a room or join one from the list, by its code or by an invite link; then both press Ready.
const GAME_URL = 'https://veluthere.github.io/cinder-and-crown/';
let army = prefs.army === 'b' ? 'b' : 'w', lobbyNote = '', foeSeen = false;
const CLOCK_WORDS = { none: 'no clock', rapid: '10 minutes each', blitz: '5 minutes each, plus 3 seconds a move', bullet: '1 minute each, plus 1 second a move' };
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
// The address a friend can open: this page's own when it is on the web, else the game's home (the lobby is the same)
const IN_CLAUDE = !!globalThis.claude || /(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname); // that page may not open connections
const inviteBase = location.protocol === 'https:' && !IN_CLAUDE ? location.origin + location.pathname : GAME_URL;

function openLobby() {
  mode = 'online';
  lobbyNote = '';
  delete $('btnOneScreen').dataset.armed; $('btnOneScreen').textContent = 'Play on this screen instead, taking turns';
  $('lobbyName').value = prefs.name || '';
  setName(prefs.name || '');
  showTitlePage('lobby');
  syncLobby();
  if (!touchMQ.matches) (prefs.name ? $('btnCreateRoom') : $('lobbyName')).focus({ preventScroll: true });
}
function syncLobby() {
  const two = mode === 'online';
  for (const id of ['difficulty', 'clockRow']) $(id).classList.toggle('hidden', two);
  $('lobbyIntro').classList.toggle('hidden', !two);
  if (!beginArmed) $('btnBegin').textContent = two ? 'Enter the lobby' : 'Begin';
  if (titlePage !== 'lobby') return;

  const room = net.room, foe = room && room.foe, down = net.status === 'none';
  $('lobbyBrowse').classList.toggle('hidden', !!room);
  $('lobbyRoom').classList.toggle('hidden', !room);
  $('lobbyOffline').classList.toggle('hidden', !down);
  $('btnLobbyBack').lastChild.textContent = room ? 'Leave the room' : 'Back';
  const lit = (sel, key, val) => { for (const b of document.querySelectorAll(sel)) { b.classList.toggle('selected', b.dataset[key] === val); b.setAttribute('aria-pressed', String(b.dataset[key] === val)); } };
  if (!room) {
    foeSeen = false;
    lit('#lobbyArmy button', 'army', army);
    lit('#lobbyClock button', 'clock', clockType);
    for (const id of ['btnCreateRoom', 'btnJoinCode']) $(id).disabled = down;
    setText('lobbyLine', lobbyNote);
    const list = net.rooms, html = list.map((r) => `<li><span><b>${esc(r.name || 'A warlord')}</b> <span>You lead ${FACTION[Chess.opp(r.side)].replace('The', 'the')}, ${CLOCK_WORDS[r.clock]}</span></span><button class="btn" data-join="${esc(r.code)}">Join</button></li>`).join('');
    if ($('roomList').dataset.html !== html) { $('roomList').dataset.html = html; $('roomList').innerHTML = html; }
    setText('roomsLine', list.length ? '' : down ? 'The lobby can’t be reached.' : net.status === 'ok' ? 'No rooms are open right now. Create one, and it shows up here for others.' : 'Connecting to the lobby…');
    return;
  }
  setText('roomCode', room.code);
  $('btnReady').disabled = !foe;
  $('btnReady').textContent = room.ready ? 'Not ready' : 'Ready';
  for (const c of ['w', 'b']) {
    const seat = $(c === 'w' ? 'seatW' : 'seatB'), mine = !room.finding && room.mySide === c, who = mine ? { name: prefs.name || 'You', ready: room.ready } : room.finding ? null : foe;
    seat.classList.toggle('taken', !!who); seat.classList.toggle('ready', !!who && who.ready);
    setText(`${seat.id}Name`, who ? `${who.name || 'A warlord'}${mine && prefs.name ? ' (you)' : ''}` : 'Empty seat');
    setText(`${seat.id}State`, who ? (who.ready ? 'Ready' : 'Not ready') : room.finding ? 'Looking for the room…' : 'Waiting for a player');
  }
  $('roomTerms').classList.toggle('hidden', !room.host);
  $('btnSwapSeats').classList.toggle('hidden', !room.host);
  if (room.host) lit('#roomClock button', 'clock', room.clock);
  const saved = readSave(), warn = saved && saved.sans && saved.sans.length >= 2 ? ' Starting replaces your unfinished game.' : '';
  setText('roomLine', room.finding ? (down ? 'The lobby can’t be reached.' : 'Looking for the room…')
    : !foe ? 'Send your friend the invite link or the code, or let them pick your room from the list.'
    : `${room.host ? '' : `Clock: ${CLOCK_WORDS[room.clock]}. `}${room.ready ? `Waiting for ${foe.name || 'the other player'} to be ready.` : 'The game starts when you are both ready.'}${warn}`);
  if (foe && !foeSeen) { sfx.select(); announce(`${foe.name || 'A player'} is in the room.`); if (document.hidden) setTabAlert(true, 'A player joined'); }
  foeSeen = !!foe;
}
$('lobbyName').addEventListener('input', () => { prefs.name = cleanName($('lobbyName').value).trim(); savePrefs(); setName(prefs.name); syncLobby(); });
$('btnCreateRoom').onclick = () => { unlockAudio(); sfx.select(); lobbyNote = ''; Object.assign(prefs, { army }); savePrefs(); createRoom({ side: army, clock: clockType }); };
const enterRoom = (code) => { unlockAudio(); sfx.select(); lobbyNote = ''; joinRoom(code); };
$('joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = cleanCode($('joinCode').value);
  if (code.length === 5) enterRoom(code); else { lobbyNote = 'A room code has five letters or digits.'; syncLobby(); }
});
$('joinCode').addEventListener('input', () => { $('joinCode').value = cleanCode($('joinCode').value); });
$('roomList').addEventListener('click', (e) => { const b = e.target.closest('[data-join]'); if (b) enterRoom(b.dataset.join); });
$('btnInvite').onclick = () => { const { code } = net.room; copyText(`${inviteBase}#room-${code}`, 'Invite link'); };
$('btnReady').onclick = () => { unlockAudio(); sfx.select(); if (net.room) setReady(!net.room.ready); };
$('btnSwapSeats').onclick = () => { sfx.select(); if (net.room) setTerms({ side: Chess.opp(net.room.mySide) }); };
for (const b of document.querySelectorAll('#lobbyArmy button')) b.onclick = () => { army = b.dataset.army; sfx.select(); syncLobby(); };
for (const b of document.querySelectorAll('#lobbyClock button')) b.onclick = () => { clockType = b.dataset.clock; sfx.select(); syncLobby(); };
for (const b of document.querySelectorAll('#roomClock button')) b.onclick = () => { sfx.select(); setTerms({ clock: b.dataset.clock }); };
$('btnLobbyBack').onclick = () => { if (net.room) { leaveRoom(); return; } showTitlePage('play'); syncStartModalControls(); $('btnBegin').focus({ preventScroll: true }); };
$('btnOneScreen').onclick = (e) => {
  unlockAudio();
  const saved = readSave(), b = e.currentTarget;
  if (saved && saved.sans && saved.sans.length >= 2 && !b.dataset.armed) { // the first click only asks
    b.dataset.armed = '1'; b.textContent = 'This replaces your unfinished game. Press again to start';
    return;
  }
  browse(false); leaveRoom(); mode = 'pvp'; $('startModal').classList.add('hidden'); newGame();
};
if (IN_CLAUDE) $('lobbyOffline').textContent = `This page can’t go online. To play somebody on another computer, both open ${GAME_URL.slice(8)}`;
// an invite link: the page's address ends in #room- and the code
function openInvite() {
  const m = /^#room-([A-Za-z0-9]{5})$/.exec(location.hash);
  if (!m || !titleOpen()) return;
  history.replaceState(null, '', location.pathname + location.search);
  openLobby();
  joinRoom(m[1]);
}
addEventListener('hashchange', openInvite);

function bindChoice(selector, apply) {
  document.querySelectorAll(selector).forEach((b) => b.addEventListener('click', () => {
    apply(b);
    syncStartModalControls();
    sfx.select();
  }));
}
bindChoice('.window', (b) => { mode = b.dataset.mode; disarmBegin(); aimTitleCam(); });
bindChoice('#difficulty button', (b) => { level = b.dataset.level; });
bindChoice('#clockRow button', (b) => { clockType = b.dataset.clock; });
const openMuster = () => {
  unlockAudio(); sfx.select();
  showTitlePage('play'); $('btnBegin').focus({ preventScroll: true });
};
$('btnPlay').onclick = openMuster;
$('btnMusterBack').onclick = () => { disarmBegin(); showTitlePage('home'); $('btnPlay').focus({ preventScroll: true }); };

function closeStartModal() {
  $('startModal').classList.add('hidden');
  if (game && !game.over && !busy) Clock.run(game.clocks, game.state.turn);
}
// Beginning a war replaces the saved one, so with an unfinished war on file the first click asks
let beginArmed = null;
function disarmBegin() {
  clearTimeout(beginArmed); beginArmed = null;
  $('beginNote').classList.add('hidden');
  syncLobby();
}
$('btnBegin').onclick = () => {
  unlockAudio();
  if (mode === 'online') { Object.assign(prefs, { mode }); savePrefs(); openLobby(); return; }
  const saved = readSave();
  if (saved && saved.sans && saved.sans.length >= 2 && !beginArmed) {
    $('btnBegin').textContent = 'Begin anyway';
    $('beginNote').classList.remove('hidden');
    beginArmed = setTimeout(disarmBegin, 5000);
    return;
  }
  disarmBegin();
  series.level = null;
  Object.assign(prefs, { mode, level, clockType });
  savePrefs();
  $('startModal').classList.add('hidden');
  newGame();
};
$('btnResume').onclick = () => {
  unlockAudio();
  if (canReturn) {
    if (behind) ({ mode, level, clockType } = behind);
    if (mode === 'online' && !net.match) { resumeSavedGame(); return; } // left it to wait for another game
    closeStartModal(); updateUI(); maybeAI();
  } else resumeSavedGame();
};

// War menu: Escape with nothing selected pauses the war. Against the AI, on your own turn, your clock stops.
let warPaused = false, wmResignArmed = null;
function disarmWmResign() {
  clearTimeout(wmResignArmed); wmResignArmed = null;
  $('wmResign').firstChild.textContent = 'Resign';
  $('wmResign').classList.remove('armed');
}
function openWarMenu() {
  if (!game || busy && game.over) return false;
  const vsAI = mode === 'ai-w' || mode === 'ai-b';
  warPaused = !!(game.clocks && vsAI && human[game.state.turn] && !busy && Clock.runningSide());
  if (warPaused) { Clock.stop(game.clocks); updateClocksUI(); }
  const running = game.clocks && Clock.runningSide();
  const over = !!game.over, solving = !!puzzle;
  $('warMenuTitle').textContent = over ? 'The war is over' : solving ? 'Puzzle' : running && !warPaused || mode === 'online' && !quest ? 'Menu' : 'Paused';
  $('wmResumeText').textContent = over ? 'Look at the board' : 'Resume';
  $('warMenuSub').textContent = quest ? `${quest.b.title}. ${Camp.goalText(quest.b)}.` : solving ? 'Find the move you missed.'
    : `${over ? 'It ended on move' : 'Move'} ${Math.floor(Math.max(0, game.sans.length - (over ? 1 : 0)) / 2) + 1}${over ? '.' : warPaused ? '. Your clock is stopped.' : running ? '. The clock keeps running.' : '.'}`;
  $('wmResults').classList.toggle('hidden', !canShowResults());
  $('wmResign').classList.toggle('hidden', over || solving || mode === 'ai-ai');
  $('wmDraw').classList.toggle('hidden', over || solving || mode === 'ai-ai' || !!quest);
  $('wmDraw').disabled = drawPending || busy;
  $('wmResign').disabled = busy;
  $('btnCopyPgn').classList.toggle('hidden', !game.sans.length);
  $('wmNewText').textContent = quest ? 'War map' : 'Main menu';
  $('wmNewSub').textContent = over || quest || solving ? '' : 'Your game is saved';
  disarmWmResign();
  closeSettings();
  $('warMenu').classList.remove('hidden');
  $('wmResume').focus();
  return true;
}
function closeWarMenu() {
  if ($('warMenu').classList.contains('hidden')) return;
  $('warMenu').classList.add('hidden');
  disarmWmResign();
  if (warPaused && game && !game.over && game.clocks) Clock.run(game.clocks, game.state.turn);
  warPaused = false;
  if (mode === 'ai-ai' && !aiThinking) maybeAI();
}
$('wmResume').onclick = () => closeWarMenu();
$('wmSettings').onclick = (e) => openSettings(e.currentTarget);
$('wmKeys').onclick = () => toggleKeys(true);
$('wmNew').onclick = () => { closeWarMenu(); leaveForTitle(); };
$('wmResults').onclick = () => { closeWarMenu(); showResults(); };
$('wmDraw').onclick = () => { closeWarMenu(); offerDraw(); };
$('btnMenu').onclick = () => { unlockAudio(); openWarMenu(); };
$('btnMoves').onclick = () => setLogOpen(!document.body.classList.contains('log-open'));
$('wmResign').onclick = () => {
  if (!wmResignArmed) {
    $('wmResign').firstChild.textContent = 'Resign, really?';
    announce('Press resign again to confirm.');
    $('wmResign').classList.add('armed');
    wmResignArmed = setTimeout(disarmWmResign, 3000);
    return;
  }
  closeWarMenu();
  resign();
};
$('warMenu').addEventListener('click', (e) => { if (e.target === $('warMenu')) closeWarMenu(); });
$('btnAgain').onclick = () => { $('overModal').classList.add('hidden'); leaveForTitle(); };
// Review: close the summary and step through the game from the first move, with the win-chance bar
$('btnReview').onclick = () => {
  $('overModal').classList.add('hidden');
  if (game) inspectPly(game.timeline.length > 2 ? 1 : 0);
  if (!touchMQ.matches) toast('← → step, Space plays', 'info');
};
$('btnRematch').onclick = () => {
  unlockAudio();
  if (mode === 'online') { net.set({ rm: true }); syncRematch(); pumpOnline(); return; }
  $('overModal').classList.add('hidden'); newGame();
};
$('btnSwap').onclick = () => {
  mode = mode === 'ai-w' ? 'ai-b' : 'ai-w';
  prefs.mode = mode; savePrefs();
  $('btnRematch').click();
};
$('btnOverBoard').onclick = () => $('overModal').classList.add('hidden');

// compact review bar: step arrows
$('btnReviewPrev').onclick = () => { if (game && viewPly !== null) inspectPly(viewPly - 1); };
$('btnReviewNext').onclick = () => { if (game && viewPly !== null) inspectPly(viewPly + 1); };

// empty records and puzzle pages: Play goes to the four windows
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-empty-begin]');
  if (!b) return;
  $(b.dataset.emptyBegin).classList.add('hidden');
  openMuster();
});

// ================================================================ toolbar
$('btnUndo').onclick = undo;
$('btnHint').onclick = askHint;
$('btnFlip').onclick = () => {
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  faceSide(Math.cos(sph.theta) > 0 ? 'b' : 'w');
};

const SPEEDS = [[1, 'Speed 1×'], [2, 'Speed 2×'], [0.5, 'Slow-mo']];
let speedIdx = Number.isInteger(prefs.speedIdx) && prefs.speedIdx >= 0 && prefs.speedIdx < 3 ? prefs.speedIdx : 0;
function applySpeed() {
  fx.speed = SPEEDS[speedIdx][0] * (prefs.reducedMotion ? 2.5 : 1);
  for (const b of document.querySelectorAll('#speedSeg button')) {
    const on = Number(b.dataset.speed) === speedIdx;
    b.classList.toggle('toggled', on);
    b.setAttribute('aria-pressed', String(on));
  }
}
for (const b of document.querySelectorAll('#speedSeg button')) {
  b.onclick = () => { speedIdx = Number(b.dataset.speed); prefs.speedIdx = speedIdx; savePrefs(); applySpeed(); };
}

$('btnActionCam').onclick = () => {
  prefs.actionCam = prefs.actionCam === false; savePrefs();
  applyMotionPrefs();
  sfx.select();
};

// The view from above: the camera rises until it looks straight down, and each piece shows its sign
function toggleTactical() {
  overhead = !overhead;
  $('btnTactical').classList.toggle('toggled', overhead);
  $('btnTactical').setAttribute('aria-pressed', String(overhead));
  Object.assign(playView, overhead ? VIEWS.above : restView);
  controls.minPolarAngle = overhead ? 0.005 : 0.12;
  applyMotionPrefs(); // the action camera rests while the view is from above
  if (game && !titleOpen()) faceSide(nearSide);
  sfx.select();
}
$('btnTactical').onclick = toggleTactical;

// Settings open as a page over the title screen or the war
let settingsFrom = null;
function openSettings(from) {
  settingsFrom = from || null;
  $('settingsPop').classList.remove('hidden');
  $('settingsPop').scrollTop = 0;
  $('btnCloseSettings').focus({ preventScroll: true });
}
function closeSettings() { $('settingsPop').classList.add('hidden'); }
$('btnCloseSettings').onclick = () => { closeSettings(); if (settingsFrom) settingsFrom.focus(); };
$('btnStartSettings').onclick = (e) => { unlockAudio(); openSettings(e.currentTarget); };
// Sound settings are remembered between visits. S mutes everything; the volume slider brings it back.
const paint = (id, v) => { $(id).value = String(v); $(id).style.setProperty('--f', `${v}%`); };
function syncSoundUI() {
  const v = audio.enabled ? Math.round(audio.volume * 100) : 0;
  paint('volSlider', v);
  $('volOut').textContent = v || 'off';
}
if (typeof prefs.volume === 'number') audio.volume = Math.max(0, Math.min(1, prefs.volume));
if (prefs.muted === true) audio.enabled = false; // set before audio starts, so nothing plays at all
syncSoundUI();
function setMuted(on) {
  if (audio.enabled !== on) return;
  setEnabled(!on);
  syncMusicGain();
  prefs.muted = on; savePrefs();
  syncSoundUI();
}
$('volSlider').addEventListener('input', (e) => {
  setMuted(false);
  setVolume(Number(e.target.value) / 100); prefs.volume = audio.volume; savePrefs(); syncSoundUI();
});

// Background music, on by default; it starts with the first click that unlocks audio. All the way
// down on its slider is off.
music.volume = prefs.music === false ? 0 : typeof prefs.musicVol === 'number' ? prefs.musicVol : 0.6;
music.on = music.volume > 0;
onUnlock(() => startMusic());
function syncMusicUI() {
  const v = Math.round(music.volume * 100);
  paint('musicSlider', v);
  $('musicOut').textContent = v || 'off';
}
$('musicSlider').addEventListener('input', (e) => {
  setMusicVolume(Number(e.target.value) / 100);
  if (music.on !== music.volume > 0) setMusicOn(music.volume > 0);
  prefs.musicVol = music.volume; prefs.music = music.on; savePrefs(); syncMusicUI();
});
syncMusicUI();

// On a small screen the move list is a drawer
function setLogOpen(on) {
  document.body.classList.toggle('log-open', on);
  $('btnMoves').classList.toggle('toggled', on);
  $('btnMoves').setAttribute('aria-pressed', String(on));
  if (on) $('moveLog').scrollTop = $('moveLog').scrollHeight;
}

// Low / Medium / High set the picture as a whole. The two heavy ones are what the browser's own
// frame timing would drop first.
const FX_KEYS = ['ao', 'dof', 'reflections', 'mist', 'shafts', 'envReflect', 'stage', 'grade'];
const HEAVY = new Set(['ao', 'dof', 'reflections']);
const DETAIL_NOTE = {
  low: 'For slower computers.',
  balanced: 'Full sharpness, without reflections and soft focus.',
  high: 'Everything on.',
};
const detailLevel = (p) => (p.quality === 'low' ? 'low' : FX_KEYS.every((k) => p[k]) ? 'high' : 'balanced');
function setDetail(d) {
  for (const k of ['cathedral', 'marble', 'guardians']) visuals.prefs[k] = true; // part of the game now, not options
  if (d !== 'low') for (const k of FX_KEYS) visuals.prefs[k] = d === 'high' || !HEAVY.has(k);
  visuals.set('quality', d === 'low' ? 'low' : 'high'); // saves and applies the lot
  resize();
  viewKey = '';
  syncVisualsUI();
}
for (const b of document.querySelectorAll('#detailSeg button')) b.onclick = () => setDetail(b.dataset.detail);
function syncVisualsUI() {
  const d = detailLevel(visuals.prefs);
  for (const b of document.querySelectorAll('#detailSeg button')) {
    b.classList.toggle('toggled', b.dataset.detail === d);
    b.setAttribute('aria-pressed', String(b.dataset.detail === d));
  }
  $('detailNote').textContent = DETAIL_NOTE[d];
}
if (!visuals.prefs.cathedral || !visuals.prefs.marble || !visuals.prefs.guardians) setDetail(detailLevel(visuals.prefs));

function applyMotionPrefs() {
  const r = prefs.reducedMotion, fixed = !!prefs.fixedCam;
  document.body.classList.toggle('reduced-motion', r);
  motion.shake = !r;
  fx.screenFx = !r; // no full-screen flashes or hit-stop freezes with reduced motion
  // Fixed Camera: one viewing angle; the player can't orbit or zoom and the Action Cam stays off
  motion.fixedCam = fixed;
  controls.enableRotate = !fixed;
  controls.enableZoom = !fixed;
  // one steady view, no shaking and the view from above all rest the action camera
  actionCam.enabled = !r && !fixed && !overhead && prefs.actionCam !== false;
  for (const [id, on] of [['btnFixedCam', fixed], ['btnReducedMotion', r], ['btnActionCam', !r && !fixed && prefs.actionCam !== false]]) {
    $(id).classList.toggle('toggled', on);
    $(id).setAttribute('aria-pressed', String(on));
  }
  $('btnActionCam').disabled = r || fixed;
  applySpeed();
  syncVisualsUI();
}
$('btnFixedCam').onclick = () => {
  prefs.fixedCam = !prefs.fixedCam;
  savePrefs();
  applyMotionPrefs();
  // settle on the standard view of the side the camera is nearest to
  if (prefs.fixedCam && $('startModal').classList.contains('hidden')) {
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    faceSide(Math.cos(sph.theta) > 0 ? 'w' : 'b');
  }
};
$('btnReducedMotion').onclick = () => {
  prefs.reducedMotion = !prefs.reducedMotion;
  savePrefs();
  applyMotionPrefs();
};
// A clicked toolbar or panel button gives the keyboard back, so Space hurries a clash instead of
// pressing that button a second time. (Keyboard presses have no pointer, so their focus stays put.)
document.addEventListener('click', (e) => {
  const b = e.detail > 0 && e.target.closest('#tools button, #logPanel button, #slips button');
  if (b && document.activeElement === b) b.blur();
});

// Move log & replay
$('moveLog').addEventListener('click', (e) => {
  const el = e.target.closest('.ply');
  if (el) inspectPly(Number(el.dataset.ply));
});
$('evalChart').addEventListener('click', (e) => {
  if (game && game.analysis) inspectPly(plyFromChart($('evalChart'), e.clientX, game.analysis.evals.length));
});
const stepFrom = () => (viewPly !== null ? viewPly : game.timeline.length - 1);
$('btnBackLive').onclick = () => (canShowResults() ? showResults() : exitReview());
$('btnStepStart').onclick = () => inspectPly(0);
$('btnStepPrev').onclick = () => { if (game) inspectPly(stepFrom() - 1); };
$('btnStepNext').onclick = () => { if (game) inspectPly(stepFrom() + 1); };
$('btnStepLive').onclick = () => exitReview();

// Typed moves (keyboard play)
$('moveForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('moveInput');
  if (!canAct()) return;
  const text = input.value.trim();
  if (!text) return;
  const m = Chess.parseMoveText(game.state, text, legal);
  if (!m) {
    showMoveError(text);
    input.select();
    return;
  }
  input.value = '';
  clearMoveError();
  commitMove(m);
});

// Typed move that isn't legal: say why under the box and suggest real moves
function clearMoveError() {
  $('moveErr').classList.add('hidden');
  $('moveInput').classList.remove('bad');
}
function showMoveError(text) {
  const st = game.state;
  const san = (mv) => Chess.toSAN(st, mv, legal);
  // captures first, then moves toward the centre: e4 / d4 / Nf3 read better than a3 / Nh3
  const score = (mv) => (mv.capSq >= 0 ? 10 : 0) - Math.abs(3.5 - (mv.to & 7)) - Math.abs(3.5 - (mv.to >> 3));
  const list = (arr) => [...arr].sort((a, b) => score(b) - score(a)).slice(0, 4).map((mv) => `<b>${esc(san(mv))}</b>`).join(', ');
  const t = esc(text);
  const sqs = text.toLowerCase().match(/[a-h][1-8]/g) || [];
  const offBoard = /[a-z]\d|[a-h]\d{2,}/i.test(text) && !sqs.length;
  const dest = sqs.length ? sqs[sqs.length - 1] : null;
  const to = dest ? legal.filter((mv) => Chess.sqName(mv.to) === dest) : [];
  let msg;
  if (Chess.inCheck(st.board, st.turn)) msg = `<b>${t}</b> doesn't get your king out of check. Try ${list(legal)}.`;
  else if (offBoard) msg = `<b>${t}</b> isn't on the board. Squares run a1 to h8. Try ${list(legal)}.`;
  else if (to.length) msg = `<b>${t}</b> isn't legal here. Moves to ${dest}: ${list(to)}.`;
  else if (dest) msg = `<b>${t}</b> isn't legal here. Nothing can reach ${dest} this turn. Try ${list(legal)}.`;
  else msg = `<b>${t}</b> isn't a move I understand. Try ${list(legal)} or a square pair like e2e4.`;
  $('moveErr').innerHTML = msg;
  $('moveErr').classList.remove('hidden');
  $('moveInput').classList.add('bad');
  sfx.select && sfx.select();
}
$('moveInput').addEventListener('input', clearMoveError);

// Copying the game, resigning, offering a draw
async function copyText(txt, label) {
  try {
    await navigator.clipboard.writeText(txt);
    toast(`${label} copied`, 'info');
  } catch {
    // clipboard blocked (e.g. inside a sandboxed frame): show the text to copy by hand
    $('copyTitle').textContent = `Copy the ${label.toLowerCase()}`;
    $('copyText').value = txt;
    $('copyModal').classList.remove('hidden');
    $('copyText').focus();
    $('copyText').select();
  }
}
$('btnCopyPgn').onclick = () => {
  if (!game) return;
  const result = !game.over ? '*' : game.over.winner === 'w' ? '1-0' : game.over.winner === 'b' ? '0-1' : '1/2-1/2';
  // a set-up position (War Council puzzle) needs its FEN in the PGN header
  const startFen = game.startFen && game.startFen !== Chess.toFEN(Chess.initialState()) ? game.startFen : undefined;
  copyText(Chess.toPGN(game.sans, { result, startFen }), 'Moves');
};
function resign() {
  if (!game || game.over || busy) return;
  const resigner = mode === 'pvp' ? game.state.turn : human.w ? 'w' : 'b';
  stopBackgroundWork();
  if (mode === 'online' && !quest) net.set({ end: 'resign' });
  if (quest) { finishQuest({ won: false, reason: 'You called the retreat.', stars: [false, false, false] }, { over: true, type: 'resign', winner: Chess.opp(resigner) }); return; }
  finishGame({ over: true, type: 'resign', winner: Chess.opp(resigner) });
};
function offerDraw() {
  if (!game || game.over || busy) return;
  if (mode === 'online') {
    const m = net.match;
    if (!m || m.asked === m.mv.length) return; // one offer a turn
    net.set({ dr: m.dr + 1, asked: m.mv.length });
    toast('Draw offered', 'info', foeAway ? 'They will see it when they are back' : undefined);
    return;
  }
  if (mode === 'pvp') {
    $('drawOfferText').textContent = `${FACTION[game.state.turn]} offers a draw.`;
    $('drawOfferBanner').classList.remove('hidden');
    $('btnAcceptDraw').focus();
    return;
  }
  // The AI accepts a truce when it judges itself clearly worse, or late in a level game (judged in a
  // worker, so the board keeps animating). An early offer in a level position is refused, so a draw
  // can't be taken off a stronger level on move 1 for free rating.
  if (drawPending) return;
  const aiSide = human.w ? 'b' : 'w';
  const g = game, state = game.state;
  drawPending = true;
  updateUI();
  toast('Draw offered', 'info');
  drawChannel.request({ type: 'analyze', items: [{ state, posCounts: { ...game.posCounts } }], timeMs: 300 }, (msg) => {
    if (msg.type !== 'step') return;
    drawPending = false;
    if (game !== g || game.over) return;
    const aiScore = state.turn === aiSide ? msg.result.score : -msg.result.score;
    if (aiScore <= -100 || (aiScore <= 25 && g.sans.length >= 40)) {
      stopBackgroundWork();
      if (busy) { game.pendingDraw = true; updateUI(); return; }
      finishGame({ over: true, type: 'agreement' });
    } else {
      toast('Draw refused', Chess.opp(aiSide) === 'w' ? 'dark' : 'holy', 'The enemy fights on');
          announce('The enemy refuses the draw.');
      updateUI();
    }
  });
}
$('btnAcceptDraw').onclick = () => {
  $('drawOfferBanner').classList.add('hidden');
  if (mode === 'online' && net.match) net.set({ ac: net.match.seen });
  if (game && !game.over) finishGame({ over: true, type: 'agreement' });
};
$('btnDeclineDraw').onclick = () => {
  $('drawOfferBanner').classList.add('hidden');
  if (mode === 'online' && net.match) net.set({ dn: net.match.seen });
  toast('Draw declined', 'info');
};

addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (e.key === 'Escape') {
      const m = openModal();
      if (m && m.contains(e.target)) closeModalByEscape(m);
      else e.target.blur();
    } else if (e.key === 'Tab') {
      const m = openModal();
      if (m) trapFocus(e, m);
    }
    return;
  }
  if (e.key === 'Escape' && !$('settingsPop').classList.contains('hidden')) { $('btnCloseSettings').click(); return; }
  if (e.key === 'Tab' && !$('settingsPop').classList.contains('hidden') && $('settingsPop').contains(e.target)) { trapFocus(e, $('settingsPop')); return; }
  // While a dialog is open only Escape and Tab mean anything: game shortcuts stay off
  const modal = openModal();
  if (modal) {
    if (e.key === '?' && modal.id === 'keysModal') { toggleKeys(false); return; }
    if (e.key === 'Escape') closeModalByEscape(modal);
    else if (e.key === 'Tab') trapFocus(e, modal);
    return;
  }
  if (e.key === 'Escape') {
    if (viewPly !== null) { exitReview(); return; }
    if (!$('hintCard').classList.contains('hidden')) { $('btnHintDismiss').click(); return; }
    if (document.body.classList.contains('log-open')) { setLogOpen(false); return; }
    if (selected < 0 && !premove && !e.repeat && openWarMenu()) return;
    clearPremove();
    clearSelection();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleTactical(); }
  if (e.key.toLowerCase() === 'w' && !e.ctrlKey && !e.metaKey && !e.altKey) setCoach(!prefs.coach);
  if (e.key === '?') { e.preventDefault(); toggleKeys(true); return; }
  if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'h' && !$('btnHint').disabled) { e.preventDefault(); askHint(); }
    if (k === 'r') { e.preventDefault(); $('btnFlip').click(); }
    if (k === 's') { e.preventDefault(); setMuted(audio.enabled); toast(audio.enabled ? 'Sound on' : 'Sound off', 'info'); }
    if (e.key === 'End' && viewPly !== null) { e.preventDefault(); exitReview(); }
  }
  if (e.key === '/' || (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey)) {
    if (!$('moveInput').disabled) { e.preventDefault(); $('moveInput').focus(); }
  }
  if (e.target.closest && e.target.closest('button, [role="slider"]')) return;
  if (e.key === 'ArrowLeft' && game) inspectPly(stepFrom() - 1);
  if (e.key === 'ArrowRight' && game) inspectPly(stepFrom() + 1);
  if (e.key === ' ' && hurryAnimation()) { e.preventDefault(); return; }
  if (e.key === ' ' && game && (viewPly !== null || game.over)) { e.preventDefault(); toggleAutoplay(); }
});

// ---------------------------------------------------------------- dialogs
const MODALS = ['promoModal', 'warMenu', 'keysModal', 'copyModal', 'recordsModal', 'councilModal', 'questModal', 'overModal', 'mapModal', 'startModal'];
function openModal() {
  const id = MODALS.find((m) => !$(m).classList.contains('hidden'));
  return id ? $(id) : null;
}
function closeModalByEscape(modal) {
  switch (modal.id) {
    case 'promoModal': cancelPromotion(); break;
    case 'warMenu': closeWarMenu(); break;
    case 'copyModal': case 'recordsModal': case 'councilModal': case 'keysModal': modal.classList.add('hidden'); break;
    // game over: put the summary away to look at the final position (the menu brings it back)
    case 'overModal': case 'questModal': case 'mapModal': modal.classList.add('hidden'); break;
    // start screen: Escape returns to the war in progress, when there is one to return to
    case 'startModal': if (titlePage === 'lobby') { if (!net.room) $('btnLobbyBack').click(); } else if (titlePage === 'play') $('btnMusterBack').click(); else if (canReturn) $('btnResume').click(); break;
    default: break;
  }
}
// keep keyboard focus inside the open dialog
function trapFocus(e, modal) {
  const items = [...modal.querySelectorAll('button, input, textarea, select, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.disabled && el.offsetParent !== null);
  if (!items.length) { e.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { setTabAlert(false); tickClocks(); }
  else if (!busy) saveGame(); // the time used on the current move survives a reload or a closed tab
});
addEventListener('pagehide', () => { if (!busy) saveGame(); });

// ================================================================ boot
syncPieces(Chess.initialState()); // show the board behind the start screen
applyMotionPrefs();
applyLayout();
addEventListener('resize', () => { viewKey = ''; applyLayout(); });
syncCoachUI();
checkSavedGame();
syncStartModalControls();
onOnline({ start: startOnline, change: onlineChanged, left: (why) => { lobbyNote = why; if (titlePage === 'lobby' && titleOpen()) announce(why); } });
openInvite();
const loopReady = startLoop({
  update: (dt, t) => {
    updateView(dt);
    updateSelectionMotion(dt, t); updateLookMotion(dt, t); updatePromoMotion(dt, t); updateIdleCrowd(dt);
  },
  after: () => { updateRoleBadges(overhead && !titleOpen(), displayedState(), pieces, camera); updateMoveBadge(); },
});
warmEffects(fx, [...pieces.values()]); // compile capture shaders now rather than mid-game
// the first frame is drawn (older scene.js: right away); never wait longer than fifteen seconds
Promise.race([Promise.resolve(loopReady).then(() => new Promise((r) => setTimeout(r, 200))), new Promise((r) => setTimeout(r, 15000))])
  .then(() => $('loading').classList.add('done'));

// What covers the screen decides what shows: a page hides the battle's own lettering, a page along the
// left also moves the hall aside, and the title screen takes the camera and the music.
{
  const pages = [...document.querySelectorAll('.modal')].filter((m) => m.id !== 'promoModal');
  let shot = ''; // the camera's place while a page has it: 'title', 'win-w' or 'win-b'
  const sync = () => {
    const open = pages.filter((m) => !m.classList.contains('hidden'));
    document.body.classList.toggle('page-open', open.length > 0);
    document.body.classList.toggle('side-open', open.some((m) => m.classList.contains('side')));
    fitAt = 0;
    const title = titleOpen(), results = ['overModal', 'questModal'].some((id) => !$(id).classList.contains('hidden'));
    const winner = results && game && game.over ? game.over.winner : null;
    const next = title ? 'title' : winner && !prefs.reducedMotion && !prefs.fixedCam ? `win-${winner}` : '';
    if (next === shot) return;
    const was = shot;
    shot = next;
    if (title) { hallMood.end(null); hallMood.balance(0); aimTitleCam(); titleCam.start(); }
    else if (next) { titleCam.go(next); titleCam.start(); }
    else { titleCam.stop(); if (was !== 'title' && game && !busy) faceSide(nearSide); }
    setMusicScene(title ? 'title' : 'war');
  };
  const mo = new MutationObserver(sync);
  for (const m of pages) mo.observe(m, { attributes: true, attributeFilter: ['class'] });
  sync();
  if (!titleOpen()) setMusicScene('war');
}

// debug handle
window.__cc = {
  stepFrames: (n, dt) => SceneMod.stepFrames(n, dt), scene, renderer, guardians: SceneMod.guardians,
  pieces, fx, camera, controls, actionCam, visuals, Chess,
  net, get mode() { return mode; }, get game() { return game; }, get busy() { return busy; }, get legal() { return legal; },
  click: onSquareClick, commit: (m) => commitMove(m), inspect: inspectPly, undo,
  style: (name) => { ctx.attackStyle = name; }, // force one attack style
  hintFx: showHintFx, premoveFx: showPremoveFx, sweep: (c) => setCameraSide(c, { sweep: true }),
  // load a test position: __cc.load('fen', 'pvp')
  load(fen, m = mode) {
    mode = m;
    human = humanFor(mode);
    $('startModal').classList.add('hidden');
    initGameFromState(Chess.fromFEN(fen));
  },
};
