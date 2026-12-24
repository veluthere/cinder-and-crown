// Music, made for the game. Each battle suite has three complete pieces in one key, tempo and length: calm,
// march and open battle. Only one is heard at a time; the danger on the board (setIntensity) decides
// which, and they cross over slowly. A quieter theme plays on the title screen.
import { audio, audioGraph, setAmbientDuck, decodeFile, onLoud } from './audio.js';

// every recording starts half a second before its loop point and runs half a second past it
const LOOP_AT = 0.5;
const LOOPS = { title: 66.666667, 'm1-calm': 80.0, 'm1-march': 80.0, 'm1-battle': 80.0, 'm2-calm': 75.0, 'm2-march': 75.0, 'm2-battle': 75.0 }; // seconds
const TITLE = { files: ['title'] };
const MOVEMENTS = [{ files: ['m1-calm', 'm1-march', 'm1-battle'] }, { files: ['m2-calm', 'm2-march', 'm2-battle'] }];

export const music = { on: true, volume: 0.6, intensity: 0, scene: 'title' };
const LEVEL = 0.75; // music bus level at volume 1
const GAIN = 1.5; // sits under the sound effects
let C = null, musicGain = null, duckGain = null, timer = null, cur = null;

function buildGraph() {
  if (C) return true;
  const g = audioGraph();
  if (!g) return false;
  C = g.ctx;
  musicGain = C.createGain();
  musicGain.gain.value = 0;
  // a little less body and bite than the recordings have, where blows and blades live
  const body = C.createBiquadFilter(), bite = C.createBiquadFilter();
  body.type = 'lowshelf'; body.frequency.value = 130; body.gain.value = -3;
  bite.type = 'peaking'; bite.frequency.value = 2600; bite.Q.value = 0.7; bite.gain.value = -3;
  duckGain = C.createGain();
  musicGain.connect(body); body.connect(bite); bite.connect(duckGain); duckGain.connect(g.master);
  return true;
}
function fadeOutBus(out, dur = 0.8) {
  const t = C.currentTime;
  out.gain.cancelScheduledValues(t);
  out.gain.setValueAtTime(out.gain.value, t);
  out.gain.linearRampToValueAtTime(0, t + dur);
  setTimeout(() => out.disconnect(), dur * 1000 + 3000);
}

