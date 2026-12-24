// The cathedral hall around the board: ashlar walls, clustered gothic piers, a ribbed vault,
// stained-glass lancets (sun motifs on the Holy side, dragon eyes on the Dragon side), army banners,
// braziers, a high chandelier, low ground mist and the candle clusters on the dais.
// Pure scenery: no game rules live here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const rand = (a, b) => a + Math.random() * (b - a);
export const HALL = { N: 14, R: 12.5, FLOOR: -1.75, WALL: 14.0, SPRING: 10.6, WIN_Y0: 0.9, WIN_W: 2.5, WIN_H: 7.8 };

// One shared time uniform for every animated hall shader
const TIME = { value: 0 };

const NOISE = /* glsl */`
float ch31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ch21(vec2 p) { return ch31(vec3(p, 0.37)); }
float cn3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ch31(i), ch31(i + vec3(1, 0, 0)), f.x), mix(ch31(i + vec3(0, 1, 0)), ch31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(ch31(i + vec3(0, 0, 1)), ch31(i + vec3(1, 0, 1)), f.x), mix(ch31(i + vec3(0, 1, 1)), ch31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float cfbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * cn3(p); p = p * 2.02 + 1.3; a *= 0.5; } return s; }
`;

// ---------------------------------------------------------------- canvas helpers
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, n, a) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${rand(0.01, a)})` : `rgba(0,0,0,${rand(0.02, a * 1.5)})`;
    g.fillRect(rand(0, w), rand(0, h), rand(1, 3), rand(1, 3));
  }
}
// Ashlar: courses of cut blocks with recessed mortar joints
function ashlarTex(light = 17) {
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#0b0a0b'; g.fillRect(0, 0, w, h);
    const rows = 8, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rand(0, 120);
      while (x < w) {
        const bw = rand(90, 170);
        g.fillStyle = `hsl(${rand(15, 30)}, ${rand(4, 9)}%, ${rand(light - 4, light + 4)}%)`;
        g.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);
        const gr = g.createLinearGradient(0, r * rh, 0, r * rh + rh);
        gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)');
        g.fillStyle = gr; g.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);
        x += bw;
      }
    }
    speckle(g, w, h, 9000, 0.06);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function dressedStoneTex() {
  const t = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#4a4440'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${rand(0.02, 0.07)})`;
      g.beginPath(); g.arc(rand(0, w), rand(0, h), rand(10, 60), 0, PI * 2); g.fill();
    }
    speckle(g, w, h, 6000, 0.07);
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 3;
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Join every plain mesh under `group` that shares a material into one, so the hall's ironwork and
// candles take a handful of draw calls instead of about a hundred. Meshes marked `live` are left alone.
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), rel = new THREE.Matrix4();
  const sets = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.userData.live || o.isInstancedMesh || !o.geometry.attributes.normal) return;
    const key = `${o.material.id}:${o.castShadow}:${o.receiveShadow}:${o.renderOrder}`;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(o);
  });
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      return g.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    });
    const m = new THREE.Mesh(mergeGeometries(geos), list[0].material);
    m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.renderOrder = list[0].renderOrder;
    for (const o of list) { o.parent.remove(o); o.geometry.dispose(); }
    for (const g of geos) g.dispose();
    group.add(m);
  }
}

