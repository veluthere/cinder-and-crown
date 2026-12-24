// Sound effects and the hall's ambience. The effects are recordings (audio/fx/*.mp3, rendered offline)
// played with small random changes of pitch and level; until they have loaded, or if they can't be,
// a synthesized version of each effect plays instead.
let ctx = null, master = null, fxBus = null, noiseBuf = null;
const unlockHooks = [];
let ambGain = null, ambFilter = null, ambRunning = false;
let captureWeight = 0; // value of the piece the move now playing captures (see sfx.weigh)

export const audio = { enabled: true, ambient: true, volume: 0.55, pan: 0 }; // pan: where on screen the action is, -1..1

function initCtx() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = audio.enabled ? audio.volume : 0;
    // Only a limiter at the end, for the loudest peaks. (Music and effects once shared one heavy
    // compressor here: each pushed the other down and up again, and it all ran together.)
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -7; limit.knee.value = 4; limit.ratio.value = 20;
    limit.attack.value = 0.003; limit.release.value = 0.14;
    master.connect(limit);
    limit.connect(ctx.destination);
    fxBus = ctx.createGain();
    fxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    queueMicrotask(() => { for (const f of unlockHooks) f(); }); // first sound of the visit: music may begin
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function ac() {
  if (!audio.enabled) return null;
  return initCtx();
}

function startAmbient() {
  if (ambRunning || !ctx) return;
  ambRunning = true;
  if (SAMPLES.has('hall') || loading) { // the recorded hall takes over from the synthesized drone
    loadSamples().then(() => {
      const buf = SAMPLES.get('hall');
      if (!buf) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; src.loop = true; src.loopStart = 0.25; src.loopEnd = 24.25;
      g.gain.value = 0;
      g.gain.setTargetAtTime(1.8, ctx.currentTime, 2);
      src.connect(g); g.connect(ambGain);
      src.start();
      for (const o of [o1, o2, lfo, wind]) o.stop(ctx.currentTime + 4);
      drone.gain.setTargetAtTime(0, ctx.currentTime, 1);
    });
  }
  ambGain = ctx.createGain();
  ambGain.gain.value = audio.ambient && audio.enabled ? 0.14 * ambDuck : 0.0001;

  ambFilter = ctx.createBiquadFilter();
  ambFilter.type = 'lowpass';
  ambFilter.frequency.value = 190;
  ambFilter.Q.value = 1.2;

  const drone = ctx.createGain();
  drone.connect(ambGain);
  // Deep cathedral / cavern fifth drone
  const o1 = ctx.createOscillator();
  o1.type = 'sine'; o1.frequency.value = 55; // A1
  const g1 = ctx.createGain(); g1.gain.value = 0.28;
  o1.connect(g1); g1.connect(ambFilter);

  const o2 = ctx.createOscillator();
  o2.type = 'triangle'; o2.frequency.value = 82.41; // E2
  const g2 = ctx.createGain(); g2.gain.value = 0.11;
  o2.connect(g2); g2.connect(ambFilter);

  // Slow LFO breathing on the drone filter
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.09;
  const lfoG = ctx.createGain(); lfoG.gain.value = 35;
  lfo.connect(lfoG); lfoG.connect(ambFilter.frequency);

  // Soft hearth / distant wind hiss
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuf;
  wind.loop = true;
  const wf = ctx.createBiquadFilter();
  wf.type = 'bandpass'; wf.frequency.value = 320; wf.Q.value = 0.7;
  const wg = ctx.createGain(); wg.gain.value = 0.16;
  wind.connect(wf); wf.connect(wg); wg.connect(drone);

  ambFilter.connect(drone);
  ambGain.connect(master);

  o1.start(); o2.start(); lfo.start(); wind.start();
}

// run fn every time audio is unlocked by a user gesture (background music starts this way)
export function onUnlock(fn) { unlockHooks.push(fn); }
export function unlockAudio() {
  initCtx();
  loadSamples();
  startAmbient();
  syncGain();
  for (const f of unlockHooks) f();
}
// the shared context and master bus, once audio has been unlocked
export function audioGraph() { return ctx && master ? { ctx, master } : null; }
// the hall ambience sits lower while music plays
let ambDuck = 1;
export function setAmbientDuck(k) { ambDuck = k; syncGain(); }

