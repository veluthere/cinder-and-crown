// The campaign's war map: one wide stained-glass window. It shows the road from the Holy Kingdom in
// the west to the mountain of the dragons in the east, and it starts dark: every battle won lets the
// light through the panes around it.
const W = 700, H = 440;

// where each battle stands, in the order they are fought
export const PLACES = [[92, 328], [156, 262], [232, 306], [268, 212], [338, 148], [440, 118], [528, 168], [604, 238], [556, 320], [466, 268], [404, 352], [334, 268]];
export const placeStyle = (i) => `left:${(PLACES[i][0] / W * 100).toFixed(2)}%;top:${(PLACES[i][1] / H * 100).toFixed(2)}%`;

// the same window every time: a small seeded generator instead of Math.random
function seeded(n) { return () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; }
const tint = (c, k) => c.map((v) => v * k);
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// The glazier's cartoon: the colour of the glass at each point
const SUN = [118, 92], PEAK = [612, 96];
const hills = (x) => 236 + 20 * Math.sin(x / 74) + 13 * Math.sin(x / 31 + 1) + 26 * Math.max(0, 1 - Math.abs(x - 330) / 120);
const river = (y) => 306 + 26 * Math.sin((y - 210) / 44) + (y - 330) * 0.16;
function glass(x, y) {
  const east = Math.max(0, Math.min(1, (x - 250) / 300));
  const d = Math.hypot(x - SUN[0], y - SUN[1]);
  if (d < 27) return [255, 238, 190];
  if (d < 45) return [246, 190, 74];
  if (y < hills(x) && d < 82) return [142, 188, 255];
  // the mountain in the east, burning at the top
  const flank = (y - PEAK[1]) * 0.62;
  if (y > PEAK[1] && y < 300 && Math.abs(x - PEAK[0]) < flank + 9) {
    if (y < PEAK[1] + 34) return [255, 196, 84];
    const lava = Math.abs(x - PEAK[0] - 16 * Math.sin(y / 21)) < 10;
    return lava ? [255, 118, 36] : y < PEAK[1] + 92 ? [104, 40, 52] : [74, 34, 52];
  }
  if (y < hills(x)) { // the sky, from morning blue to fire
    const high = Math.max(0, 1 - y / 200);
    return east < 0.5 ? mix(mix([92, 146, 240], [34, 74, 176], high), mix([176, 120, 210], [84, 52, 158], high), east * 2)
      : mix(mix([176, 120, 210], [84, 52, 158], high), mix([240, 92, 44], [158, 26, 34], high), east * 2 - 1);
  }
  if (Math.abs(x - river(y)) < 13) return [112, 190, 232];
  const low = Math.min(1, (y - hills(x)) / 170);
  return east < 0.6 ? mix(mix([126, 176, 92], [44, 112, 82], low), mix([190, 160, 84], [120, 96, 62], low), east / 0.6)
    : mix(mix([190, 160, 84], [120, 96, 62], low), mix([150, 58, 48], [70, 28, 44], low), (east - 0.6) / 0.4);
}

// Panes: the Voronoi cells of a loosened grid, each cut by clipping the frame against its neighbours
let panes = null;
function cut() {
  const r = seeded(4711), pts = [], cols = 27, rows = 17;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    pts.push([(i + 0.5 + (j % 2 ? 0.25 : -0.25) + (r() - 0.5) * 0.62) * W / cols, (j + 0.5 + (r() - 0.5) * 0.62) * H / rows]);
  }
  // the sun is a rosette: one round pane and a ring of petals
  const open = pts.filter(([x, y]) => Math.hypot(x - SUN[0], y - SUN[1]) > 56);
  pts.length = 0;
  pts.push(...open, SUN);
  for (let i = 0; i < 12; i++) pts.push([SUN[0] + 37 * Math.cos(i * Math.PI / 6), SUN[1] + 37 * Math.sin(i * Math.PI / 6)]);
  return pts.map((p) => {
    let poly = [[0, 0], [W, 0], [W, H], [0, H]];
    for (const q of pts) {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      if (q === p || dx * dx + dy * dy > 9000) continue;
      const m = (dx * (p[0] + q[0]) + dy * (p[1] + q[1])) / 2, out = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], fa = dx * a[0] + dy * a[1] - m, fb = dx * b[0] + dy * b[1] - m;
        if (fa <= 0) out.push(a);
        if (fa * fb < 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      poly = out;
    }
    const cx = poly.reduce((s, v) => s + v[0], 0) / poly.length, cy = poly.reduce((s, v) => s + v[1], 0) / poly.length;
    // the battle this pane belongs to
    let near = 0, best = Infinity;
    PLACES.forEach(([x, y], i) => { const d = Math.hypot(x - cx, (y - cy) * 0.8); if (d < best) { best = d; near = i; } });
    return { d: `M${poly.map((v) => v.map((n) => n.toFixed(1)).join(' ')).join('L')}Z`, rgb: tint(glass(cx, cy), 0.86 + r() * 0.26), near, far: best };
  });
}