// ---------------------------------------------------------------- stained glass
// Drawn in the shader so it stays crisp at any distance. aSide: 1 = Holy (cool glass, golden suns),
// 0 = Dragon (fire glass, slit-pupil eyes). Window space: x in [-1, 1], y from 0 to H.
const glassMat = () => new THREE.ShaderMaterial({
  uniforms: { uTime: TIME, uHoly: { value: 1 }, uDark: { value: 1 }, uDawn: { value: 0 } }, // set by hallMood in scene.js
  vertexShader: /* glsl */`
attribute float aSide; attribute float aSeed; attribute vec2 aWin;
varying float vSide; varying float vSeed; varying vec2 vP; varying float vDist;
void main() {
  vSide = aSide; vSeed = aSeed; vP = aWin;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
  fragmentShader: /* glsl */`
uniform float uTime, uHoly, uDark, uDawn;
varying float vSide; varying float vSeed; varying vec2 vP; varying float vDist;
${NOISE}
const float H = ${(HALL.WIN_H / (HALL.WIN_W / 2)).toFixed(4)};
const float YS = H - 1.7320508;
// inside a pointed (equilateral) arch of half-width a, springing at ys, centred on cx
float arch(vec2 p, float cx, float a, float ys) {
  vec2 q = vec2(p.x - cx, p.y);
  if (abs(q.x) > a || q.y < 0.0) return -1.0;
  if (q.y < ys) return a - abs(q.x);
  float d = min(2.0 * a - length(q - vec2(-a, ys)), 2.0 * a - length(q - vec2(a, ys)));
  return min(d, a - abs(q.x));
}
vec3 voro(vec2 x) {
  vec2 n = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(ch21(n + g), ch21(n + g + 17.3)) * 0.8 + 0.1;
    vec2 r = g + o - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d2) - sqrt(d1), id);
}
void main() {
  vec2 p = vP;
  float outer = arch(p, 0.0, 1.0, YS);
  if (outer < 0.0) discard;
  // stone tracery: frame band, central mullion, two sub-lancets and a rose window above them
  float lancL = arch(p, -0.5, 0.40, YS - 0.35);
  float lancR = arch(p, 0.5, 0.40, YS - 0.35);
  vec2 rc = vec2(0.0, YS + 0.62); float rr = 0.5;
  vec2 rq = p - rc; float rl = length(rq); float ra = atan(rq.y, rq.x);
  float foil = rr * (0.82 + 0.18 * cos(ra * 6.0));
  float rose = rl < rr ? 1.0 : 0.0;
  float inGlass = max(step(0.015, max(lancL, lancR)), step(0.0, rr - 0.04 - rl));
  float frame = step(outer, 0.07);
  vec3 stone = vec3(0.035, 0.03, 0.03);
  if (frame > 0.5 || inGlass < 0.5) {
    // tracery in silhouette with a faint lit edge
    gl_FragColor = vec4(stone * (1.0 + 2.0 * smoothstep(0.08, 0.0, abs(outer - 0.035))), 1.0);
    if (inGlass < 0.5 && rose < 0.5 && lancL < 0.0 && lancR < 0.0 && p.y > YS - 0.35 && frame < 0.5) {
      // spandrels between the lancets and the rose: small pierced trefoils of glass
      vec2 tq = vec2(abs(p.x) - 0.62, p.y - (YS + 0.3));
      if (length(tq) < 0.13) gl_FragColor = vec4(mix(vec3(1.0, 0.35, 0.08), vec3(0.4, 0.6, 1.0), vSide) * 1.4, 1.0);
    }
    return;
  }
  bool inRose = rl < rr - 0.04;
  // mosaic of leaded cells
  vec2 cp = inRose ? vec2(ra * 1.6, rl * 7.0) : p * vec2(4.2, 3.0);
  vec3 v = voro(cp + vSeed * 13.0);
  float h = ch21(v.yz + vSeed);
  vec3 holyA = vec3(0.10, 0.22, 0.85), holyB = vec3(0.55, 0.75, 1.0), holyC = vec3(1.0, 0.78, 0.30), holyD = vec3(0.85, 0.15, 0.20);
  vec3 darkA = vec3(0.85, 0.12, 0.03), darkB = vec3(1.0, 0.45, 0.06), darkC = vec3(0.35, 0.05, 0.25), darkD = vec3(1.0, 0.75, 0.25);
  // mostly one deep ground colour per window, lighter toward the top, with sparse jewel accents
  float tone = 0.55 + 0.45 * h;
  vec3 cH = holyA * tone * mix(0.8, 1.25, smoothstep(0.0, H, p.y));
  vec3 cD = darkA * tone * mix(0.8, 1.25, smoothstep(0.0, H, p.y));
  if (h > 0.78) { cH = h > 0.93 ? holyD : holyC; cD = h > 0.93 ? darkC : darkD; }
  else if (h > 0.62) { cH = holyB * 0.8; cD = darkB * 0.85; }
  vec3 col = mix(cD, cH, vSide);
  // medallions: a radiant sun (Holy) or a slit-pupil eye (Dragon) in each lancet and in the rose
  vec2 mc = inRose ? rc : vec2(sign(p.x) * 0.5, YS - 1.3);
  vec2 mq = p - mc; float ml = length(mq); float ma = atan(mq.y, mq.x);
  float mr = inRose ? 0.32 : 0.3;
  float rays = smoothstep(0.55, 0.9, cos(ma * 12.0)) * step(ml, mr * 1.45) * step(mr * 0.6, ml);
  float sunDisc = step(ml, mr * 0.55);
  vec3 sun = vec3(1.0, 0.82, 0.38) * (sunDisc * 1.5 + rays * 1.1);
  float eyeShape = step(length(vec2(mq.x * 0.75, mq.y * 1.9)), mr);
  float pupil = step(abs(mq.x), 0.05 * (1.0 - smoothstep(0.0, mr * 0.5, abs(mq.y)))) * eyeShape;
  vec3 eye = mix(vec3(1.0, 0.7, 0.12) * 1.8, vec3(0.02), pupil) * eyeShape;
  float isMed = max(sunDisc + rays, 0.0) * vSide + eyeShape * (1.0 - vSide);
  col = mix(col, mix(eye, sun, vSide), clamp(isMed, 0.0, 1.0));
  // lower panels: a fiery field (Dragon) / a field of fleur-like stars (Holy) in warmer glass
  float bands = smoothstep(0.02, 0.0, abs(fract(p.y * 1.1) - 0.5) - 0.47);
  // per-pane brightness, painted grisaille streaks and a slow shimmer of moving cloud / firelight outside
  float pane = 0.65 + 0.5 * ch21(v.yz * 3.1);
  float grime = 0.75 + 0.25 * cn3(vec3(p * 6.0, vSeed));
  float shimmer = 0.75 + 0.35 * cn3(vec3(p.x * 0.6, p.y * 0.4 - uTime * 0.08, uTime * 0.05 + vSeed));
  float flick = mix(0.85 + 0.15 * sin(uTime * 3.1 + vSeed * 4.0 + p.y), 1.0, vSide);
  col *= pane * grime * shimmer * flick;
  // morning behind the glass washes it with gold
  col = mix(col, vec3(1.0, 0.82, 0.5) * (0.35 + dot(col, vec3(0.35, 0.5, 0.15))), uDawn * mix(0.75, 0.3, vSide));
  // lead came
  float lead = smoothstep(0.11, 0.04, v.x) + bands * 0.7;
  col = mix(col, vec3(0.012), clamp(lead, 0.0, 1.0));
  // hall haze: distant glass fades but stays luminous
  float haze = exp(-vDist * 0.022);
  gl_FragColor = vec4(col * (1.6 + 0.6 * haze) * mix(uDark, uHoly, vSide), 1.0);
}`,
  fog: false,
});

function archShape(a, ys, shape = new THREE.Shape(), hole = false) {
  // outline of a pointed arch, counter-clockwise for shapes, clockwise for holes
  const pts = [];
  pts.push(new THREE.Vector2(-a, 0), new THREE.Vector2(a, 0));
  for (let i = 0; i <= 16; i++) { const t = (i / 16) * (PI / 3); pts.push(new THREE.Vector2(-a + 2 * a * Math.cos(t), ys + 2 * a * Math.sin(t))); }
  for (let i = 0; i <= 16; i++) { const t = (2 * PI) / 3 + (i / 16) * (PI / 3); pts.push(new THREE.Vector2(a + 2 * a * Math.cos(t), ys + 2 * a * Math.sin(t))); }
  if (hole) pts.reverse();
  shape.setFromPoints(pts);
  return shape;
}

// ---------------------------------------------------------------- banners
function bannerTex(holy) {
  return canvasTex(256, 1024, (g, w, h) => {
    const tail = 150;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w / 2, h - tail); g.lineTo(0, h); g.closePath();
    g.save(); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (holy) { gr.addColorStop(0, '#1a2f78'); gr.addColorStop(1, '#0e1a48'); } else { gr.addColorStop(0, '#5a0f0a'); gr.addColorStop(1, '#250605'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5000, 0.05);
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(0,0,0,${rand(0, 0.05)})`; g.fillRect(0, y, w, 1); }
    const trim = holy ? '#e2b75a' : '#c8642a';
    g.strokeStyle = trim; g.lineWidth = 10;
    g.beginPath(); g.moveTo(14, 0); g.lineTo(14, h - 20); g.moveTo(w - 14, 0); g.lineTo(w - 14, h - 20); g.stroke();
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(30, 0); g.lineTo(30, h - 60); g.moveTo(w - 30, 0); g.lineTo(w - 30, h - 60); g.stroke();
    g.fillStyle = trim;
    g.fillRect(0, 40, w, 10); g.fillRect(0, 60, w, 4);
    const cx = w / 2, cy = 330;
    if (holy) {
      g.strokeStyle = '#f0c868'; g.fillStyle = '#f0c868'; g.lineWidth = 6;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * PI * 2, r0 = 58, r1 = i % 2 ? 92 : 112;
        g.beginPath(); g.moveTo(cx + Math.cos(a - 0.09) * r0, cy + Math.sin(a - 0.09) * r0);
        g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a + 0.09) * r0, cy + Math.sin(a + 0.09) * r0); g.fill();
      }
      g.beginPath(); g.arc(cx, cy, 52, 0, PI * 2); g.fill();
      g.fillStyle = '#1a2f78';
      g.beginPath(); g.arc(cx, cy, 36, 0, PI * 2); g.fill();
      g.fillStyle = '#f0c868';
      g.fillRect(cx - 5, cy - 26, 10, 52); g.fillRect(cx - 20, cy - 10, 40, 10);
      // crown above
      g.beginPath(); g.moveTo(cx - 50, 190); g.lineTo(cx - 50, 150); g.lineTo(cx - 25, 172); g.lineTo(cx, 140); g.lineTo(cx + 25, 172); g.lineTo(cx + 50, 150); g.lineTo(cx + 50, 190); g.closePath(); g.fill();
    } else {
      g.fillStyle = '#e0762c';
      for (let i = 0; i < 9; i++) {
        const a = -PI / 2 + (i - 4) * 0.33, r0 = 60, r1 = 118 + (i % 2 ? -18 : 0);
        g.beginPath(); g.moveTo(cx + Math.cos(a - 0.12) * r0, cy + Math.sin(a - 0.12) * r0);
        g.quadraticCurveTo(cx + Math.cos(a + 0.2) * r1 * 0.8, cy + Math.sin(a + 0.2) * r1 * 0.8, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        g.lineTo(cx + Math.cos(a + 0.12) * r0, cy + Math.sin(a + 0.12) * r0); g.fill();
      }
      g.beginPath(); g.ellipse(cx, cy, 82, 44, 0, 0, PI * 2); g.fill();
      const eg = g.createRadialGradient(cx, cy, 4, cx, cy, 70);
      eg.addColorStop(0, '#ffe27a'); eg.addColorStop(0.6, '#ff8a1c'); eg.addColorStop(1, '#a8200a');
      g.fillStyle = eg;
      g.beginPath(); g.ellipse(cx, cy, 70, 34, 0, 0, PI * 2); g.fill();
      g.fillStyle = '#120404';
      g.beginPath(); g.ellipse(cx, cy, 9, 32, 0, 0, PI * 2); g.fill();
    }
    g.restore();
  });
}