function syncGain() {
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(audio.enabled ? audio.volume : 0, t, 0.04);
  if (ambGain) {
    ambGain.gain.setTargetAtTime(audio.enabled && audio.ambient ? 0.14 * ambDuck : 0.0001, t, 0.25);
  }
}

export function setVolume(v) {
  audio.volume = Math.max(0, Math.min(1, Number(v) || 0));
  syncGain();
}

export function setEnabled(on) {
  audio.enabled = !!on;
  if (on && !ctx) unlockAudio();
  syncGain();
}

export function setAmbient(on) {
  audio.ambient = !!on;
  if (on && audio.enabled && !ctx) unlockAudio();
  syncGain();
}

export function setTension(level = 0) {
  if (!ctx || !ambFilter) return;
  const targetFreq = 180 + Math.max(0, Math.min(1, level)) * 260;
  ambFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.5);
}

// ---------------------------------------------------------------- recorded effects
const NAMES = ['select', 'tick', 'step-w1', 'step-w2', 'step-w3', 'step-b1', 'step-b2', 'step-b3', 'hoof1', 'hoof2', 'hoof3', 'wing1', 'wing2', 'wing3',
  'grind1', 'grind2', 'kingstep1', 'kingstep2', 'glide-w', 'glide-b', 'queen-w', 'queen-b', 'whoosh1', 'whoosh2', 'whoosh3', 'swing1', 'swing2', 'swing3',
  'slash1', 'slash2', 'slash3', 'clang1', 'clang2', 'clang3', 'arrow1', 'arrow2', 'arrow3', 'bolt1', 'bolt2', 'bolt3', 'anvil', 'bell', 'hit-s1', 'hit-s2',
  'hit-m1', 'hit-m2', 'hit-l1', 'hit-l2', 'shatter1', 'shatter2', 'crack1', 'crack2', 'thud', 'rumble', 'fall-rook', 'holy', 'dark', 'charge', 'fire1', 'fire2',
  'zap1', 'zap2', 'serpent', 'dive', 'vow', 'promote', 'blunder', 'flag', 'star', 'dragon-roar', 'dragon-growl1', 'dragon-growl2',
  'gryphon-roar', 'gryphon-growl', 'hall'];
const STINGERS = ['s-victory-w', 's-victory-b', 's-defeat'];
const SAMPLES = new Map(); // name -> AudioBuffer
let loading = null;
export const assetUrl = (file) => (globalThis.__ccAssets && globalThis.__ccAssets[file]) || new URL(`../${file}`, import.meta.url).href;
export async function decodeFile(file) {
  const res = await fetch(assetUrl(file));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}