// The keep in the west: a gatehouse and two roofed towers, each piece its own pane
const KEEP = [['M34 300V258H50V300Z', 0], ['M31 258L42 230 53 258Z', 1], ['M84 300V250H102V300Z', 0], ['M80 250L93 218 106 250Z', 1], ['M50 300V270H84V300Z', 2], ['M61 300V286A6 6 0 0 1 73 286V300Z', 3]];
const KEEP_GLASS = [[244, 232, 206], [74, 122, 232], [214, 198, 168], [255, 206, 104]];

function road(points) {
  let d = `M${points[0]}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], before = points[i - 2] || a, after = points[i + 1] || b;
    const c1 = [a[0] + (b[0] - before[0]) / 5.5, a[1] + (b[1] - before[1]) / 5.5], c2 = [b[0] - (after[0] - a[0]) / 5.5, b[1] - (after[1] - a[1]) / 5.5];
    d += `C${[c1, c2, b].map((p) => p.map((v) => v.toFixed(1))).join(' ')}`;
  }
  return d;
}

// `won` is how many battles from the start are behind the player
export function mapSVG(won) {
  panes = panes || cut();
  const body = panes.map((p) => {
    // full light around the battles won, a glimmer around the next one, moonlight on the rest
    const k = p.near < won ? 1 : p.near === won && p.far < 62 ? 0.62 : 0.2;
    const grey = (p.rgb[0] + p.rgb[1] + p.rgb[2]) / 3;
    const c = p.rgb.map((v) => Math.min(255, (k < 0.3 ? grey * 0.45 + v * 0.55 : v) * (k < 0.3 ? 0.27 : k)) | 0);
    return `<path d="${p.d}" fill="rgb(${c})"/>`;
  }).join('');
  const keep = KEEP.map(([d, g]) => `<path d="${d}" fill="rgb(${tint(KEEP_GLASS[g], won > 0 ? 1 : 0.62).map(Math.round)})"/>`).join('');
  const way = road(PLACES), done = way.split('C').slice(0, Math.min(PLACES.length, won + 1)).join('C');
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" preserveAspectRatio="none">
<defs><filter id="wmGlass" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="3" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.5 0 0 0 -.62"/></filter>
<radialGradient id="wmEdge" cx=".5" cy=".5" r=".72"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient></defs>
<g stroke="#0a0809" stroke-width="2.4" stroke-linejoin="round">${body}${keep}</g>
<rect width="${W}" height="${H}" filter="url(#wmGlass)" opacity=".16"/>
<g fill="none" stroke-linecap="round"><path d="${way}" stroke="#0a0809" stroke-width="8"/><path d="${way}" stroke="#5d544c" stroke-width="2.6" stroke-dasharray="1 7"/>${won > 0 ? `<path d="${done}" stroke="#ffe9b8" stroke-width="3.6"/>` : ''}</g>
<rect width="${W}" height="${H}" fill="url(#wmEdge)"/><rect x="2.500" y="2.500" width="${W - 5}" height="${H - 5}" fill="none" stroke="#0a0809" stroke-width="5"/><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" fill="none" stroke="#efe6d4" stroke-opacity=".35"/>
</svg>`;
}