// ---------------------------------------------------------------- candles
// Melted pillar candles: a lathe body with a sunken pool, wax runs down the sides, a wick, and a
// camera-facing shader flame. Wax glows faintly near the flame (cheap subsurface look).
function candleGeo(rad, h) {
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(rad * 1.04, 0)];
  for (let i = 1; i <= 6; i++) pts.push(new THREE.Vector2(rad * (1 + rand(-0.025, 0.025)), (h - 0.03) * (i / 6)));
  pts.push(new THREE.Vector2(rad * 1.03, h - 0.008), new THREE.Vector2(rad * 0.9, h), new THREE.Vector2(rad * 0.55, h - 0.018), new THREE.Vector2(0, h - 0.022));
  const g = new THREE.LatheGeometry(pts, 18);
  const parts = [g];
  const runs = 2 + ((Math.random() * 3) | 0);
  for (let i = 0; i < runs; i++) {
    const a = rand(0, PI * 2), len = rand(0.04, Math.min(0.22, h * 0.6)), r = rand(0.008, 0.014) * (rad / 0.07);
    const d = new THREE.CapsuleGeometry(r, len, 3, 6);
    d.translate(Math.cos(a) * rad * 0.97, h - len / 2 - 0.01, Math.sin(a) * rad * 0.97);
    parts.push(d);
  }
  const wick = new THREE.CylinderGeometry(0.0035, 0.004, 0.035, 5);
  wick.translate(0, h + 0.004, 0);
  parts.push(wick);
  const merged = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p.index ? p.toNonIndexed() : p; }));
  // glow attribute: how close each vertex is to the flame; the wick stays dark
  const pos = merged.attributes.position, n = pos.count, glow = new Float32Array(n);
  for (let i = 0; i < n; i++) glow[i] = THREE.MathUtils.smoothstep(pos.getY(i), h - 0.3, h) * (pos.getY(i) > h + 0.0 ? 0 : 1);
  merged.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
  return merged;
}
function waxMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xeadfc8, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4, sheen: 0.4, sheenColor: new THREE.Color(1, 0.8, 0.55) });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vGlow;\nvarying vec3 vWP;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float fl = 0.85 + 0.15 * sin(uTime * 11.0 + vWP.x * 40.0) * sin(uTime * 7.3 + vWP.z * 31.0);
  totalEmissiveRadiance += vec3(1.0, 0.5, 0.16) * vGlow * vGlow * 0.9 * fl;`);
  };
  return m;
}
// Camera-facing flame billboards, one draw call for every flame in the hall.
function flameMesh(list) {
  const n = list.length;
  const pos = new Float32Array(n * 4 * 3), corner = new Float32Array(n * 4 * 2), seed = new Float32Array(n * 4), size = new Float32Array(n * 4);
  const idx = [];
  list.forEach((f, i) => {
    const s = rand(0, 100);
    [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([cx, cy], k) => {
      const v = i * 4 + k;
      pos.set([f.pos.x, f.pos.y, f.pos.z], v * 3);
      corner.set([cx, cy], v * 2);
      seed[v] = s; size[v] = f.size || 1;
    });
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('fsize', new THREE.BufferAttribute(size, 1));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uTime: TIME },
    vertexShader: /* glsl */`
