// Chess clock driven by wall time (performance.now), so it keeps counting accurately while the tab
// is in the background or animations are playing. The clock data itself ({ w, b, inc } in seconds)
// lives on the game object so it can be saved and restored with undo.

export const CLOCK_PRESETS = {
  none: null,
  bullet: { base: 60, inc: 1, label: 'Bullet 1+1' },
  blitz: { base: 300, inc: 3, label: 'Blitz 5+3' },
  rapid: { base: 600, inc: 0, label: 'Rapid 10+0' },
};

let running = null; // 'w' | 'b' | null
let since = 0;
const now = () => performance.now();

export function createClocks(type) {
  const p = CLOCK_PRESETS[type];
  return p ? { w: p.base, b: p.base, inc: p.inc } : null;
}

// Charge elapsed time to the running side
export function settle(clocks) {
  const t = now();
  if (clocks && running) clocks[running] = Math.max(0, clocks[running] - (t - since) / 1000);
  since = t;
}

export function run(clocks, side) {
  settle(clocks);
  running = clocks ? side : null;
}

export function stop(clocks) {
  settle(clocks);
  running = null;
}

export const runningSide = () => running;

// A move was completed by `mover`: add the increment and start the opponent's clock.
export function press(clocks, mover) {
  if (!clocks) return;
  settle(clocks);
  clocks[mover] += clocks.inc || 0;
  running = mover === 'w' ? 'b' : 'w';
}

// One shape throughout: M:SS, and under ten seconds M:SS.s (tenths rounded down, so the readout
// never shows more time than is left)
export function fmtClock(sec) {
  const s = Math.max(0, sec);
  if (s < 10) return `0:0${(Math.floor(s * 10) / 10).toFixed(1)}`;
  const whole = Math.ceil(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