function loadSamples() {
  if (loading) return loading;
  const todo = [...NAMES.map((n) => [n, `audio/fx/${n}.mp3`]), ...STINGERS.map((n) => [n, `audio/score/${n}.mp3`])];
  const worker = async () => {
    while (todo.length) {
      const [n, file] = todo.shift();
      try {
        const b = await decodeFile(file);
        // some browsers keep the silence an MP3 encoder adds in front: skip to the first sound
        const d = b.getChannelData(0), lim = Math.min(d.length, b.sampleRate * 0.1);
        let i = 0;
        while (i < lim && Math.abs(d[i]) < 0.002) i++;
        b.lead = n === 'hall' ? 0 : Math.max(0, i - 40) / b.sampleRate;
        SAMPLES.set(n, b);
      } catch { /* the synthesized version plays instead */ }
    }
  };
  loading = Promise.all([worker(), worker(), worker(), worker()]);
  return loading;
}
const lastTake = {};
// How sounds share the space. Each belongs to a kind: `low` booms and crashes pile up into mud, so one
// that lands on top of another is softer; of `tone` (chimes, chords), `air` (swings, rushes) and `beast`
// (the guardians) only one is heard at a time. `under` is how far the music steps back (1 = not at all).
const KINDS = {
  low: { names: /^(hit-|thud|rumble|fall-rook|fire|zap|shatter|dark)/, under: 0.6 },
  tone: { names: /^(holy|vow|promote|bell|star|blunder|flag|anvil)/, under: 0.6 },
  theme: { names: /^s-/, under: 0.3 }, // the fanfares at the end of a war
  march: { names: /^(kingstep|grind|queen-|glide-)/, under: 0.9 },
  beast: { names: /^(dragon|gryphon)/, under: 0.55 },
  air: { names: /^(whoosh|swing|dive|charge|serpent)/, under: 0.8 },
  edge: { names: /^(slash|clang|arrow|bolt|crack)/, under: 0.8 },
  step: { names: /./, under: 1 }, // footfalls and interface sounds
};
const kindOf = (name) => Object.keys(KINDS).find((k) => KINDS[k].names.test(name));
const VOICES = 7; // more than this at once and the oldest bows out
let voices = [];
const loudHooks = [];
export const onLoud = (fn) => loudHooks.push(fn); // told (how far to step back, for how long) with each strong sound
function fadeVoice(v, dur) {
  if (v.fading) return;
  v.fading = true;
  v.g.gain.cancelScheduledValues(ctx.currentTime);
  v.g.gain.setTargetAtTime(0, ctx.currentTime, dur / 3);
  try { v.s.stop(ctx.currentTime + dur * 2); } catch { /* already over */ }
}
// Makes room for a sound that starts at t0. Returns how loud it may be: 0 = not at all.
function makeRoom(kind, name, t0) {
  voices = voices.filter((v) => v.end > ctx.currentTime && !v.fading);
  const same = voices.filter((v) => v.kind === kind);
  if (kind === 'beast' && same.some((v) => t0 - v.t0 < 1.6)) return 0; // the first voice has the floor
  if (kind === 'tone' || kind === 'air' || kind === 'beast') for (const v of same) fadeVoice(v, kind === 'air' ? 0.12 : 0.4);
  if (voices.length >= VOICES) fadeVoice(voices.filter((v) => v.kind !== 'theme').reduce((a, b) => (a.t0 < b.t0 ? a : b)), 0.2);
  if (kind === 'low') {
    const n = same.filter((v) => Math.abs(t0 - v.t0) < 0.22).length;
    return n > 2 ? 0 : [1, 0.6, 0.4][n];
  }
  if (kind === 'beast') return voices.some((v) => v.kind === 'theme' || (v.kind === 'tone' && t0 - v.t0 < 1)) ? 0.6 : 1;
  return 1;
}
// A new move begins: what still rings from the last one dies away.
export function settleSounds() {
  if (!ctx) return;
  for (const v of voices) if (v.kind !== 'step' && v.kind !== 'theme') fadeVoice(v, 0.5);
}
// Play a recording. `name` may be a family ("slash" -> slash1..3, never the same take twice running).
// Returns false when it isn't available, so the caller can fall back.
function take(name, { gain = 1, rate = 1, vary = 0.05, delay = 0, pan = audio.pan * 0.55, takes = 0, cut = 0 } = {}) {
  if (!audio.enabled) return true;
  if (takes) {
    let i = 1 + Math.floor(Math.random() * takes);
    if (i === lastTake[name]) i = (i % takes) + 1;
    lastTake[name] = i;
    name += i;
  }
  const buf = SAMPLES.get(name), c = ac();
  if (!buf || !c) return false;
  const t0 = c.currentTime + delay, kind = kindOf(name), room = makeRoom(kind, name, t0);
  if (!room) return true;
  const s = c.createBufferSource(), g = c.createGain();
  s.buffer = buf;
  s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
  g.gain.value = gain * room * (1 - Math.random() * 0.12);
  const length = (cut || buf.duration) / s.playbackRate.value;
  voices.push({ s, g, kind, t0, end: t0 + length });
  if (KINDS[kind].under < 1 && gain * room > 0.35) for (const f of loudHooks) f(KINDS[kind].under, delay + Math.min(1.1, length * 0.45));
  if (cut) { g.gain.setValueAtTime(g.gain.value, t0 + cut); g.gain.setTargetAtTime(0, t0 + cut, 0.12); }
  s.connect(g);
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); p.connect(fxBus); } else g.connect(fxBus);
  s.start(t0, buf.lead || 0);
  return true;
}

function env(g, t0, attack, dur, peak) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + Math.max(0.002, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(attack + 0.01, dur));
}
function tone({ freq = 440, freqEnd, dur = 0.3, type = 'sine', gain = 0.2, attack = 0.005, delay = 0 }) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
  env(g, t0, attack, dur, gain);
  o.connect(g); g.connect(fxBus);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise({ dur = 0.3, type = 'bandpass', freq = 1000, freqEnd, q = 1, gain = 0.2, attack = 0.005, delay = 0 }) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t0);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
  const g = c.createGain();
  env(g, t0, attack, dur, gain);
  s.connect(f); f.connect(g); g.connect(fxBus);
  s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
}