attribute vec2 corner; attribute float seed; attribute float fsize;
uniform float uTime;
varying vec2 vC; varying float vSeed;
void main() {
  vC = corner; vSeed = seed;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  float sway = sin(uTime * 5.3 + seed) * 0.006 + sin(uTime * 13.1 + seed * 2.0) * 0.003;
  vec3 p = position + right * corner.x * 0.032 * fsize + vec3(0.0, (corner.y * 0.15 - 0.03) * fsize, 0.0) + right * sway * corner.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: /* glsl */`
uniform float uTime;
varying vec2 vC; varying float vSeed;
void main() {
  float y = vC.y;
  float flick = 0.8 + 0.2 * sin(uTime * 17.0 + vSeed * 3.0) * sin(uTime * 9.0 + vSeed);
  float tip = mix(0.85, 1.0, flick);
  float yy = y / tip;
  float hw = 0.95 * pow(max(0.0, 1.0 - yy), 0.9) * pow(smoothstep(0.0, 0.3, yy), 0.5);
  float d = abs(vC.x) / max(hw, 0.001);
  float body = smoothstep(1.0, 0.45, d) * step(yy, 1.0);
  float core = smoothstep(0.7, 0.0, d) * smoothstep(0.75, 0.25, yy) * smoothstep(0.05, 0.22, yy);
  float blue = smoothstep(0.3, 0.0, yy) * smoothstep(1.0, 0.3, d);
  float halo = exp(-dot(vec2(vC.x, (y - 0.3) * 1.6), vec2(vC.x, (y - 0.3) * 1.6)) * 3.0) * 0.12;
  vec3 col = vec3(1.0, 0.42, 0.08) * body * 2.2 + vec3(1.0, 0.85, 0.55) * core * 5.0 + vec3(0.25, 0.35, 1.0) * blue * 0.9 + vec3(1.0, 0.55, 0.2) * halo;
  gl_FragColor = vec4(col * flick, 1.0);
}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  m.frustumCulled = false;
  m.renderOrder = 2;
  return m;
}

export function buildCandles(parent, stone) {
  const flames = [], hallLights = [], geos = [];
  const c0 = new THREE.Color(0xffe2a8).multiplyScalar(2.0), c1 = new THREE.Color(0xff6a18).multiplyScalar(0.8);
  const plinthGeo = [];
  for (const [x, z, lit] of [[-5.7, 5.7, 1], [5.7, 5.7, 1], [-5.7, -5.7, 1], [5.7, -5.7, 1], [-6.2, 0, 0], [6.2, 0, 0]]) {
    const ph = lit ? 0.8 : 0.35, y0 = -0.45;
    // octagonal plinth with a moulded cap
    const p = new THREE.CylinderGeometry(0.4, 0.48, ph - 0.08, 8);
    p.translate(x, y0 + (ph - 0.08) / 2, z);
    const cap = new THREE.CylinderGeometry(0.5, 0.42, 0.08, 8);
    cap.translate(x, y0 + ph - 0.04, z);
    plinthGeo.push(p, cap);
    const n = lit ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + rand(0, 1), r = i === 0 ? 0 : rand(0.17, 0.3);
      const h = i === 0 ? rand(0.75, 0.95) : rand(0.22, 0.62), rad = i === 0 ? 0.085 : rand(0.05, 0.075);
      const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      const g = candleGeo(rad, h);
      g.rotateY(rand(0, PI * 2));
      g.translate(cx, y0 + ph, cz);
      geos.push(g);
      flames.push({ pos: new THREE.Vector3(cx, y0 + ph + h + 0.02, cz), c0, c1, size: rad / 0.07 * 0.9 + 0.2 });
    }
    // a puddle of spilled wax on the plinth top
    const pud = new THREE.CylinderGeometry(0.34, 0.36, 0.012, 16);
    pud.translate(x + rand(-0.05, 0.05), y0 + ph + 0.006, z + rand(-0.05, 0.05));
    pud.deleteAttribute('uv');
    pud.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(pud.attributes.position.count), 1));
    geos.push(pud.toNonIndexed());
    if (lit) {
      const light = new THREE.PointLight(0xffb070, 11, 15, 2);
      light.position.set(x, y0 + ph + 1.3, z);
      parent.add(light);
      hallLights.push({ light, base: 11, seed: rand(0, 10) });
    }
  }
  const plinths = new THREE.Mesh(mergeGeometries(plinthGeo), stone);
  plinths.castShadow = plinths.receiveShadow = true;
  const wax = new THREE.Mesh(mergeGeometries(geos), waxMaterial());
  wax.castShadow = true;
  const fl = flameMesh(flames);
  parent.add(plinths, wax, fl);
  return { flames, hallLights, flameMesh: fl };
}

// ---------------------------------------------------------------- the hall
export function buildCathedral({ fx }) {
  const { N, R, FLOOR, WALL, SPRING } = HALL;
  const group = new THREE.Group();
  group.name = 'cathedral';
  const lights = [];

  const dressed = dressedStoneTex();
  const pierMat = new THREE.MeshStandardMaterial({ map: dressed, color: 0x9a928a, roughness: 0.88 });
  const ribMat = new THREE.MeshStandardMaterial({ map: dressed, color: 0x8a827a, roughness: 0.85 });

  // walls: a 14-sided drum whose faces sit behind the windows, and a vault dome above
  const ash = ashlarTex(17);
  ash.repeat.set(N * 2, 6);
  const wallH = SPRING + 0.4 - FLOOR;
  const wallGeo = new THREE.CylinderGeometry(WALL, WALL, wallH, N, 1, true);
  const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: ash, color: 0xb0a8a0, roughness: 0.92, side: THREE.BackSide }));
  wall.position.y = FLOOR + wallH / 2;
  wall.receiveShadow = true;
  group.add(wall);
  const ash2 = ashlarTex(13);
  ash2.repeat.set(N * 2, 4);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(WALL, N * 2, 10, 0, PI * 2, 0, PI / 2),
    new THREE.MeshStandardMaterial({ map: ash2, color: 0x6a6460, roughness: 0.95, side: THREE.BackSide }));
  dome.scale.y = 0.62;
  dome.position.y = SPRING + 0.4;
  group.add(dome);

  // clustered piers: core, four attached shafts, moulded bases and foliate capitals
  const pierParts = [];
  const tops = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2;
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    const shaftH = SPRING - 0.6 - (FLOOR + 0.9);
    const core = new THREE.CylinderGeometry(0.46, 0.46, shaftH, 16);
    core.translate(x, FLOOR + 0.9 + shaftH / 2, z);
    pierParts.push(core);
    for (let k = 0; k < 4; k++) {
      const b = a + PI / 4 + (k * PI) / 2;
      const s = new THREE.CylinderGeometry(0.15, 0.15, shaftH, 10);
      s.translate(x + Math.sin(b) * 0.5, FLOOR + 0.9 + shaftH / 2, z + Math.cos(b) * 0.5);
      pierParts.push(s);
      for (const yy of [FLOOR + 3.6, FLOOR + 7.2]) {
        const band = new THREE.TorusGeometry(0.16, 0.035, 6, 12);
        band.rotateX(PI / 2);
        band.translate(x + Math.sin(b) * 0.5, yy, z + Math.cos(b) * 0.5);
        pierParts.push(band);
      }
    }
    const plinth = new THREE.CylinderGeometry(0.92, 1.0, 0.5, 8);
    plinth.rotateY(PI / 8);
    plinth.translate(x, FLOOR + 0.25, z);
    const base = new THREE.LatheGeometry([[0, 0], [0.86, 0], [0.86, 0.08], [0.76, 0.14], [0.8, 0.22], [0.7, 0.3], [0.66, 0.4], [0, 0.4]].map(([u, v]) => new THREE.Vector2(u, v)), 20);
    base.translate(x, FLOOR + 0.5, z);
    const capital = new THREE.LatheGeometry([[0, 0], [0.66, 0], [0.7, 0.08], [0.78, 0.3], [0.92, 0.48], [0.98, 0.52], [0.98, 0.62], [0, 0.62]].map(([u, v]) => new THREE.Vector2(u, v)), 20);
    capital.translate(x, SPRING - 0.62, z);
    pierParts.push(plinth, base, capital);
    tops.push(new THREE.Vector3(x, SPRING, z));
  }
  const piers = new THREE.Mesh(mergeGeometries(pierParts.map((g) => (g.index ? g.toNonIndexed() : g))), pierMat);
  piers.receiveShadow = true;
  group.add(piers);

  // vault ribs: diagonal ribs to a central boss and pointed wall arches between piers
  const ribParts = [];
  const boss = new THREE.Vector3(0, SPRING + 0.4 + WALL * 0.62 - 0.25, 0);
  for (let i = 0; i < N; i++) {
    const p0 = tops[i];
    const c1 = new THREE.Vector3(p0.x * 0.92, SPRING + 5.5, p0.z * 0.92);
    const c2 = new THREE.Vector3(p0.x * 0.45, boss.y + 0.2, p0.z * 0.45);
    ribParts.push(new THREE.TubeGeometry(new THREE.CubicBezierCurve3(p0, c1, c2, boss), 24, 0.16, 6, false));
    const p1 = tops[(i + 1) % N];
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    mid.multiplyScalar(1.05);
    mid.y = SPRING + 3.4;
    const q0 = p0.clone().lerp(mid, 0.5); q0.y = SPRING + 2.4;
    const q1 = p1.clone().lerp(mid, 0.5); q1.y = SPRING + 2.4;
    ribParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, q0, mid, q1, p1]), 24, 0.13, 6, false));
  }
  const bossGeo = new THREE.CylinderGeometry(0.9, 0.6, 0.5, 16);
  bossGeo.translate(boss.x, boss.y - 0.2, boss.z);
  ribParts.push(bossGeo);
  const ribs = new THREE.Mesh(mergeGeometries(ribParts.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; })), ribMat);
  group.add(ribs);

  // stained-glass lancets with extruded stone surrounds
  const winGeos = [], frameGeos = [];
  const hw = HALL.WIN_W / 2, scale = hw;
  const ysWorld = HALL.WIN_H - Math.sqrt(3) * hw;
  const apothem = WALL * Math.cos(PI / N);
  for (let i = 0; i < N; i++) {
    const wa = ((i + 0.5) / N) * PI * 2;
    const dist = apothem - 0.06;
    const side = THREE.MathUtils.smoothstep(Math.cos(wa), -0.55, 0.55);
    const shape = archShape(hw, ysWorld);
    const g = new THREE.ShapeGeometry(shape, 12);
    const pos = g.attributes.position, n = pos.count;
    const aWin = new Float32Array(n * 2), aSide = new Float32Array(n).fill(side), aSeed = new Float32Array(n).fill(i * 1.37);
    for (let k = 0; k < n; k++) { aWin[k * 2] = pos.getX(k) / scale; aWin[k * 2 + 1] = pos.getY(k) / scale; }
    g.setAttribute('aWin', new THREE.BufferAttribute(aWin, 2));
    g.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    const m4 = new THREE.Matrix4().makeRotationY(wa + PI).setPosition(Math.sin(wa) * dist, HALL.WIN_Y0, Math.cos(wa) * dist);
    g.applyMatrix4(m4);
    winGeos.push(g.index ? g.toNonIndexed() : g);

    const fs = archShape(hw + 0.32, ysWorld + 0.05);
    fs.holes.push(archShape(hw, ysWorld, new THREE.Path(), true));
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 });
    fg.translate(0, -0.05, 0);
    const sill = new THREE.BoxGeometry(hw * 2 + 0.9, 0.22, 0.7).toNonIndexed();
    sill.translate(0, -0.12, 0.2);
    const fm = new THREE.Matrix4().makeRotationY(wa + PI).setPosition(Math.sin(wa) * (dist - 0.02), HALL.WIN_Y0, Math.cos(wa) * (dist - 0.02));
    fg.applyMatrix4(fm); sill.applyMatrix4(fm);
    fg.deleteAttribute('uv'); sill.deleteAttribute('uv');
    frameGeos.push(fg, sill);
  }
  const glass = new THREE.Mesh(mergeGeometries(winGeos), glassMat());
  group.add(glass);
  const frames = new THREE.Mesh(mergeGeometries(frameGeos), pierMat);
  frames.receiveShadow = true;
  group.add(frames);

  // army banners hanging from the inner face of the piers
  const bannerGeo = new THREE.PlaneGeometry(1.15, 5.6, 6, 28);
  bannerGeo.translate(0, -2.8, 0);
  const bannerMat = (holy) => {
    const map = bannerTex(holy);
    // faintly self-lit so the emblems read high up in the gloom
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: holy ? 0.22 : 0.28, roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.5 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = TIME;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  float hang = clamp(-position.y / 5.6, 0.0, 1.0);
  float ph = modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.4;
  transformed.z += (sin(uTime * 0.9 + ph + position.y * 0.9) * 0.10 + sin(uTime * 2.1 + ph * 2.0 + position.x * 3.0) * 0.025) * hang;
  transformed.x += sin(uTime * 0.7 + ph) * 0.04 * hang * hang;`);
    };
    m.customProgramCacheKey = () => 'hallBanner';
    return m;
  };
  const holyBanner = bannerMat(true), darkBanner = bannerMat(false);
  const gold = new THREE.MeshStandardMaterial({ color: 0xb08a40, metalness: 1, roughness: 0.35 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 0.85, roughness: 0.5 });
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2;
    const c = Math.cos(a);
    if (Math.abs(c) < 0.45) continue;
    const holy = c > 0;
    const r = R - 0.75;
    const b = new THREE.Mesh(bannerGeo, holy ? holyBanner : darkBanner);
    b.position.set(Math.sin(a) * r, SPRING - 1.6, Math.cos(a) * r);
    b.rotation.y = a + PI;
    b.userData.live = true;
    group.add(b);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.45, 8), holy ? gold : iron);
    pole.rotation.z = PI / 2;
    pole.position.copy(b.position).setY(SPRING - 1.55);
    pole.rotation.y = a;
    pole.rotation.order = 'YXZ';
    group.add(pole);
  }

  // braziers: iron bowls on tripods between the piers, one pair for each army
  const flamesB = [];
  const coalMat = { true: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, 0.8) }), false: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.6, 0.12) }) };
  const tripod = (x, z, holy) => {
    const g = new THREE.Group();
    g.position.set(x, FLOOR, z);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.6, 6), iron);
      leg.position.set(Math.cos(a) * 0.32, 0.75, Math.sin(a) * 0.32);
      leg.rotation.set(Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22);
      g.add(leg);
    }
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 8, 0, PI * 2, PI / 2, PI / 2), iron);
    bowl.scale.y = 0.6;
    bowl.position.y = 1.62;
    bowl.material = iron;
    g.add(bowl);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 6, 24), holy ? gold : iron);
    rim.rotation.x = PI / 2; rim.position.y = 1.62;
    g.add(rim);
    const coals = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), coalMat[holy]);
    coals.rotation.x = -PI / 2; coals.position.y = 1.58;
    g.add(coals);
    group.add(g);
    const light = new THREE.PointLight(holy ? 0xffd8a0 : 0xff5a1a, holy ? 9 : 14, 9, 2);
    light.position.set(x, FLOOR + 2.4, z);
    group.add(light);
    lights.push({ light, base: light.intensity, seed: rand(0, 10) });
    flamesB.push({ pos: new THREE.Vector3(x, FLOOR + 1.62, z), holy });
  };
  for (const s of [-1, 1]) {
    for (const holy of [true, false]) {
      const a = (holy ? 0 : PI) + s * 0.62;
      tripod(Math.sin(a) * (holy ? 10.6 : 11.85), Math.cos(a) * (holy ? 10.6 : 11.85), holy); // the dragon's coils lie inside
    }
  }

  // a high iron chandelier ring, well above the highest camera position
  {
    const cy = 17.2, cr = 2.3;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(cr, 0.06, 8, 48), iron);
    ring.rotation.x = PI / 2; ring.position.y = cy;
    group.add(ring);
    const list = [];
    const tallow = new THREE.MeshStandardMaterial({ color: 0xe8dcc4, emissive: 0x6a3a10, emissiveIntensity: 0.5 });
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * PI * 2;
      const p = new THREE.Vector3(Math.cos(a) * cr, cy + 0.06, Math.sin(a) * cr);
      list.push({ pos: p.clone().setY(cy + 0.3), size: 1.6 });
      const cdl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.26, 8), tallow);
      cdl.position.copy(p).setY(cy + 0.15);
      group.add(cdl);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * PI * 2;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, boss.y - cy, 4), iron);
      chain.position.set(Math.cos(a) * cr * 0.5, (cy + boss.y) / 2, Math.sin(a) * cr * 0.5);
      chain.rotation.z = Math.atan2(Math.cos(a) * cr * 0.5, boss.y - cy) * 0.0;
      group.add(chain);
    }
    const fl = flameMesh(list);
    fl.userData.live = true;
    group.add(fl);
  }

  mergeStatic(group);

  // ---- ambient fire for braziers
  const hot = new THREE.Color(0xff8a2a).multiplyScalar(2.6), cool = new THREE.Color(0x701000);
  const holyHot = new THREE.Color(0xfff0c8).multiplyScalar(2.4), holyCool = new THREE.Color(0xff9a40).multiplyScalar(0.6);
  const smokeC = new THREE.Color(0x2a2224);
  const tmp = new THREE.Vector3(), tmpV = new THREE.Vector3();
  function update(t, dt) {
    TIME.value = t;
    for (const l of lights) {
      l.flick = (l.flick || 0) * 0.85 + (Math.random() - 0.5) * 0.15;
      l.light.intensity = l.base * (0.85 + Math.sin(t * 7 + l.seed) * 0.08 + Math.sin(t * 19.3 + l.seed * 2) * 0.05 + l.flick);
    }
    if (!group.visible || !fx) return;
    for (const b of flamesB) {
      const n = Math.round(40 * dt + Math.random() * 0.7);
      for (let i = 0; i < n; i++) {
        const a = rand(0, PI * 2), r = rand(0, 0.32);
        tmp.set(b.pos.x + Math.cos(a) * r, b.pos.y + 0.02, b.pos.z + Math.sin(a) * r);
        tmpV.set(rand(-0.08, 0.08), rand(0.7, 1.3), rand(-0.08, 0.08));
        fx.glow.spawnAmbient(tmp, tmpV, b.holy ? holyHot : hot, b.holy ? holyCool : cool, rand(0.16, 0.28), 0.03, rand(0.35, 0.6), -0.3, 0.6);
      }
      if (!b.holy && Math.random() < dt * 3) {
        tmp.set(b.pos.x, b.pos.y + 0.6, b.pos.z);
        tmpV.set(rand(-0.05, 0.05), rand(0.4, 0.7), rand(-0.05, 0.05));
        fx.smoke.spawn(tmp, tmpV, smokeC, smokeC, rand(0.5, 0.8), rand(1.6, 2.4), rand(4, 6), -0.02, 0);
      }
    }
  }
  function setLights(on) { for (const l of lights) l.light.visible = on; }
  return { group, update, setLights, glass };
}