// ---------------------------------------------------------------- the living score
const cache = new Map(); // file -> Promise<AudioBuffer>; one piece at a time is kept
function loadPiece(piece) {
  for (const f of [...cache.keys()]) if (!piece.files.includes(f) && !(cur && cur.piece.files.includes(f))) cache.delete(f);
  return Promise.all(piece.files.map((f) => {
    if (!cache.has(f)) { const p = decodeFile(`audio/score/${f}.mp3`); p.catch(() => cache.delete(f)); cache.set(f, p); }
    return cache.get(f);
  }));
}
// Which piece a danger of 0..1 calls for. It takes a clear change to move on, so the music never flickers.
const UP = [0.3, 0.68], DOWN = [0.16, 0.46];
function moodFor(i, now) {
  let m = now;
  while (m < 2 && i >= UP[m]) m++;
  while (m > 0 && i < DOWN[m - 1]) m--;
  return m;
}
const MOOD_STAY = 9; // seconds a piece plays before it may give way to a calmer one
let movement = Math.random() < 0.5 ? 0 : 1;
// Fades one recording of the current suite in, at the same bar as the one it takes over from.
function enter(c, mood, t0, time) {
  const v = c.voices[mood], name = c.piece.files[mood];
  if (!v.s) {
    const s = C.createBufferSource(), g = C.createGain();
    s.buffer = c.bufs[mood]; s.loop = true; s.loopStart = LOOP_AT; s.loopEnd = LOOP_AT + LOOPS[name];
    g.gain.value = 0;
    s.connect(g); g.connect(c.out);
    s.start(t0, LOOP_AT + ((t0 - c.started) % LOOPS[name]));
    v.s = s; v.g = g;
  }
  v.g.gain.cancelScheduledValues(t0);
  v.g.gain.setTargetAtTime(1, t0, time / 3);
  c.mood = mood; c.moodAt = t0;
}
function leave(c, mood, time) {
  const v = c.voices[mood];
  if (!v.s) return;
  v.g.gain.cancelScheduledValues(C.currentTime);
  v.g.gain.setTargetAtTime(0, C.currentTime, time / 3);
}
// moves to the piece the board calls for
function followMood(c) {
  if (c.piece === TITLE || !c.bufs || duel || C.currentTime < c.started) return;
  const m = moodFor(music.intensity, c.mood);
  if (m === c.mood || (m < c.mood && C.currentTime - c.moodAt < MOOD_STAY)) return;
  leave(c, c.mood, 3);
  enter(c, m, C.currentTime, m > 1 ? 1.8 : 3);
}
async function startScore(delay) {
  const piece = music.scene === 'title' ? TITLE : MOVEMENTS[movement];
  const out = C.createGain();
  out.gain.value = 0;
  out.connect(musicGain);
  const c = { piece, out, voices: piece.files.map(() => ({ s: null, g: null })), bufs: null, mood: 0, moodAt: 0, started: 0 };
  const old = cur;
  cur = c;
  if (old) stopPiece(old, 1.4); // one piece at a time: the next begins as this one ends
  let bufs;
  try { bufs = await loadPiece(piece); } catch {
    if (cur === c) cur = null; // no music rather than a broken game
    return;
  }
  if (cur !== c) return; // something else was chosen while it loaded
  const t0 = Math.max(C.currentTime + Math.max(0.1, delay), freeAt);
  c.bufs = bufs;
  c.started = t0;
  c.changeAt = t0 + LOOPS[piece.files[0]] * 2 - 1.5;
  enter(c, piece === TITLE ? 0 : moodFor(music.intensity, 0), t0, 0.1);
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(duel ? GAIN * DUEL : GAIN, t0 + 1.6);
}
// While two pieces fight, the music drops back so the blows are heard, and returns once it is over.
const DUEL = 0.45;
let duel = false;
export function setDuel(on) {
  if (duel === !!on) return;
  duel = !!on;
  if (!cur || !cur.bufs) return;
  const g = cur.out.gain, t = C.currentTime;
  const v = g.value;
  g.cancelScheduledValues(t);
  g.setValueAtTime(v, t);
  g.setTargetAtTime(duel ? GAIN * DUEL : GAIN, t, duel ? 0.12 : 0.9);
}
// Each strong sound pushes the music back for as long as it lasts.
let backUntil = 0, backTo = 1;
onLoud((to, dur) => {
  if (!duckGain) return;
  const t = C.currentTime, g = duckGain.gain;
  if (t >= backUntil) backTo = 1;
  backTo = Math.min(backTo, to);
  backUntil = Math.max(backUntil, t + dur);
  g.cancelScheduledValues(t);
  g.setTargetAtTime(backTo, t, 0.035);
  g.setTargetAtTime(1, backUntil, 0.4);
});
// The board calls for calm (0), tension or open battle (1)
export function setIntensity(level) {
  music.intensity = Math.max(0, Math.min(1, Number(level) || 0));
  if (C && cur) followMood(cur);
}
// 'title' on the start screen, 'war' while a game is on
export function setMusicScene(scene) {
  if (music.scene === scene) return;
  music.scene = scene;
  if (scene === 'war') movement = 1 - movement;
  if (C && timer) startScore(0.1);
}
// make room for a fanfare: the music sinks for `dur` seconds, then returns
export function duckMusic(dur = 6, to = 0.12) {
  if (!C) return;
  const g = musicGain.gain, t = C.currentTime;
  duckUntil = t + dur;
  g.cancelScheduledValues(t);
  g.setTargetAtTime(target() * to, t, 0.25);
  setTimeout(applyGain, dur * 1000 + 50);
}
let duckUntil = 0;

let freeAt = 0; // when the last piece has faded out
function stopPiece(c, fade = 0.8) {
  if (c.bufs) freeAt = C.currentTime + fade * 0.8;
  fadeOutBus(c.out, fade);
  for (const { s } of c.voices) { try { if (s) s.stop(C.currentTime + fade + 0.1); } catch { /* not started */ } }
}
function tick() {
  if (!C || !cur) return;
  const now = C.currentTime;
  followMood(cur);
  // a suite plays for about two rounds, then the other one takes over
  if (cur.piece !== TITLE && cur.bufs && !duel && now > cur.changeAt) {
    movement = 1 - movement;
    startScore(0.1);
  }
}
const target = () => (music.on && audio.enabled ? music.volume * LEVEL : 0);
function applyGain() {
  if (!C) return;
  if (C.currentTime >= duckUntil - 0.02) musicGain.gain.setTargetAtTime(target(), C.currentTime, 0.4);
  setAmbientDuck(music.on ? 0.45 : 1);
}

// ---------------------------------------------------------------- controls
export function startMusic() {
  if (!music.on || !audio.enabled || !buildGraph()) return;
  applyGain();
  if (timer) return;
  if (!cur) startScore(0.2);
  timer = setInterval(tick, 200);
}
function stopMusic() {
  if (timer) { clearInterval(timer); timer = null; }
  if (cur && C) stopPiece(cur);
  cur = null;
}
export function setMusicOn(on) {
  music.on = !!on;
  if (on) startMusic(); else { applyGain(); stopMusic(); }
}
export function setMusicVolume(v) { music.volume = Math.max(0, Math.min(1, Number(v) || 0)); duckUntil = 0; applyGain(); }
export function syncMusicGain() { applyGain(); if (audio.enabled) startMusic(); }