function fall(v) {
  if (v >= 3) { // a piece falls: a deep body blow under the hit
    tone({ freq: 62, freqEnd: 28, dur: 0.5 + v * 0.05, gain: 0.12 + v * 0.025, attack: 0.01 });
    noise({ dur: 0.4 + v * 0.04, type: 'lowpass', freq: 260, freqEnd: 60, gain: 0.1 + v * 0.03, attack: 0.02 });
  }
  if (v >= 5) { // a rook or queen: crumbling stone and ringing armour
    for (let i = 0; i < 6; i++) noise({ dur: 0.09, type: 'bandpass', freq: 500 + Math.random() * 900, q: 2, gain: 0.08, delay: 0.08 + Math.random() * 0.35 });
    tone({ freq: 1270, dur: 0.9, type: 'triangle', gain: 0.018, delay: 0.03 });
  }
  if (v >= 9) { // the queen: a long low toll after the crash
    tone({ freq: 55, dur: 2.2, type: 'sine', gain: 0.16, attack: 0.08, delay: 0.25 });
    tone({ freq: 82.4, dur: 1.8, type: 'triangle', gain: 0.05, attack: 0.1, delay: 0.25 });
  }
}

const synth = {
  select() { tone({ freq: 660, freqEnd: 990, dur: 0.09, gain: 0.06 }); },
  move() {
    noise({ dur: 0.14, type: 'lowpass', freq: 700, gain: 0.25 });
    tone({ freq: 150, freqEnd: 80, dur: 0.16, gain: 0.25 });
  },
  // Every piece type has its own footfall, tinted by its army: bright and metallic for the Holy
  // Kingdom, low and rough for the Dragons.
  movePiece(type, color) {
    const holy = color === 'w';
    if (type === 'p') {
      // light quick march: two soft steps
      noise({ dur: 0.07, type: 'bandpass', freq: holy ? 1500 : 900, q: 1.6, gain: 0.2 });
      noise({ dur: 0.07, type: 'bandpass', freq: holy ? 1300 : 780, q: 1.6, gain: 0.16, delay: 0.085 });
      tone({ freq: holy ? 210 : 160, freqEnd: holy ? 140 : 100, dur: 0.09, gain: 0.14 });
    } else if (type === 'r') {
      // heavy stone bastion: grinding slide, then a deep thud
      noise({ dur: 0.3, type: 'bandpass', freq: 260, freqEnd: 140, q: 0.9, gain: 0.22, attack: 0.12 });
      noise({ dur: 0.24, type: 'lowpass', freq: 380, freqEnd: 120, gain: 0.34, delay: 0.16 });
      tone({ freq: 92, freqEnd: 44, dur: 0.32, gain: 0.36, delay: 0.16 });
    } else if (type === 'n') {
      // galloping hoofbeats (holy) or a beating wing pair (dragon)
      if (holy) {
        [0, 0.08, 0.19].forEach((d, i) => {
          noise({ dur: 0.06, type: 'bandpass', freq: 1100 - i * 120, q: 2.2, gain: 0.2, delay: d });
          tone({ freq: 190 - i * 15, freqEnd: 110, dur: 0.08, gain: 0.16, delay: d });
        });
      } else {
        noise({ dur: 0.18, type: 'bandpass', freq: 500, freqEnd: 1300, q: 1.2, gain: 0.2, attack: 0.08 });
        noise({ dur: 0.2, type: 'bandpass', freq: 450, freqEnd: 1100, q: 1.2, gain: 0.18, attack: 0.08, delay: 0.17 });
        tone({ freq: 120, freqEnd: 80, dur: 0.14, gain: 0.18, delay: 0.3 });
      }
    } else if (type === 'b') {
      // a priest's glide: a small bell (holy) or a hissing ember (dragon)
      noise({ dur: 0.18, type: 'lowpass', freq: 800, gain: 0.14 });
      if (holy) {
        tone({ freq: 880, dur: 0.5, type: 'sine', gain: 0.045, delay: 0.05 });
        tone({ freq: 880 * 2.76, dur: 0.22, type: 'sine', gain: 0.012, delay: 0.05 });
      } else {
        noise({ dur: 0.35, type: 'highpass', freq: 3500, gain: 0.07, attack: 0.05 });
        tone({ freq: 130, freqEnd: 90, dur: 0.22, type: 'sawtooth', gain: 0.05 });
      }
      tone({ freq: 150, freqEnd: 90, dur: 0.14, gain: 0.16 });
    } else if (type === 'q') {
      // the queen sweeps: a rising swell and a chord (holy) or a low growl (dragon)
      noise({ dur: 0.34, freq: 400, freqEnd: 2400, q: 1.5, gain: 0.14, attack: 0.2 });
      if (holy) [523.3, 659.3, 784].forEach((f, i) => tone({ freq: f, dur: 0.6, type: 'triangle', gain: 0.035, attack: 0.03, delay: 0.18 + i * 0.03 }));
      else { tone({ freq: 73.4, dur: 0.6, type: 'sawtooth', gain: 0.08, attack: 0.1, delay: 0.12 }); tone({ freq: 77.8, dur: 0.6, type: 'sawtooth', gain: 0.06, attack: 0.1, delay: 0.12 }); }
      tone({ freq: 140, freqEnd: 70, dur: 0.2, gain: 0.22, delay: 0.3 });
    } else if (type === 'k') {
      // the king: one slow, weighty step with a low regal tone under it
      noise({ dur: 0.22, type: 'lowpass', freq: 480, gain: 0.3 });
      tone({ freq: 118, freqEnd: 56, dur: 0.28, gain: 0.3 });
      tone({ freq: holy ? 196 : 98, dur: 0.9, type: holy ? 'sine' : 'triangle', gain: 0.05, attack: 0.04 });
    } else {
      synth.move();
    }
  },
  // Value of the piece being captured by the move now playing (0 = none): the first impact of the
  // move lands with matching weight, from a crisp knock for a pawn to a crash for a queen.
  weigh(v = 0) { const left = captureWeight; captureWeight = v; return left; },
  fall(v) { fall(v); },
  whoosh(d = 0.35) { noise({ dur: d, freq: 300, freqEnd: 2200, q: 2, gain: 0.25, attack: d * 0.6 }); },
  slash() {
    noise({ dur: 0.22, freq: 4000, freqEnd: 700, q: 3, gain: 0.35, attack: 0.01 });
    tone({ freq: 2400, freqEnd: 1800, dur: 0.25, type: 'triangle', gain: 0.04 });
  },
  impact(big = 1) {
    const v = captureWeight;
    captureWeight = 0; // only the first blow of a capture carries the extra weight
    if (v) big *= 0.8 + 0.05 * v; // a pawn lands a little lighter, a queen much heavier
    tone({ freq: 110 * (big > 1 ? 0.7 : 1), freqEnd: 35, dur: 0.45 * big, gain: 0.55 });
    noise({ dur: 0.35 * big, type: 'lowpass', freq: 1800, freqEnd: 200, gain: 0.45 });
    fall(v);
  },
  holy() {
    [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => tone({ freq: f, dur: 1.4, gain: 0.05, attack: 0.05, delay: i * 0.06 }));
    noise({ dur: 1.2, type: 'highpass', freq: 6000, gain: 0.05, attack: 0.3 });
  },
  dark() {
    tone({ freq: 55, dur: 1.1, type: 'sawtooth', gain: 0.12, attack: 0.25 });
    tone({ freq: 58.3, dur: 1.1, type: 'sawtooth', gain: 0.12, attack: 0.25 });
    noise({ dur: 1, type: 'bandpass', freq: 200, freqEnd: 900, q: 4, gain: 0.15, attack: 0.5 });
  },
  charge(d = 0.6) { noise({ dur: d, freq: 300, freqEnd: 3000, q: 6, gain: 0.12, attack: d * 0.9 }); },
  fire(d = 1.1) {
    noise({ dur: d, type: 'lowpass', freq: 600, freqEnd: 1600, gain: 0.5, attack: 0.08 });
    noise({ dur: d, type: 'bandpass', freq: 2500, q: 0.8, gain: 0.12, attack: 0.05 });
    tone({ freq: 70, freqEnd: 45, dur: d, type: 'sawtooth', gain: 0.1, attack: 0.1 });
  },
  zap() {
    for (let i = 0; i < 4; i++) noise({ dur: 0.12, type: 'highpass', freq: 2000, gain: 0.3, delay: i * 0.07 });
    tone({ freq: 90, freqEnd: 40, dur: 0.6, type: 'square', gain: 0.12 });
  },
  shatter() {
    noise({ dur: 0.5, type: 'highpass', freq: 3000, freqEnd: 1200, gain: 0.18 });
    for (let i = 0; i < 5; i++) tone({ freq: 1800 + Math.random() * 2400, dur: 0.15, type: 'triangle', gain: 0.03, delay: Math.random() * 0.2 });
  },
  rumble(d = 1) { noise({ dur: d, type: 'lowpass', freq: 160, gain: 0.5, attack: d * 0.5 }); },
  // Check: two struck bell tones with a metallic overtone
  check() {
    for (const [f, d] of [[440, 0], [659.3, 0.13]]) {
      tone({ freq: f, dur: 1.1, gain: 0.11, attack: 0.004, delay: d });
      tone({ freq: f * 2.76, dur: 0.45, gain: 0.025, attack: 0.002, delay: d });
      tone({ freq: f * 5.4, dur: 0.18, type: 'triangle', gain: 0.012, attack: 0.002, delay: d });
    }
    noise({ dur: 0.05, type: 'highpass', freq: 5000, gain: 0.04 });
  },
  // Live grade flagged a mistake or blunder: a soft, low falling pair, clearly not a check
  blunder() {
    tone({ freq: 196, freqEnd: 185, dur: 0.32, type: 'triangle', gain: 0.08, attack: 0.02 });
    tone({ freq: 147, freqEnd: 131, dur: 0.6, type: 'triangle', gain: 0.08, attack: 0.02, delay: 0.2 });
  },
  // A clock ran out: a dull wooden knock and a low horn
  flag() {
    noise({ dur: 0.12, type: 'lowpass', freq: 900, gain: 0.35 });
    tone({ freq: 220, freqEnd: 200, dur: 0.15, gain: 0.25 });
    tone({ freq: 110, dur: 1.2, type: 'sawtooth', gain: 0.06, attack: 0.08, delay: 0.12 });
    tone({ freq: 164.8, dur: 1.2, type: 'sawtooth', gain: 0.04, attack: 0.08, delay: 0.12 });
  },
  promote() {
    [392, 523, 659, 784].forEach((f, i) => tone({ freq: f, dur: 0.6, type: 'triangle', gain: 0.08, delay: i * 0.08 }));
  },
  vow() { // castling
    [440, 554.4, 659.3, 880].forEach((f, i) => tone({ freq: f, dur: 0.8, type: 'sine', gain: 0.06, delay: i * 0.04 }));
  },
  tick() { tone({ freq: 920, dur: 0.04, type: 'triangle', gain: 0.05 }); },
  victory() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone({ freq: f, dur: i === 5 ? 1.5 : 0.3, type: 'triangle', gain: 0.1, delay: i * 0.16 }));
  },
  defeat() {
    [392, 349, 311, 262].forEach((f, i) => tone({ freq: f, dur: i === 3 ? 1.6 : 0.45, type: 'sawtooth', gain: 0.06, delay: i * 0.35 }));
  },
};