// ---------------------------------------------------------------- ground mist
// Three thin layers of drifting fog over the hall floor, faded out before they meet the dais and
// thinning toward the walls. Tinted cool on the Holy side and smoky-red on the Dragon side.
export function buildMist() {
  const group = new THREE.Group();
  group.name = 'mist';
  const mat = (k) => new THREE.ShaderMaterial({
    uniforms: { uTime: TIME, uLayer: { value: k }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */`
varying vec3 vW; varying float vDist;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mv = viewMatrix * w; vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */`
uniform float uTime, uLayer, uOpacity;
varying vec3 vW; varying float vDist;
${NOISE}
void main() {
  float r = length(vW.xz);
  vec2 p = vW.xz * 0.16 + vec2(uTime * 0.03, uTime * 0.017) * (1.0 + uLayer * 0.5);
  float n = cfbm(vec3(p, uLayer * 3.1 + uTime * 0.02));
  n = smoothstep(0.32, 0.78, n);
  float ring = smoothstep(9.4, 10.6, r) * smoothstep(15.5, 12.0, r);
  float nearCam = smoothstep(0.6, 2.4, vDist);
  float side = smoothstep(-6.0, 6.0, vW.z);
  vec3 col = mix(vec3(0.20, 0.09, 0.06), vec3(0.11, 0.13, 0.20), side);
  gl_FragColor = vec4(col, n * ring * nearCam * 0.38 * uOpacity);
}`,
    transparent: true, depthWrite: false, fog: false,
  });
  [-1.62, -1.42, -1.18].forEach((y, k) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(9.0, 16, 96, 1), mat(k));
    m.rotation.x = -PI / 2;
    m.position.y = y;
    m.renderOrder = 1;
    group.add(m);
  });
  return group;
}

export function setHallTime(t) { TIME.value = t; }