// ---------------------------------------------------------------- what the game calls
const mute = () => {};
function fallen(v) { // the weight of the piece that falls, on top of the blow
  if (v >= 9) return take('fall-rook', { gain: 1, rate: 0.82, delay: 0.24 }); // the queen: slower and deeper
  if (v >= 5) return take('fall-rook', { gain: 0.8, delay: 0.24 }); // after the blow, not on top of it
  return v >= 3 ? take('thud', { gain: 0.42, rate: 1.15 }) : true;
}
const played = {
  select: () => take('select', { gain: 0.7, pan: 0 }),
  tick: () => take('tick', { gain: 0.5, pan: 0 }),
  move: () => take('kingstep', { takes: 2, gain: 0.6 }),
  movePiece(type, color) {
    const w = color === 'w';
    if (type === 'p') return take(w ? 'step-w' : 'step-b', { takes: 3, gain: 0.8 });
    if (type === 'n') return w ? take('hoof', { takes: 3, gain: 0.85 }) : take('wing', { takes: 3, gain: 0.8 }) && take('step-b', { takes: 3, gain: 0.7, rate: 0.8, delay: 0.16 });
    if (type === 'b') return take(w ? 'glide-w' : 'glide-b', { gain: 0.75 });
    if (type === 'r') return take('grind', { takes: 2, gain: 0.85, rate: w ? 1.04 : 0.9 });
    if (type === 'q') return take(w ? 'queen-w' : 'queen-b', { gain: 0.8 });
    return take('kingstep', { takes: 2, gain: 0.9, rate: w ? 1 : 0.86 });
  },
  fall: (v) => fallen(v),
  whoosh: (d = 0.35) => take('whoosh', { takes: 3, gain: 0.7, rate: Math.max(0.65, Math.min(1.35, 0.42 / d)) }),
  slash: () => take('swing', { takes: 3, gain: 0.7 }) && take('slash', { takes: 3, gain: 0.85, delay: 0.02 }),
  impact(big = 1) {
    const v = captureWeight;
    captureWeight = 0;
    if (v) big *= 0.8 + 0.05 * v;
    const ok = big < 0.85 ? take('hit-s', { takes: 2, gain: 0.8 }) : big < 1.35 ? take('hit-m', { takes: 2, gain: 0.9 }) : take('hit-l', { takes: 2, gain: Math.min(1.15, 0.75 + big * 0.15) });
    if (ok && v) fallen(v);
    if (!ok) captureWeight = v; // the synthesized blow still has to land it
    return ok;
  },
  holy: () => take('holy', { gain: 0.8 }),
  dark: () => take('dark', { gain: 0.85 }),
  charge: (d = 0.6) => take('charge', { gain: 0.65, rate: Math.max(0.8, Math.min(2, 0.85 / d)) }),
  fire: (d = 1.1) => take('fire', { takes: 2, gain: 0.95, rate: d < 1 ? 1.08 : 0.96 }),
  zap: () => take('zap', { takes: 2, gain: 0.9 }),
  shatter: () => take('shatter', { takes: 2, gain: 0.85 }),
  rumble: () => take('rumble', { gain: 0.8 }),
  clang: (g = 1) => take('clang', { takes: 3, gain: 0.8 * g }),
  dive: (g = 1) => take('dive', { gain: 0.75 * g }),
  hoof: () => take('hoof', { takes: 3, gain: 0.4, rate: 1.3, cut: 0.1 }),
  wing: () => take('wing', { takes: 3, gain: 0.8 }),
  anvil: () => take('anvil', { gain: 0.8 }),
  arrow: () => take('arrow', { takes: 3, gain: 0.65 }),
  boltHit: () => take('bolt', { takes: 3, gain: 0.6, vary: 0.1 }),
  serpent: () => take('serpent', { gain: 0.8 }),
  thud: (g = 1) => take('thud', { gain: 0.8 * g }),
  crack: () => take('crack', { takes: 2, gain: 0.65, vary: 0.12 }),
  bellToll: () => take('bell', { gain: 0.6, vary: 0 }),
  dragonRoar: (g = 0.8) => take('dragon-roar', { gain: 0.95 * g, vary: 0.04 }),
  dragonGrowl: () => take('dragon-growl', { takes: 2, gain: 0.55 }),
  gryphonRoar: (g = 0.8) => take('gryphon-roar', { gain: 0.8 * g, vary: 0.04 }),
  gryphonGrowl: () => take('gryphon-growl', { gain: 0.5 }),
  check: () => take('bell', { gain: 0.85, vary: 0, pan: 0 }),
  blunder: () => take('blunder', { gain: 0.8, vary: 0, pan: 0 }),
  flag: () => take('flag', { gain: 0.8, vary: 0, pan: 0 }),
  promote: () => take('promote', { gain: 0.8, vary: 0 }),
  vow: () => take('vow', { gain: 0.75, vary: 0 }),
  star: (n = 0) => take('star', { gain: 0.8, vary: 0, rate: [1, 1.122, 1.335][n] || 1, pan: 0 }),
  victory: (side = 'w') => take(side === 'b' ? 's-victory-b' : 's-victory-w', { gain: 1.0, vary: 0, pan: 0 }),
  defeat: () => take('s-defeat', { gain: 1.0, vary: 0, pan: 0 }),
};
export const sfx = { weigh: synth.weigh };
for (const k of new Set([...Object.keys(played), ...Object.keys(synth)])) {
  if (k === 'weigh') continue;
  const rec = played[k], alt = synth[k] || mute;
  sfx[k] = (...a) => { if (!(rec && rec(...a))) alt(...a); };
}
