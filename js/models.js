// Procedural 3D "statue miniature" models for both factions.
// Art direction: Holy Kingdom = weathered ivory stone, silver steel, gold trim, royal blue cloth, gold rune bases.
//                Dragons      = black iron & dragon scale, dark horn, lava-orange glow, orange rune bases.
// Every piece is built facing local +Z. White pieces are rotated to face -Z on the board.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const B = 0.16; // top of the base, in the builders' own units
// Board proportions: the plinth is drawn slimmer than it is modelled and the figure standing on it
// larger, so from the playing camera a piece is mostly figure and not mostly base.
const PLINTH = { r: 0.95, h: 0.62 };
const FIGURE = { wp: 1.16, wn: 1.17, wb: 1.2, wr: 1.06, wq: 1.2, wk: 1.22, bp: 1.18, bn: 1.2, bb: 1.2, br: 1.06, bq: 1.2, bk: 1.2 };
const V2 = (x, y) => new THREE.Vector2(x, y);
const UPV = new THREE.Vector3(0, 1, 0);

export const PIECE_NAMES = {
  w: { p: 'Crusader', n: 'Paladin Rider', b: 'Templar Priest', r: 'Cathedral Tower', q: 'Saint Queen', k: 'High King' },
  b: { p: 'Dragonkin', n: 'Drake', b: 'Flame Cultist', r: 'Dragonspire', q: 'Dragon Queen', k: 'Dragon Lord' },
};
export const ROLE_NAMES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

// ---------------------------------------------------------------- textures
function canvasTex(w, h, draw, { srgb = true, repeat } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const r01 = (a, b) => a + Math.random() * (b - a);
function speckle(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${r01(0.02, alpha)})`;
    g.fillRect(r01(0, w), r01(0, h), r01(1, 4), r01(1, 4));
  }
}
function stoneTex(base) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 3500, 0.07);
    g.strokeStyle = 'rgba(60,45,30,0.25)';
    for (let i = 0; i < 6; i++) {
      g.lineWidth = r01(0.5, 1.2); g.beginPath();
      let x = r01(0, w), y = r01(0, h); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += r01(-18, 18); y += r01(4, 16); g.lineTo(x, y); }
      g.stroke();
    }
  }, { repeat: [2, 2] });
}
function brickTex(base, mortar, glow) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = mortar; g.fillRect(0, 0, w, h);
    const bh = 22, bw = 48;
    for (let row = 0; row * bh < h; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let x = -bw; x < w + bw; x += bw) {
        const l = r01(-12, 12);
        g.fillStyle = base; g.filter = `brightness(${100 + l}%)`;
        g.fillRect(x + off + 2, row * bh + 2, bw - 4, bh - 4);
      }
    }
    g.filter = 'none';
    speckle(g, w, h, 2500, 0.1);
    if (glow) {
      g.strokeStyle = glow; g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        g.beginPath(); let x = r01(0, w), y = r01(0, h); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += r01(-20, 20); y += r01(8, 22); g.lineTo(x, y); }
        g.stroke();
      }
    }
  }, { repeat: [3, 2] });
}
function scaleTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#3a3036'; g.fillRect(0, 0, w, h);
    const s = 16;
    for (let row = -1; row < h / (s * 0.6) + 1; row++) {
      for (let x = -s; x < w + s; x += s) {
        const cx = x + (row % 2 ? s / 2 : 0), cy = row * s * 0.6;
        const gr = g.createRadialGradient(cx, cy - 4, 1, cx, cy, s * 0.7);
        gr.addColorStop(0, '#5a4c52'); gr.addColorStop(1, '#1c1619');
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, s * 0.55, 0, PI); g.fill();
      }
    }
  }, { repeat: [3, 3] });
}
function runeBandTex() {
  return canvasTex(1024, 64, (g, w, h) => {
    const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
    g.font = '38px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8;
    for (let i = 0; i < 26; i++) {
      if (i % 6 === 5) continue; // gaps like carved words
      g.fillText(glyphs[(Math.random() * glyphs.length) | 0], 20 + i * (w / 26), h / 2 + 2);
    }
  }, { srgb: true });
}
function glassTex() {
  // a pair of lancets under a rose: lozenge quarries in deep blue, a red-and-gold medallion in each light,
  // a jewelled border, and a rose of alternating petals at the head, all in dark leading
  return canvasTex(128, 256, (g, w, h) => {
    const cx = w / 2, rr = w / 2 - 6, top = 64;
    g.beginPath();
    g.moveTo(6, h - 3); g.lineTo(6, top); g.arc(cx, top, rr, PI, 0); g.lineTo(w - 6, h - 3); g.closePath();
    g.save(); g.clip();
    g.fillStyle = '#120c06'; g.fillRect(0, 0, w, h);
    // diamond quarries
    const q = 14;
    for (let y = -q; y < h + q; y += q) for (let x = -q; x < w + q; x += q) {
      const ox = ((y / q) & 1) * (q / 2);
      g.beginPath(); g.moveTo(x + ox, y - q / 2 + 1.5); g.lineTo(x + ox + q / 2 - 1.5, y); g.lineTo(x + ox, y + q / 2 - 1.5); g.lineTo(x + ox - q / 2 + 1.5, y); g.closePath();
      g.fillStyle = Math.random() < 0.85 ? `hsl(${215 + Math.random() * 14},70%,${34 + Math.random() * 12}%)` : '#d8a030';
      g.fill();
    }
    // border of alternating ruby and gold jewels
    for (let y = top; y < h; y += 12) for (const x of [11, w - 11]) {
      g.fillStyle = ((y / 12) | 0) % 2 ? '#c8282a' : '#f0c040';
      g.fillRect(x - 4, y + 1.5, 8, 9);
    }
    // a medallion in each light, beside the central mullion
    for (const my of [140, 205]) for (const mx of [cx - 26, cx + 26]) {
      g.fillStyle = '#1a1208'; g.beginPath(); g.arc(mx, my, 19, 0, PI * 2); g.fill();
      g.fillStyle = '#b81e24'; g.beginPath(); g.arc(mx, my, 16, 0, PI * 2); g.fill();
      g.fillStyle = '#f2c84a';
      g.fillRect(mx - 2.5, my - 11, 5, 22); g.fillRect(mx - 9, my - 4, 18, 5);
    }
    // rose at the head of the window
    const ry = top - 6;
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * PI * 2, a1 = ((i + 1) / 12) * PI * 2;
      g.fillStyle = i % 2 ? '#c8282a' : '#2c58c8';
      g.beginPath(); g.moveTo(cx, ry); g.arc(cx, ry, 30, a0 + 0.06, a1 - 0.06); g.closePath(); g.fill();
    }
    g.fillStyle = '#1a1208'; g.beginPath(); g.arc(cx, ry, 12, 0, PI * 2); g.fill();
    g.fillStyle = '#f2c84a'; g.beginPath(); g.arc(cx, ry, 9, 0, PI * 2); g.fill();
    g.restore();
  });
}

// ---------------------------------------------------------------- procedural surfaces
// Every piece material gets an injected shader: object-space procedural bump (hammered metal,
// pitted stone, scales, weave...), a crevice "wash" driven by baked per-vertex AO, worn/rusty
// seams, roughness breakup, optional lava veins, and gentle cloth / banner motion.
export const SURF = { time: { value: 0 }, rim: { value: 1 } };
// faction rim light so each army's silhouette reads against the board (Stage Lighting turns it up)
export function setRim(v) { SURF.rim.value = v; }
export function setSurfaceTime(t) { SURF.time.value = t; }
const KIND = { stone: 0, steel: 1, gold: 2, iron: 3, scale: 4, cloth: 5, horn: 6, wood: 7, leather: 8, brick: 9 };

const SURF_PARS = /* glsl */`
uniform float uTime;
uniform vec3 uGrime;
uniform float uWash, uBump, uRoughVar, uTone, uLava, uLavaCut, uLavaBack, uEdge;
uniform vec3 uLavaColor, uEdgeColor, uRimColor;
uniform float uRim;
varying vec3 vObjPos;
varying vec3 vObjNrm;
varying float vAo;
float sh31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float svn(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sh31(i), sh31(i + vec3(1, 0, 0)), f.x), mix(sh31(i + vec3(0, 1, 0)), sh31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(sh31(i + vec3(0, 0, 1)), sh31(i + vec3(1, 0, 1)), f.x), mix(sh31(i + vec3(0, 1, 1)), sh31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float sfbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * svn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
vec2 svor(vec3 x) {
  vec3 p = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 b = vec3(float(i), float(j), float(k));
    vec3 r = b - f + vec3(sh31(p + b), sh31(p + b + 19.1), sh31(p + b + 47.3));
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return vec2(sqrt(d1), sqrt(d2) - sqrt(d1));
}
float surfHeight(vec3 p) {
#if SURF_KIND == 0
  float pits = smoothstep(0.72, 0.9, svn(p * 70.0));
  return sfbm(p * 26.0) * 0.55 + svn(p * 140.0) * 0.3 - pits * 0.55;
#elif SURF_KIND == 1
  float brushed = svn(vec3(p.x * 420.0, p.y * 9.0, p.z * 420.0));
  float scratch = 1.0 - smoothstep(0.0, 0.025, abs(svn(p * vec3(26.0, 5.0, 26.0) + 3.1) - 0.5));
  return brushed * 0.35 - scratch * 0.6 + sfbm(p * 18.0) * 0.25;
#elif SURF_KIND == 2
  vec2 v = svor(p * 58.0);
  return v.x * 0.7 + svn(p * 160.0) * 0.15;
#elif SURF_KIND == 3
  vec2 v = svor(p * 36.0);
  return smoothstep(0.0, 0.95, v.x) * 0.8 + sfbm(p * 80.0) * 0.35;
#elif SURF_KIND == 4
  vec2 v = svor(vec3(p.x * 50.0, p.y * 36.0, p.z * 50.0));
  return (1.0 - v.x) * 0.9 - (1.0 - smoothstep(0.0, 0.14, v.y)) * 0.3;
#elif SURF_KIND == 5
  float weave = svn(p * 260.0) * 0.4;
  return weave + sfbm(p * vec3(14.0, 30.0, 14.0)) * 0.6;
#elif SURF_KIND == 6
  return sin(p.y * 240.0 + sfbm(p * 16.0) * 7.0) * 0.35 + 0.5 + svn(p * 90.0) * 0.2;
#elif SURF_KIND == 7
  return sin((p.x + p.z) * 30.0 + sfbm(p * vec3(6.0, 70.0, 6.0)) * 9.0) * 0.4 + 0.5;
#elif SURF_KIND == 8
  return svn(p * 180.0) * 0.5 + sfbm(p * 40.0) * 0.5;
#else
  float pits = smoothstep(0.7, 0.9, svn(p * 55.0));
  return sfbm(p * 18.0) * 0.6 - pits * 0.6;
#endif
}
float lavaVeins(vec3 p) {
  vec2 v = svor(p * 9.0 + vec3(sfbm(p * 4.0)) * 1.4);
  float crack = 1.0 - smoothstep(0.0, 0.055, v.y);
  float cut = uLavaCut + uLavaBack * smoothstep(0.02, -0.12, p.z);
  return crack * smoothstep(0.42 + cut, 0.62 + cut, sfbm(p * 3.0 + 7.0));
}
vec3 surfPerturb(vec3 sp, vec3 sn, vec2 dH, float fd) {
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * sn - grad);
}
`;

function surface(mat, o) {
  const kind = KIND[o.kind ?? 'stone'];
  const u = {
    uGrime: { value: new THREE.Color(...(o.grime || [0.32, 0.27, 0.22])) },
    uWash: { value: o.wash ?? 0.75 },
    uBump: { value: o.bump ?? 1 },
    uRoughVar: { value: o.roughVar ?? 0.25 },
    uTone: { value: o.tone ?? 0.18 },
    uLava: { value: o.lava ?? 0 },
    uLavaCut: { value: o.lavaCut ?? 0 }, // raise to let fewer molten veins through
    uLavaBack: { value: o.lavaBack ?? 0 }, // ...and this much more on the back (-z) of the piece
    uLavaColor: { value: new THREE.Color(1.0, 0.32, 0.06) },
    uEdge: { value: o.edge ?? 0 },
    uEdgeColor: { value: new THREE.Color(...(o.edgeColor || [1, 1, 1])) },
    uRimColor: { value: new THREE.Color(0, 0, 0) },
  };
  mat.userData.surfU = u;
  const sway = o.sway ?? 0, banner = !!o.banner;
  mat.userData.surf = { kind, sway, banner, lava: !!o.lava };
  mat.userData.organic = !!o.organic;
  mat.customProgramCacheKey = () => `surf${kind}-${sway}-${banner}-${!!o.lava}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SURF.time;
    sh.uniforms.uRim = SURF.rim;
    Object.assign(sh.uniforms, u);
    sh.defines = { ...(sh.defines || {}), SURF_KIND: kind };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
attribute float ao;
varying vec3 vObjPos;
varying vec3 vObjNrm;
varying float vAo;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vObjPos = position; vObjNrm = normal; vAo = ao;
${sway ? `{
  float ph = modelMatrix[3].x * 1.7 + modelMatrix[3].z * 1.3;
  float w = smoothstep(0.0, 0.35, position.y) * smoothstep(1.0, 0.5, position.y) * ${sway.toFixed(4)};
  transformed.x += sin(uTime * 1.3 + ph + position.y * 5.0) * w;
  transformed.z += cos(uTime * 1.05 + ph * 1.3 + position.x * 6.0) * w * 0.8;
}` : ''}
${banner ? `{
  float d = clamp((0.12 - position.z) / 0.14, 0.0, 1.0) * step(0.1, position.x) * step(position.x, 0.18) * step(0.6, position.y);
  float ph = modelMatrix[3].x * 2.1 + modelMatrix[3].z;
  transformed.x += sin(uTime * 6.5 - (0.12 - position.z) * 45.0 + ph) * 0.012 * d;
  transformed.y += cos(uTime * 4.0 - (0.12 - position.z) * 30.0 + ph) * 0.004 * d;
}` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SURF_PARS)
      .replace('void main() {', 'void main() {\n  float surfH = surfHeight(vObjPos);\n  float aoW = clamp(vAo, 0.0, 1.0);')
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb *= mix(uGrime, vec3(1.0), mix(1.0, smoothstep(0.15, 0.95, aoW), uWash));
  diffuseColor.rgb *= 1.0 + (surfH - 0.5) * uTone;
  // worn raised edges: lighter where the surface is exposed and convex (high AO + noise)
  diffuseColor.rgb = mix(diffuseColor.rgb, uEdgeColor, uEdge * smoothstep(0.82, 1.0, aoW) * smoothstep(0.55, 0.8, svn(vObjPos * 40.0)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + (surfH - 0.5) * uRoughVar + (1.0 - aoW) * 0.22, 0.04, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = surfPerturb(-vViewPosition, normal, vec2(dFdx(surfH), dFdy(surfH)) * uBump, faceDirection);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (uLava > 0.0) {
    float heat = lavaVeins(vObjPos) * (0.3 + 0.7 * (1.0 - aoW)) * (0.7 + 0.3 * sin(uTime * 2.2 + vObjPos.y * 18.0 + vObjPos.x * 9.0));
    totalEmissiveRadiance += uLavaColor * heat * uLava;
  }
  {
    float rimF = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += uRimColor * rimF * uRim * mix(0.4, 1.0, aoW);
  }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= mix(0.35, 1.0, aoW);
  reflectedLight.indirectSpecular *= mix(0.25, 1.0, aoW);`);
  };
  return mat;
}

export function makeMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const add = (tex, hex, s) => new THREE.MeshBasicMaterial({
    map: tex, color: new THREE.Color(hex).multiplyScalar(s), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const runes = runeBandTex();
  const ivory = stoneTex('#ddd4c1');
  const shadow = std({ color: 0x060607, roughness: 1 });
  const ivoryGrime = [0.42, 0.33, 0.24], steelGrime = [0.3, 0.3, 0.34], goldGrime = [0.38, 0.24, 0.1];
  const rust = [0.42, 0.16, 0.07], soot = [0.16, 0.12, 0.13];
  const clothB = surface(std({ color: 0x1c3a92, roughness: 0.78, side: THREE.DoubleSide }), { kind: 'cloth', bump: 0.0012, grime: [0.25, 0.3, 0.45], wash: 0.7, sway: 0.006, organic: true });
  const banner = surface(std({ color: 0x1c3a92, roughness: 0.78, side: THREE.DoubleSide }), { kind: 'cloth', bump: 0.0012, grime: [0.25, 0.3, 0.45], wash: 0.5, banner: true });
  const enamel = phys({ color: 0x13265f, roughness: 0.34, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  for (const m of [shadow, enamel]) m.userData.noCast = true; // lie inside or flat on other parts
  const mats = {
    w: {
      main: surface(phys({ map: ivory, roughness: 0.6, clearcoat: 0.22, clearcoatRoughness: 0.55 }), { kind: 'stone', bump: 0.0022, grime: ivoryGrime, wash: 0.85, edge: 0.25, edgeColor: [1.0, 0.98, 0.93] }),
      base: surface(phys({ map: ivory, color: 0xe8e0cf, roughness: 0.58, clearcoat: 0.25, clearcoatRoughness: 0.5 }), { kind: 'stone', bump: 0.002, grime: ivoryGrime, wash: 0.8 }),
      steel: surface(phys({ color: 0xbcc1ca, metalness: 0.9, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.35 }), { kind: 'steel', bump: 0.0007, grime: steelGrime, wash: 0.8, roughVar: 0.3, edge: 0.35, edgeColor: [1.0, 1.0, 1.0] }),
      gold: surface(phys({ color: 0xd9a744, metalness: 1, roughness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.25 }), { kind: 'gold', bump: 0.0012, grime: goldGrime, wash: 0.85, roughVar: 0.2, edge: 0.4, edgeColor: [1.0, 0.86, 0.55] }),
      trim: surface(phys({ color: 0xd9a744, metalness: 1, roughness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.25 }), { kind: 'gold', bump: 0.0012, grime: goldGrime, wash: 0.85, roughVar: 0.2, edge: 0.4, edgeColor: [1.0, 0.86, 0.55] }),
      clothB,
      banner,
      clothW: surface(std({ map: ivory, color: 0xf2ece0, roughness: 0.85, side: THREE.DoubleSide }), { kind: 'cloth', bump: 0.0012, grime: ivoryGrime, wash: 0.85, sway: 0.005, organic: true }),
      glow: std({ color: 0x000000, emissive: 0xffd98a, emissiveIntensity: 3.2 }),
      blade: std({ color: 0x000000, emissive: 0xffe2a8, emissiveIntensity: 1.9 }),
      wood: surface(std({ color: 0x5b3b20, roughness: 0.8 }), { kind: 'wood', bump: 0.0015, grime: [0.3, 0.2, 0.12] }),
      leather: surface(std({ color: 0x4a2c18, roughness: 0.7 }), { kind: 'leather', bump: 0.0009, grime: [0.3, 0.2, 0.14] }),
      paper: surface(std({ color: 0xf2e8d0, roughness: 0.9 }), { kind: 'cloth', bump: 0.0005, grime: [0.5, 0.4, 0.28], wash: 0.5 }),
      horse: surface(phys({ map: ivory, color: 0xf4efe6, roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 }), { kind: 'stone', bump: 0.0016, grime: ivoryGrime, wash: 0.85, edge: 0.2, edgeColor: [1, 0.98, 0.94], organic: true }),
      brick: surface(std({ map: brickTex('#d8cfbb', '#8a8070'), roughness: 0.75, flatShading: true }), { kind: 'brick', bump: 0.0025, grime: ivoryGrime, wash: 0.8 }),
      glass: new THREE.MeshBasicMaterial({ map: glassTex(), color: new THREE.Color(1.7, 1.6, 1.45), transparent: true }),
      runes: add(runes, 0xffc35a, 1.45),
      gem: phys({ color: 0x0a1a50, emissive: 0x3d6bff, emissiveIntensity: 1.5, roughness: 0.08, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }),
      slate: surface(std({ color: 0x6688cc, roughness: 0.42, metalness: 0.2, flatShading: true, emissive: 0x0a1430 }), { kind: 'stone', bump: 0.0018, grime: [0.2, 0.24, 0.32], wash: 0.6, edge: 0.3, edgeColor: [0.8, 0.86, 1.0] }),
      lining: surface(std({ color: 0xc89a46, roughness: 0.5, metalness: 0.35 }), { kind: 'cloth', bump: 0.001, grime: goldGrime, wash: 0.6, sway: 0.006, organic: true }),
      // gold brocade for the bishop's cope, and the deep blue enamel let into the top of the plinth
      brocade: surface(std({ color: 0xc8953a, roughness: 0.5, metalness: 0.45, side: THREE.DoubleSide }), { kind: 'cloth', bump: 0.0014, grime: goldGrime, wash: 0.75, organic: true }),
      enamel,
      shadow,
    },
    b: {
      main: surface(phys({ color: 0x827b86, metalness: 0.5, roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.45 }), { kind: 'iron', bump: 0.0028, grime: rust, wash: 0.85, roughVar: 0.35, lava: 1.6, edge: 0.5, edgeColor: [1.0, 0.78, 0.62] }),
      base: surface(std({ map: stoneTex('#2a2428'), roughness: 0.6, metalness: 0.2 }), { kind: 'stone', bump: 0.0022, grime: soot, wash: 0.7 }),
      iron: surface(phys({ color: 0x827b86, metalness: 0.5, roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.45 }), { kind: 'iron', bump: 0.0028, grime: rust, wash: 0.85, roughVar: 0.35, lava: 1.6, edge: 0.5, edgeColor: [1.0, 0.78, 0.62] }),
      scale: surface(std({ map: scaleTex(), color: new THREE.Color(2.2, 1.85, 1.9), roughness: 0.42, metalness: 0.3 }), { kind: 'scale', bump: 0.0035, grime: soot, wash: 0.8, roughVar: 0.3, organic: true }),
      horn: surface(std({ color: 0xb8a284, roughness: 0.5 }), { kind: 'horn', bump: 0.0012, grime: [0.25, 0.18, 0.14], wash: 0.6, edge: 0.3, edgeColor: [0.85, 0.78, 0.66] }),
      trim: surface(phys({ color: 0xa04e28, metalness: 0.9, roughness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.4 }), { kind: 'gold', bump: 0.0012, grime: soot, wash: 0.8, edge: 0.35, edgeColor: [0.95, 0.55, 0.32] }),
      cloth: surface(std({ color: 0x302830, roughness: 0.9, side: THREE.DoubleSide }), { kind: 'cloth', bump: 0.0012, grime: [0.2, 0.12, 0.1], wash: 0.75, sway: 0.006, organic: true }),
      glow: std({ color: 0x000000, emissive: 0xff4a12, emissiveIntensity: 3.6 }),
      // blood-red cloth: the cultist's robe and the Dragon Lord's cloak
      robe: surface(std({ color: 0x8c161e, roughness: 0.82, side: THREE.DoubleSide, emissive: 0x360608 }), { kind: 'cloth', bump: 0.0012, grime: [0.24, 0.1, 0.1], wash: 0.75, sway: 0.006, organic: true }),
      wing: surface(std({ color: 0x8a3226, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x521406 }), { kind: 'leather', bump: 0.0012, grime: soot, wash: 0.5 }),
      brick: surface(std({ map: brickTex('#2e2a2c', '#140e0e', 'rgba(255,90,20,0.9)'), roughness: 0.85, flatShading: true, emissive: 0x1a0400 }), { kind: 'brick', bump: 0.0028, grime: soot, wash: 0.75, lava: 0.8, lavaCut: 0.02, lavaBack: 0.16 }),
      rock: surface(std({ color: 0x2a2428, roughness: 0.85, flatShading: true }), { kind: 'stone', bump: 0.003, grime: soot, wash: 0.6, lava: 1.2 }),
      runes: add(runes, 0xff6a1a, 1.7),
      bone: surface(std({ color: 0xb4a68e, roughness: 0.7 }), { kind: 'stone', bump: 0.0015, grime: [0.3, 0.22, 0.15], wash: 0.9 }),
      lining: surface(std({ color: 0x5a1008, roughness: 0.8, emissive: 0x2a0500 }), { kind: 'cloth', bump: 0.0012, grime: soot, wash: 0.6, sway: 0.006, organic: true }),
      shadow,
    },
  };
  const rims = { w: new THREE.Color(1.0, 0.86, 0.58).multiplyScalar(0.22), b: new THREE.Color(1.0, 0.36, 0.08).multiplyScalar(0.95) };
  for (const side of ['w', 'b']) for (const m of Object.values(mats[side])) if (m.userData.surfU) m.userData.surfU.uRimColor.value.copy(rims[side]);
  return mats;
}

// ---------------------------------------------------------------- geometry helpers
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}
// Put everything added to `g` since child number `from` into one group scaled (and turned) about `pivot`:
// heads, crowns and staff tops are modelled at life size, then enlarged so they read on the board.
function grow(g, from, pivot, s, rot = null) {
  const o = new THREE.Group(), i = new THREE.Group();
  o.position.set(...pivot);
  o.scale.setScalar(s);
  if (rot) o.rotation.set(...rot);
  i.position.set(-pivot[0], -pivot[1], -pivot[2]);
  i.add(...g.children.slice(from));
  o.add(i);
  g.add(o);
  return o;
}
function lathe(pts, mat, y = 0, segs = 28) {
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, yy]) => V2(x, yy)), segs), mat);
  m.position.y = y;
  return m;
}
function ring(r, tube, mat, y, x = 0, z = 0) {
  const m = mesh(new THREE.TorusGeometry(r, tube, 8, 40), mat, x, y, z);
  m.rotation.x = PI / 2;
  return m;
}
const sphere = (r, mat, x, y, z, ws = 14, hs = 10) => mesh(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z);
const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const cone = (r, h, mat, x, y, z, segs = 10) => mesh(new THREE.ConeGeometry(r, h, segs), mat, x, y, z);
const cyl = (rt, rb, h, mat, x, y, z, segs = 14) => mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat, x, y, z);

function limb(p1, p2, r1, r2, mat, segs = 10) {
  const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, a.distanceTo(b), segs), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UPV, b.clone().sub(a).normalize());
  return m;
}
// a jointed chain (leg/arm) with spheres at the joints
// a smooth tube through control points with per-point radii (organic limbs, bodies)
function tube(pts, radii, mat, segs = 24, radial = 12) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const geo = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  const n = radii.length - 1;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, c);
    const fi = t * n, k = Math.min(n - 1, Math.floor(fi)), u = fi - k, s = u * u * (3 - 2 * u);
    const r = radii[k] + (radii[k + 1] - radii[k]) * s;
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  smoothSeams(geo);
  return new THREE.Mesh(geo, mat);
}
// a lathe built around an arbitrary axis: profile [[radius, along], ...], oriented from p along dir
function axialLathe(profile, mat, pos, dir, segs = 20, sx = 1, sz = 1) {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => V2(r, y)), segs);
  geo.scale(sx, 1, sz);
  return orient(new THREE.Mesh(geo, mat), pos, dir);
}
function chain(g, pts, radii, mat) {
  if (mat.userData && mat.userData.organic) {
    g.add(tube(pts, radii, mat, Math.max(12, pts.length * 8), 12));
    g.add(sphere(radii[0] * 1.02, mat, ...pts[0], 12, 8), sphere(radii[radii.length - 1] * 1.02, mat, ...pts[pts.length - 1], 12, 8));
    return;
  }
  for (let i = 0; i < pts.length - 1; i++) g.add(limb(pts[i], pts[i + 1], radii[i], radii[i + 1], mat));
  for (let i = 0; i < pts.length; i++) g.add(sphere(radii[i] * 1.05, mat, ...pts[i], 10, 8));
}
function taper(points, r0, r1, mat, segs = 20, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, c);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
function spike(r, h, mat, pos, dir) {
  const m = cone(r, h, mat, ...pos, 7);
  m.quaternion.setFromUnitVectors(UPV, new THREE.Vector3(...dir).normalize());
  m.position.add(new THREE.Vector3(...dir).normalize().multiplyScalar(h / 2));
  return m;
}
const half = (r, mat, x, y, z) => mesh(new THREE.SphereGeometry(r, 14, 8, 0, 2 * PI, 0, PI / 2), mat, x, y, z);
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// average normals of coincident vertices so rippled lathes have no visible seam
function smoothSeams(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(i);
  }
  const v = new THREE.Vector3();
  for (const ids of map.values()) {
    if (ids.length < 2) continue;
    v.set(0, 0, 0);
    for (const i of ids) v.x += n.getX(i), v.y += n.getY(i), v.z += n.getZ(i);
    v.normalize();
    for (const i of ids) n.setXYZ(i, v.x, v.y, v.z);
  }
}
// radial cloth folds around the Y axis, deepening toward the hem (or uniform)
function folds(m, count = 9, amp = 0.06, { phase = 0, uniform = false } = {}) {
  const geo = m.geometry;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox, h = max.y - min.y || 1;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = uniform ? 1 : Math.pow((max.y - y) / h, 0.8);
    const f = 1 + amp * k * Math.sin(Math.atan2(x, z) * count + phase);
    pos.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  smoothSeams(geo);
  return m;
}
// a robe/gown: a lathe with cloth folds
const robe = (pts, mat, y, count = CAPE_FOLDS, amp = 0.07) => folds(lathe(pts, mat, y, 56), count, amp);
// a gold hem ring that follows the same folds as a robe/cape
function hem(g, mat, r, y, { arc = 2 * PI, z = 0, count = CAPE_FOLDS, amp = 0.07, tube = 0.008 } = {}) {
  const geo = new THREE.TorusGeometry(r, tube, 6, 64, arc);
  geo.rotateX(PI / 2);
  if (arc < 2 * PI) geo.rotateY(arc / 2 + PI / 2);
  const m = folds(new THREE.Mesh(geo, mat), count, amp, { uniform: true });
  m.position.set(0, y, z);
  g.add(m);
  return m;
}
// ragged hem: little cloth tongues hanging around (part of) a circle
function tatters(g, mat, r, y, n, len, { arc = 2 * PI, z = 0, w = 0.03, center = PI } = {}) {
  for (let i = 0; i < n; i++) {
    const a = center - arc / 2 + (arc * (i + 0.5)) / n;
    const l = len * r01(0.55, 1.1);
    const t = cone(w * r01(0.7, 1.1), l, mat, Math.sin(a) * r, y - l / 2, Math.cos(a) * r + z, 3);
    t.rotation.order = 'YXZ';
    t.rotation.set(PI + r01(-0.15, 0.15), a, 0);
    t.scale.z = 0.25;
    g.add(t);
  }
}
// iron chain links along a curve
function chainLinks(g, mat, pts, n, r = 0.011, lo = false) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = lo ? new THREE.TorusGeometry(r, r * 0.32, 4, 8) : new THREE.TorusGeometry(r, r * 0.3, 5, 10);
  for (let i = 0; i <= n; i++) {
    const p = c.getPointAt(i / n), t = c.getTangentAt(i / n);
    const l = new THREE.Mesh(geo, mat);
    l.position.copy(p);
    l.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), t);
    l.rotateX(i % 2 ? PI / 2 : 0);
    g.add(l);
  }
}
// an open ring around a limb segment (cuff, band)
function cuff(g, mat, p1, p2, t, r, tube = 0.005) {
  const geo = new THREE.TorusGeometry(r, tube, 6, 20);
  geo.rotateX(PI / 2);
  const d = new THREE.Vector3(...p2).sub(new THREE.Vector3(...p1));
  g.add(orient(new THREE.Mesh(geo, mat), lerp3(p1, p2, t), [d.x, d.y, d.z]));
}
// a small skull (bone with glowing or dark sockets)
function skull(mat, eye, s = 1) {
  const k = new THREE.Group();
  const c = sphere(0.03, mat, 0, 0.008, 0, 12, 8);
  c.scale.set(0.9, 0.88, 1);
  k.add(c);
  k.add(box(0.032, 0.016, 0.026, mat, 0, -0.016, 0.01));
  for (const s2 of [1, -1]) k.add(sphere(0.0085, eye, s2 * 0.011, 0.002, 0.024, 6, 5));
  k.add(box(0.005, 0.008, 0.004, eye, 0, -0.008, 0.028));
  for (let i = -2; i <= 2; i++) k.add(box(0.004, 0.006, 0.003, eye, i * 0.0055, -0.019, 0.024));
  k.scale.setScalar(s);
  return k;
}
// A closed fist around a shaft running through p along `axis` (spear, staff, sword grip): the back of the
// hand toward the wrist, four curled fingers stacked along the shaft, and a thumb over the top. With
// `claw`, each finger ends in a hooked talon.
function fist(g, p, from, r, mat, axis = [0, 1, 0], claw = null, cs = 1) {
  const P = new THREE.Vector3(...p), Z = new THREE.Vector3(...axis).normalize();
  const f = P.clone().sub(new THREE.Vector3(...from));
  f.addScaledVector(Z, -f.dot(Z));
  if (f.lengthSq() < 1e-8) f.set(0, 0, 1);
  const X = f.normalize().negate(), Y = new THREE.Vector3().crossVectors(Z, X);
  const h = new THREE.Group();
  h.position.copy(P);
  h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  const palm = sphere(r, mat, r * 0.6, 0, 0, 10, 8);
  palm.scale.set(claw ? 0.6 : 0.75, claw ? 0.8 : 0.95, claw ? 1.0 : 1.2);
  h.add(palm);
  const R = r * 0.62, arc = PI * 1.45, a0 = PI * 0.28;
  const at = (a, rr, z) => [Math.cos(a) * rr, Math.sin(a) * rr, z];
  for (let k = 0; k < (claw ? 3 : 4); k++) {
    const z = claw ? (k - 1.1) * r * 0.66 : (k - 1.6) * r * 0.46, rk = R * (k === 0 ? 0.9 : 1);
    if (!claw) {
      const geo = new THREE.TorusGeometry(rk, r * 0.25, 5, 10, arc).rotateZ(a0);
      h.add(mesh(geo, mat, 0, 0, z));
      continue;
    }
    // a clawed finger: three jointed segments curling round the shaft, a raised knuckle at each joint
    // and a long hooked talon biting into the far side
    const a1 = a0 + arc * 0.97, rf = rk * 1.12;
    const pts = [];
    for (let i = 0; i <= 5; i++) pts.push(at(a0 + (arc * 0.97 * i) / 5, rf * (1.08 - 0.08 * (i / 5)), z));
    h.add(taper(pts, r * 0.24, r * 0.17, mat, 10, 6));
    for (const t of [0.0, 0.42, 0.74]) h.add(sphere(r * (0.28 - t * 0.1), mat, ...at(a0 + arc * 0.97 * t, rf * 1.06, z), 5, 4));
    h.add(spike(r * 0.1, r * 0.4, claw, at(a0 + 0.08, rf * 1.3, z), [Math.cos(a0) + 0.4, Math.sin(a0), 0]));
    // tendon ridge over the back of the hand from the wrist to the finger's root
    h.add(taper([[r * 1.25, -r * 0.15, z * 0.45], [r * 1.0, r * 0.35, z * 0.8], at(a0, rf * 1.1, z)], r * 0.16, r * 0.2, mat, 6, 5));
    h.add(taper([at(a1 - 0.1, rf, z), at(a1 + 0.4, rf * 1.3, z + r * 0.06), at(a1 + 0.85, rf * 1.42, z + r * 0.1), at(a1 + 1.2, rf * 1.25, z + r * 0.12)], r * 0.17 * cs, r * 0.015, claw, 10, 5));
  }
  const th = [[r * 0.75, -r * 0.45, r * 0.55], [r * 0.3, -r * 0.82, r * 0.98], [-r * 0.3, -r * 0.6, r * 1.0]];
  h.add(taper(th, r * 0.3, r * 0.22, mat, 8, 6));
  if (claw) {
    h.add(taper([th[2], [-r * 0.62, -r * 0.3, r * 0.96], [-r * 0.72, r * 0.05, r * 0.8]], r * 0.17 * cs, r * 0.02, claw, 6, 5));
  }
  g.add(h);
  return h;
}
// gauntlet: flared cuff + a fist closed around the shaft at the end of an arm chain
function gauntlet(g, p1, p2, r, mat, cuffMat = mat, axis = [0, 1, 0], claw = null, cs = 1) {
  g.add(limb(lerp3(p1, p2, 0.55), lerp3(p1, p2, 0.9), r * 1.05, r * 1.4, cuffMat, 10));
  return fist(g, p2, p1, r * 1.1, mat, axis, claw, cs);
}
// war gauntlet for a dragon warlord: an iron plate over the knuckles with a trim edge, a row of
// horn spikes rising from it, a spiked wrist flare and long hooked talons
function dragonGauntlet(g, p1, p2, r, M) {
  const h = gauntlet(g, p1, p2, r, M.iron, M.trim, [0, 1, 0], M.horn, 1.7), q = r * 1.1, R = q * 0.62;
  const a0 = PI * 0.74, L = PI * 0.52, rp = R + q * 0.3, len = q * 1.95;
  h.add(mesh(new THREE.CylinderGeometry(rp, rp, len, 8, 1, true, a0 + PI / 2, L).rotateX(PI / 2), M.iron, 0, 0, -q * 0.05));
  for (const e of [a0, a0 + L]) h.add(mesh(new THREE.CylinderGeometry(q * 0.07, q * 0.07, len, 5).rotateX(PI / 2), M.trim, Math.cos(e) * rp, Math.sin(e) * rp, -q * 0.05));
  for (let k = 0; k < 4; k++) {
    const z = (k - 1.6) * q * 0.46, a = PI;
    h.add(spike(q * 0.13, q * (k === 1 || k === 2 ? 0.62 : 0.5), M.horn, [Math.cos(a) * rp, Math.sin(a) * rp, z], [Math.cos(a), Math.sin(a), 0.25]));
    // a hooked talon running along each finger past the plate and biting into the grip
    const at = (b, rr, dz = 0) => [Math.cos(b) * rr, Math.sin(b) * rr, z + dz];
    h.add(taper([at(PI * 1.24, rp - q * 0.04), at(PI * 1.4, rp + q * 0.06, -q * 0.05), at(PI * 1.56, rp + q * 0.02, -q * 0.08), at(PI * 1.66, R * 0.9, -q * 0.1)], q * 0.11, q * 0.015, M.horn, 8, 5));
  }
  const d = new THREE.Vector3(...p2).sub(new THREE.Vector3(...p1)).normalize();
  const w = lerp3(p1, p2, 0.72);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + 0.4, o = new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)).projectOnPlane(d).normalize();
    g.add(spike(r * 0.16, r * 0.7, M.horn, [w[0] + o.x * r * 1.25, w[1] + o.y * r * 1.25, w[2] + o.z * r * 1.25], [o.x - d.x * 0.6, o.y - d.y * 0.6, o.z - d.z * 0.6]));
  }
  return h;
}

// ---- feet. Built with the ankle above the origin, sole on y = 0, toes toward +z; place with putFoot.
const HALF_DOME = new THREE.SphereGeometry(1, 14, 6, 0, 2 * PI, 0, PI / 2);
function dome(mat, sx, sy, sz, x = 0, y = 0, z = 0) {
  const m = mesh(HALF_DOME.clone(), mat, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}
function putFoot(g, foot, pos, fwd = [0, 0, 1], up = [0, 1, 0]) {
  const f = new THREE.Vector3(...fwd).normalize(), u0 = new THREE.Vector3(...up);
  const r = new THREE.Vector3().crossVectors(u0, f).normalize(), u = new THREE.Vector3().crossVectors(f, r);
  foot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f));
  foot.position.set(...pos);
  g.add(foot);
  return foot;
}
// armoured sabaton: a domed foot of overlapping lames over a leather sole, a pointed toe cap,
// a rounded heel and a gold-trimmed ankle cuff
function sabaton(mat, trim, sole, len = 0.1, w = 0.052, h = 0.032) {
  const f = new THREE.Group();
  const zc = len * 0.2, a = len * 0.5;
  f.add(dome(mat, w / 2, h, a, 0, 0, zc));
  f.add(dome(mat, w * 0.46, h * 1.12, len * 0.24, 0, 0, -len * 0.12));
  const lame = new THREE.TorusGeometry(1, 0.07, 3, 12, PI);
  for (const t of [-0.15, 0.2, 0.5]) {
    const k = Math.sqrt(1 - t * t) * 1.05;
    const l = mesh(lame.clone(), t > 0.4 ? trim : mat, 0, 0, zc + a * t);
    l.scale.set((w / 2) * k, h * k, 0.075);
    f.add(l);
  }
  lame.dispose();
  const toe = cone(w * 0.26, len * 0.2, mat, 0, h * 0.3, zc + a * 0.9, 8);
  toe.rotation.x = PI / 2;
  toe.scale.z = 0.55;
  f.add(toe);
  const s = cyl(1, 1, 0.007, sole, 0, 0.0035, zc * 0.6, 18);
  s.scale.set(w / 2 + 0.003, 1, a * 1.1);
  f.add(s);
  f.add(cyl(w * 0.4, w * 0.46, h * 0.9, mat, 0, h * 1.05, -len * 0.04, 12));
  f.add(mesh(new THREE.TorusGeometry(w * 0.41, 0.0035, 4, 16), trim, 0, h * 1.5, -len * 0.04).rotateX(PI / 2));
  return f;
}
// dragon foot: a scaled, armour-capped instep that splays into three clawed toes, plus a dew claw
function clawFoot(M, cap, len = 0.12, w = 0.07, h = 0.034) {
  const f = new THREE.Group();
  f.add(dome(M.scale, w / 2, h, len * 0.34, 0, 0, len * 0.05));
  f.add(dome(cap, w * 0.4, h * 1.18, len * 0.24, 0, 0.004, len * 0.02));
  for (const [ang, l] of [[-0.42, 0.85], [0, 1], [0.42, 0.85]]) {
    const dx = Math.sin(ang), dz = Math.cos(ang);
    const p0 = [dx * w * 0.2, h * 0.55, len * 0.18 + dz * 0.01];
    const p1 = [dx * len * 0.42 * l, h * 0.45, len * 0.05 + dz * len * 0.42 * l];
    const p2 = [dx * len * 0.56 * l, h * 0.2, len * 0.05 + dz * len * 0.56 * l];
    f.add(taper([p0, p1, p2], w * 0.17, w * 0.1, M.scale, 8, 7));
    f.add(sphere(w * 0.11, M.scale, ...p1, 7, 5));
    f.add(spike(w * 0.085, len * 0.2, M.horn, p2, [dx * 0.9, -0.55, dz * 0.9]));
  }
  f.add(spike(w * 0.08, len * 0.18, M.horn, [0, h * 0.5, -len * 0.18], [0, -0.45, -1]));
  return f;
}

// chest/torso: waist at y, shoulders ~y+0.22*h
function torso(g, mat, y, w = 1, h = 1, depth = 0.78) {
  const m = lathe([[0, 0], [0.085 * w, 0], [0.095 * w, 0.07 * h], [0.115 * w, 0.16 * h], [0.11 * w, 0.22 * h], [0.06 * w, 0.26 * h], [0, 0.27 * h]], mat, y, 22);
  m.scale.z = depth;
  g.add(m);
  return m;
}
// Sculpted cuirass laid over a torso: pectoral plates, a keel, overlapping abdominal lames with
// trimmed edges, and (optionally) molten seams under the chest plates. prof = [[height, radius]...]
// of the torso it covers (relative to y), depth = the torso's front-to-back squash.
function cuirass(g, mat, trim, glow, y, prof, depth, chestT, absT, pecs = true) {
  const rAt = (t) => {
    for (let i = 0; i < prof.length - 1; i++) if (t <= prof[i + 1][0]) return prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (t - prof[i][0]) / (prof[i + 1][0] - prof[i][0]);
    return prof[prof.length - 1][1];
  };
  const rc = rAt(chestT), zc = rc * depth;
  for (const s of [1, -1]) {
    if (pecs) {
      // angular breastplate halves meeting at the keel, with a rolled top edge
      const pl = box(rc * 0.8, 0.072, 0.014, mat, s * rc * 0.37, y + chestT - 0.004, zc - 0.004);
      pl.rotation.set(-0.12, s * 0.55, s * -0.06);
      g.add(pl);
      g.add(taper([[s * 0.006, y + chestT + 0.034, zc + 0.004], [s * rc * 0.4, y + chestT + 0.03, zc - 0.012], [s * rc * 0.72, y + chestT + 0.026, zc * 0.62]], 0.005, 0.004, trim, 8, 5));
    }
    if (glow) g.add(taper([[s * 0.008, y + chestT - 0.036, zc + 0.006], [s * rc * 0.4, y + chestT - 0.05, zc - 0.002], [s * rc * 0.82, y + chestT - 0.026, zc * 0.55]], 0.0036, 0.0026, glow, 10, 5));
  }
  const kt = absT[0];
  g.add(taper([[0, y + kt, rAt(kt) * depth + 0.006], [0, y + (kt + chestT) / 2, rAt((kt + chestT) / 2) * depth + 0.01], [0, y + chestT + 0.035, rAt(chestT + 0.035) * depth + 0.004]], 0.008, 0.006, mat, 10, 6));
  absT.forEach((t, i) => {
    const r = rAt(t), h = 0.036;
    const band = new THREE.Group();
    band.scale.z = depth;
    band.position.y = y + t;
    band.add(mesh(new THREE.CylinderGeometry(r + 0.007, r + 0.011, h, 16, 1, true, -1.15, 2.3), mat));
    band.add(skirtHem(trim, -h / 2, r + 0.011, 1.15, 0, 0.0035));
    g.add(band);
  });
}
// Armour on an arm chain [shoulder, elbow, wrist]: a rerebrace band, a domed elbow cop (spiked for the
// dragons) and a flared vambrace; dragons also get spines along the outer forearm.
function armDetail(g, pts, r, mat, trim, horn = null) {
  const [p0, p1, p2] = pts.map((p) => new THREE.Vector3(...p));
  const fore = p2.clone().sub(p1).normalize();
  const out = p1.clone().sub(p0.clone().add(p2).multiplyScalar(0.5));
  if (out.lengthSq() < 1e-6) out.set(Math.sign(p1.x) || 1, 0, 0);
  out.normalize();
  const cop = orient(dome(mat, r * 1.45, r * 1.05, r * 1.45), p1.toArray(), out.toArray());
  g.add(cop);
  g.add(orient(new THREE.Mesh(new THREE.TorusGeometry(r * 1.42, 0.003, 4, 14).rotateX(PI / 2), trim), p1.clone().addScaledVector(out, r * 0.15).toArray(), out.toArray()));
  cuff(g, trim, pts[0], pts[1], 0.62, r * 1.12, 0.0035);
  const a = p1.clone().lerp(p2, 0.2), b = p1.clone().lerp(p2, 0.62);
  g.add(limb(a.toArray(), b.toArray(), r * 1.12, r * 1.22, mat, 12));
  cuff(g, trim, pts[1], pts[2], 0.2, r * 1.14, 0.003);
  if (horn) {
    g.add(spike(r * 0.38, r * 2.3, horn, p1.clone().addScaledVector(out, r * 0.9).toArray(), out.clone().addScaledVector(fore, -0.7).toArray()));
    const side = out.clone().addScaledVector(fore, -out.dot(fore)).normalize();
    for (const t of [0.35, 0.55]) g.add(spike(r * 0.28, r * 1.3, horn, p1.clone().lerp(p2, t).addScaledVector(side, r * 1.1).toArray(), side.clone().addScaledVector(fore, -0.8).toArray()));
  }
}

// back cape: open cylinder segment
const CAPE_FOLDS = 12, CAPE_AMP = 0.08;
function cape(g, mat, yTop, yBot, rTop, rBot, arc = PI, z = -0.01, amp = CAPE_AMP) {
  const m = mesh(new THREE.CylinderGeometry(rTop, rBot, yTop - yBot, 44, 6, true, PI - arc / 2, arc), mat, 0, (yTop + yBot) / 2, z);
  if (amp) folds(m, CAPE_FOLDS, amp);
  g.add(m);
  return m;
}
// Sweep a hanging cape (or anything hung with it: hem cords, lining) back and to one side as if
// caught by a draught: nothing at the collar, most at the hem, with a slow ripple across the width.
function windSweep(x, y, z, yTop, yBot, k) {
  const t = Math.max(0, Math.min(1, (yTop - y) / (yTop - yBot)));
  const ang = Math.atan2(x, -z);
  return [x + k * 0.032 * t * t, z - k * (0.055 * Math.pow(t, 1.5) + 0.012 * t * (1 + Math.sin(ang * 3 + 1.3)))];
}
function windCape(m, yTop, yBot, k = 1) {
  const p = m.geometry.attributes.position, o = m.position;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = windSweep(p.getX(i) + o.x, p.getY(i) + o.y, p.getZ(i) + o.z, yTop, yBot, k);
    p.setX(i, x - o.x);
    p.setZ(i, z - o.z);
  }
  m.geometry.computeVertexNormals();
  return m;
}
// a lining just inside a cape, facing inward, in its own colour
function capeLining(g, cape, mat) {
  const geo = cape.geometry.clone();
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.965, p.getY(i), (p.getZ(i) + cape.position.z) * 0.965 - cape.position.z);
  geo.computeVertexNormals();
  const m = mesh(insideOut(geo), mat);
  m.position.copy(cape.position);
  g.add(m);
  return m;
}
// Gold embroidery laid on a cape built by cape(): a broad border band above the hem and up both
// front edges, and a powdering of crosses with small pearls between them across the back. Points
// are sampled from the cape's own (folded, wind-swept) grid, so the work follows every fold.
// Sample points on a cylinder-built cloth (cape(), frontCloth()) after its folds and sweeps: u runs
// across the cloth, v down it. strip() lays a band of `mat` just over the surface; place() sets an
// object on the surface facing out, upright.
function clothSampler(g, c) {
  const pp = c.geometry.attributes.position, nn = c.geometry.attributes.normal;
  const W = c.geometry.parameters.radialSegments, H = c.geometry.parameters.heightSegments;
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  const sample = (u, v, off = 0) => {
    const fx = u * W, fy = v * H, x0 = Math.min(W - 1, Math.floor(fx)), y0 = Math.min(H - 1, Math.floor(fy)), tx = fx - x0, ty = fy - y0;
    P.set(0, 0, 0); N.set(0, 0, 0);
    for (const [dx, dy, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
      const i = (y0 + dy) * (W + 1) + x0 + dx;
      P.x += pp.getX(i) * w; P.y += pp.getY(i) * w; P.z += pp.getZ(i) * w;
      N.x += nn.getX(i) * w; N.y += nn.getY(i) * w; N.z += nn.getZ(i) * w;
    }
    N.normalize();
    return [P.x + N.x * off + c.position.x, P.y + N.y * off + c.position.y, P.z + N.z * off + c.position.z, N.x, N.y, N.z];
  };
  const strip = (mat, u0, u1, v0, v1, nu, nv) => {
    // sample at least as finely as the cloth itself, so a band laid on a deeply folded hem follows
    // every fold instead of cutting through the crests and showing as broken patches
    nu = Math.max(nu, Math.ceil(Math.abs(u1 - u0) * W * 2));
    nv = Math.max(nv, Math.ceil(Math.abs(v1 - v0) * H * 2));
    const pos = [], idx = [];
    // lifted clear of the cloth's own wind sway (up to ~6 mm in the vertex shader), which the gold doesn't share
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...sample(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv, 0.0062).slice(0, 3));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, mat));
  };
  const place = (obj, u, v, off = 0.003) => {
    const s = sample(u, v, off), n = new THREE.Vector3(s[3], s[4], s[5]);
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize(), up2 = new THREE.Vector3().crossVectors(n, right);
    obj.position.set(s[0], s[1], s[2]);
    obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up2, n));
    g.add(obj);
    return obj;
  };
  return { sample, strip, place };
}
// a fleur-de-lis facing +z, about 0.06 tall at scale 1: a tall central petal, two outward-curling
// side petals, a binding band and a short foot
function fleurDeLis(mat, sc = 1) {
  const fg = new THREE.Group();
  const c = mesh(new THREE.LatheGeometry([[0, 0], [0.009, 0.012], [0.0085, 0.028], [0.0035, 0.043], [0, 0.05]].map(([x, y]) => V2(x, y)), 8), mat, 0, 0.004, 0);
  c.scale.z = 0.45;
  fg.add(c, cone(0.007, 0.016, mat, 0, -0.002, 0, 6));
  for (const sd of [1, -1]) fg.add(taper([[sd * 0.004, 0.008, 0], [sd * 0.012, 0.02, 0.001], [sd * 0.019, 0.03, 0.002], [sd * 0.022, 0.022, 0.002], [sd * 0.018, 0.015, 0.001]], 0.0048, 0.0014, mat, 10, 5));
  fg.add(box(0.026, 0.006, 0.008, mat, 0, 0.011, 0.001));
  fg.scale.setScalar(sc);
  return fg;
}
function capeEmbroidery(g, c, mat, pearl, { cols = 5, rows = 3 } = {}) {
  const { sample, strip } = clothSampler(g, c);
  strip(mat, 0.03, 0.97, 0.86, 0.93, 44, 2);
  strip(mat, 0, 0.035, 0.03, 0.93, 1, 8);
  strip(mat, 0.965, 1, 0.03, 0.93, 1, 8);
  // a thin inner line above the border
  strip(mat, 0.05, 0.95, 0.815, 0.83, 40, 1);
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const u = 0.14 + (0.72 * (k + (r % 2) * 0.5)) / (cols - 0.5), v = 0.2 + r * 0.2;
    if (u > 0.88) continue;
    const s = sample(u, v, 0.003), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(s[3], s[4], s[5]);
    const cr = new THREE.Group();
    cr.position.set(s[0], s[1], s[2]);
    const right = new THREE.Vector3().crossVectors(up, n).normalize(), up2 = new THREE.Vector3().crossVectors(n, right);
    cr.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up2, n));
    cr.add(box(0.008, 0.032, 0.003, mat, 0, 0, 0), box(0.026, 0.008, 0.003, mat, 0, 0.005, 0));
    for (const [dx, dy] of [[0, 0.019], [0, -0.019], [0.016, 0.005], [-0.016, 0.005]]) cr.add(sphere(0.0034, mat, dx, dy, 0.001, 5, 4));
    g.add(cr);
    if (r < rows - 1 && k < cols - 1) { const q = sample(u + 0.36 / (cols - 0.5), v + 0.1, 0.003); g.add(sphere(0.0042, pearl, q[0], q[1], q[2], 6, 4)); }
  }
}
// tear a cape's hem into ragged tongues: the bottom row of the grid is pulled up by an uneven
// amount per column, so pointed tongues hang between torn notches of different depths
function tatterHem(c, depth) {
  const p = c.geometry.attributes.position, W = c.geometry.parameters.radialSegments, H = c.geometry.parameters.heightSegments;
  for (let i = 0; i <= W; i++) {
    const r = Math.sin(i * 12.9898 + 4.1) * 43758.5453, j = r - Math.floor(r);
    const cut = i === 0 || i === W ? 0.2 : i % 3 === 0 ? 0.15 * j : i % 3 === 1 ? 0.55 + 0.45 * j : 0.3 + 0.4 * j;
    const a = H * (W + 1) + i, b = (H - 1) * (W + 1) + i;
    const t = cut * depth / Math.max(1e-6, p.getY(b) - p.getY(a));
    p.setXYZ(a, p.getX(a) + (p.getX(b) - p.getX(a)) * t, p.getY(a) + (p.getY(b) - p.getY(a)) * t, p.getZ(a) + (p.getZ(b) - p.getZ(a)) * t);
  }
  c.geometry.computeVertexNormals();
}
// a heavy, windswept cape with a coloured lining and a hem cord that follows its folds
function grandCape(g, mat, lining, trim, yTop, yBot, rTop, rBot, arc, z, k = 1, hemTube = 0.008, tatter = 0, ampK = 1.25) {
  const c = windCape(cape(g, mat, yTop, yBot, rTop, rBot, arc, z, CAPE_AMP * ampK), yTop, yBot, k);
  if (tatter) tatterHem(c, tatter);
  capeLining(g, c, lining);
  if (trim) {
    const hm = hem(g, trim, rBot, yBot + 0.004, { arc, z, amp: CAPE_AMP * ampK, tube: hemTube });
    windCape(hm, yTop, yBot, k);
  }
  return c;
}

// Shoulder cape (mozzetta / short cope): a full ring of cloth from the neck (rTop at yTop) flaring over
// the shoulders, its hem dropping from yFront at the chest to yBack behind, split by `gap` radians at
// the front. Returns a group with the cloth and a gold hem cord.
function shoulderCape(mat, trim, yTop, yFront, yBack, rTop, rBot, gap) {
  const grp = new THREE.Group();
  const arc = 2 * PI - gap, start = gap / 2, segs = 56, rows = 7;
  const hemY = (th) => yFront + (yBack - yFront) * (1 - Math.cos(th)) / 2;
  const pos = [], idx = [], hemPts = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i <= segs; i++) {
      const th = start + (arc * i) / segs;
      const yb = hemY(th);
      // a rounded shoulder profile: flares quickly, then falls more steeply
      const r = (rTop + (rBot - rTop) * Math.sin(t * PI / 2)) * (1 + 0.04 * t * Math.sin(th * 11));
      const y = yTop + (yb - yTop) * t;
      pos.push(Math.sin(th) * r, y, Math.cos(th) * r * 0.9);
      if (j === rows && i % 4 === 0) hemPts.push([Math.sin(th) * (r + 0.004), y, Math.cos(th) * (r + 0.004) * 0.9]);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
    const a = j * (segs + 1) + i, b = a + segs + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  grp.add(mesh(geo, mat));
  grp.add(taper(hemPts, 0.006, 0.006, trim, 48, 6));
  // gold edging down both sides of the front split
  for (const th of [start, start + arc]) {
    const pts = [];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, r = rTop + (rBot - rTop) * Math.sin(t * PI / 2) + 0.004;
      pts.push([Math.sin(th) * r, yTop + (hemY(th) - yTop) * t, Math.cos(th) * r * 0.9]);
    }
    grp.add(taper(pts, 0.005, 0.005, trim, 10, 6));
  }
  return grp;
}
// Front cloth panel (tabard / loincloth) curved to wrap a skirt of radius rTop..rBot, with soft folds
// toward the hem. Centred on +z unless `center` (radians around Y) is given.
// a ragged cloth panel hanging round a cone (r = rTop..rBot over yTop..yBot): soft vertical folds
// and a hem torn into pointed tongues with uneven cuts between them. Returns the mesh; its
// userData.at(u, v) gives a point on the surface (u across, v down) for laying trim or marks on it.
function raggedCloth(mat, yTop, yBot, rTop, rBot, halfArc, { center = 0, tongues = 3, depth = 0.3, seed = 1, folds = 6, amp = 0.006 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1, 14, 8);
  const p = geo.attributes.position;
  const jit = (u) => { const x = Math.sin(Math.round(u * 14) * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };
  const yb = (u) => yBot + (yTop - yBot) * depth * (1 - Math.pow(Math.abs(Math.sin(PI * tongues * u)), 0.6) * (0.75 + 0.25 * jit(u)));
  const at = (u, v, off = 0) => {
    const a = center - halfArc + 2 * halfArc * u, y = yTop - v * (yTop - yb(u));
    const r = rTop + (rBot - rTop) * (yTop - y) / (yTop - yBot) + amp * Math.sin(u * PI * folds) * v + off;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(p.getX(i) + 0.5, 0.5 - p.getY(i)));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.userData.at = at;
  return m;
}
function frontCloth(mat, yTop, yBot, rTop, rBot, halfArc, { center = 0, count = 5, amp = 0.05 } = {}) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, yTop - yBot, 16, 5, true, center - halfArc, 2 * halfArc);
  const m = mesh(geo, mat, 0, (yTop + yBot) / 2, 0);
  return folds(m, Math.round(count * PI / halfArc), amp);
}
// a gold edging line laid along the surface of a cone-shaped skirt (r = rTop..rBot over yTop..yBot)
function skirtEdge(mat, yTop, yBot, rTop, rBot, angle, tube = 0.005) {
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4, r = rTop + (rBot - rTop) * t + tube;
    pts.push([Math.sin(angle) * r, yTop + (yBot - yTop) * t, Math.cos(angle) * r]);
  }
  return taper(pts, tube, tube, mat, 8, 6);
}
function skirtHem(mat, y, r, halfArc, center = 0, tube = 0.005) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const a = center - halfArc + (2 * halfArc * i) / 8;
    pts.push([Math.sin(a) * (r + tube), y, Math.cos(a) * (r + tube)]);
  }
  return taper(pts, tube, tube, mat, 16, 6);
}
// a curved armour lame (tasset) hugging a skirt: an open cone segment with a trim rim at the bottom
function tasset(g, mat, trim, y, r, angle, w = 0.6, h = 0.05) {
  g.add(mesh(new THREE.CylinderGeometry(r, r + 0.012, h, 8, 1, true, angle - w / 2, w), mat, 0, y, 0));
  g.add(skirtHem(trim, y - h / 2, r + 0.012, w / 2, angle, 0.003));
}

function kiteGeo(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(0, -h / 2);
  s.quadraticCurveTo(w * 0.5, -h * 0.05, w / 2, h * 0.3);
  s.quadraticCurveTo(w * 0.5, h / 2, 0, h / 2);
  s.quadraticCurveTo(-w * 0.5, h / 2, -w / 2, h * 0.3);
  s.quadraticCurveTo(-w * 0.5, -h * 0.05, 0, -h / 2);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 10 });
}
// Crusader shield dressing: a raised gold border tracing the kite's edge, and a fluted steel boss
// at the crossing ringed with gold pearls around a gold rosette
function kiteOutline(w, h, n = 10) {
  const s = new THREE.Shape();
  s.moveTo(0, -h / 2);
  s.quadraticCurveTo(w * 0.5, -h * 0.05, w / 2, h * 0.3);
  s.quadraticCurveTo(w * 0.5, h / 2, 0, h / 2);
  s.quadraticCurveTo(-w * 0.5, h / 2, -w / 2, h * 0.3);
  s.quadraticCurveTo(-w * 0.5, -h * 0.05, 0, -h / 2);
  return s.getPoints(n);
}
function shieldDress(g, w, h, M) {
  const ol = kiteOutline(w * 0.955, h * 0.96, 10).map((p) => [p.x, p.y + h * 0.005, 0.02]);
  // each side separately so the point at the foot stays sharp
  const half = Math.round(ol.length / 2);
  g.add(taper(ol.slice(0, half + 1), 0.0042, 0.0042, M.gold, 30, 4));
  g.add(taper(ol.slice(half), 0.0042, 0.0042, M.gold, 30, 4));
  const r = w * 0.15, geo = new THREE.SphereGeometry(r, 30, 5, 0, 2 * PI, 0, PI / 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + 0.09 * Math.cos(Math.atan2(z, x) * 10) * Math.sqrt(Math.max(0, 1 - (y / r) ** 2));
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  const by = h * 0.16, d = mesh(geo, M.steel, 0, by, 0.023);
  d.rotation.x = PI / 2;
  d.scale.y = 0.6;
  g.add(d, mesh(new THREE.TorusGeometry(r * 1.06, 0.0042, 5, 24), M.gold, 0, by, 0.024));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    g.add(sphere(0.0034, M.gold, Math.cos(a) * r * 1.3, by + Math.sin(a) * r * 1.3, 0.026, 4, 3));
  }
  g.add(sphere(0.0062, M.gold, 0, by, 0.023 + r * 0.6, 8, 6));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2, pe = sphere(0.0048, M.gold, Math.cos(a) * 0.0075, by + Math.sin(a) * 0.0075, 0.021 + r * 0.6, 6, 4);
    pe.scale.set(1, 1, 0.5);
    g.add(pe);
  }
}
// rolled edge of a kite shield: the steel rim turned over into a round bead all the way round, so the
// edge reads as a forged roll instead of a flat slab, with a leather binding on the back and gold
// clench nails through it
function shieldEdge(g, w, h, M) {
  const ol = kiteOutline(w * 1.1, h * 1.07, 16).map((p) => [p.x, p.y, -0.0025]);
  const half = Math.round(ol.length / 2);
  g.add(taper(ol.slice(0, half + 1), 0.0098, 0.0098, M.steel, 28, 6));
  g.add(taper(ol.slice(half), 0.0098, 0.0098, M.steel, 28, 6));
  const ib = kiteOutline(w * 0.98, h * 0.96, 16).map((p) => [p.x, p.y + h * 0.004, -0.0125]);
  g.add(taper(ib.slice(0, half + 1), 0.0042, 0.0042, M.leather, 20, 4));
  g.add(taper(ib.slice(half), 0.0042, 0.0042, M.leather, 20, 4));
  const pts = kiteOutline(w * 1.1, h * 1.07, 24);
  for (let i = 1; i < pts.length - 1; i += 2) {
    if (pts[i].y < -h * 0.42) continue;
    g.add(sphere(0.0034, M.gold, pts[i].x, pts[i].y, 0.0068, 5, 3));
  }
}
// back of a kite shield: a canvas facing inside the leather binding, two leather enarmes (arm straps)
// riveted through with gold buckles, a padded leather arm cushion, and a slack guige strap
function shieldBack(g, w, h, M) {
  const zb = -0.0165, zs = zb - 0.0045;
  const back = new THREE.Mesh(kiteGeo(w * 0.95, h * 0.94, 0.002), M.clothW);
  back.position.set(0, h * 0.004, zb - 0.002);
  g.add(back);
  for (const y of [h * 0.12, -h * 0.1]) {
    const st = [];
    for (let i = 0; i <= 6; i++) { const x = -w * 0.3 + (w * 0.6 * i) / 6; st.push([x, y, zs - 0.012 * Math.sin((i / 6) * PI)]); }
    g.add(taper(st, 0.0034, 0.0034, M.leather, 12, 4));
    for (const sd of [1, -1]) g.add(sphere(0.0042, M.gold, sd * w * 0.3, y, zs + 0.001, 6, 4));
    g.add(box(0.012, 0.011, 0.003, M.gold, w * 0.12, y, zs - 0.0125));
  }
  const pad = sphere(0.03, M.leather, 0, h * 0.01, zs - 0.002, 10, 6);
  pad.scale.set(1.3, 0.9, 0.22);
  g.add(pad);
  const gu = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; gu.push([-w * 0.33 + w * 0.66 * t, h * 0.3 - 0.06 * Math.sin(t * PI), zs - 0.004 - 0.01 * Math.sin(t * PI)]); }
  g.add(taper(gu, 0.003, 0.003, M.leather, 16, 4));
  for (const sd of [1, -1]) g.add(sphere(0.0045, M.gold, sd * w * 0.33, h * 0.3, zs + 0.001, 6, 4));
}
function shield(w, h, face, rim, emblem) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(kiteGeo(w, h, 0.014), face));
  const r = new THREE.Mesh(kiteGeo(w * 1.1, h * 1.07, 0.01), rim);
  r.position.z = -0.007;
  g.add(r);
  if (emblem) emblem(g, w, h);
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * PI * 2;
    const x = Math.sin(t) * w * 0.42, y = Math.cos(t) * h * 0.4 + h * 0.03;
    if (y < -h * 0.25 && Math.abs(x) > w * 0.15) continue;
    g.add(sphere(0.006, rim, x, y, 0.02, 5, 4));
  }
  return g;
}
const crossEmblem = (mat, inner = null, boss = null) => (g, w, h) => {
  g.add(box(w * 0.14, h * 0.7, 0.008, mat, 0, -h * 0.02, 0.021), box(w * 0.66, w * 0.14, 0.008, mat, 0, h * 0.16, 0.021));
  if (inner) g.add(box(w * 0.08, h * 0.66, 0.006, inner, 0, -h * 0.02, 0.0245), box(w * 0.62, w * 0.08, 0.006, inner, 0, h * 0.16, 0.0245));
  if (boss) {
    // domed steel boss at the crossing, ringed in gold
    const d = mesh(new THREE.SphereGeometry(w * 0.13, 16, 8, 0, 2 * PI, 0, PI / 2), boss, 0, h * 0.16, 0.022);
    d.rotation.x = PI / 2;
    d.scale.y = 0.55;
    g.add(d, mesh(new THREE.TorusGeometry(w * 0.135, 0.004, 5, 20), mat, 0, h * 0.16, 0.024));
  }
};
// dragon skull boss with ember eyes and curling horns, over three glowing claw scratches
const skullEmblem = (M) => (g, w, h) => {
  for (const k of [-1, 0, 1]) {
    const b = box(w * 0.032, h * 0.4, 0.004, M.glow, w * (0.1 + k * 0.11), -h * 0.2 + k * 0.006, 0.0195);
    b.rotation.z = -0.55;
    g.add(b);
  }
  const sg = new THREE.Group();
  sg.position.set(0, h * 0.0, 0.02);
  sg.scale.set(1.25, 1.2, 0.5);
  g.add(sg);
  // a carved cranium with deep eye sockets, a heavy brow and cheekbones; the eyes burn far back in
  // the sockets, and an open lower jaw of two rami hangs under the snout, set with upturned teeth
  const R = w * 0.2;
  const cr = mesh(sculptedHeadGeo({ r: R, brow: 0.09, sockets: 0.34, cheeks: 0.1, bridge: 0, nose: 0, jaw: 0.25, chin: 0 }), M.bone, 0, h * 0.13, 0);
  cr.scale.set(1, 0.78, 1);
  sg.add(cr);
  for (const sd of [1, -1]) {
    sg.add(taper([[sd * w * 0.17, h * 0.06, 0.0], [sd * w * 0.175, -h * 0.07, w * 0.05], [sd * w * 0.12, -h * 0.17, w * 0.09]], w * 0.034, w * 0.026, M.bone, 10, 6));
    for (const k of [0, 1, 2]) sg.add(spike(w * 0.016, w * 0.06, M.bone, [sd * w * (0.165 - k * 0.018), -h * (0.06 + k * 0.035), w * (0.06 + k * 0.012)], [-sd * 0.2, 1, 0.1]));
    // nostril pits near the end of the snout
    const ns = sphere(w * 0.022, M.shadow, sd * w * 0.04, -h * 0.1, w * 0.205, 6, 4);
    ns.scale.set(0.8, 1.4, 0.6);
    sg.add(ns);
    // cracks in the bone running back from the sockets, a thread of fire in each
    sg.add(taper([[sd * R * 0.45, h * 0.13 + R * 0.3, R * 0.85], [sd * R * 0.6, h * 0.13 + R * 0.55, R * 0.7], [sd * R * 0.52, h * 0.13 + R * 0.8, R * 0.45]], w * 0.007, w * 0.003, M.glow, 6, 4));
  }
  sg.add(taper([[-w * 0.12, -h * 0.17, w * 0.09], [0, -h * 0.205, w * 0.11], [w * 0.12, -h * 0.17, w * 0.09]], w * 0.026, w * 0.026, M.bone, 10, 6));
  sg.add(taper([[0, h * 0.08, 0.02], [0, -h * 0.04, 0.03], [0, -h * 0.15, 0.026]], w * 0.12, w * 0.07, M.bone, 10, 8));
  for (const sd of [1, -1]) {
    const eye = sphere(w * 0.042, M.glow, sd * R * 0.33, h * 0.13 + R * 0.1, R * 0.76, 8, 6);
    eye.scale.set(1.2, 0.75, 0.8);
    eye.rotation.z = sd * 0.4;
    sg.add(eye);
    sg.add(taper([[sd * w * 0.02, h * 0.16, w * 0.17], [sd * w * 0.1, h * 0.15, w * 0.18], [sd * w * 0.16, h * 0.12, w * 0.12]], w * 0.03, w * 0.015, M.bone, 6, 5));
    sg.add(taper([[sd * w * 0.14, h * 0.18, 0], [sd * w * 0.3, h * 0.26, 0.02], [sd * w * 0.38, h * 0.4, 0.03], [sd * w * 0.3, h * 0.47, 0.03]], w * 0.065, w * 0.01, M.horn, 12, 6));
    sg.add(sphere(w * 0.018, M.shadow, sd * w * 0.03, -h * 0.15, w * 0.08, 5, 4));
    for (const k of [0, 1, 2]) sg.add(spike(w * 0.018, w * 0.07, M.bone, [sd * w * (0.035 + k * 0.025), -h * (0.1 - k * 0.04), w * 0.07], [0, -1, 0]));
  }
};
const clawEmblem = (mat) => (g, w, h) => {
  for (const x of [-0.3, 0, 0.3]) {
    const b = box(w * 0.07, h * 0.5, 0.008, mat, x * w, 0, 0.021);
    b.rotation.z = -x * 0.6;
    g.add(b);
  }
};
// blade with a diamond cross-section: half-width w and half-thickness t, narrowing gently along its
// length to a point over the last 14%; saw > 0 cuts backward-hooked teeth into both edges
function bladeGeo(len, w, t, { saw = 0, teeth = 0 } = {}) {
  const rows = 22 + teeth * 3, pos = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    let wv = w * (1 - 0.18 * v), tv = t * (1 - 0.3 * v);
    if (v > 0.86) { const k = Math.pow((1 - v) / 0.14, 0.85); wv *= k; tv *= k; }
    let we = wv;
    if (saw && v > 0.06 && v < 0.84) we *= 1 + saw * ((v * teeth) % 1);
    pos.push(we, len * v, 0, 0, len * v, tv, -we, len * v, 0, 0, len * v, -tv);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) {
    const a = j * 4 + i, b = j * 4 + ((i + 1) % 4), c = a + 4, d = b + 4;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
// sword: grip at origin, blade along +y. A diamond-section blade, a crossguard swept toward the blade
// with ball finials, a leather grip bound in gold wire and a wheel pommel
function sword(len, blade, guard, grip, width = 0.03, o = {}) {
  const g = new THREE.Group();
  g.add(mesh(bladeGeo(len + 0.05, width / 2, Math.max(0.0045, width * 0.11), o), blade, 0, 0.04, 0));
  if (o.wing) {
    // wing-bone guard: three bones fan out on each side and hook toward the blade
    for (const s of [1, -1]) for (const [dx, dy, r] of [[1.55, 0.035, 0.014], [1.3, 0.065, 0.012], [0.95, 0.085, 0.01]]) {
      g.add(taper([[s * width * 0.3, 0.035, 0], [s * width * dx * 0.75, 0.03 + dy * 0.15, 0], [s * width * dx, 0.03 + dy, 0]], r, 0.0025, guard, 10, 6));
    }
    g.add(box(width * 1.3, 0.02, 0.026, guard, 0, 0.033, 0));
  } else {
    for (const s of [1, -1]) {
      g.add(taper([[0, 0.034, 0], [s * width * 1.1, 0.034, 0], [s * width * 1.8, 0.045, 0], [s * width * 2.05, 0.06, 0]], 0.01, 0.0065, guard, 10, 6));
      g.add(sphere(0.011, guard, s * width * 2.05, 0.064, 0, 8, 6));
    }
    g.add(box(width * 0.9, 0.022, 0.024, guard, 0, 0.034, 0));
  }
  g.add(cone(width * 0.55, 0.03, guard, 0, 0.055, 0, 4));
  g.add(cyl(0.01, 0.011, 0.06, grip, 0, 0, 0, 8));
  const wire = [];
  for (let i = 0; i <= 24; i++) { const a = i * 0.8; wire.push([Math.cos(a) * 0.0108, -0.026 + i * 0.0021, Math.sin(a) * 0.0108]); }
  g.add(taper(wire, 0.0022, 0.0022, guard, 48, 4));
  g.add(cyl(0.013, 0.012, 0.008, guard, 0, 0.027, 0, 10), cyl(0.012, 0.013, 0.008, guard, 0, -0.028, 0, 10));
  const wheel = cyl(0.019, 0.019, 0.012, guard, 0, -0.045, 0, 14);
  wheel.rotation.x = PI / 2;
  g.add(wheel, ring(0.016, 0.0035, guard, -0.045).rotateX(PI / 2));
  return g;
}
function orient(obj, pos, dir) {
  obj.position.set(...pos);
  obj.quaternion.setFromUnitVectors(UPV, new THREE.Vector3(...dir).normalize());
  return obj;
}
// a closed great helm with a sugarloaf crown: a raised medial ridge, flared eye slits under a gold brow
// band, cross-pattern breathing holes on both cheeks, rivet rows and a small gold cross on top
function greatHelm(g, M, pos, r = 0.056) {
  const h = new THREE.Group();
  h.position.set(...pos);
  const prof = [[1.07, -0.9], [1.03, -0.6], [1.0, 0], [0.99, 0.35], [0.86, 0.75], [0.58, 1.08], [0.2, 1.3], [0, 1.36]];
  h.add(lathe(prof.map(([pr, py]) => [pr * r, py * r]), M.steel, 0, 22));
  const rAt = (y) => { const yy = y / r; for (let i = 0; i < prof.length - 1; i++) if (yy <= prof[i + 1][1]) return r * (prof[i][0] + (prof[i + 1][0] - prof[i][0]) * (yy - prof[i][1]) / (prof[i + 1][1] - prof[i][1])); return 0; };
  const front = (y, a = 0, lift = 0.002) => { const rr = rAt(y) + lift; return [Math.sin(a) * rr, y, Math.cos(a) * rr]; };
  // medial ridge in gold from the chin to the crown
  h.add(taper([-0.85, -0.3, 0.2, 0.6, 0.95, 1.2].map((k) => front(k * r, 0, 0.003)), 0.0042, 0.003, M.gold, 16, 5));
  // eye slits, each flaring out to the side, with a gold brow band above
  for (const sd of [1, -1]) {
    h.add(taper([0.1, 0.3, 0.5, 0.7].map((a, i) => front(r * (0.17 - i * 0.012), sd * a, 0.0005)), 0.0048, 0.0058, M.shadow, 12, 5));
    // breathing holes, each cut in the shape of a cross, in a column on each cheek
    for (const [dy, a0] of [[0.004, 0.5], [-0.019, 0.52]]) {
      const a = sd * a0, p = front(-r * 0.2 + dy, a, 0.0005);
      const c1 = box(0.0035, 0.012, 0.004, M.shadow, ...p), c2 = box(0.011, 0.0035, 0.004, M.shadow, p[0], p[1] + 0.002, p[2]);
      c1.rotation.y = a;
      c2.rotation.y = a;
      h.add(c1, c2);
    }
  }
  // a gold cross arm across the face plate below the slits, making a cross with the medial ridge,
  // studded with gold rivets; and raised steel straps riveted down each edge of the face plate
  h.add(taper([-0.33, -0.16, 0, 0.16, 0.33].map((a) => front(-r * 0.02, a, 0.003)), 0.0042, 0.0042, M.gold, 14, 5));
  for (const a of [-0.26, -0.13, 0.13, 0.26]) h.add(sphere(0.0026, M.gold, ...front(-r * 0.02, a, 0.0068), 4, 3));
  for (const k of [-0.6, -0.35, 0.55, 0.8]) h.add(sphere(0.0026, M.gold, ...front(k * r, 0, 0.0068), 4, 3));
  for (const sd of [1, -1]) {
    h.add(taper([-0.82, -0.4, 0.0, 0.28].map((k) => front(k * r, sd * 0.78, 0.0025)), 0.0034, 0.0034, M.steel, 12, 4));
    for (const k of [-0.65, -0.35, -0.05, 0.2]) h.add(sphere(0.0028, M.gold, ...front(k * r, sd * 0.78, 0.0055), 4, 3));
  }
  h.add(ring(r * 1.0 + 0.003, 0.005, M.gold, r * 0.32));
  h.add(ring(r * 1.07 + 0.002, 0.005, M.gold, -r * 0.86));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2 + PI / 14;
    h.add(sphere(0.0042, M.gold, ...front(r * 0.32, a, 0.006), 5, 4));
    h.add(sphere(0.0035, M.steel, ...front(-r * 0.72, a, 0.003), 5, 4));
  }
  h.add(box(0.006, 0.032, 0.006, M.gold, 0, r * 1.36 + 0.014, 0), box(0.022, 0.006, 0.006, M.gold, 0, r * 1.36 + 0.02, 0), sphere(0.006, M.gold, 0, r * 1.36, 0, 6, 5));
  g.add(h);
  return h;
}
// an elder's head in carved ivory: brow, deep-set eyes, nose, moustache and a long forked beard
// sculpted head: an oval face narrowing to the chin, brow ridge over eye sockets, cheekbones, and a
// nose rising out of the face itself rather than stuck onto it. o tunes it: brow, sockets, cheeks,
// nose (bridge height), noseW (width), jaw (taper), chin.
function sculptedHeadGeo(o = {}) {
  const { brow = 0.035, sockets = 0.09, cheeks = 0.04, bridge = 0.04, nose = 0.2, noseW = 1, jaw = 0.2, chin = 0.03, r = 0.05 } = o;
  const qhg = new THREE.SphereGeometry(r, 36, 26);
  const hp = qhg.attributes.position, v = new THREE.Vector3();
  const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));
  for (let i = 0; i < hp.count; i++) {
    v.fromBufferAttribute(hp, i).divideScalar(r);
    const { x, y, z } = v, f = Math.max(0, z), ff = f * f;
    let d = 0;
    d += ff * (brow * bump(x, y, 0, 0.3, 0.55, 0.1));                                     // brow ridge
    d -= ff * sockets * (bump(x, y, 0.33, 0.13, 0.17, 0.11) + bump(x, y, -0.33, 0.13, 0.17, 0.11)); // eye sockets
    d += ff * cheeks * (bump(x, y, 0.48, -0.08, 0.16, 0.12) + bump(x, y, -0.48, -0.08, 0.16, 0.12)); // cheekbones
    const nt = Math.max(0, Math.min(1, (0.22 - y) / 0.44));
    d += ff * (bridge + nose * nt * nt) * Math.exp(-((x / ((0.065 + 0.07 * nt * nt) * noseW)) ** 2)) * (y > -0.27 ? 1 : Math.exp(-(((y + 0.27) / 0.05) ** 2))); // nose
    d += ff * chin * bump(x, y, 0, -0.68, 0.22, 0.12);                                     // chin
    d -= ff * 0.02 * bump(x, y, 0, -0.42, 0.25, 0.05);                                     // under the lip
    const k = 1 + d;
    let sx = 1;
    if (y < 0.1) sx = 1 - jaw * Math.pow((0.1 - y) / 1.1, 1.4);                            // tapering jaw
    hp.setXYZ(i, x * k * sx * r, y * k * r, z * k * r);
  }
  qhg.computeVertexNormals();
  return qhg;
}
function priestHead(g, M, fy) {
  g.add(cyl(0.024, 0.028, 0.05, M.main, 0, fy - 0.06, 0, 10));
  // a carved elder's face: heavy brow, deep sockets, strong cheekbones and a broad nose rising out of it
  const h = mesh(sculptedHeadGeo({ brow: 0.07, sockets: 0.12, cheeks: 0.06, bridge: 0.075, nose: 0.3, noseW: 1.15, jaw: 0.1, chin: 0.02 }), M.main, 0, fy, 0.004);
  h.scale.set(0.92, 1.06, 0.98);
  g.add(h);
  for (const s of [1, -1]) {
    // flared nostril wings either side of the tip
    const nw = sphere(0.0046, M.main, s * 0.0085, fy - 0.0165, 0.0535, 7, 5);
    nw.scale.set(1, 0.8, 0.75);
    g.add(nw);
    // deep-set eye under a heavy brow: dark socket, lid, iris
    const sock = sphere(0.011, M.shadow, s * 0.017, fy + 0.006, 0.038, 10, 8);
    sock.scale.set(1.3, 0.75, 0.6);
    g.add(sock);
    const lid = sphere(0.0085, M.main, s * 0.017, fy + 0.008, 0.042, 10, 8);
    lid.scale.set(1.35, 0.5, 0.62);
    g.add(lid, sphere(0.0036, M.shadow, s * 0.017, fy + 0.003, 0.046, 6, 5));
    g.add(taper([[s * 0.004, fy + 0.019, 0.05], [s * 0.017, fy + 0.023, 0.049], [s * 0.031, fy + 0.016, 0.039]], 0.0055, 0.003, M.main, 8, 5));
    // ears half hidden by the hair
    const ear = sphere(0.011, M.main, s * 0.046, fy + 0.0, -0.002, 8, 6);
    ear.scale.set(0.35, 1.2, 0.75);
    g.add(ear);
    // swept moustache
    g.add(taper([[s * 0.002, fy - 0.024, 0.054], [s * 0.016, fy - 0.03, 0.049], [s * 0.03, fy - 0.046, 0.037]], 0.0058, 0.0022, M.main, 8, 5));
    // beard in layered locks, the outer ones longest and curling in to a fork
    // a wavy side lock framing the beard
    g.add(taper([[s * 0.03, fy - 0.02, 0.022], [s * 0.034, fy - 0.05, 0.03], [s * 0.022, fy - 0.085, 0.042], [s * 0.012, fy - 0.118, 0.044]], 0.011, 0.003, M.main, 14, 7));
  }
  // one full beard mass tapering to a soft fork, with shallow combed grooves
  const bg = new THREE.Group();
  bg.position.set(0, 0, 0.03);
  bg.scale.set(1, 1, 0.62);
  g.add(bg);
  bg.add(taper([[0, fy - 0.03, 0.0], [0, fy - 0.07, 0.012], [0, fy - 0.11, 0.018], [0, fy - 0.135, 0.014]], 0.034, 0.008, M.main, 16, 12));
  for (const s of [1, -1]) {
    bg.add(taper([[s * 0.008, fy - 0.1, 0.018], [s * 0.012, fy - 0.125, 0.02], [s * 0.01, fy - 0.142, 0.016]], 0.008, 0.002, M.main, 8, 6));
    for (const x of [0.012, 0.024]) bg.add(taper([[s * x, fy - 0.04, 0.034], [s * x * 0.9, fy - 0.075, 0.04], [s * x * 0.5, fy - 0.11, 0.03]], 0.0032, 0.0015, M.main, 8, 5));
  }
  const beard = sphere(0.032, M.main, 0, fy - 0.045, 0.03, 14, 10);
  beard.scale.set(1, 1.1, 0.72);
  g.add(beard);
}
// bishop's mitre: two tall stiff panels rising to sharp ogee peaks, leaning together with a cleft
// between them at the top, joined by side gussets over a jewelled gold headband. Each face carries a
// gold border along its edge, a vertical orphrey and a jewelled cross; two long lappets fall behind,
// banded in gold with a small cross and a gold fringe.
function mitre(M, cloth, trim, w = 0.06, h = 0.13, d = 0.088) {
  const m = new THREE.Group();
  const outline = (k) => {
    const sh = new THREE.Shape();
    sh.moveTo(-w * k, 0);
    sh.lineTo(-w * 1.06 * k, h * 0.26);
    sh.quadraticCurveTo(-w * 1.0 * k, h * 0.74, 0, h);
    sh.quadraticCurveTo(w * 1.0 * k, h * 0.74, w * 1.06 * k, h * 0.26);
    sh.lineTo(w * k, 0);
    sh.closePath();
    return sh;
  };
  const t = 0.009, lean = Math.atan2(d / 2 - 0.012, h);
  // each panel is bowed outward across its width (a stiffened, curved board), so the mitre has a
  // lens-shaped cross-section instead of reading as a flat-sided box
  const bow = 0.017, bz = (x) => bow * Math.max(0, 1 - (x / w) ** 2);
  const ep = outline(0.93).getPoints(10);
  const edge = ep.slice(0, ep.length - 1).map((v) => [v.x, Math.max(v.y, 0.026), 0]);
  for (const s of [1, -1]) {
    const panelGeo = new THREE.ExtrudeGeometry(outline(1), { depth: t, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 10, steps: 1 });
    panelGeo.translate(0, 0, -t / 2);
    const pp = panelGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) pp.setZ(i, pp.getZ(i) + s * bz(pp.getX(i)));
    panelGeo.computeVertexNormals();
    const pg = new THREE.Group();
    pg.position.z = s * (d / 2 - t / 2);
    pg.rotation.x = -s * lean;
    pg.add(mesh(panelGeo, cloth));
    const zf = s * (t / 2 + 0.0035);
    // gold border along the panel edge, from base round the peak and back down
    pg.add(taper(edge.map(([x, y]) => [x, y, zf + s * bz(x)]), 0.0026, 0.0026, trim, 40, 4));
    pg.add(box(0.014, h * 0.78, 0.004, trim, 0, h * 0.45, zf + s * bow));
    for (const sd of [1, -1]) {
      const arm = box(0.017, 0.012, 0.004, trim, sd * 0.0145, h * 0.6, zf + s * (bz(0.0145) + 0.001));
      arm.rotation.y = -sd * s * 0.2;
      pg.add(arm);
    }
    pg.add(sphere(0.008, M.gem, 0, h * 0.6, zf + s * (bow + 0.004), 8, 6));
    for (const yy of [0.3, 0.86]) pg.add(sphere(0.0042, M.gem, 0, h * yy, zf + s * (bow + 0.002), 6, 4));
    m.add(pg);
  }
  // side gussets closing the lower part between the panels
  const gus = new THREE.Shape();
  gus.moveTo(-d / 2 + 0.002, 0); gus.lineTo(d / 2 - 0.002, 0); gus.lineTo(0.02, h * 0.42); gus.lineTo(-0.02, h * 0.42); gus.closePath();
  for (const s of [1, -1]) {
    const gg = mesh(new THREE.ExtrudeGeometry(gus, { depth: 0.006, bevelEnabled: false }), cloth, s * (w * 1.02 - 0.003), 0, 0);
    gg.rotation.y = s * PI / 2;
    gg.scale.x = s;
    m.add(gg);
  }
  const band = ring(w * 1.04, 0.009, trim, 0.012);
  band.scale.y = (d / 2 + 0.004) / (w * 1.04); // torus is rotated: local y is world z
  m.add(band);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + PI / 8;
    m.add(sphere(0.0045, i % 2 ? M.gem : M.clothW, Math.cos(a) * w * 1.1, 0.012, Math.sin(a) * (d / 2 + 0.008), 6, 4));
  }
  m.add(sphere(0.0065, trim, 0, h + 0.003, 0, 6, 5));
  // lappets falling behind over the shoulders
  for (const s of [1, -1]) {
    const pts = [[s * 0.026, 0.008, -d / 2 + 0.004], [s * 0.032, -0.05, -d / 2 - 0.012], [s * 0.04, -0.11, -d / 2 - 0.026], [s * 0.045, -0.16, -d / 2 - 0.03]];
    // the lappet as one soft ribbon: it twists a little and ripples as it falls
    {
      const c = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), N = 12, pos = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N, p0 = c.getPointAt(u), tw = s * 0.25 * u, hw = 0.012 + 0.002 * u, rp = 0.003 * Math.sin(u * PI * 3);
        for (const e of [-1, 1]) pos.push(p0.x + e * hw * Math.cos(tw), p0.y, p0.z + e * hw * Math.sin(tw) + rp);
      }
      for (let i = 0; i < N; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      m.add(new THREE.Mesh(geo, cloth));
      const bd = [];
      for (const e of [-1, 1]) {
        const ln = [];
        for (let i = 0; i <= 6; i++) { const k = i * 2 + (e > 0 ? 1 : 0); ln.push([pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]); }
        bd.push(ln);
      }
      for (const ln of bd) m.add(taper(ln, 0.0016, 0.0016, trim, 12, 4));
    }
    const e = pts[3];
    m.add(box(0.026, 0.01, 0.006, trim, e[0], e[1] + 0.012, e[2]), box(0.026, 0.004, 0.006, trim, e[0], e[1] + 0.026, e[2] + 0.001));
    m.add(box(0.004, 0.018, 0.005, trim, e[0], e[1] + 0.05, e[2] + 0.003), box(0.012, 0.004, 0.005, trim, e[0], e[1] + 0.054, e[2] + 0.003));
    for (let k = 0; k < 5; k++) m.add(cyl(0.0018, 0.0012, 0.012, trim, e[0] - 0.01 + k * 0.005, e[1] + 0.001, e[2], 4));
  }
  return m;
}
function batWingGeo(span, h, o = {}) {
  const s = new THREE.Shape();
  const elbow = [span * 0.35, h * 0.78];
  s.moveTo(0, 0);
  s.lineTo(...elbow);
  s.lineTo(span, h);
  // finger tips; the trailing edge scallops gently between them (deep scallops read as holes),
  // and the last stretch runs back to the body without a scallop so no gap opens beside the torso
  const tips = [[span * 0.86, h * 0.2], [span * 0.6, h * 0.02], [span * 0.32, -h * 0.07]];
  const edge = [...tips, [span * 0.07, -h * 0.1]];
  let prev = [span, h];
  edge.forEach((tp, i) => {
    const mx = (prev[0] + tp[0]) / 2, my = (prev[1] + tp[1]) / 2;
    const k = i === edge.length - 1 ? 0.06 : 0.17;
    if (o.torn && (i === 1 || i === 2)) {
      // a ragged tear bitten into the trailing edge: in along one jagged side, out along the other
      const at = (t, bend) => [prev[0] + (tp[0] - prev[0]) * t + (elbow[0] - mx) * bend, prev[1] + (tp[1] - prev[1]) * t + (elbow[1] - my) * bend];
      const d = i === 1 ? 0.2 : 0.14;
      s.quadraticCurveTo(...at(0.22, 0.12), ...at(0.4, 0.15));
      s.lineTo(...at(0.45, d * 0.55)); s.lineTo(...at(0.5, d)); s.lineTo(...at(0.53, d * 0.5)); s.lineTo(...at(0.6, 0.15));
      s.quadraticCurveTo(...at(0.8, 0.12), tp[0], tp[1]);
    } else s.quadraticCurveTo(mx + (elbow[0] - mx) * k, my + (elbow[1] - my) * k, tp[0], tp[1]);
    prev = tp;
  });
  s.lineTo(0, -h * 0.06);
  s.closePath();
  if (o.torn) {
    // a ragged hole torn through the skin between the leading edge and the first finger
    const cx = span * 0.72, cy = h * 0.64, hr = span * 0.032, hole = new THREE.Path();
    [1, 0.6, 1.15, 0.75, 1.05, 0.55, 0.95].forEach((f, i) => {
      const a = (i / 7) * PI * 2, x = cx + Math.cos(a) * hr * f * 1.4, y = cy + Math.sin(a) * hr * f;
      if (i === 0) hole.moveTo(x, y); else hole.lineTo(x, y);
    });
    hole.closePath();
    s.holes.push(hole);
  }
  // a single double-sided membrane, finely tessellated so it can billow: each point sags back by its
  // distance from the nearest bone, so the skin hangs in soft pockets between the finger struts
  const bones = [[[0, 0], elbow], [elbow, [span, h]], ...tips.slice(0, 3).map((t) => [elbow, t])];
  const segDist = (x, y, [a, b]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  };
  const cap = span * 0.16;
  const sagAt = (x, y) => {
    let d = Infinity;
    for (const b of bones) d = Math.min(d, segDist(x, y, b));
    const k = Math.min(d, cap) / cap;
    return -cap * 0.32 * k * (2 - k);
  };
  let g = new THREE.ShapeGeometry(s, 10).toNonIndexed();
  for (let lv = 0; lv < 2; lv++) g = subdivide(g);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, sagAt(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  g.userData.bone = [[0, 0], elbow, [span, h]];
  g.userData.tips = tips;
  g.userData.sagAt = sagAt;
  g.userData.torn = !!o.torn;
  // the trailing edge, for the ember rim
  const outline = s.getPoints(10).map((v) => [v.x, v.y]);
  const i0 = outline.findIndex(([x, y]) => Math.abs(x - span) < 1e-6 && Math.abs(y - h) < 1e-6);
  g.userData.edge = i0 >= 0 ? outline.slice(i0, outline.length - 2) : [];
  return g;
}
// split every triangle of a non-indexed geometry into four
function subdivide(geo) {
  const a = geo.attributes.position.array, out = [];
  for (let i = 0; i < a.length; i += 9) {
    const A = [a[i], a[i + 1], a[i + 2]], Bv = [a[i + 3], a[i + 4], a[i + 5]], C = [a[i + 6], a[i + 7], a[i + 8]];
    const ab = lerp3(A, Bv, 0.5), bc = lerp3(Bv, C, 0.5), ca = lerp3(C, A, 0.5);
    out.push(...A, ...ab, ...ca, ...ab, ...Bv, ...bc, ...ca, ...bc, ...C, ...ab, ...bc, ...ca);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}
function wingPair(parent, ud, geo, mat, y, z, spread, boneMat, glowMat = null, veins = 1, armMat = null) {
  const g = new THREE.Group();
  g.position.set(0, y, z);
  g.userData.keep = true;
  const make = (side) => {
    const pivot = new THREE.Group();
    pivot.add(new THREE.Mesh(geo, mat));
    if (boneMat) {
      // arm bone + finger struts on both faces of the membrane, so the wing reads from behind too
      const [ex, ey] = geo.userData.bone[1];
      const [sx, sy] = geo.userData.bone[2];
      for (const f of [1, -1]) {
        pivot.add(taper(geo.userData.bone.map(([x, yy]) => [x, yy, 0.01 * f]), 0.016, 0.005, boneMat, 12, 6));
        for (const [tx, ty] of geo.userData.tips.slice(0, 3)) pivot.add(limb([ex, ey, 0.008 * f], [tx, ty, 0.008 * f], 0.007, 0.003, boneMat, 5));
        // veins between the struts, lying on the billowed membrane
        const tips = geo.userData.tips, sag = geo.userData.sagAt;
        for (let i = 0; i < tips.length - 1; i++) {
          const a = tips[i], b = tips[i + 1];
          const m = [ex + ((a[0] + b[0]) / 2 - ex) * 0.78, ey + ((a[1] + b[1]) / 2 - ey) * 0.78];
          const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => {
            const x = ex + (m[0] - ex) * t, y = ey + (m[1] - ey) * t + Math.sin(t * PI) * 0.012;
            return [x, y, sag(x, y) + 0.002 * f];
          });
          pivot.add(taper(pts, 0.0032, 0.0012, boneMat, 8, 4));
          // richer veining: each vein forks toward both neighbouring finger tips, with a
          // thinner capillary splitting off each fork, so the membrane reads as living skin
          if (veins > 1) {
            const p0 = pts[2];
            for (const tp of [a, b]) {
              const q = [ex + (tp[0] - ex) * 0.84, ey + (tp[1] - ey) * 0.84];
              const fk = [0, 0.33, 0.66, 1].map((t) => {
                const x = p0[0] + (q[0] - p0[0]) * t, y = p0[1] + (q[1] - p0[1]) * t + Math.sin(t * PI) * 0.008;
                return [x, y, sag(x, y) + 0.002 * f];
              });
              pivot.add(taper(fk, 0.0022, 0.0008, boneMat, 6, 4));
              const c0 = fk[1], cq = [(q[0] + m[0]) / 2 + (q[0] - m[0]) * 0.15, (q[1] + m[1]) / 2 - 0.02];
              const cp = [0, 0.5, 1].map((t) => {
                const x = c0[0] + (cq[0] - c0[0]) * t, y = c0[1] + (cq[1] - c0[1]) * t;
                return [x, y, sag(x, y) + 0.002 * f];
              });
              pivot.add(taper(cp, 0.0015, 0.0006, boneMat, 4, 3));
            }
          }
        }
      }
      if (geo.userData.torn) {
        // healed scars: pale puckered seams across the skin between the fingers, on both faces
        const sag = geo.userData.sagAt, tp = geo.userData.tips;
        for (const [a, b, u0, u1] of [[0, 1, 0.45, 0.75], [1, 2, 0.35, 0.6]]) for (const f of [1, -1]) {
          const A = [ex + (tp[a][0] - ex) * u0, ey + (tp[a][1] - ey) * u0], Bp = [ex + (tp[b][0] - ex) * u1, ey + (tp[b][1] - ey) * u1];
          const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t, k) => {
            const x = A[0] + (Bp[0] - A[0]) * t + (k % 2 ? 0.004 : -0.004), y = A[1] + (Bp[1] - A[1]) * t;
            return [x, y, sag(x, y) + 0.0025 * f];
          });
          pivot.add(taper(pts, 0.0026, 0.0014, boneMat, 10, 3));
        }
      }
      pivot.add(spike(0.008, 0.04, boneMat, [ex, ey, 0.0], [-0.3, 1, 0.2]));
      pivot.add(spike(0.006, 0.035, boneMat, [sx, sy, 0.0], [0.6, 1, 0]));
      pivot.add(sphere(0.013, boneMat, ex, ey, 0, 8, 6));
      if (armMat) {
        // a muscled, scaled wing arm: a scaly sheath over the arm bone that tapers to the wrist, a bony
        // knuckle at the elbow, small spines along its leading edge and a hooked thumb claw at the wrist
        const bn = geo.userData.bone, sh = bn[0];
        // follow the same curve as the horn arm bone, so the scaled sheath wraps it
        const cv = new THREE.CatmullRomCurve3(bn.map(([x, yy]) => new THREE.Vector3(x, yy, 0)));
        pivot.add(taper(bn.map(([x, yy]) => [x, yy, 0]), 0.03, 0.012, armMat, 28, 9));
        const kn = sphere(0.02, armMat, ex, ey, 0, 9, 7);
        kn.scale.set(1.2, 1.2, 0.9);
        pivot.add(kn);
        for (let i = 0; i < 6; i++) {
          const t = 0.12 + i * 0.15, q = cv.getPointAt(t), tg = cv.getTangentAt(t), r = 0.03 + (0.012 - 0.03) * t;
          const n = new THREE.Vector3(-tg.y, tg.x, 0);
          if (n.y < 0) n.negate();
          pivot.add(spike(0.0042, 0.016 - i * 0.0012, boneMat, q.clone().addScaledVector(n, r * 0.9).toArray(), n.clone().addScaledVector(tg, -0.7).toArray()));
        }
        const ddx = ex - sh[0], ddy = ey - sh[1], ddl = Math.hypot(ddx, ddy);
        pivot.add(taper([[ex, ey, 0.006], [ex + (ddx / ddl) * 0.014, ey + (ddy / ddl) * 0.014 + 0.012, 0.02], [ex + (ddx / ddl) * 0.004, ey + 0.03, 0.03]], 0.007, 0.0008, boneMat, 10, 5));
      }
      // a faint ember rim along the trailing edge, as if lit from behind
      if (glowMat && geo.userData.edge.length > 2) pivot.add(taper(geo.userData.edge.map(([x, y]) => [x, y, geo.userData.sagAt(x, y)]), 0.0016, 0.0016, glowMat, 48, 4));
    }
    pivot.scale.x = side;
    pivot.rotation.y = side * spread;
    pivot.userData.keep = true;
    pivot.userData.sub = true;
    g.add(pivot);
    return pivot;
  };
  const r = make(1), l = make(-1);
  parent.add(g);
  ud.wings.push({ l, r, spread });
  return g;
}
// Wings folded against the back like a cloak: the arm bone rises from the shoulder blade to a wrist
// claw above the shoulder, and the furled membrane hangs from it down the back in accordion pleats,
// finger bones running down the fold ridges to a scalloped hem. Registered with ud.wings so the idle
// animation still breathes them slightly.
function foldedWingGeo() {
  const U = 18, V = 10, pos = [], idx = [];
  const wrist = [0.13, 0.3];
  for (let j = 0; j <= V; j++) {
    for (let i = 0; i <= U; i++) {
      const u = i / U, v = j / V;
      const topY = wrist[1] * Math.pow(u, 0.8) - 0.01;
      const botY = -0.42 + 0.06 * u - 0.035 * Math.abs(Math.sin(u * PI * 3));
      const y = topY + (botY - topY) * v;
      const pleat = 0.016 * (1 - Math.abs(((u * 6) % 2) - 1)) * (0.3 + 0.7 * v); // ridges deepen downward
      const x = 0.02 + (wrist[0] - 0.02) * u + 0.025 * v * u;
      const z = -0.095 * v - pleat - 0.012 * u;
      pos.push(x, y, z);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a0 = j * (U + 1) + i, b0 = a0 + U + 1;
    idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.userData.wrist = [wrist[0], wrist[1], -0.012];
  geo.userData.ridges = [1, 2, 3].map((k) => {
    const u = k / 3, x = 0.02 + (wrist[0] - 0.02) * u + 0.025 * u;
    return [x, -0.42 + 0.06 * u - 0.035 * Math.abs(Math.sin(u * PI * 3)) + 0.02, -0.095 - 0.016 - 0.012 * u];
  });
  return geo;
}
function foldedWings(g, ud, M, y, z) {
  const w = new THREE.Group();
  w.position.set(0, y, z);
  w.userData.keep = true;
  const geo = foldedWingGeo();
  const make = (side) => {
    const pivot = new THREE.Group();
    pivot.userData.keep = true;
    pivot.userData.sub = true;
    pivot.add(new THREE.Mesh(geo, M.wing));
    const wr = geo.userData.wrist;
    // arm bone from the shoulder blade up to the wrist, a hooked thumb claw on top
    pivot.add(taper([[0.02, -0.01, 0.004], [0.07, 0.17, 0.0], [wr[0], wr[1], wr[2] + 0.006]], 0.016, 0.009, M.horn, 14, 7));
    pivot.add(sphere(0.014, M.horn, wr[0], wr[1], wr[2] + 0.006, 8, 6));
    pivot.add(spike(0.01, 0.055, M.horn, [wr[0], wr[1] + 0.008, wr[2] + 0.006], [0.25, 1, -0.15]));
    // finger bones down the fold ridges, on the outer face
    for (const r of geo.userData.ridges) pivot.add(limb([wr[0], wr[1] - 0.01, wr[2] - 0.004], [r[0], r[1], r[2] - 0.004], 0.006, 0.003, M.horn, 5));
    pivot.scale.x = side;
    pivot.rotation.y = side * 0.05;
    w.add(pivot);
    return pivot;
  };
  const r = make(1), l = make(-1);
  g.add(w);
  ud.wings.push({ l, r, spread: 0.05, folded: true });
  return w;
}

function anchor(parent, ud, x, y, z, key = 'emitter') {
  const e = new THREE.Object3D();
  e.position.set(x, y, z);
  parent.add(e);
  ud[key] = e;
  return e;
}
// An animatable limb (weapon arm, neck...): `build` adds parts in the parent's coordinates, and the
// group pivots around `pivot`. Baked separately so it can swing during attacks.
function rig(parent, ud, pivot, build, key = 'arm') {
  const P = new THREE.Group();
  P.position.set(...pivot);
  P.userData.keep = true;
  P.userData.sub = true;
  P.userData.rest = P.position.clone();
  const I = new THREE.Group();
  I.position.set(-pivot[0], -pivot[1], -pivot[2]);
  P.add(I);
  build(I);
  parent.add(P);
  ud[key] = P;
  return P;
}
// dragon head facing +z; returns the group
// o.crownK stretches the crown spikes; o.emberCrown sets each one alight at the tip
function dragonHead(M, ud, s = 1, o = {}) {
  const h = new THREE.Group();
  // o.sharp: a longer, narrower muzzle drawn out to a fine tip, for the tower statues
  const prof = [[0, -0.068], [0.03, -0.06], [0.05, -0.036], [0.056, -0.006], [0.051, 0.025], [0.043, 0.05], [0.038, 0.07], [0.034, 0.09], [0.03, 0.11],
    ...(o.sharp ? [[0.024, 0.13], [0.017, 0.15], [0.0105, 0.166], [0.005, 0.176], [0, 0.18]] : [[0.026, 0.13], [0.019, 0.146], [0, 0.153]])];
  const headGeo = new THREE.LatheGeometry(prof.map(([r, y]) => V2(r, y)), 22);
  headGeo.rotateX(PI / 2);
  headGeo.scale(0.95, 0.78, 1);
  const skull = mesh(headGeo, M.scale, 0, -0.005, 0);
  h.add(skull);
  const rz = (z) => { for (let i = 0; i < prof.length - 1; i++) if (z <= prof[i + 1][1]) return prof[i][0] + (prof[i + 1][0] - prof[i][0]) * (z - prof[i][1]) / (prof[i + 1][1] - prof[i][1]); return 0; };
  const jawGeo = new THREE.LatheGeometry([[0, -0.05], [0.02, -0.046], [0.025, -0.01], [0.022, 0.03], [0.014, 0.048], [0, 0.052]].map(([r, y]) => V2(r, y)), 16);
  jawGeo.rotateX(PI / 2);
  jawGeo.scale(1, 0.36, 1);
  const jaw = mesh(jawGeo, M.scale, 0, -0.042, 0.072);
  jaw.rotation.x = o.jaw ?? 0.32;
  if (o.sharp) jaw.scale.set(0.85, 1, 1.22);
  h.add(jaw);
  const tooth = M.bone || M.horn;
  for (const s2 of [1, -1]) {
    for (const z of [-0.025, -0.005, 0.015, 0.035]) jaw.add(spike(0.0035, 0.013, tooth, [s2 * 0.019, 0.006, z], [0, 1, 0.1]));
    jaw.add(spike(0.005, 0.02, tooth, [s2 * 0.016, 0.006, 0.045], [0, 1, 0.15]));
    for (const z of [0.05, 0.07, 0.09, 0.105]) {
      const r = 0.04 - ((z - 0.03) / 0.11) * 0.016;
      h.add(spike(0.0035, 0.012, tooth, [s2 * r * 0.7, -0.01 - r * 0.55, z], [0, -1, 0.05]));
    }
    h.add(spike(0.005, 0.034, M.horn, [s2 * 0.046, -0.032, 0.0], [s2, -0.5, -0.7]));
    h.add(spike(0.004, 0.026, M.horn, [s2 * 0.04, -0.045, 0.02], [s2 * 0.8, -1, -0.5]));
  }
  // snout ridge: overlapping horn plates down the bridge of the nose, each a shallow keeled shell,
  // largest at the brow and shrinking toward the nostrils, the rear edge of each tucked under the next
  for (let i = 0; i < 6; i++) {
    const z = 0.126 - i * 0.0155, r = 0.0072 + i * 0.0012, y = -0.005 + rz(z) * 0.78 - r * 0.25;
    const pl = mesh(new THREE.SphereGeometry(r, 8, 4, 0, 2 * PI, 0, PI / 2), M.horn, 0, y, z);
    pl.scale.set(1.15, 0.6, 1.2);
    pl.rotation.x = 0.16;
    h.add(pl, spike(r * 0.38, r * 1.15, M.horn, [0, y + r * 0.45, z - r * 0.3], [0, 1, -0.75]));
  }
  h.add(box(0.036, 0.012, 0.08, M.glow, 0, -0.032, 0.075));
  for (const x of [-0.017, 0.017]) h.add(spike(0.005, 0.02, M.horn, [x * (o.sharp ? 0.8 : 1), -0.026, o.sharp ? 0.135 : 0.12], [0, -1, 0]));
  // a small horn on the tip of the sharpened muzzle
  if (o.sharp) h.add(spike(0.0055, 0.024, M.horn, [0, 0.008, 0.16], [0, 1, 0.45]));
  for (const s2 of [1, -1]) {
    // slanted, slit-shaped glowing eye set under a heavy horned brow ridge that sweeps back
    const eye = sphere(0.013, M.glow, s2 * 0.032, 0.014, 0.05, 10, 6);
    eye.scale.set(1.25, 0.55, 1.1);
    eye.rotation.z = s2 * 0.35;
    h.add(eye);
    // slit pupil on the eye's outer face
    const n = new THREE.Vector3(s2 * 0.78, 0.05, 0.62).normalize();
    const pu = sphere(0.0056, M.shadow || M.horn, s2 * 0.032 + n.x * 0.0128, 0.0158 + n.y * 0.0128, 0.05 + n.z * 0.0128, 5, 4);
    pu.scale.set(0.22, 0.9, 0.45);
    pu.rotation.set(0, s2 * 0.9, s2 * 0.2);
    h.add(pu);
    // a dark socket rim framing the eye, and a heavy scaled upper lid hooding its top third
    const sock = sphere(0.0153, M.shadow || M.horn, s2 * 0.032 - n.x * 0.0052, 0.014, 0.05 - n.z * 0.0052, 10, 6);
    sock.scale.set(1.25, 0.55, 1.1);
    sock.rotation.z = s2 * 0.35;
    const lidM = mesh(new THREE.SphereGeometry(0.0146, 10, 4, 0, 2 * PI, 0, PI * 0.3), M.scale, s2 * 0.032 - n.x * 0.001, 0.0145, 0.05 - n.z * 0.001);
    lidM.scale.set(1.25, 0.58, 1.1);
    lidM.rotation.z = s2 * 0.35;
    h.add(sock, lidM);
    h.add(taper([[s2 * 0.018, 0.03, 0.078], [s2 * 0.036, 0.031, 0.048], [s2 * 0.046, 0.034, 0.012], [s2 * 0.05, 0.042, -0.03]], 0.009, 0.005, M.horn, 12, 7));
    // nostrils on a raised snout tip
    if (o.sharp) {
      // flared slit nostrils set along the narrow tip
      const nos = sphere(0.0062, M.scale, s2 * 0.0085, 0.003, 0.162, 8, 6);
      nos.scale.set(0.9, 0.6, 1.6);
      const sl = sphere(0.0034, M.shadow || M.horn, s2 * 0.0098, 0.0048, 0.168, 6, 4);
      sl.scale.set(0.55, 0.6, 1.6);
      sl.rotation.y = s2 * 0.5;
      h.add(nos, sl);
    } else {
      const nos = sphere(0.009, M.scale, s2 * 0.012, 0.012, 0.135, 8, 6);
      nos.scale.set(1, 0.7, 1.3);
      h.add(nos, sphere(0.0042, M.shadow || M.horn, s2 * 0.013, 0.014, 0.144, 6, 4));
    }
    // cheek frill: a fan of spines behind the jaw hinge
    for (let i = 0; i < 3; i++) h.add(spike(0.0055 - i * 0.001, 0.04 - i * 0.006, M.horn, [s2 * 0.044, -0.02 - i * 0.012, -0.012 - i * 0.006], [s2 * 0.9, 0.15 - i * 0.35, -0.75]));
    if (o.horns !== false) h.add(taper([[s2 * 0.03, 0.03, -0.02], [s2 * 0.065, 0.06, -0.075], [s2 * 0.075, 0.105, -0.16]], 0.016, 0.002, M.horn, 14, 7));
    if (o.bigHorns) h.add(taper([[s2 * 0.045, 0.0, -0.03], [s2 * 0.1, 0.005, -0.08], [s2 * 0.13, 0.06, -0.14], [s2 * 0.12, 0.13, -0.16]], 0.017, 0.002, M.horn, 16, 7));
    h.add(spike(0.006, 0.03, M.horn, [s2 * 0.05, -0.01, -0.01], [s2, 0.2, -0.6]));
  }
  for (let i = 0; i < 4; i++) h.add(spike(0.008, 0.034 - i * 0.004, M.horn, [0, 0.036 - i * 0.012, -0.02 - i * 0.03], [0, 0.7, -1]));
  if (o.crown) {
    // the spikes rise from a forged band set with molten stones between them
    const cm = o.crownMat || M.horn, bandPt = (x) => [x, 0.036 - 2.2 * x * x, 0.004 - (Math.abs(x) / 0.016) * 0.008 - 3.5 * x * x];
    h.add(taper([-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].map((k) => bandPt(k * 0.016)), 0.0068, 0.0068, cm, 24, 6));
    h.add(taper([-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].map((k) => { const q = bandPt(k * 0.016); return [q[0], q[1] - 0.0075, q[2] + 0.001]; }), 0.0032, 0.0032, cm, 24, 4));
    for (const k of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
      const q = bandPt(k * 0.016), st = mesh(new THREE.OctahedronGeometry(0.0062, 0), M.glow, q[0], q[1] + 0.001, q[2] + 0.0085);
      st.scale.set(0.8, 1.1, 0.6);
      h.add(st, mesh(new THREE.TorusGeometry(0.0062, 0.0016, 3, 8), cm, q[0], q[1] + 0.001, q[2] + 0.008));
    }
    for (let i = -3; i <= 3; i++) {
      const ck = o.crownK ?? 1, len = (i === 0 ? 0.085 : 0.065 - Math.abs(i) * 0.006) * ck, b = [i * 0.016, 0.042, 0.0 - Math.abs(i) * 0.008], d = new THREE.Vector3(i * 0.3, 1, -0.35).normalize();
      h.add(spike(0.008 * (ck > 1 ? 1.35 : 1), len, o.crownMat || M.horn, b, d.toArray()));
      if (o.emberCrown) h.add(spike(0.0062, len * 0.42, M.glow, [b[0] + d.x * len * 0.62, b[1] + d.y * len * 0.62, b[2] + d.z * len * 0.62], d.toArray()));
    }
  }
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.03, 0.15);
  h.add(mouth);
  h.scale.setScalar(s);
  if (ud) ud.mouth = mouth;
  return h;
}

// ---------------------------------------------------------------- base
function base(g, M, color) {
  g.add(lathe([[0, 0], [0.372, 0], [0.388, 0.014], [0.388, 0.146], [0.37, 0.16], [0, 0.16]], M.base, 0, 48));
  const band = mesh(new THREE.CylinderGeometry(0.391, 0.391, 0.07, 64, 1, true), M.runes, 0, 0.08, 0);
  g.add(band);
  g.add(ring(0.39, 0.007, M.trim, 0.03), ring(0.39, 0.007, M.trim, 0.13));
  g.add(lathe([[0.3, 0], [0.404, 0], [0.404, 0.014], [0.392, 0.022], [0.3, 0.022]], M.base, 0, 48));
  g.add(lathe([[0.3, 0.16], [0.372, 0.16], [0.378, 0.165], [0.364, 0.172], [0.3, 0.172]], M.base, 0, 48));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2;
    g.add(sphere(0.0075, M.trim, Math.sin(a) * 0.396, 0.03, Math.cos(a) * 0.396, 6, 5));
  }
  if (color === 'w') {
    // a gold laurel wreath around the top rim: paired leaves along a cord, tied with a knot at the front
    g.add(ring(0.366, 0.0035, M.trim, 0.172));
    const leafGeo = new THREE.OctahedronGeometry(1, 0);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * PI * 2;
      if (Math.abs(Math.sin(a / 2)) < 0.05) continue;
      for (const sd of [1, -1]) {
        const lf = mesh(leafGeo, M.trim);
        lf.scale.set(0.009, 0.02, 0.003);
        const dir = [Math.cos(a) * 0.9 + Math.sin(a) * sd * 0.5, 0.12, -Math.sin(a) * 0.9 + Math.cos(a) * sd * 0.5];
        g.add(orient(lf, [Math.sin(a) * (0.366 + sd * 0.008), 0.176, Math.cos(a) * (0.366 + sd * 0.008)], dir));
      }
    }
    g.add(sphere(0.011, M.trim, 0, 0.175, 0.368, 8, 6), sphere(0.008, M.gem, 0, 0.176, 0.377, 8, 6));
    // inlaid top: a gold-banded ring of sixteen tiles round the figure, each tile set with a small
    // four-petalled gold rosette, and a gold star whose rays reach in toward the feet
    // the field is deep blue enamel, so ivory robes, white horses and steel stand out against it
    g.add(mesh(new THREE.CircleGeometry(0.3, 48).rotateX(-PI / 2), M.enamel, 0, 0.1625, 0), ring(0.3, 0.005, M.trim, 0.162));
    for (const r of [0.292, 0.205]) {
      g.add(mesh(new THREE.RingGeometry(r - 0.003, r + 0.003, 48).rotateX(-PI / 2), M.trim, 0, 0.1652, 0));
    }
    const petal = new THREE.OctahedronGeometry(1, 0);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2, b = a + PI / 16;
      const ln = box(0.0028, 0.0012, 0.087, M.trim, Math.sin(a) * 0.2485, 0.1654, Math.cos(a) * 0.2485);
      ln.rotation.y = a;
      g.add(ln);
      const cx = Math.sin(b) * 0.2485, cz = Math.cos(b) * 0.2485;
      for (let k = 0; k < 4; k++) {
        const pa = b + (k * PI) / 2, pt = mesh(petal, M.trim, cx + Math.sin(pa) * 0.008, 0.1654, cz + Math.cos(pa) * 0.008);
        pt.scale.set(0.004, 0.0012, 0.009);
        pt.rotation.y = pa;
        g.add(pt);
      }
      const boss = mesh(petal, i % 2 ? M.trim : M.gem, cx, 0.1658, cz);
      boss.scale.set(0.0038, 0.0022, 0.0038);
      g.add(boss);
      // star rays: long rays on the cardinal and diagonal lines, short ones between
      const L = i % 2 ? 0.035 : 0.06, ray = mesh(petal, M.trim, Math.sin(a) * (0.205 - L / 2), 0.1652, Math.cos(a) * (0.205 - L / 2));
      ray.scale.set(0.0075, 0.0012, L / 2);
      ray.rotation.y = a;
      g.add(ray);
    }
    // filigree: gold scrolls on the plinth below the rune band
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2 + PI / 16, pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, b = a - 0.1 + t * 0.2;
        pts.push([Math.sin(b) * 0.392, 0.03 + 0.012 * Math.sin(t * PI * 2), Math.cos(b) * 0.392]);
      }
      g.add(taper(pts, 0.0026, 0.0026, M.trim, 8, 3));
    }
  } else {
    // cracked obsidian: lava seams running out across the top from the figure, claw gouges by the
    // front edge, and a few chipped shards on the rim
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + r01(-0.3, 0.3), pts = [];
      let r = 0.2 + r01(0, 0.04), b = a;
      for (let k = 0; k < 5; k++) { pts.push([Math.sin(b) * r, 0.1725, Math.cos(b) * r]); r += 0.04; b += r01(-0.12, 0.12); }
      pts.push([Math.sin(b) * 0.372, 0.1725, Math.cos(b) * 0.372], [Math.sin(b) * 0.384, 0.15, Math.cos(b) * 0.384], [Math.sin(b) * 0.39, 0.12, Math.cos(b) * 0.39]);
      g.add(taper(pts, 0.0032, 0.0018, M.glow, 20, 4));
    }
    // three claw gouges raked into the stone: tapering dark grooves with torn, raised lips and a thread
    // of ember light glowing deep in each
    for (let k = -1; k <= 1; k++) {
      const a = 0.55 + k * 0.07, c = [Math.sin(a) * 0.32, Math.cos(a) * 0.32], d = [Math.sin(a + 0.5 + PI / 2), Math.cos(a + 0.5 + PI / 2)];
      const n = [-d[1], d[0]], len = 0.085 - Math.abs(k) * 0.01;
      const at = (t, side = 0, y = 0.1712) => { const bow = Math.sin(t * PI) * 0.006; return [c[0] + d[0] * (t - 0.5) * len + n[0] * (bow + side), y, c[1] + d[1] * (t - 0.5) * len + n[1] * (bow + side)]; };
      const ts = [0, 0.25, 0.5, 0.75, 1];
      const groove = taper(ts.map((t) => at(t)), 0.0085, 0.0015, M.shadow, 12, 6);
      groove.scale.y = 0.35;
      groove.position.y = 0.1712 * 0.65;
      g.add(groove);
      g.add(taper(ts.map((t) => at(t, 0, 0.1722)), 0.0016, 0.0005, M.glow, 12, 4));
      for (const sd of [1, -1]) g.add(taper(ts.map((t) => at(t, sd * 0.0085 * (1 - t * 0.7), 0.1722)), 0.0028, 0.0008, M.base, 10, 4));
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2 + 0.9;
      const rk = mesh(jaggedRock(r01(0.018, 0.028)), M.rock, Math.sin(a) * 0.35, 0.175, Math.cos(a) * 0.35);
      rk.scale.y = 0.6;
      rk.rotation.y = r01(0, 3);
      g.add(rk);
    }
  }
}

// ---------------------------------------------------------------- Holy Kingdom
// Surcoat panel (front or back) that hugs the torso() profile, is cinched at the belt, then
// flares over the mail skirt with folds deepening toward the hem
const TORSO_PROFILE = [[0.07, 0.095], [0.16, 0.115], [0.22, 0.11]];
function tabardGeo(w, side, hemDrop = 0.1) {
  const top = 0.215, rows = 12, cols = 14;
  const pos = [], uv = [], idx = [];
  const radiusAt = (t) => {
    if (t >= 0.07) {
      let r = 0.11;
      for (let i = 0; i < TORSO_PROFILE.length - 1; i++) {
        const [t0, r0] = TORSO_PROFILE[i], [t1, r1] = TORSO_PROFILE[i + 1];
        if (t <= t1) { r = r0 + (r1 - r0) * Math.max(0, (t - t0) / (t1 - t0)); break; }
      }
      return [r + 0.008, 0.78];
    }
    if (t >= 0) return [0.103 - (0.07 - t) / 0.07 * 0.008, 0.78 + (0.07 - t) / 0.07 * 0.14]; // cinched under the belt
    return [0.108 + (-t / hemDrop) * 0.032, 1];
  };
  for (let j = 0; j <= rows; j++) {
    const v = j / rows, t = top - v * (top + hemDrop);
    const [r, depth] = radiusAt(t);
    const hemK = t < 0 ? -t / hemDrop : 0;
    const half = 0.6 + 0.1 * hemK;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols, a = (u - 0.5) * 2 * half;
      const rr = r * (1 + 0.1 * hemK * Math.sin(u * PI * 5) + 0.025 * hemK * Math.sin(u * PI * 11 + 1));
      pos.push(Math.sin(a) * rr * w, t, Math.cos(a) * rr * depth * w * side);
      uv.push(u, 1 - v);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + cols + 1;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// a pauldron lame: a ring of plate (or an arc of one, from a0 round by arc) whose lower edge is cut
// into a row of n pointed scales
function scaleLameGeo(r, h, n, a0 = 0, arc = 2 * PI) {
  const cols = n * 4, pos = [], uvs = [], idx = [];
  for (let j = 0; j <= 2; j++) for (let i = 0; i <= cols; i++) {
    const a = a0 + (i / cols) * arc, tip = 1 - Math.abs(((i % 4) - 2) / 2), y = h / 2 - (j / 2) * (h + tip * h * 0.7 * (j / 2));
    const rr = r * (1 + 0.03 * (j / 2) + 0.015 * tip * (j / 2));
    pos.push(Math.sin(a) * rr, y, Math.cos(a) * rr);
    uvs.push(i / cols, 1 - j / 2);
  }
  for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) {
    const q = j * (cols + 1) + i, w = q + cols + 1;
    idx.push(q, w, q + 1, q + 1, w, w + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
// Holy pauldron: a domed shoulder cap edged in gold over three overlapping lames that flare down
// the upper arm, each lame trimmed in gold along its outer side and fixed with a pair of rivets,
// and a gold cross embossed on the dome, facing outward.
function holyPauldron(g, M, x, y, r, s) {
  // the dome is built of three overlapping plates, each lower edge standing proud of the plate under it
  const dome = lathe([[1, 0], [0.97, 0.25], [0.86, 0.42], [0.945, 0.445], [0.8, 0.6], [0.68, 0.68], [0.78, 0.705], [0.48, 0.88], [0.2, 0.98], [0, 1]].map(([a, b]) => [a * r, b * r]), M.steel, y, 24);
  dome.position.x = x;
  g.add(dome, ring(r * 0.96, r * 0.1, M.gold, y, x));
  for (const [rr, yy] of [[0.935, 0.44], [0.77, 0.7]]) {
    for (let i = 0; i < 6; i++) {
      const a = s * PI / 2 + (i - 2.5) * 0.42;
      g.add(sphere(r * 0.045, M.gold, x + Math.sin(a) * rr * r, y + yy * r - r * 0.02, Math.cos(a) * rr * r, 5, 4));
    }
  }
  // a raised haute-piece guarding the neck on the inner side of the dome, edged in gold
  {
    const arc = 1.5, a0 = -s * PI / 2 - arc / 2, hr = r * 0.7, hh = r * 0.36;
    g.add(mesh(new THREE.CylinderGeometry(hr * 1.06, hr, hh, 10, 1, true, a0, arc), M.steel, x, y + r * 0.7 + hh / 2, 0));
    g.add(mesh(new THREE.TorusGeometry(hr * 1.06, r * 0.05, 4, 10, arc).rotateZ(PI / 2 - a0 - arc).rotateX(PI / 2), M.gold, x, y + r * 0.7 + hh, 0));
  }
  const arc = 3.6;
  for (let i = 1; i <= 3; i++) {
    const lg = new THREE.Group();
    lg.position.set(x + s * i * r * 0.11, y - i * r * 0.34, 0);
    lg.rotation.z = s * (0.28 + i * 0.06);
    const rt = r * (0.95 + i * 0.07), rb = r * (1.0 + i * 0.09), h = r * 0.42;
    lg.add(mesh(new THREE.CylinderGeometry(rt, rb, h, 12, 1, true, s * PI / 2 - arc / 2, arc), M.steel));
    const eg = new THREE.TorusGeometry(rb, r * 0.065, 5, 14, arc);
    eg.rotateZ((s > 0 ? 0 : PI) - arc / 2);
    eg.rotateX(PI / 2);
    lg.add(mesh(eg, M.gold, 0, -h / 2, 0));
    for (const k of [-1, 1]) {
      const t = s * PI / 2 + k * 0.75, rm = (rt + rb) / 2 + r * 0.01;
      lg.add(sphere(r * 0.07, M.gold, Math.sin(t) * rm, 0, Math.cos(t) * rm, 5, 4));
    }
    g.add(lg);
  }
  const cg = new THREE.Group(), co = new THREE.Group();
  co.position.set(x, y, 0);
  co.rotation.y = -s * 0.7;
  cg.rotation.z = -s * 0.8;
  cg.add(box(r * 0.7, r * 0.08, r * 0.18, M.gold, 0, r * 0.98, 0), box(r * 0.18, r * 0.08, r * 0.5, M.gold, -s * r * 0.12, r * 0.98, 0));
  co.add(cg);
  g.add(co);
}

// Crusader leg harness from hip to ankle: a cuisse plate over the thigh, a cupped knee guard with a
// fan-shaped side wing, a greave swelling over the calf with a raised front ridge and gold rims, and
// dark mail showing at the back of the knee and over the ankle.
function crusaderLeg(g, M, hip, knee, ankle, side, k = 1) {
  const V = (a) => new THREE.Vector3(...a);
  const kd = V(knee).sub(V(ankle)), L = kd.length();
  const gr = lathe([[0.0295 * k, 0], [0.03 * k, L * 0.15], [0.038 * k, L * 0.58], [0.0355 * k, L * 0.9], [0.037 * k, L], [0, L]], M.steel, 0, 20);
  gr.scale.z = 0.95;
  g.add(orient(gr, [ankle[0], ankle[1] + 0.008, ankle[2]], kd.toArray()));
  for (const [t, r] of [[0.07, 0.031 * k], [0.97, 0.0375 * k]]) {
    const rg = mesh(new THREE.TorusGeometry(r, 0.0032, 5, 18).rotateX(PI / 2), M.gold);
    g.add(orient(rg, lerp3(ankle, knee, t), kd.toArray()));
  }
  // front ridge down the shin
  const fwd = new THREE.Vector3(0, 0, 1).projectOnPlane(kd.clone().normalize()).normalize();
  const fp = (t, r) => { const p = V(lerp3(ankle, knee, t)).addScaledVector(fwd, r); return p.toArray(); };
  g.add(taper([fp(0.12, 0.029 * k), fp(0.58, 0.0365 * k), fp(0.9, 0.034 * k)], 0.0035, 0.003, M.steel, 8, 4));
  // gold fillet along the ridge, hinge straps down each side riveted in gold, and a pair of fine
  // etched gold bands round the swell of the calf
  g.add(taper([fp(0.16, 0.0322 * k), fp(0.58, 0.0396 * k), fp(0.86, 0.0372 * k)], 0.0016, 0.0014, M.gold, 8, 4));
  const sideV = new THREE.Vector3().crossVectors(kd.clone().normalize(), fwd).normalize();
  const sp = (t, r, sd) => V(lerp3(ankle, knee, t)).addScaledVector(sideV, sd * r).toArray();
  const rAt = (t) => (t < 0.15 ? 0.0295 + 0.0005 * t / 0.15 : t < 0.58 ? 0.03 + 0.008 * (t - 0.15) / 0.43 : 0.038 - 0.0025 * (t - 0.58) / 0.32) * k;
  for (const sd of [1, -1]) {
    g.add(taper([0.14, 0.4, 0.62, 0.88].map((t) => sp(t, rAt(t) * 0.97 + 0.0015, sd)), 0.0042, 0.0038, M.steel, 10, 4));
    for (const t of [0.22, 0.5, 0.8]) g.add(sphere(0.0028, M.gold, ...sp(t, rAt(t) * 0.97 + 0.004, sd), 5, 4));
  }
  for (const t of [0.34, 0.74]) {
    const bandGeo = new THREE.TorusGeometry(rAt(t) + 0.0012, 0.0017, 3, 22).rotateX(PI / 2);
    bandGeo.scale(1, 1, 0.95);
    g.add(orient(mesh(bandGeo, M.gold), V(ankle).addScaledVector(kd.clone().normalize(), t * L).add(new THREE.Vector3(0, 0.008, 0)).toArray(), kd.toArray()));
  }
  // mail at the knee and ankle
  g.add(orient(cyl(0.033 * k, 0.033 * k, 0.026, M.shadow, 0, 0, 0, 12), lerp3(knee, ankle, 0.02), kd.toArray()));
  for (let i = 0; i < 3; i++) g.add(orient(mesh(new THREE.TorusGeometry(0.0335 * k, 0.0028, 4, 14).rotateX(PI / 2), M.shadow), lerp3(knee, ankle, -0.04 + i * 0.05), kd.toArray()));
  // cuisse: a curved plate over the front of the thigh, gold-edged at its foot
  const td = V(hip).sub(V(knee)), tl = td.length();
  const cu = mesh(new THREE.CylinderGeometry(0.041 * k, 0.037 * k, tl * 0.72, 12, 1, true, -PI * 0.42, PI * 0.84), M.steel);
  g.add(orient(cu, lerp3(knee, hip, 0.5), td.toArray()));
  const ce = mesh(new THREE.TorusGeometry(0.037 * k, 0.003, 4, 12, PI * 0.84).rotateZ(PI / 2 - PI * 0.42).rotateX(PI / 2), M.gold);
  g.add(orient(ce, lerp3(knee, hip, 0.14), td.toArray()));
  // knee guard: a cupped dome facing forward, gold rim and boss, a fan wing on the outer side
  const kf = [knee[0], knee[1] + 0.002, knee[2] + 0.012 * k];
  const kc = half(0.03 * k, M.steel, 0, 0, 0);
  kc.scale.set(1, 0.72, 1.1);
  g.add(orient(kc, kf, [0, 0.25, 1]));
  g.add(orient(mesh(new THREE.TorusGeometry(0.03 * k, 0.0035, 5, 18).rotateX(PI / 2), M.gold), kf, [0, 0.25, 1]));
  g.add(sphere(0.0065, M.gold, kf[0], kf[1] + 0.006, kf[2] + 0.021 * k, 6, 5));
  const wing = new THREE.Group();
  wing.position.set(knee[0] + side * 0.034 * k, knee[1], knee[2] + 0.004);
  wing.rotation.set(0, side * PI / 2, 0);
  const wd = cyl(0.022 * k, 0.022 * k, 0.004, M.steel, 0, 0, 0, 12);
  wd.rotation.x = PI / 2;
  wd.scale.set(0.85, 1.15, 1);
  wing.add(wd);
  const wr = mesh(new THREE.TorusGeometry(0.022 * k, 0.0026, 4, 16), M.gold);
  wr.scale.set(0.85, 1.15, 1);
  wing.add(wr, box(0.003, 0.034 * k, 0.004, M.gold, 0, 0, 0.002), sphere(0.004, M.gold, 0, 0, 0.004, 5, 4));
  g.add(wing);
}

// Draped bell sleeve from the elbow to the cuff: it widens toward the mouth, sags under its own
// weight so the underside hangs long and low, and ripples in soft folds; a gold band follows the hem.
function bellSleeve(g, el, end, r0, r1, mat, trim, { drop = 0.04, folds = 7, amp = 0.1 } = {}) {
  const A = new THREE.Vector3(...el), d = new THREE.Vector3(...end).sub(A), L = d.length();
  d.normalize();
  const dw = new THREE.Vector3(0, -1, 0).projectOnPlane(d).normalize(), sd = new THREE.Vector3().crossVectors(d, dw);
  const NI = 22, NJ = 9, pos = [], idx = [], rim = [];
  const P = (t, th) => {
    const w = (1 + Math.cos(th)) / 2, r = (r0 + (r1 - r0) * t ** 1.4) * (1 + amp * Math.sin(th * folds + 0.6) * t ** 1.2);
    const dir = dw.clone().multiplyScalar(Math.cos(th)).addScaledVector(sd, Math.sin(th));
    return A.clone().addScaledVector(d, t * L * (1 + 0.1 * w * t)).addScaledVector(dir, r).add(new THREE.Vector3(0, -drop * t * t * w, 0));
  };
  for (let j = 0; j <= NJ; j++) for (let i = 0; i <= NI; i++) {
    const p = P(j / NJ, (i / NI) * PI * 2);
    pos.push(p.x, p.y, p.z);
    if (j === NJ) rim.push(p.toArray());
  }
  for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) {
    const a = j * (NI + 1) + i, b = a + NI + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(mesh(geo, mat));
  if (trim) g.add(taper(rim, 0.0036, 0.0036, trim, 44, 4));
  return rim;
}

function crusaderTorso(g, M, y, w = 1, back = true) {
  torso(g, M.steel, y, w);
  for (const s of [1, -1]) g.add(mesh(tabardGeo(w, s), M.clothW, 0, y, 0));
  // gold cross, leaning with the chest so it lies on the cloth
  g.add(box(0.022, 0.12, 0.006, M.gold, 0, y + 0.11, 0.092 * w).rotateX(0.1), box(0.08, 0.022, 0.006, M.gold, 0, y + 0.14, 0.096 * w));
  g.add(ring(0.092 * w, 0.012, M.leather, y + 0.01));
  g.add(box(0.032, 0.026, 0.012, M.gold, 0, y + 0.01, 0.1 * w), box(0.014, 0.012, 0.014, M.leather, 0, y + 0.01, 0.103 * w));
  g.add(box(0.035, 0.04, 0.025, M.leather, 0.07 * w, y - 0.02, 0.07 * w).rotateY(0.6));
  for (let i = 0; i < 3; i++) g.add(ring((0.094 + i * 0.006) * w, 0.0055, M.steel, y - 0.012 - i * 0.017));
  if (back) {
    // the same cross on the back of the tabard, and the belt's tongue, keepers and studs behind
    g.add(box(0.022, 0.12, 0.006, M.gold, 0, y + 0.11, -0.092 * w).rotateX(-0.1), box(0.08, 0.022, 0.006, M.gold, 0, y + 0.14, -0.096 * w));
    for (let i = -3; i <= 3; i++) { const a = PI + i * 0.3; g.add(sphere(0.0048, M.gold, Math.sin(a) * 0.104 * w, y + 0.01, Math.cos(a) * 0.104 * w, 5, 4)); }
    g.add(box(0.012, 0.03, 0.005, M.leather, 0.03 * w, y - 0.008, 0.103 * w).rotateY(0.25), box(0.018, 0.016, 0.01, M.gold, -0.032 * w, y + 0.01, 0.098 * w).rotateY(-0.3));
  }
  for (const s of [1, -1]) {
    holyPauldron(g, M, s * 0.11 * w, y + 0.2, 0.052 * w, s);
    g.add(sphere(0.006, M.gold, s * 0.11 * w, y + 0.255, 0.01, 6, 5));
  }
  g.add(cyl(0.028, 0.032, 0.05, M.steel, 0, y + 0.27, 0, 10));
  g.add(cyl(0.046, 0.062, 0.03, M.steel, 0, y + 0.245, 0, 14), ring(0.047, 0.004, M.gold, y + 0.258));
}

// Sculpted warhorse head, from the poll at p0 toward the muzzle along dir: a deep jaw and flat cheeks
// narrowing to a fine nose and a soft muzzle, almond eyes under brow ridges, flared nostrils, leaf ears,
// a steel chanfron with gold ridge and rondel, a blue plume, and a bridle that follows the head's shape.
function horseHead(g, M, p0, dir) {
  const L = 0.205, N = 18;
  const u = new THREE.Vector3(...dir).normalize(), X = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(u, X).normalize(); // top of the head
  if (up.y < 0) up.negate();
  const o = new THREE.Vector3(...p0);
  //            s     width  top    bottom
  const prof = [[-0.04, 0, 0, 0], [-0.01, 0.026, 0.022, 0.026], [0.1, 0.041, 0.031, 0.046], [0.28, 0.04, 0.029, 0.05],
    [0.45, 0.031, 0.024, 0.033], [0.62, 0.027, 0.021, 0.025], [0.8, 0.03, 0.022, 0.026], [0.9, 0.0305, 0.021, 0.026], [0.95, 0.028, 0.0185, 0.023], [0.978, 0.0225, 0.0145, 0.018], [0.993, 0.014, 0.009, 0.011], [1.0, 0, 0, 0]];
  const at = (s) => {
    for (let i = 0; i < prof.length - 1; i++) if (s <= prof[i + 1][0]) {
      const a = prof[i], b = prof[i + 1], f = (s - a[0]) / (b[0] - a[0]), e = f * f * (3 - 2 * f);
      return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * (k === 1 ? e : f));
    }
    return [0, 0, 0];
  };
  const point = (s, phi, grow = 0) => {
    const [w, t, b] = at(s);
    const c = Math.cos(phi), sn = Math.sin(phi);
    return o.clone().addScaledVector(u, s * L).addScaledVector(X, (w + grow) * sn).addScaledVector(up, ((c > 0 ? t : b) + grow) * c);
  };
  const surf = (s0, s1, rows, phi0, phi1, cols, grow, mat, closed) => {
    const pos = [], idx = [];
    for (let j = 0; j <= rows; j++) {
      const s = s0 + ((s1 - s0) * j) / rows;
      for (let i = 0; i <= cols; i++) {
        const phi = phi0 + ((phi1 - phi0) * i) / cols;
        pos.push(...point(s, phi, typeof grow === 'function' ? grow(s, phi) : grow).toArray());
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + cols + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (closed) smoothSeams(geo);
    return new THREE.Mesh(geo, mat);
  };
  // the head itself (rings from the poll to the muzzle; profile ends close it)
  g.add(surf(-0.04, 1.0, 34, 0, 2 * PI, N, 0, M.horse, true));
  // chanfron over the face: a raised medial keel that swells over the brow, edges rolled outward into a
  // turned rim with rivets, a gold ridge down the keel and a rondel with a cross at the brow
  const keel = (s, phi) => 0.0045 + 0.0055 * Math.exp(-((phi / 0.32) ** 2)) * (0.55 + 0.45 * Math.exp(-(((s - 0.24) / 0.16) ** 2))) * Math.min(1, (s - 0.08) / 0.06, (0.82 - s) / 0.08);
  g.add(surf(0.08, 0.82, 14, -1.05, 1.05, 16, keel, M.steel));
  for (const sd of [1, -1]) {
    const edge = [0.09, 0.2, 0.32, 0.45, 0.6, 0.72, 0.81].map((s) => point(s, sd * (s < 0.36 ? 1.0 + 0.12 * Math.sin(((s - 0.09) / 0.27) * PI) : 1.03), 0.0055).toArray());
    g.add(taper(edge, 0.0026, 0.0026, M.steel, 16, 5));
    for (const s of [0.4, 0.52, 0.64, 0.76]) g.add(sphere(0.0024, M.gold, ...point(s, sd * 0.9, 0.0062).toArray(), 5, 4));
  }
  g.add(taper([-0.55, -0.3, 0, 0.3, 0.55].map((ph) => point(0.82, ph * 1.85, 0.0055).toArray()), 0.0026, 0.0026, M.steel, 12, 5));
  g.add(taper([0.09, 0.2, 0.3, 0.42, 0.55, 0.8].map((s) => point(s, 0, keel(s, 0) + 0.0028).toArray()), 0.0038, 0.0028, M.gold, 16, 5));
  const rp = point(0.26, 0, keel(0.26, 0) + 0.0035);
  g.add(orient(cyl(0.017, 0.017, 0.006, M.gold, 0, 0, 0, 14), rp.toArray(), up.toArray()));
  g.add(orient(box(0.006, 0.003, 0.022, M.gold, 0, 0, 0), rp.clone().addScaledVector(up, 0.004).toArray(), up.toArray()));
  g.add(orient(box(0.016, 0.003, 0.006, M.gold, 0, 0, 0), rp.clone().addScaledVector(up, 0.004).toArray(), up.toArray()));
  for (const sd of [1, -1]) {
    // eye under a brow ridge, ringed by the chanfron's eye guard
    const ep = point(0.21, sd * 1.32, -0.004);
    const eye = sphere(0.0085, M.shadow, ...ep.toArray(), 10, 8);
    eye.scale.set(0.7, 0.85, 1.25);
    g.add(eye);
    // flared steel eye guard: an open cup around the eye, rimmed in gold
    const gp = point(0.21, sd * 1.3, 0.004), gd = [sd, 0.15, 0];
    g.add(orient(lathe([[0.0104, -0.0045], [0.0122, -0.0045], [0.0166, 0.0042], [0.0148, 0.0046], [0.0104, -0.0045]], M.steel, 0, 14), gp.toArray(), gd));
    g.add(orient(new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.0022, 5, 14).rotateX(PI / 2), M.gold), gp.clone().add(new THREE.Vector3(...gd).normalize().multiplyScalar(0.0045)).toArray(), gd));
    g.add(taper([point(0.12, sd * 1.05, 0.002), point(0.2, sd * 1.12, 0.004), point(0.29, sd * 1.05, 0.002)].map((p) => p.toArray()), 0.004, 0.003, M.horse, 8, 5));
    // flared nostril with a dark opening, and the line of the mouth
    // large comma-shaped nostrils set high on the front of the muzzle, flaring outward
    const np = point(0.935, sd * 0.78, 0.0005);
    const nr = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0024, 5, 14).rotateX(PI / 2), M.horse);
    nr.scale.set(0.75, 1, 1.35);
    g.add(orient(nr, np.toArray(), np.clone().sub(point(0.935, 0, -0.02)).addScaledVector(u, 0.02).toArray()));
    const nh = sphere(0.0052, M.shadow, ...point(0.94, sd * 0.78, -0.0015).toArray(), 6, 5);
    nh.scale.set(0.8, 1.3, 0.8);
    g.add(nh);
    g.add(taper([point(0.78, sd * 2.05, 0.001), point(0.88, sd * 2.25, 0.001), point(0.96, sd * 2.6, 0.001)].map((p) => p.toArray()), 0.0022, 0.0018, M.shadow, 8, 4));
    // soft lower lip and chin under the muzzle
    if (sd > 0) {
      const lp = sphere(0.016, M.horse, ...point(0.925, PI, -0.007).toArray(), 12, 8);
      lp.scale.set(1.25, 0.75, 1.3);
      const ch = sphere(0.012, M.horse, ...point(0.82, PI, -0.004).toArray(), 10, 6);
      ch.scale.set(1.2, 0.8, 1.4);
      g.add(lp, ch);
    }
    // leaf-shaped ear, cupped forward
    // rounded leaf ear, pricked and turned forward, with a shadowed hollow facing the front
    const earProf = [[0, 0], [0.008, 0.006], [0.0105, 0.02], [0.0085, 0.036], [0.0035, 0.05], [0, 0.058]];
    const eg = new THREE.Group();
    const outer = lathe(earProf, M.horse, 0, 10);
    outer.scale.set(1, 1, 0.55);
    const inner = lathe(earProf.map(([r, y]) => [r * 0.55, y * 0.8 + 0.006]), M.shadow, 0, 8);
    inner.scale.set(1, 1, 0.3);
    inner.position.z = 0.0045;
    eg.add(outer, inner);
    const eDir = up.clone().addScaledVector(X, sd * 0.25).addScaledVector(u, 0.12).normalize();
    orient(eg, point(-0.01, sd * 0.55, 0.004).addScaledVector(up, 0.012).toArray(), eDir.toArray());
    eg.rotateY(sd * -0.35);
    g.add(eg);
    // bit ring at the corner of the mouth, reins running back to the rider's hands
    const bit = point(0.8, sd * 2.0, 0.006);
    g.add(orient(new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0025, 5, 12), M.gold), bit.toArray(), [0, 1, 0]));
    g.add(taper([bit.toArray(), [sd * 0.06, B + 0.49, 0.2], [sd * 0.04, B + 0.48, 0.07]], 0.004, 0.004, M.leather, 10, 5));
    // cheek strap from the bit up to the headpiece
    g.add(taper([point(0.78, sd * 1.95, 0.005), point(0.45, sd * 1.75, 0.005), point(0.08, sd * 1.6, 0.005), point(0.0, sd * 1.0, 0.006)].map((p) => p.toArray()), 0.0035, 0.0035, M.leather, 14, 5));
  }
  // noseband and throatlatch follow the head's cross-section
  for (const [s, grow] of [[0.74, 0.005], [0.04, 0.006]]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) pts.push(point(s, (i / 16) * 2 * PI, grow).toArray());
    g.add(taper(pts, 0.004, 0.004, M.leather, 32, 5));
  }
  // short blue plume rising from the headpiece
  const pp = point(-0.02, 0, 0.01);
  for (const [dx, k] of [[0, 1], [0.008, 0.85], [-0.008, 0.85]]) {
    g.add(taper([pp.toArray(), pp.clone().addScaledVector(up, 0.045 * k).add(new THREE.Vector3(dx, 0, 0)).addScaledVector(u, -0.01).toArray(), pp.clone().addScaledVector(up, 0.07 * k).add(new THREE.Vector3(dx * 2, 0, 0)).addScaledVector(u, -0.05).toArray()], 0.009, 0.003, M.clothB, 10, 6));
  }
}

const holy = {
  // Crusader: standing knight, spear grounded beside him, cross shield before him
  p(g, M, ud) {
    // braced stance: weight on the back leg, the shield-side leg forward
    const legs = [
      [[0.062, B + 0.33, -0.005], [0.07, B + 0.165, 0.02], [0.074, B + 0.035, -0.01]],
      [[-0.062, B + 0.33, 0.005], [-0.07, B + 0.17, 0.055], [-0.074, B + 0.035, 0.045]],
    ];
    for (const leg of legs) {
      chain(g, leg, [0.038, 0.032, 0.026], M.steel);
      crusaderLeg(g, M, leg[0], leg[1], leg[2], Math.sign(leg[0][0]));
    }
    putFoot(g, sabaton(M.steel, M.gold, M.leather, 0.095, 0.05, 0.03), [0.074, B + 0.002, 0.0], [0.12, 0, 1]);
    putFoot(g, sabaton(M.steel, M.gold, M.leather, 0.1, 0.05, 0.03), [-0.074, B + 0.002, 0.06], [-0.08, 0, 1]);
    const u = new THREE.Group();
    u.position.y = 0.08;
    g.add(u);
    g = u;
    g.add(folds(mesh(new THREE.CylinderGeometry(0.092, 0.127, 0.15, 32, 3, true), M.clothW, 0, B + 0.19, 0), 12, 0.085));
    crusaderTorso(g, M, B + 0.25);
    greatHelm(g, M, [0, B + 0.58, 0], 0.055).scale.setScalar(1.16);
    // scabbarded sword on the hip
    g.add(limb([0.1, B + 0.25, 0.04], [0.15, B + 0.07, -0.13], 0.013, 0.01, M.leather, 8));
    g.add(sphere(0.012, M.gold, 0.15, B + 0.07, -0.13, 6, 5), box(0.06, 0.012, 0.016, M.gold, 0.098, B + 0.262, 0.045));
    g.add(limb([0.098, B + 0.27, 0.045], [0.094, B + 0.31, 0.055], 0.008, 0.008, M.leather, 6), sphere(0.011, M.gold, 0.094, B + 0.315, 0.056, 6, 5));
    // spear arm + spear with pennant
    rig(g, ud, [0.11, B + 0.45, 0], (g) => {
    chain(g, [[0.11, B + 0.45, 0], [0.155, B + 0.36, 0.04], [0.14, B + 0.36, 0.12]], [0.03, 0.026, 0.026], M.steel);
    armDetail(g, [[0.11, B + 0.45, 0], [0.155, B + 0.36, 0.04], [0.14, B + 0.36, 0.12]], 0.026, M.steel, M.gold);
    gauntlet(g, [0.155, B + 0.36, 0.04], [0.14, B + 0.36, 0.12], 0.024, M.steel, M.gold);
    rig(g, ud, [0.14, B + 0.36, 0.12], (g) => {
    g.add(limb([0.14, B - 0.077, 0.125], [0.14, B + 0.8, 0.125], 0.009, 0.009, M.wood, 6), cone(0.011, 0.02, M.steel, 0.14, B - 0.07, 0.125, 6).rotateX(PI));
    {
      // leaf-shaped spearhead with a raised midrib, on a gold socket with side lugs
      const leaf = lathe([[0, 0], [0.011, 0.012], [0.019, 0.036], [0.015, 0.062], [0.006, 0.083], [0, 0.098]], M.steel, B + 0.805, 4);
      leaf.position.set(0.14, B + 0.805, 0.125);
      leaf.scale.set(1, 1, 0.34);
      g.add(leaf);
      g.add(cyl(0.0105, 0.0085, 0.032, M.gold, 0.14, B + 0.79, 0.125, 10), ring(0.011, 0.003, M.gold, B + 0.776, 0.14, 0.125));
      for (const s of [1, -1]) g.add(box(0.016, 0.006, 0.005, M.gold, 0.14 + s * 0.013, B + 0.782, 0.125));
    }
    // swallow-tailed pennant rippling in the wind, its free end lifting most, edged in a gold cord
    // with a gold tassel at each tail tip
    {
      const Lx = 0.14, rip = (x, v = 0.5) => 0.019 * Math.sin((x / Lx) * PI * 2.4 - 0.4 + (v - 0.5) * 0.9) * (x / Lx) ** 0.8;
      const L = (v) => Lx - 0.045 * (1 - Math.abs(2 * v - 1));
      const at = (u, v) => { const x = u * L(v), yb = (0.02 * x) / Lx, yt = 0.09 - (0.02 * x) / Lx; return [x, yb + v * (yt - yb) - 0.004 * Math.sin(u * PI * 3) * u, rip(x, v)]; };
      const NU = 24, NV = 8, pos = [], idx = [];
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) pos.push(...at(i / NU, j / NV));
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      pg.setIndex(idx);
      pg.computeVertexNormals();
      const fl = new THREE.Group();
      fl.position.set(0.14, B + 0.66, 0.12);
      fl.rotation.y = PI / 2;
      fl.add(mesh(pg, M.banner));
      const edge = (f, n) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(i / n)); return taper(pts, 0.0022, 0.0022, M.gold, n * 3, 4); };
      fl.add(edge((u) => at(u, 0), 8), edge((u) => at(u, 1), 8), edge((v) => at(1, v), 8));
      // a short gold fringe hanging from the lower edge
      for (let i = 1; i < 18; i++) {
        const q = at(i / 18, 0);
        fl.add(taper([q, [q[0] + 0.001, q[1] - 0.006, q[2]], [q[0] + 0.002, q[1] - 0.011, q[2]]], 0.0013, 0.0009, M.gold, 2, 3));
      }
      for (const v of [0, 1]) {
        const tp = at(1, v);
        fl.add(sphere(0.004, M.gold, ...tp, 6, 4), cone(0.0045, 0.014, M.gold, tp[0] + 0.002, tp[1] - 0.009, tp[2], 6).rotateX(PI));
      }
      const cx = 0.052, cz = rip(cx, 0.6) + 0.002;
      fl.add(box(0.05, 0.012, 0.004, M.gold, cx + 0.003, 0.055, cz), box(0.012, 0.055, 0.004, M.gold, cx - 0.002, 0.052, cz));
      fl.add(box(0.05, 0.012, 0.004, M.gold, cx + 0.003, 0.055, cz - 0.0042), box(0.012, 0.055, 0.004, M.gold, cx - 0.002, 0.052, cz - 0.0042));
      g.add(fl);
    }
    anchor(g, ud, 0.14, B + 0.84, 0.13);
    anchor(g, ud, 0.14, B + 0.88, 0.125, 'tip');
    }, 'wrist');
    });
    // shield arm
    chain(g, [[-0.11, B + 0.45, 0], [-0.16, B + 0.35, 0.04], [-0.12, B + 0.31, 0.1]], [0.03, 0.026, 0.026], M.steel);
    armDetail(g, [[-0.11, B + 0.45, 0], [-0.16, B + 0.35, 0.04], [-0.12, B + 0.31, 0.1]], 0.026, M.steel, M.gold);
    const sh = shield(0.17, 0.26, M.clothW, M.steel, crossEmblem(M.gold, M.clothB));
    shieldDress(sh, 0.17, 0.26, M);
    shieldEdge(sh, 0.17, 0.26, M);
    shieldBack(sh, 0.17, 0.26, M);
    sh.position.set(-0.12, B + 0.3, 0.135);
    sh.rotation.set(-0.08, -0.22, 0);
    g.add(sh);
  },

  // Cathedral Tower: octagonal stone tower with stained glass
  r(g, M, ud) {
    const oct = (rt, rb, h, mat, y) => g.add(mesh(new THREE.CylinderGeometry(rt, rb, h, 8), mat, 0, y, 0).rotateY(-PI / 8));
    oct(0.31, 0.32, 0.05, M.brick, B + 0.025);
    oct(0.3, 0.31, 0.012, M.main, B + 0.056);
    oct(0.235, 0.27, 0.66, M.brick, B + 0.36);
    oct(0.274, 0.276, 0.022, M.main, B + 0.14);
    oct(0.285, 0.245, 0.06, M.main, B + 0.72);
    g.add(mesh(new THREE.CylinderGeometry(0.243, 0.243, 0.018, 8, 1, true), M.gold, 0, B + 0.63, 0).rotateY(-PI / 8));
    // carved string course dividing the lower walls from the window stage: a projecting moulded band
    // with a gold bead line and a row of dentils beneath; and a cross-shaped arrow slit in a dressed
    // stone surround on each lower face (the gate face keeps its door)
    {
      const rAt = (y) => 0.27 - ((y - B - 0.03) / 0.66) * 0.035, ap = Math.cos(PI / 8), yc = B + 0.285;
      oct(rAt(yc) + 0.012, rAt(yc) + 0.016, 0.014, M.main, yc);
      oct(rAt(yc) + 0.005, rAt(yc) + 0.012, 0.012, M.main, yc - 0.013);
      g.add(mesh(new THREE.CylinderGeometry((rAt(yc) + 0.014) * 1.003, (rAt(yc) + 0.014) * 1.003, 0.004, 8, 1, true), M.gold, 0, yc + 0.001, 0).rotateY(-PI / 8));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * PI * 2, sx = Math.sin(a), sz = Math.cos(a);
        for (const t of [-0.6, -0.2, 0.2, 0.6]) {
          const d = mesh(new THREE.BoxGeometry(0.012, 0.01, 0.012), M.main, 0, 0, 0), w = (rAt(yc - 0.024) + 0.004) * ap;
          d.position.set(sx * w + Math.cos(a) * t * 0.08, yc - 0.024, sz * w - Math.sin(a) * t * 0.08);
          d.rotation.y = a;
          g.add(d);
        }
        if (k === 0) continue;
        const ys = B + 0.2, w = rAt(ys) * ap, sg = new THREE.Group();
        sg.position.set(sx * w, ys, sz * w);
        sg.rotation.y = a;
        sg.add(box(0.03, 0.1, 0.008, M.main, 0, 0, 0.002), box(0.05, 0.026, 0.008, M.main, 0, 0.012, 0.002));
        sg.add(box(0.009, 0.082, 0.006, M.shadow, 0, 0, 0.005), box(0.034, 0.009, 0.006, M.shadow, 0, 0.012, 0.005));
        sg.add(box(0.04, 0.008, 0.012, M.main, 0, -0.054, 0.004));
        g.add(sg);
      }
    }
    // corner buttresses with gabled caps
    for (let k = 0; k < 8; k++) {
      const c = (k / 8) * PI * 2 - PI / 8;
      const sx = Math.sin(c), sz = Math.cos(c);
      g.add(limb([sx * 0.285, B + 0.06, sz * 0.285], [sx * 0.25, B + 0.6, sz * 0.25], 0.024, 0.017, M.main, 4));
      g.add(cone(0.02, 0.045, M.main, sx * 0.25, B + 0.625, sz * 0.25, 4), sphere(0.006, M.gold, sx * 0.25, B + 0.65, sz * 0.25, 5, 4));
    }
    // machicolations under the parapet: stepped corbels, each three courses stepping outward, carrying
    // shallow arches between them
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * PI * 2, cg = new THREE.Group();
      cg.rotation.y = a;
      cg.add(box(0.024, 0.012, 0.012, M.main, 0, B + 0.66, 0.234), box(0.025, 0.012, 0.022, M.main, 0, B + 0.672, 0.239), box(0.026, 0.014, 0.032, M.main, 0, B + 0.685, 0.244));
      g.add(cg);
      const ag = new THREE.Group();
      ag.rotation.y = a + PI / 16;
      const arch = mesh(new THREE.TorusGeometry(0.037, 0.005, 4, 10, PI), M.main, 0, B + 0.674, 0.256);
      arch.scale.y = 0.65;
      ag.add(arch);
      g.add(ag);
    }
    // battlements: two gabled merlons on each face with arrow slits, and a slender pinnacle on each corner
    const pyr = new THREE.ConeGeometry(0.048, 0.032, 4).rotateY(PI / 4);
    for (let k = 0; k < 8; k++) for (const d of [-1, 1]) {
      const a = (k / 8) * PI * 2 + d * 0.2, sx = Math.sin(a), sz = Math.cos(a);
      const mg = new THREE.Group();
      mg.position.set(sx * 0.247, 0, sz * 0.247);
      mg.rotation.y = a;
      mg.add(box(0.068, 0.085, 0.052, M.main, 0, B + 0.792, 0), box(0.078, 0.012, 0.062, M.main, 0, B + 0.84, 0));
      const gb = mesh(pyr, M.main, 0, B + 0.862, 0);
      gb.scale.set(1.15, 1, 0.92);
      mg.add(gb, box(0.01, 0.04, 0.054, M.shadow, 0, B + 0.79, 0.0015), box(0.026, 0.008, 0.054, M.shadow, 0, B + 0.798, 0.0015));
      // moulded coping: a rounded roll under the cap on the outer face, a stepped plinth at the foot,
      // and a gold ball finial on the gable
      const roll = cyl(0.0055, 0.0055, 0.072, M.main, 0, B + 0.831, 0.028, 6);
      roll.rotation.z = PI / 2;
      mg.add(roll, box(0.074, 0.008, 0.006, M.main, 0, B + 0.754, 0.027), sphere(0.0055, M.gold, 0, B + 0.882, 0, 6, 4));
      g.add(mg);
    }
    for (let k = 0; k < 8; k++) {
      const c = (k / 8) * PI * 2 - PI / 8, sx = Math.sin(c), sz = Math.cos(c);
      g.add(cyl(0.022, 0.026, 0.1, M.main, sx * 0.268, B + 0.8, sz * 0.268, 8));
      g.add(cone(0.024, 0.11, M.main, sx * 0.268, B + 0.905, sz * 0.268, 8), ring(0.023, 0.004, M.gold, B + 0.852, sx * 0.268, sz * 0.268));
      for (const y of [0.885, 0.92]) for (let j = 0; j < 4; j++) {
        const t = (j / 4) * PI * 2 + c, rr = 0.016 - (y - 0.885) * 0.25;
        g.add(sphere(0.0045, M.gold, sx * 0.268 + Math.sin(t) * rr, B + y, sz * 0.268 + Math.cos(t) * rr, 4, 3));
      }
      g.add(sphere(0.008, M.gold, sx * 0.268, B + 0.965, sz * 0.268, 6, 5));
    }
    g.add(mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.02, 8), M.base, 0, B + 0.755, 0).rotateY(-PI / 8));
    for (let k = 0; k < 4; k++) g.add(box(0.44, 0.006, 0.012, M.trim, 0, B + 0.767, 0).rotateY((k * PI) / 4));
    // open lantern holding the holy flame, crowned by a slate spire with gold ribs and a gold cross
    g.add(cyl(0.085, 0.09, 0.016, M.main, 0, B + 0.773, 0, 8), ring(0.088, 0.004, M.gold, B + 0.782));
    // six leaded-glass lights in pointed gold tracery between slim stone posts
    const lit = new THREE.Shape();
    lit.moveTo(-0.027, -0.044); lit.lineTo(0.027, -0.044); lit.lineTo(0.027, 0.01);
    for (let i = 1; i <= 6; i++) { const t = i / 6; lit.lineTo(0.027 * Math.cos(t * PI / 2) ** 0.8, 0.01 + 0.034 * Math.sin(t * PI / 2)); }
    for (let i = 5; i >= 0; i--) { const t = i / 6; lit.lineTo(-0.027 * Math.cos(t * PI / 2) ** 0.8, 0.01 + 0.034 * Math.sin(t * PI / 2)); }
    lit.closePath();
    const litGeo = new THREE.ShapeGeometry(lit);
    { const pa = litGeo.attributes.position, uv = litGeo.attributes.uv;
      for (let i = 0; i < pa.count; i++) uv.setXY(i, 0.25 + pa.getX(i) / 0.11, 0.1 + (pa.getY(i) + 0.044) / 0.11); }
    const archPts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; archPts.push([-0.027 * Math.cos(t * PI / 2) ** 0.8, 0.01 + 0.034 * Math.sin(t * PI / 2), 0]); }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * PI * 2;
      g.add(cyl(0.0055, 0.0055, 0.09, M.main, Math.sin(a) * 0.068, B + 0.825, Math.cos(a) * 0.068, 6));
      const p = new THREE.Group(), c = a + PI / 6;
      p.position.set(Math.sin(c) * 0.0585, B + 0.826, Math.cos(c) * 0.0585);
      p.rotation.y = c;
      p.add(mesh(litGeo, M.glass));
      // gold arch, sill, mullion and a roundel in the head
      for (const s of [1, -1]) {
        p.add(taper([[s * 0.027, -0.044, 0.001], [s * 0.027, 0.01, 0.001]], 0.0024, 0.0024, M.gold, 4, 4));
        p.add(taper(archPts.map(([x, y]) => [s * x, y, 0.001]), 0.0024, 0.0024, M.gold, 4, 4));
      }
      p.add(box(0.058, 0.004, 0.004, M.gold, 0, -0.043, 0.001), box(0.0035, 0.05, 0.003, M.gold, 0, -0.018, 0.001));
      p.add(box(0.054, 0.003, 0.003, M.gold, 0, 0.008, 0.001));
      p.add(mesh(new THREE.TorusGeometry(0.0085, 0.0017, 4, 12), M.gold, 0, 0.024, 0.001));
      // dark lead cames in a diamond lattice across the lower light
      for (const d of [-0.026, 0, 0.026]) for (const sl of [1, -1]) {
        const ln = (0.052 - Math.abs(d)) * Math.SQRT2;
        const cm = box(0.0016, ln, 0.0016, M.shadow, d / 2, -0.017 - sl * d / 2, 0.0006);
        cm.rotation.z = sl * PI / 4;
        p.add(cm);
      }
      g.add(p);
    }
    g.add(sphere(0.032, M.glow, 0, B + 0.825, 0, 12, 8));
    g.add(cyl(0.09, 0.08, 0.016, M.main, 0, B + 0.876, 0, 8), ring(0.09, 0.004, M.gold, B + 0.884));
    // tiled roof: overlapping courses of slates, each course flaring out over the one below it
    for (let i = 0; i < 6; i++) {
      const r = (y) => 0.004 + 0.086 * (1 - y / 0.14), y0 = i * 0.0233, y1 = y0 + 0.027;
      g.add(mesh(new THREE.CylinderGeometry(r(y1) * 0.96, r(y0) * 1.07, y1 - y0, 8, 1), M.slate, 0, B + 0.884 + (y0 + y1) / 2, 0));
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * PI * 2;
      g.add(taper([[Math.sin(a) * 0.088, B + 0.885, Math.cos(a) * 0.088], [Math.sin(a) * 0.004, B + 1.012, Math.cos(a) * 0.004]], 0.0035, 0.002, M.gold, 4, 4));
    }
    // gilded cross on an orb: budded arms with trefoil ends, a ring at the crossing and a gem at its heart
    g.add(sphere(0.011, M.gold, 0, B + 1.018, 0, 10, 8), ring(0.011, 0.0022, M.gold, B + 1.018));
    g.add(box(0.008, 0.064, 0.006, M.gold, 0, B + 1.06, 0), box(0.044, 0.008, 0.006, M.gold, 0, B + 1.068, 0));
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0]]) {
      const ex = dx * 0.024, ey = B + 1.068 + dy * (dy ? 0.026 : 0);
      g.add(sphere(0.0058, M.gold, ex, ey, 0, 6, 5));
      for (const s of [1, -1]) g.add(sphere(0.0042, M.gold, ex + (dy ? s * 0.0055 : -dx * 0.004), ey + (dy ? -0.004 : s * 0.0055), 0, 5, 4));
    }
    g.add(mesh(new THREE.TorusGeometry(0.0125, 0.0022, 4, 16), M.gold, 0, B + 1.068, 0));
    g.add(sphere(0.0045, M.gem, 0, B + 1.068, 0.004, 6, 5));
    // stained-glass lancets with gold tracery and pointed hood moulds
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * PI * 2;
      const win = mesh(new THREE.PlaneGeometry(0.12, 0.26), M.glass, Math.sin(a) * 0.238, B + 0.4, Math.cos(a) * 0.238);
      win.rotation.order = 'YXZ';
      win.rotation.set(-0.053, a, 0);
      g.add(win);
      const frame = mesh(new THREE.PlaneGeometry(0.15, 0.29), M.gold, Math.sin(a) * 0.236, B + 0.4, Math.cos(a) * 0.236);
      frame.rotation.order = 'YXZ';
      frame.rotation.set(-0.053, a, 0);
      g.add(frame);
      const tr = new THREE.Group();
      tr.position.set(Math.sin(a) * 0.239, B + 0.4, Math.cos(a) * 0.239);
      tr.rotation.order = 'YXZ';
      tr.rotation.set(-0.053, a, 0);
      tr.add(box(0.007, 0.25, 0.006, M.gold, 0, 0, 0.003), box(0.115, 0.007, 0.006, M.gold, 0, 0.03, 0.003));
      tr.add(mesh(new THREE.TorusGeometry(0.024, 0.0035, 5, 18), M.gold, 0, 0.085, 0.004));
      for (const s of [1, -1]) {
        tr.add(limb([s * 0.078, 0.11, 0.008], [0, 0.19, 0.008], 0.009, 0.009, M.main, 5));
        tr.add(box(0.016, 0.26, 0.016, M.main, s * 0.079, -0.02, 0.006));
      }
      tr.add(box(0.18, 0.016, 0.032, M.main, 0, -0.145, 0.012));
      g.add(tr);
    }
    // arched oak door: vertical planks over a dark backing, two iron strap hinges ending in split
    // scroll tips and fixed with gold studs, a ring knocker on a boss, in a doubly moulded arch with
    // a keystone
    g.add(box(0.09, 0.1, 0.02, M.shadow, 0, B + 0.1, 0.262));
    const arch = cyl(0.045, 0.045, 0.02, M.shadow, 0, B + 0.15, 0.262, 12);
    arch.rotation.x = PI / 2;
    g.add(arch);
    for (let i = -2; i <= 2; i++) {
      // each plank's top follows the arch
      const x0 = i * 0.018 - 0.0082, x1 = i * 0.018 + 0.0082, ps = new THREE.Shape();
      const ya = (x) => 0.1 + Math.sqrt(Math.max(0, 0.0438 * 0.0438 - x * x));
      ps.moveTo(x0, 0); ps.lineTo(x1, 0);
      for (let k = 0; k <= 4; k++) { const x = x1 - (x1 - x0) * k / 4; ps.lineTo(x, ya(x)); }
      ps.closePath();
      g.add(mesh(new THREE.ExtrudeGeometry(ps, { depth: 0.005, bevelEnabled: false }), M.wood, 0, B + 0.05, 0.2705));
    }
    for (const y of [0.075, 0.14]) {
      g.add(box(0.078, 0.009, 0.004, M.shadow, -0.004, B + y, 0.2775));
      g.add(taper([[0.031, B + y, 0.2775], [0.04, B + y + 0.004, 0.2775], [0.043, B + y + 0.011, 0.2775], [0.038, B + y + 0.013, 0.2775]], 0.0035, 0.0012, M.shadow, 6, 4));
      g.add(taper([[0.031, B + y, 0.2775], [0.04, B + y - 0.004, 0.2775], [0.043, B + y - 0.011, 0.2775], [0.038, B + y - 0.013, 0.2775]], 0.0035, 0.0012, M.shadow, 6, 4));
      for (const x of [-0.034, -0.016, 0.002, 0.02]) g.add(sphere(0.0022, M.gold, x, B + y, 0.2795, 4, 3));
      g.add(cyl(0.004, 0.004, 0.012, M.shadow, -0.044, B + y, 0.276, 6));
    }
    g.add(sphere(0.0065, M.gold, 0.02, B + 0.112, 0.278, 6, 5));
    g.add(mesh(new THREE.TorusGeometry(0.0095, 0.0022, 5, 14), M.gold, 0.02, B + 0.102, 0.2795).rotateX(-0.25));
    g.add(mesh(new THREE.TorusGeometry(0.055, 0.011, 6, 16, PI), M.main, 0, B + 0.15, 0.268));
    g.add(mesh(new THREE.TorusGeometry(0.0475, 0.0035, 5, 16, PI), M.main, 0, B + 0.15, 0.2745));
    g.add(box(0.016, 0.02, 0.026, M.main, 0, B + 0.207, 0.27));
    for (const s of [1, -1]) g.add(box(0.018, 0.1, 0.022, M.main, s * 0.055, B + 0.1, 0.268), cyl(0.0035, 0.0035, 0.1, M.main, s * 0.0475, B + 0.1, 0.2745, 5));
    // a gabled porch over the doorway: carved capitals and plinths on the jambs, an outer moulded
    // archivolt, and a low stone gable with a rolled coping, knob crockets, a gold finial, and a
    // gold quatrefoil and cross carved into its face
    for (const s of [1, -1]) {
      g.add(box(0.026, 0.012, 0.028, M.main, s * 0.055, B + 0.154, 0.268), box(0.024, 0.006, 0.026, M.gold, s * 0.055, B + 0.146, 0.268));
      g.add(box(0.026, 0.014, 0.028, M.main, s * 0.055, B + 0.057, 0.268));
    }
    g.add(mesh(new THREE.TorusGeometry(0.0665, 0.0055, 5, 18, PI), M.main, 0, B + 0.152, 0.27));
    {
      const gs = new THREE.Shape();
      gs.moveTo(-0.078, 0); gs.lineTo(0.078, 0); gs.lineTo(0, 0.058); gs.closePath();
      g.add(mesh(new THREE.ExtrudeGeometry(gs, { depth: 0.012, bevelEnabled: false }), M.main, 0, B + 0.198, 0.256));
      for (const sd of [1, -1]) {
        const a = [sd * 0.082, B + 0.196, 0.269], b = [0, B + 0.259, 0.269];
        g.add(taper([a, b], 0.0058, 0.0058, M.main, 6, 6));
        for (const t of [0.25, 0.5, 0.75]) {
          const p = lerp3(a, b, t);
          g.add(sphere(0.0055, M.main, p[0], p[1] + 0.005, p[2] + 0.001, 6, 4));
        }
      }
      g.add(sphere(0.0065, M.gold, 0, B + 0.266, 0.269, 8, 6));
      const qc = [0, B + 0.237, 0.2695];
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * PI * 2;
        g.add(mesh(new THREE.TorusGeometry(0.0045, 0.0014, 4, 12, PI * 1.5), M.gold, qc[0] + Math.cos(a) * 0.0055, qc[1] + Math.sin(a) * 0.0055, qc[2]).rotateZ(a - PI * 0.75));
      }
      g.add(box(0.004, 0.016, 0.003, M.gold, qc[0], qc[1], qc[2] + 0.001), box(0.012, 0.004, 0.003, M.gold, qc[0], qc[1] + 0.003, qc[2] + 0.001));
    }
    anchor(g, ud, 0, B + 0.86, 0.15);
  },

  // Paladin Rider: armored knight on a prancing white horse, sword raised
  n(g, M, ud) {
    // The horse rears: everything but the hind legs is pitched up about the hips, the neck is turned
    // aside so the head shows past the rider from behind as well as in front, and the rider leans
    // forward again to stay upright in the saddle.
    const ground = g, horse = new THREE.Group(), hi = new THREE.Group(), hips = [0, B + 0.35, -0.15];
    horse.position.set(...hips);
    horse.rotation.x = -0.34;
    hi.position.set(-hips[0], -hips[1], -hips[2]);
    horse.add(hi);
    ground.add(horse);
    g = hi;
    const barrel = new THREE.LatheGeometry([[0, -0.25], [0.05, -0.235], [0.08, -0.2], [0.096, -0.15], [0.094, -0.1], [0.086, -0.04], [0.087, 0.03], [0.094, 0.09], [0.088, 0.14], [0.07, 0.18], [0.04, 0.205], [0, 0.215]].map(([r, y]) => V2(r, y)), 28);
    barrel.rotateX(PI / 2);
    barrel.scale(0.86, 1, 1);
    g.add(mesh(barrel, M.horse, 0, B + 0.365, 0));
    for (const s of [1, -1]) {
      const haunch = sphere(0.068, M.horse, s * 0.042, B + 0.37, -0.15, 14, 10);
      haunch.scale.set(0.8, 1, 1.15);
      const shoulder = sphere(0.058, M.horse, s * 0.045, B + 0.35, 0.11, 14, 10);
      shoulder.scale.set(0.75, 1.15, 0.9);
      g.add(haunch, shoulder);
    }
    // peytral: a contoured steel breastplate wrapping the chest from shoulder to shoulder and dipping
    // between the forelegs, cut higher at the sides so the legs move freely; a medial ridge, gold
    // trim round every edge with rivets, and a domed boss over the breastbone carrying a raised cross
    {
      const C = [0, B + 0.355, 0.092], R = [0.118, 0.106, 0.145], A = 1.38, cols = 26, rows = 9;
      const top = (a) => 0.5 - 0.12 * Math.abs(a / A);
      const bot = (a) => -0.82 + 0.5 * Math.pow(Math.abs(a / A), 1.6);
      const P = (a, e, o = 0) => {
        const ridge = 0.006 * Math.exp(-((a / 0.09) ** 2)), k = 1 + o + ridge / R[2];
        return [R[0] * k * Math.cos(e) * Math.sin(a), C[1] + R[1] * k * Math.sin(e), C[2] + R[2] * k * Math.cos(e) * Math.cos(a)];
      };
      const at = (u, v, o = 0) => { const a = -A + 2 * A * u; return P(a, top(a) + (bot(a) - top(a)) * v, o); };
      const pos = [], idx = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pos.push(...at(i / cols, j / rows));
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const q = j * (cols + 1) + i, r = q + cols + 1;
        idx.push(q, r, q + 1, q + 1, r, r + 1);
      }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      pg.setIndex(idx);
      pg.computeVertexNormals();
      g.add(mesh(pg, M.steel), mesh(insideOut(pg.clone()), M.steel));
      const edge = (f, n) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(i / n)); return pts; };
      g.add(taper(edge((u) => at(u, 0, 0.012), 16), 0.0055, 0.0055, M.gold, 40, 5));
      g.add(taper(edge((u) => at(u, 1, 0.012), 16), 0.0055, 0.0055, M.gold, 40, 5));
      for (const u of [0, 1]) g.add(taper(edge((v) => at(u, v, 0.012), 4), 0.0055, 0.0055, M.gold, 8, 5));
      for (let i = 1; i < 12; i++) {
        if (i === 6) continue;
        g.add(sphere(0.0042, M.gold, ...at(i / 12, 0.1, 0.03), 5, 4), sphere(0.0042, M.gold, ...at(i / 12, 0.9, 0.03), 5, 4));
      }
      // boss and cross over the breastbone
      const bc = at(0.5, 0.42, 0.04), bp = new THREE.Group();
      bp.position.set(...bc);
      const boss = sphere(0.03, M.steel, 0, 0, 0, 16, 10);
      boss.scale.z = 0.45;
      bp.add(boss, mesh(new THREE.TorusGeometry(0.031, 0.0045, 5, 20), M.gold, 0, 0, 0));
      bp.add(box(0.009, 0.044, 0.008, M.gold, 0, 0, 0.012), box(0.032, 0.009, 0.008, M.gold, 0, 0.006, 0.012));
      g.add(bp);
    }
    const neck0 = g.children.length;
    g.add(taper([[0, B + 0.37, 0.1], [0, B + 0.53, 0.19], [0, B + 0.63, 0.21]], 0.07, 0.045, M.horse, 14, 12));
    // head + bridle
    horseHead(g, M, [0, B + 0.65, 0.2], [0, -0.1, 0.11]);
    // mane drape: one wavy mass of hair lying over the crest and down the off side of the neck, combed
    // into grooved strands that end in uneven pointed tips, beneath the finer loose locks
    {
      const crest = new THREE.CatmullRomCurve3([[0, B + 0.4, 0.12], [0, B + 0.53, 0.19], [0, B + 0.63, 0.21]].map((q) => new THREE.Vector3(...q)));
      const C = 40, R = 6, pos = [], idx = [];
      for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
        const t = 0.06 + (0.84 * i) / C, v = j / R, p = crest.getPointAt(t), tg = crest.getTangentAt(t);
        const r = 0.065 - 0.02 * t, nb = new THREE.Vector3(0, tg.z, -tg.y).normalize();
        const tipCut = 0.72 + 0.28 * Math.abs(Math.sin(i * 1.9 + 0.4)), vv = Math.min(v, tipCut) / tipCut;
        const th = vv * (1.05 + 0.5 * (1 - t)), groove = 0.0032 * Math.cos(i * PI * 0.5) * Math.sin(vv * PI * 0.9);
        const out = 0.009 + groove - 0.006 * vv * vv;
        const q = p.clone().addScaledVector(nb, Math.cos(th) * (r + out)).addScaledVector(new THREE.Vector3(1, 0, 0), Math.sin(th) * (r + out));
        q.y -= 0.03 * vv * vv * (1 - t * 0.5);
        q.addScaledVector(tg, 0.006 * Math.sin(vv * 4 + i * 0.7) * vv);
        pos.push(q.x, q.y, q.z);
      }
      for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
        const a = j * (C + 1) + i, c = a + C + 1;
        idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, M.horse));
    }
    // flowing mane: locks root along the crest and fall to the off side, longer toward the withers
    {
      const crest = new THREE.CatmullRomCurve3([[0, B + 0.4, 0.12], [0, B + 0.53, 0.19], [0, B + 0.63, 0.21]].map((p) => new THREE.Vector3(...p)));
      // two layers of fine locks: each rises off the crest, rolls over and falls down the off side of the
      // neck in a soft wave, the longest toward the withers; a few stray locks fall to the near side
      const n = 22;
      for (let layer = 0; layer < 2; layer++) for (let i = 0; i < n; i++) {
        const t = 0.08 + (0.8 * (i + layer * 0.5)) / n;
        const p = crest.getPointAt(Math.min(1, t)), tg = crest.getTangentAt(Math.min(1, t));
        const r = 0.065 + (0.045 - 0.065) * t;
        const nb = new THREE.Vector3(0, tg.z, -tg.y).normalize();
        const root = p.clone().addScaledVector(nb, r * 0.9);
        const side = i % 7 === 3 ? -1 : 1, len = (0.06 + (1 - t) * 0.06) * (layer ? 0.8 : 1) * (0.85 + 0.3 * ((i * 5) % 7) / 7);
        const X = new THREE.Vector3(side, 0, 0), D = new THREE.Vector3(0, -1, 0);
        const pts = [
          root,
          root.clone().addScaledVector(nb, 0.012).addScaledVector(X, 0.012),
          root.clone().addScaledVector(nb, 0.004).addScaledVector(X, 0.034 + r * 0.25).addScaledVector(D, len * 0.35).addScaledVector(tg, -0.006),
          root.clone().addScaledVector(X, 0.04 + r * 0.3).addScaledVector(D, len * 0.7).addScaledVector(tg, 0.004),
          root.clone().addScaledVector(X, 0.036 + r * 0.32).addScaledVector(D, len).addScaledVector(tg, -0.01),
        ];
        g.add(taper(pts.map((v) => v.toArray()), layer ? 0.0095 : 0.011, 0.0015, M.horse, 12, 5));
      }
    }
    grow(g, neck0, [0, B + 0.4, 0.12], 1.2, [0.1, 0.5, 0]);
    // caparison: saddle blanket with hanging skirts
    const blanket = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 14, 1, true, PI - 1.1, 2.2), M.clothB, 0, B + 0.37, -0.02);
    blanket.rotation.x = PI / 2;
    g.add(blanket);
    for (const s of [1, -1]) {
      g.add(limb([s * 0.089, B + 0.415, -0.14], [s * 0.089, B + 0.415, 0.1], 0.006, 0.006, M.gold, 6));
      // side skirt: continues down from the blanket's edge, flaring a little, with soft folds
      const skirtX = (v, z) => s * (0.089 + 0.028 * Math.pow(v, 1.3) + 0.005 * v * Math.sin((z + 0.16) * 70));
      // its lower edge is dagged into rounded scallops, followed by the gold hem cord, with a short gold
      // fringe hanging from it
      const dag = (z) => 0.014 * Math.abs(Math.sin(((z + 0.14) / 0.03) * PI));
      const sg = new THREE.PlaneGeometry(0.24, 0.1, 48, 5);
      const sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const z = sp.getX(i) - 0.02, v = Math.min(1, Math.max(0, 0.5 - sp.getY(i) / 0.1));
        sp.setXYZ(i, skirtX(v, z), B + 0.415 - v * (0.1 + dag(z)), z);
      }
      sg.computeVertexNormals();
      g.add(mesh(sg, M.clothB));
      const hemPts = [];
      for (let i = 0; i <= 48; i++) { const z = -0.14 + i * 0.005; hemPts.push([skirtX(1, z) + s * 0.004, B + 0.315 - dag(z), z]); }
      g.add(taper(hemPts, 0.0042, 0.0042, M.gold, 96, 5));
      for (let i = 1; i < 48; i += 2) {
        const q = hemPts[i];
        g.add(taper([q, [q[0] + s * 0.0015, q[1] - 0.007, q[2]], [q[0] + s * 0.002, q[1] - 0.012, q[2]]], 0.0014, 0.0009, M.gold, 2, 3));
      }
      // gold cross on the flank, laid on the cloth
      const cx = skirtX(0.45, -0.02) + s * 0.004;
      const cr = new THREE.Group();
      cr.position.set(cx, B + 0.37, -0.02);
      cr.rotation.z = s * 0.3;
      cr.add(box(0.004, 0.05, 0.012, M.gold, 0, 0, 0), box(0.004, 0.012, 0.038, M.gold, 0, 0.008, 0));
      g.add(cr);
    }
    // shod hoof: a sloped dark horn wall that is lower at the heel, a gold coronet band, and a gold
    // shoe nailed round the rim with the open heel to the back
    const hoofGeo = new THREE.LatheGeometry([[0, 0], [0.025, 0], [0.0255, 0.004], [0.022, 0.018], [0.0185, 0.03], [0, 0.03]].map(([x, y]) => V2(x, y)), 14);
    {
      const hp = hoofGeo.attributes.position;
      for (let i = 0; i < hp.count; i++) {
        const y = hp.getY(i), z = hp.getZ(i);
        hp.setXYZ(i, hp.getX(i), y * (1 - 0.35 * Math.max(0, -z) / 0.025), z + y * 0.35);
      }
      hoofGeo.computeVertexNormals();
    }
    const hoof = (p, dir) => {
      const h = orient(new THREE.Group(), p, dir);
      // polished dark-brown horn instead of flat black, so the wall shades and catches light, ringed
      // with faint growth lines; underneath, a dark sole with a V-shaped frog
      h.add(mesh(hoofGeo, M.leather, 0, -0.015, 0));
      for (const [y, r] of [[-0.0075, 0.0235], [0.0, 0.0218]]) {
        const gl = mesh(new THREE.TorusGeometry(r, 0.0009, 3, 18), M.shadow, 0, y, y * 0.35 + 0.0045);
        gl.rotation.x = PI / 2 - 0.22;
        gl.scale.set(1, 1.0, 1);
        h.add(gl);
      }
      h.add(mesh(new THREE.TorusGeometry(0.0195, 0.0035, 5, 14), M.gold, 0, 0.012, 0.009).rotateX(PI / 2 - 0.3));
      const sole = mesh(new THREE.CircleGeometry(0.0225, 14), M.shadow, 0, -0.0153, 0);
      sole.rotation.x = PI / 2;
      h.add(sole);
      for (const sd of [1, -1]) h.add(taper([[0, -0.0158, 0.012], [sd * 0.006, -0.0158, -0.006], [sd * 0.009, -0.0158, -0.018]], 0.0028, 0.002, M.leather, 4, 4));
      // a broad gold shoe proud of the rim, open at the heel
      const shoe = mesh(new THREE.TorusGeometry(0.0232, 0.0042, 4, 16, PI * 1.5), M.gold, 0, -0.0142, 0);
      shoe.rotation.set(PI / 2, 0, PI * 0.75);
      shoe.scale.set(1, 1, 0.75);
      h.add(shoe);
      for (let k = 0; k < 6; k++) {
        const b = k < 3 ? PI * 0.35 + k * 0.32 : PI * 0.65 - (k - 3) * 0.32;
        h.add(sphere(0.0022, M.gold, Math.cos(b) * 0.024 * (k < 3 ? 1 : -1), -0.01, Math.sin(b) * 0.024, 4, 3));
      }
      g.add(h);
    };
    // leg detail from knee (or hock) to fetlock: a tendon running down the back of the cannon, a
    // feathered fetlock of hair locks falling over the hoof, and for the hind leg a pointed hock
    // muscling on the upper leg: a swelling forearm on the foreleg and a gaskin on the hind leg
    const muscle = (top, knee, fwd, hind) => {
      const a = lerp3(top, knee, 0.12), b = lerp3(top, knee, 0.45), c = lerp3(top, knee, 0.88);
      g.add(taper([[a[0], a[1], a[2] + fwd * 0.006], [b[0], b[1], b[2] + fwd * 0.009], [c[0], c[1], c[2] + fwd * 0.002]], hind ? 0.036 : 0.034, 0.022, M.horse, 10, 10));
    };
    const legDetail = (knee, fet, end, back, hock) => {
      const k2 = lerp3(knee, fet, 0.12), f2 = lerp3(knee, fet, 0.92);
      g.add(taper([[k2[0], k2[1], k2[2] + back * 0.017], lerp3([k2[0], k2[1], k2[2] + back * 0.02], [f2[0], f2[1], f2[2] + back * 0.02], 0.5), [f2[0], f2[1], f2[2] + back * 0.017]], 0.009, 0.01, M.horse, 6, 6));
      if (hock) g.add(taper([[knee[0], knee[1] - 0.004, knee[2] + back * 0.014], [knee[0], knee[1] + 0.012, knee[2] + back * 0.024], [knee[0], knee[1] + 0.022, knee[2] + back * 0.026]], 0.013, 0.006, M.horse, 6, 6));
      else { const kc = sphere(0.02, M.horse, knee[0], knee[1], knee[2] - back * 0.006, 8, 6); kc.scale.set(1.0, 1.2, 0.75); g.add(kc); }
      const d = new THREE.Vector3(end[0] - fet[0], end[1] - fet[1], end[2] - fet[2]).normalize();
      // soft feathering: overlapping locks hugging the pastern and longest at the back
      for (let i = 0; i < 16; i++) {
        const a = -PI * 0.92 + (i / 15) * PI * 1.84, rr = 0.019, o = [Math.sin(a) * rr, 0, -Math.cos(a) * rr * back];
        const l = 0.03 + 0.02 * Math.cos(a / 2) * Math.cos(a / 2) + 0.005 * (i % 2);
        const p0 = [fet[0] + o[0], fet[1] + 0.01 - 0.004 * (i % 2), fet[2] + o[2]];
        g.add(taper([p0, [p0[0] + o[0] * 0.1 + d.x * l * 0.5, p0[1] + d.y * l * 0.5, p0[2] + o[2] * 0.1 + d.z * l * 0.5], [p0[0] + o[0] * 0.28 + d.x * l, p0[1] + d.y * l, p0[2] + o[2] * 0.28 + d.z * l]], 0.0085, 0.0025, M.horse, 5, 4));
      }
    };
    g = ground; // the hind legs carry the weight
    for (const s of [1, -1]) {
      chain(g, [[s * 0.04, B + 0.35, -0.15], [s * 0.05, B + 0.26, -0.11], [s * 0.056, B + 0.17, -0.2], [s * 0.055, B + 0.06, -0.17], [s * 0.055, B + 0.035, -0.152]], [0.056, 0.044, 0.026, 0.019, 0.021], M.horse);
      g.add(sphere(0.024, M.horse, s * 0.057, B + 0.175, -0.205, 10, 8), sphere(0.022, M.horse, s * 0.055, B + 0.055, -0.168, 10, 8));
      g.add(taper([[s * 0.055, B + 0.06, -0.18], [s * 0.056, B + 0.035, -0.175], [s * 0.056, B + 0.02, -0.16]], 0.022, 0.025, M.horse, 6, 8));
      hoof([s * 0.055, B + 0.015, -0.15], [0, 1, 0]);
      legDetail([s * 0.057, B + 0.17, -0.2], [s * 0.055, B + 0.06, -0.17], [s * 0.055, B + 0.02, -0.155], -1, true);
      muscle([s * 0.05, B + 0.26, -0.11], [s * 0.056, B + 0.17, -0.2], -1, true);
    }
    g = hi;
    // forelegs pawing the air, the near one reaching higher and further than the other
    chain(g, [[0.05, B + 0.35, 0.12], [0.06, B + 0.31, 0.18], [0.06, B + 0.325, 0.265], [0.06, B + 0.245, 0.285], [0.06, B + 0.222, 0.286]], [0.058, 0.042, 0.025, 0.019, 0.021], M.horse);
    g.add(sphere(0.027, M.horse, 0.06, B + 0.327, 0.262, 10, 8), sphere(0.022, M.horse, 0.06, B + 0.24, 0.284, 10, 8));
    hoof([0.06, B + 0.205, 0.284], [0, 0.99, 0.1]);
    legDetail([0.06, B + 0.325, 0.265], [0.06, B + 0.245, 0.285], [0.06, B + 0.21, 0.285], -1, false);
    muscle([0.06, B + 0.31, 0.18], [0.06, B + 0.325, 0.265], 1, false);
    chain(g, [[-0.05, B + 0.35, 0.12], [-0.057, B + 0.27, 0.15], [-0.056, B + 0.25, 0.235], [-0.056, B + 0.17, 0.218], [-0.056, B + 0.15, 0.206]], [0.058, 0.042, 0.025, 0.019, 0.021], M.horse);
    g.add(sphere(0.027, M.horse, -0.056, B + 0.252, 0.232, 10, 8), sphere(0.022, M.horse, -0.056, B + 0.165, 0.216, 10, 8));
    // the raised foreleg is tucked, so its hoof turns its sole to the back
    hoof([-0.056, B + 0.138, 0.198], [0, 0.83, 0.55]);
    legDetail([-0.056, B + 0.25, 0.235], [-0.056, B + 0.17, 0.218], [-0.056, B + 0.14, 0.2], -1, false);
    muscle([-0.057, B + 0.27, 0.15], [-0.056, B + 0.25, 0.235], 1, false);
    // full tail: a raised dock, a broad flowing mass, and finer locks streaming out of it with wispy ends
    g.add(taper([[0, B + 0.41, -0.215], [0, B + 0.425, -0.25], [0, B + 0.4, -0.275]], 0.024, 0.02, M.horse, 8, 8));
    const tailPath = (dx, dz, l) => [[dx * 0.4, B + 0.405, -0.27], [dx, B + 0.38, -0.305 + dz], [dx * 1.5 + 0.008, B + 0.3 - 0.02 * l, -0.322 + dz], [dx * 1.9 + 0.016, B + 0.4 - 0.25 * l, -0.305 + dz * 1.5], [dx * 2.1 + 0.01, B + 0.4 - 0.34 * l, -0.325 + dz * 2]];
    {
      const tg = new THREE.Group();
      tg.scale.x = 0.62;
      tg.add(taper(tailPath(0, 0, 0.92), 0.034, 0.008, M.horse, 20, 10));
      g.add(tg);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 2 * PI, dx = Math.sin(a) * 0.016, dz = Math.cos(a) * 0.012;
      g.add(taper(tailPath(dx, dz, 0.82 + 0.16 * ((i * 7) % 5) / 4), 0.014, 0.0022, M.horse, 18, 6));
    }
    // crupper barding: blue cloth draped over the hindquarters, gold hem and a gold cross on each side
    {
      const z0 = -0.1, z1 = -0.215, a0 = 2.25, rows = 8, cols = 18, pos = [], idx = [];
      const yc = (z) => B + 0.362 - Math.max(0, -0.16 - z) * 0.4, rr = (z) => 0.118 - Math.max(0, -0.17 - z) * 0.3;
      const pt = (u, v) => {
        const z = z0 + (z1 - z0) * u, a = -a0 + 2 * a0 * v, edge = Math.pow(Math.abs(a) / a0, 3);
        const r = rr(z) + 0.004 + edge * (0.014 + 0.005 * Math.sin(z * 120 + a * 3));
        return [Math.sin(a) * r * 0.95, yc(z) + Math.cos(a) * r, z - edge * 0.01 * u];
      };
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pos.push(...pt(j / rows, i / cols));
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const p = j * (cols + 1) + i, q = p + cols + 1;
        idx.push(p, p + 1, q, p + 1, q + 1, q);
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cg.setIndex(idx);
      cg.computeVertexNormals();
      g.add(mesh(cg, M.clothB));
      for (const v of [0, 1]) { const pts = []; for (let j = 0; j <= 8; j++) pts.push(pt(j / 8, v)); g.add(taper(pts, 0.005, 0.005, M.gold, 16, 6)); }
      { const pts = []; for (let i = 0; i <= 12; i++) pts.push(pt(1, i / 12)); g.add(taper(pts, 0.005, 0.005, M.gold, 28, 6)); }
      for (const sd of [1, -1]) {
        const c = pt(0.5, sd > 0 ? 0.88 : 0.12), cr = new THREE.Group();
        cr.position.set(c[0] + sd * 0.004, c[1], c[2]);
        cr.rotation.z = sd * 0.55;
        cr.add(box(0.004, 0.05, 0.012, M.gold, 0, 0, 0), box(0.004, 0.012, 0.036, M.gold, 0, 0.008, 0));
        g.add(cr);
      }
    }
    // saddle: the seat and the tall cantle sit under the rider and his cape; what shows is the tooled
    // leather flap on each side, edged in gold, with gold studs and a hanging gold-tipped strap
    g.add(box(0.12, 0.03, 0.14, M.leather, 0, B + 0.455, -0.02));
    g.add(box(0.1, 0.04, 0.02, M.leather, 0, B + 0.485, -0.088), box(0.06, 0.03, 0.02, M.gold, 0, B + 0.478, 0.058));
    for (const s of [1, -1]) {
      const fg = new THREE.Group();
      fg.position.set(s * 0.097, B + 0.425, -0.02);
      fg.rotation.z = s * 0.28;
      fg.add(box(0.005, 0.075, 0.12, M.leather, 0, 0, 0));
      const ed = [[0, 0.036, -0.058], [0, -0.03, -0.058], [0, -0.04, -0.035], [0, -0.042, 0.0], [0, -0.04, 0.035], [0, -0.03, 0.058], [0, 0.036, 0.058]];
      fg.add(taper(ed.map(([x, y, z]) => [s * 0.0032, y, z]), 0.0024, 0.0024, M.gold, 18, 4));
      for (const z of [-0.04, -0.013, 0.013, 0.04]) fg.add(sphere(0.0028, M.gold, s * 0.0035, 0.018, z, 4, 3));
      fg.add(box(0.003, 0.05, 0.012, M.leather, s * 0.004, -0.045, 0.03), box(0.004, 0.008, 0.014, M.gold, s * 0.004, -0.07, 0.03));
      g.add(fg);
    }
    // rider
    for (const s of [1, -1]) {
      chain(g, [[s * 0.065, B + 0.48, 0], [s * 0.11, B + 0.42, 0.09], [s * 0.11, B + 0.29, 0.06]], [0.034, 0.029, 0.024], M.steel);
      putFoot(g, sabaton(M.steel, M.gold, M.leather, 0.075, 0.04, 0.024), [s * 0.11, B + 0.268, 0.06]);
      g.add(sphere(0.022, M.gold, s * 0.112, B + 0.42, 0.11, 7, 5));
      g.add(mesh(new THREE.TorusGeometry(0.022, 0.004, 5, 14), M.gold, s * 0.11, B + 0.268, 0.08));
      g.add(limb([s * 0.07, B + 0.45, 0.0], [s * 0.11, B + 0.285, 0.075], 0.004, 0.004, M.leather, 4));
    }
    const rider0 = g.children.length;
    crusaderTorso(g, M, B + 0.47, 0.95, false); // the cape covers the back
    capeEmbroidery(g, grandCape(g, M.clothB, M.lining, M.gold, B + 0.7, B + 0.5, 0.08, 0.125, PI * 0.9, -0.02, 1.5, 0.006), M.gold, M.clothW, { cols: 3, rows: 2 });
    greatHelm(g, M, [0, B + 0.79, 0], 0.054);
    // layered plume: a gold socket on the crown of the helm, and a fan of long blue and white feathers
    // sweeping back and drooping at the tips, each a flat vane with a curled end
    g.add(cyl(0.008, 0.011, 0.022, M.gold, 0, B + 0.868, -0.004, 8), ring(0.011, 0.0025, M.gold, B + 0.86, 0, -0.004));
    for (let i = 0; i < 9; i++) {
      const f = (i - 4) / 4, len = 1 - Math.abs(f) * 0.28, up = 0.05 + (1 - Math.abs(f)) * 0.02;
      const fg = new THREE.Group();
      fg.position.set(0, B + 0.876, -0.004);
      fg.rotation.set(0, f * 0.55, f * -0.12);
      const pts = [[0, 0, 0], [0, up * 0.8, -0.03 * len], [0, up, -0.08 * len], [0, up * 0.6, -0.13 * len], [0, up * 0.05, -0.165 * len], [0, -up * 0.25, -0.175 * len]];
      const vane = new THREE.Group();
      vane.scale.x = 0.4;
      vane.add(taper(pts, 0.012, 0.0035, i % 2 ? M.clothW : M.clothB, 16, 6));
      fg.add(vane);
      g.add(fg);
    }
    rig(g, ud, [0.115, B + 0.67, 0], (g) => {
      chain(g, [[0.115, B + 0.67, 0], [0.17, B + 0.76, 0.02], [0.15, B + 0.86, 0.05]], [0.03, 0.026, 0.026], M.steel);
      armDetail(g, [[0.115, B + 0.67, 0], [0.17, B + 0.76, 0.02], [0.15, B + 0.86, 0.05]], 0.026, M.steel, M.gold);
      gauntlet(g, [0.17, B + 0.76, 0.02], [0.15, B + 0.86, 0.05], 0.024, M.steel, M.gold, [0, 1, -0.25]);
      rig(g, ud, [0.15, B + 0.86, 0.05], (g) => {
      g.add(orient(sword(0.26, M.blade, M.gold, M.leather), [0.15, B + 0.86, 0.05], [0, 1, -0.25]));
      anchor(g, ud, 0.15, B + 1.12, -0.02);
      anchor(g, ud, 0.15, B + 1.2, -0.04, 'tip');
      }, 'wrist');
    });
    chain(g, [[-0.115, B + 0.67, 0], [-0.17, B + 0.58, 0.03], [-0.15, B + 0.55, 0.09]], [0.03, 0.026, 0.026], M.steel);
    armDetail(g, [[-0.115, B + 0.67, 0], [-0.17, B + 0.58, 0.03], [-0.15, B + 0.55, 0.09]], 0.026, M.steel, M.gold);
    // same dressing as the Crusader's shield: a raised gold border and a fluted steel boss
    const sh = shield(0.15, 0.23, M.clothW, M.steel, crossEmblem(M.gold, M.clothB));
    shieldDress(sh, 0.15, 0.23, M);
    sh.position.set(-0.18, B + 0.56, 0.07);
    sh.rotation.y = -0.7;
    g.add(sh);
    grow(g, rider0, [0, B + 0.47, -0.02], 0.94, [0.22, 0, 0]);
    // the group stands at an angle on its plinth, so the horse shows in part profile from both sides
    grow(g = ground, 0, [0, B, -0.02], 1, [0, 0.7, 0]);
  },

  // Templar Priest: an unarmoured priest in a white cassock with a gold-bordered cross scapular and a
  // short shoulder cope, holding a glowing holy book. Kept deliberately unlike the Saint Queen, who
  // wears a flared gown with a long train and a halo: this is a straight column with no train, a short
  // cope and a mitre.
  b(g, M, ud) {
    g.add(robe([[0, 0], [0.17, 0], [0.16, 0.04], [0.135, 0.2], [0.108, 0.42], [0, 0.43]], M.clothW, B, CAPE_FOLDS, 0.045));
    hem(g, M.gold, 0.17, B + 0.006, { amp: 0.045, tube: 0.01 });
    hem(g, M.gold, 0.155, B + 0.07, { amp: 0.045, tube: 0.005 });
    // scapular panel down the front, bordered in gold, with a broad gold cross
    g.add(frontCloth(M.clothW, B + 0.42, B + 0.02, 0.113, 0.172, 0.36, { count: 3, amp: 0.025 }));
    for (const sd of [1, -1]) g.add(skirtEdge(M.gold, B + 0.42, B + 0.02, 0.113, 0.172, sd * 0.36));
    g.add(skirtHem(M.gold, B + 0.02, 0.172, 0.36));
    g.add(box(0.026, 0.16, 0.008, M.gold, 0, B + 0.2, 0.158).rotateX(0.13), box(0.1, 0.026, 0.008, M.gold, 0, B + 0.245, 0.152).rotateX(0.13));
    {
      // embroidery: a jewelled roundel on the cross, vine scrolls beside it and a diamond band above the hem
      const onScap = (y, x = 0, lift = 0.009) => {
        const r = 0.172 - ((y - B - 0.02) / 0.4) * 0.059 + lift;
        return [x, y, Math.sqrt(Math.max(0, r * r - x * x))];
      };
      const rc = mesh(new THREE.TorusGeometry(0.03, 0.0035, 5, 22), M.gold, ...onScap(B + 0.245, 0, 0.012));
      rc.rotation.x = -0.13;
      g.add(rc, sphere(0.009, M.gem, ...onScap(B + 0.245, 0, 0.018), 8, 6));
      for (const sd of [1, -1]) {
        const vine = [];
        for (let i = 0; i <= 8; i++) { const y = B + 0.06 + i * 0.03; vine.push(onScap(y, sd * (0.04 + 0.009 * Math.sin(i * 1.7)), 0.004)); }
        g.add(taper(vine, 0.0028, 0.0022, M.gold, 24, 4));
        for (let i = 1; i < 8; i += 2) {
          const lf = sphere(0.006, M.gold, ...onScap(B + 0.06 + i * 0.03, sd * (0.05 + 0.009 * Math.sin(i * 1.7)), 0.004), 5, 4);
          lf.scale.set(1, 0.55, 0.4);
          lf.rotation.z = sd * 0.6;
          g.add(lf);
        }
      }
      const dg = new THREE.OctahedronGeometry(0.008, 0);
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.019;
        const p = onScap(B + 0.045, x, 0.005);
        const d = mesh(dg, M.gold, ...p);
        d.scale.set(0.8, 1, 0.3);
        d.rotation.y = Math.atan2(x, p[2]);
        g.add(d);
      }
    }
    // cloth body: a fitted cassock top, a corded gold cincture with hanging cords, and a collar
    torso(g, M.clothW, B + 0.41);
    g.add(ring(0.094, 0.008, M.gold, B + 0.42), sphere(0.012, M.gold, 0.05, B + 0.415, 0.08, 8, 6));
    for (const [dx, len] of [[0, 0.13], [0.014, 0.1]]) {
      g.add(limb([0.05 + dx * 0.3, B + 0.41, 0.084], [0.058 + dx, B + 0.41 - len, 0.124], 0.0035, 0.0035, M.gold, 4));
      g.add(cone(0.008, 0.022, M.gold, 0.058 + dx, B + 0.41 - len - 0.008, 0.125, 6));
    }
    g.add(cyl(0.03, 0.034, 0.05, M.clothW, 0, B + 0.68, 0, 12), ring(0.032, 0.005, M.gold, B + 0.7));
    // shoulder cope: a closed cape over the shoulders and upper arms, short in front and longer at
    // the back, split at the chest and held by a jewelled morse clasp; gold orphrey along the hem
    g.add(shoulderCape(M.brocade, M.gold, B + 0.7, B + 0.53, B + 0.4, 0.07, 0.185, 0.55));
    g.add(cyl(0.022, 0.022, 0.01, M.gold, 0, B + 0.625, 0.098, 12).rotateX(PI / 2 - 0.35), sphere(0.01, M.gem, 0, B + 0.627, 0.104, 8, 6));
    // cowl lying folded on the back of the cope (a hood, not a ball behind the head)
    {
      const cowl = [];
      for (let i = 0; i <= 8; i++) {
        const t = -1 + (2 * i) / 8, a2 = t * 1.25;
        cowl.push([Math.sin(a2) * 0.072, B + 0.672 - Math.abs(t) * 0.018, -Math.cos(a2) * 0.066 - 0.01]);
      }
      g.add(taper(cowl, 0.02, 0.02, M.clothW, 20, 8));
    }
    {
      // embroidered gold cross on the back of the cope, laid on its surface
      const yT = B + 0.7, yB = B + 0.4, onBack = (y, x = 0) => {
        const t = (yT - y) / (yT - yB), r = 0.07 + 0.115 * Math.sin(t * PI / 2) + 0.007;
        return [x, y, -Math.sqrt(Math.max(0, r * r - x * x)) * 0.9];
      };
      g.add(taper([B + 0.64, B + 0.58, B + 0.52, B + 0.45, B + 0.415].map((y) => onBack(y)), 0.015, 0.015, M.clothB, 12, 6));
      g.add(taper([-0.06, -0.03, 0, 0.03, 0.06].map((x) => onBack(B + 0.55, x)), 0.014, 0.014, M.clothB, 12, 6));
      g.add(sphere(0.015, M.gold, ...onBack(B + 0.55).map((v, i) => (i === 2 ? v - 0.008 : v)), 10, 8));
    }
    // orphrey down the back of the cassock: a panel bordered in gold, jewelled roundels and a gold vine,
    // and gold tassels hanging from the back of the cope's hem
    {
      const ha = 0.24, yT = B + 0.41, yB = B + 0.02;
      g.add(frontCloth(M.clothW, yT, yB, 0.113, 0.172, ha, { center: PI, count: 2, amp: 0.02 }));
      for (const sd of [1, -1]) g.add(skirtEdge(M.gold, yT, yB, 0.113, 0.172, PI + sd * ha));
      g.add(skirtHem(M.gold, yB, 0.172, ha, PI));
      const onOr = (y, x = 0, lift = 0.008) => {
        const r = 0.172 - ((y - yB) / (yT - yB)) * 0.059 + lift;
        return [x, y, -Math.sqrt(Math.max(0, r * r - x * x))];
      };
      const vine = [];
      for (let i = 0; i <= 12; i++) { const y = B + 0.05 + i * 0.026; vine.push(onOr(y, 0.016 * Math.sin(i * 1.4), 0.004)); }
      g.add(taper(vine, 0.0025, 0.002, M.gold, 32, 4));
      for (const y of [B + 0.09, B + 0.2, B + 0.31]) {
        const rc = mesh(new THREE.TorusGeometry(0.018, 0.003, 5, 18), M.gold, ...onOr(y, 0, 0.01));
        rc.rotation.x = 0.13;
        g.add(rc, sphere(0.0075, M.gem, ...onOr(y, 0, 0.013), 8, 6));
        for (let k = 0; k < 4; k++) { const a = k * PI / 2 + PI / 4; g.add(sphere(0.003, M.gold, ...onOr(y + Math.sin(a) * 0.024, Math.cos(a) * 0.024, 0.01), 4, 3)); }
      }
      for (let i = -3; i <= 3; i++) {
        const a = PI + i * 0.32, th = a, yb = B + 0.53 + (B + 0.4 - (B + 0.53)) * (1 - Math.cos(th)) / 2, r = 0.185 * 1.02;
        const top = [Math.sin(a) * r, yb - 0.004, Math.cos(a) * r * 0.9];
        g.add(limb(top, [top[0], top[1] - 0.022, top[2]], 0.0022, 0.0022, M.gold, 4), sphere(0.0048, M.gold, top[0], top[1] - 0.024, top[2], 6, 4));
        g.add(cone(0.0065, 0.018, M.gold, top[0], top[1] - 0.036, top[2], 6).rotateX(PI));
      }
    }
    // gold-embroidered stole: flat bands from the neck down the front, with crossed, fringed ends
    for (const sd of [1, -1]) {
      const top = [sd * 0.045, B + 0.53, 0.098], bot = [sd * 0.052, B + 0.3, 0.142];
      const d = [bot[0] - top[0], bot[1] - top[1], bot[2] - top[2]];
      const len = Math.hypot(...d);
      g.add(orient(box(0.026, len, 0.005, M.gold), lerp3(top, bot, 0.5), d));
      const end = orient(new THREE.Group(), [bot[0], bot[1] - 0.012, bot[2] + 0.002], d);
      end.add(box(0.036, 0.034, 0.006, M.gold, 0, 0, 0), box(0.006, 0.024, 0.002, M.clothW, 0, 0, 0.004), box(0.02, 0.006, 0.002, M.clothW, 0, 0.004, 0.004));
      for (let i = -2; i <= 2; i++) end.add(box(0.004, 0.012, 0.004, M.gold, i * 0.007, 0.022, 0));
      g.add(end);
    }
    // a bare, bearded elder's head under the bishop's mitre: a priest, not a helmed knight
    const head0 = g.children.length;
    priestHead(g, M, B + 0.742);
    const mt = mitre(M, M.clothW, M.gold, 0.066, 0.2, 0.09);
    mt.position.set(0, B + 0.774, 0);
    g.add(mt);
    grow(g, head0, [0, B + 0.69, 0], 1.16);
    // cloth sleeves widening into bell cuffs with a gold band, bare hands showing past them
    const sleeve = (g, sh, el, wr) => {
      chain(g, [sh, el], [0.036, 0.034], M.clothW);
      bellSleeve(g, lerp3(sh, el, 0.82), lerp3(el, wr, 0.76), 0.036, 0.056, M.clothW, M.gold, { drop: 0.045 });
    };
    // the right hand holds the crosier, planted on the plinth: it stays put while the book is lifted
    sleeve(g, [0.1, B + 0.62, 0], [0.165, B + 0.53, 0.035], [0.185, B + 0.585, 0.105]);
    fist(g, [0.185, B + 0.6, 0.115], [0.165, B + 0.53, 0.035], 0.019, M.main);
    // crosier: a tall gold staff with a jewelled knop and a broad shepherd's crook, a plain bold
    // outline that marks the bishop out from behind and from across the board
    {
      const x = 0.185, z = 0.115, cy = B + 1.0, cx = x + 0.058, sp = [[x, B + 0.88, z], [x - 0.001, B + 0.94, z]];
      for (let i = 0; i <= 22; i++) { const t = i / 22, a = PI - t * PI * 2.9, r = 0.06 - 0.044 * t; sp.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]); }
      g.add(limb([x, B + 0.005, z], [x, B + 0.9, z], 0.0105, 0.0105, M.gold, 8), taper(sp, 0.0125, 0.0065, M.gold, 60, 8));
      g.add(lathe([[0, 0], [0.013, 0.004], [0.022, 0.018], [0.024, 0.026], [0.022, 0.034], [0.013, 0.048], [0, 0.052]], M.gold, B + 0.865, 14).translateX(x).translateZ(z));
      for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2 + PI / 4; g.add(sphere(0.0075, M.gem, x + Math.cos(a) * 0.022, B + 0.891, z + Math.sin(a) * 0.022, 6, 5)); }
      // crockets climbing the outside of the crook
      for (let i = 0; i < 6; i++) { const a = PI * 0.95 - i * 0.5, r = 0.071 - i * 0.0032; g.add(spike(0.0062, 0.02, M.gold, [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z], [Math.cos(a) + Math.sin(a) * 0.6, Math.sin(a) - Math.cos(a) * 0.6, 0])); }
      for (const y of [0.3, 0.72]) g.add(cyl(0.0155, 0.0155, 0.012, M.gold, x, B + y, z, 8));
    }
    // the left arm carries the book and is the one that moves in an attack
    rig(g, ud, [0, B + 0.6, 0], (g) => {
    sleeve(g, [-0.1, B + 0.62, 0], [-0.155, B + 0.51, 0.05], [-0.085, B + 0.5, 0.13]);
    // an open gospel book resting on the left palm, the thumb holding the pages down
    const book = new THREE.Group();
    book.position.set(-0.035, B + 0.53, 0.16);
    book.rotation.x = -0.6;
    // leather boards over a rounded spine with raised gold bands; gold corner pieces and a clasp
    // strap on each board, and gilt page edges
    for (const sd of [1, -1]) {
      book.add(box(0.088, 0.007, 0.12, M.leather, sd * 0.045, -0.008, 0));
      for (const z of [1, -1]) {
        book.add(box(0.02, 0.0095, 0.0045, M.gold, sd * 0.08, -0.008, z * 0.0585), box(0.0045, 0.0095, 0.02, M.gold, sd * 0.0875, -0.008, z * 0.051));
        book.add(sphere(0.0022, M.gold, sd * 0.083, -0.003, z * 0.054, 4, 3));
      }
      // tooled outer face of each board: a gold fillet frame, a gold cross with a round boss at its
      // centre, and small gold studs at the frame's corners
      {
        const yb = -0.0122, x0 = sd * 0.012, x1 = sd * 0.079, z0 = 0.05;
        book.add(taper([[x0, yb, -z0], [x1, yb, -z0], [x1, yb, z0], [x0, yb, z0], [x0, yb, -z0]], 0.0016, 0.0016, M.gold, 16, 3));
        book.add(box(0.0055, 0.0016, 0.07, M.gold, sd * 0.0455, yb, 0), box(0.04, 0.0016, 0.0055, M.gold, sd * 0.0455, yb, -0.01));
        book.add(sphere(0.0048, M.gold, sd * 0.0455, yb - 0.0015, -0.01, 6, 4));
        for (const [x, z] of [[x0, -z0], [x1, -z0], [x1, z0], [x0, z0]]) book.add(sphere(0.0026, M.gold, x, yb - 0.0006, z, 4, 3));
      }
      const strap = box(0.006, 0.03, 0.016, M.leather, sd * 0.093, -0.024, 0);
      strap.rotation.z = sd * 0.25;
      book.add(strap, box(0.008, 0.01, 0.02, M.gold, sd * 0.097, -0.04, 0));
    }
    const spine = cyl(0.009, 0.009, 0.12, M.leather, 0, -0.008, 0, 10);
    spine.rotation.x = PI / 2;
    book.add(spine);
    for (const z of [-0.035, 0, 0.035]) book.add(mesh(new THREE.TorusGeometry(0.0092, 0.0018, 4, 12), M.gold, 0, -0.008, z));
    const pageBlock = (sd) => {
      // a stack of pages arching up from the spine
      const geo = new THREE.BoxGeometry(0.078, 0.01, 0.104, 8, 1, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = (p.getX(i) + 0.039) / 0.078;
        p.setY(i, p.getY(i) + 0.012 * Math.sin(u * PI * 0.85) - 0.006 * u);
      }
      geo.computeVertexNormals();
      geo.translate(sd * 0.042, 0.004, 0);
      if (sd < 0) geo.scale(1, 1, 1);
      return mesh(geo, M.paper);
    };
    for (const sd of [1, -1]) {
      book.add(pageBlock(sd));
      // glowing lines of script following the arch of the page, and an illuminated capital
      const topAt = (u) => 0.009 + 0.012 * Math.sin(u * PI * 0.85) - 0.006 * u + 0.0008;
      const xAt = (u) => sd * (0.003 + u * 0.078);
      for (let i = 0; i < 5; i++) {
        for (const u of i === 0 ? [0.5, 0.72] : [0.28, 0.5, 0.72]) {
          const w = book.add(box(0.016, 0.0012, 0.0042, M.glow, xAt(u), topAt(u), -0.036 + i * 0.017));
          w.children[w.children.length - 1].rotation.z = sd * -Math.atan(0.012 * PI * 0.85 * Math.cos(u * PI * 0.85) / 0.078 - 0.006 / 0.078);
        }
      }
      book.add(box(0.013, 0.0022, 0.013, M.gold, xAt(0.3), topAt(0.3), -0.036));
      book.add(box(0.0016, 0.007, 0.102, M.gold, sd * 0.0815, 0.0, 0));
      for (const z of [1, -1]) book.add(taper([0.1, 0.35, 0.6, 0.85, 1].map((u) => [xAt(u) * 1.02, topAt(u) - 0.005, z * 0.0522]), 0.0035, 0.0035, M.gold, 8, 4));
      for (const z of [1, -1]) book.add(sphere(0.006, M.gold, sd * 0.08, -0.008, z * 0.052, 5, 4));
      if (sd > 0) continue; // the other hand is on the crosier
      // palm under the cover, fingers along its edge, thumb over the page
      const palm = sphere(0.021, M.main, sd * 0.07, -0.024, 0.006, 10, 8);
      palm.scale.set(1.15, 0.5, 1.3);
      book.add(palm);
      for (let f = 0; f < 4; f++) book.add(taper([[sd * 0.06, -0.026, 0.026 - f * 0.012], [sd * 0.084, -0.02, 0.03 - f * 0.012], [sd * 0.091, -0.008, 0.028 - f * 0.012]], 0.0048, 0.004, M.main, 6, 5));
      book.add(taper([[sd * 0.09, -0.018, 0.03], [sd * 0.088, 0.012, 0.03], [sd * 0.072, 0.019, 0.026]], 0.0055, 0.0042, M.main, 6, 5));
    }
    // a single loose page lifting in the light, and a red ribbon marker hanging from the spine
    {
      const pgeo = new THREE.PlaneGeometry(0.074, 0.1, 6, 1);
      const p = pgeo.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + 0.037) / 0.074; p.setZ(i, 0.018 * Math.sin(u * PI * 0.8)); }
      pgeo.computeVertexNormals();
      pgeo.translate(0.037, 0, 0);
      pgeo.rotateX(-PI / 2);
      const lp = mesh(pgeo, M.paper, 0.002, 0.014, 0);
      lp.rotation.z = 0.75;
      book.add(lp);
      book.add(taper([[0.002, 0.012, 0.05], [0.004, -0.01, 0.066], [0.01, -0.05, 0.072], [0.006, -0.08, 0.066]], 0.0035, 0.003, M.clothB, 10, 3));
    }
    g.add(book);
    // a small holy light hovering over the pages: a bright core inside a gold cross of light
    g.add(sphere(0.009, M.glow, -0.035, B + 0.62, 0.19, 10, 8));
    g.add(box(0.006, 0.05, 0.004, M.glow, -0.035, B + 0.61, 0.19), box(0.032, 0.006, 0.004, M.glow, -0.035, B + 0.62, 0.19));
    anchor(g, ud, -0.035, B + 0.62, 0.19);
    anchor(g, ud, -0.035, B + 0.61, 0.19, 'tip');
    });
    {
      // censer: a footed gold bowl under a pierced filigree lid, glowing coals showing through, hung
      // on three fine chains gathered to a ring and a single chain up to the cincture
      const cx = -0.15, cy = B + 0.27, cz = 0.09;
      g.add(lathe([[0.0, -0.034], [0.011, -0.034], [0.009, -0.028], [0.014, -0.024], [0.022, -0.015], [0.026, -0.003], [0.026, 0]], M.gold, cy, 16).translateX(cx).translateZ(cz));
      g.add(ring(0.026, 0.0035, M.gold, cy, cx, cz), sphere(0.018, M.glow, cx, cy + 0.004, cz, 10, 8));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2, pts = [];
        for (let k = 0; k <= 4; k++) { const t = (k / 4) * PI * 0.48; pts.push([cx + Math.sin(a) * Math.cos(t) * 0.025, cy + 0.002 + Math.sin(t) * 0.03, cz + Math.cos(a) * Math.cos(t) * 0.025]); }
        g.add(taper(pts, 0.0022, 0.0016, M.gold, 8, 4));
      }
      g.add(ring(0.019, 0.0022, M.gold, cy + 0.018, cx, cz), ring(0.011, 0.002, M.gold, cy + 0.027, cx, cz));
      g.add(cone(0.009, 0.018, M.gold, cx, cy + 0.04, cz, 8), sphere(0.004, M.gold, cx, cy + 0.05, cz, 5, 4));
      const top = [cx + 0.008, B + 0.37, cz - 0.008];
      g.add(ring(0.006, 0.002, M.gold, top[1], top[0], top[2]));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2 + 0.3, b = [cx + Math.sin(a) * 0.026, cy + 0.001, cz + Math.cos(a) * 0.026];
        chainLinks(g, M.gold, [b, lerp3(b, top, 0.5), top], 15, 0.0032);
      }
      chainLinks(g, M.gold, [top, [-0.13, B + 0.395, 0.07], [-0.12, B + 0.42, 0.06]], 4, 0.0035);
      for (const [dx, dy] of [[0.003, 0.058], [-0.004, 0.072]]) g.add(sphere(0.0025, M.glow, cx + dx, cy + dy, cz, 4, 3));
    }
  },

  // Saint Queen: robed saint with a radiant halo-crown and a sun staff
  q(g, M, ud) {
    g.add(robe([[0, 0], [0.2, 0], [0.18, 0.06], [0.13, 0.25], [0.095, 0.45], [0.085, 0.5], [0, 0.5]], M.clothW, B));
    hem(g, M.gold, 0.2, B + 0.006, { tube: 0.009 });
    hem(g, M.gold, 0.13, B + 0.25, { amp: 0.04, tube: 0.006 });
    const prof = [[0.2, 0], [0.18, 0.06], [0.13, 0.25], [0.095, 0.45]];
    const rAt = (y) => { for (let i = 0; i < prof.length - 1; i++) if (y <= prof[i + 1][1]) return prof[i][0] + (prof[i + 1][0] - prof[i][0]) * (y - prof[i][1]) / (prof[i + 1][1] - prof[i][1]); return 0.09; };
    for (const s of [1, -1]) {
      const pts = [0.012, 0.06, 0.15, 0.25, 0.35, 0.45, 0.49].map((y) => {
        const x = s * (0.05 - 0.02 * y / 0.49);
        return [x, B + y, Math.sqrt(Math.max(0, rAt(y) ** 2 - x * x)) + 0.003];
      });
      g.add(taper(pts, 0.008, 0.006, M.gold, 20, 6));
    }
    for (let i = 0; i < 4; i++) {
      const y = 0.08 + i * 0.1;
      g.add(sphere(0.008, M.gem, 0, B + y, rAt(y) + 0.002, 6, 5));
    }
    // royal-blue overgown open down the front over the ivory underskirt, edged in gold
    {
      const yT = B + 0.5, yB = B + 0.004, rT = 0.1, rB = 0.228, ha = PI - 0.42;
      const og = frontCloth(M.clothB, yT, yB, rT, rB, ha, { center: PI, count: 6, amp: 0.06 });
      g.add(og);
      // embroidered hem: a broad gold band with a fine line above it and a row of small gold
      // lozenges between, and a powdering of gold lilies over the blue
      const { strip, place } = clothSampler(g, og);
      strip(M.gold, 0.01, 0.99, 0.9, 0.955, 32, 1);
      strip(M.gold, 0.01, 0.99, 0.835, 0.845, 32, 1);
      const lz = new THREE.OctahedronGeometry(0.0065, 0);
      for (let i = 0; i < 22; i++) {
        const d = place(mesh(lz, M.gold), 0.03 + (i / 21) * 0.94, 0.873, 0.002);
        d.scale.set(0.8, 1, 0.3);
      }
      // pearls sewn along the broad band, alternating with small blue gems, and a fine row of seed pearls
      // on the line above it
      for (let i = 0; i < 45; i++) {
        const u = 0.02 + (i / 44) * 0.96;
        if (i % 4 === 2) place(mesh(new THREE.OctahedronGeometry(0.0055, 0), M.gem), u, 0.928, 0.0075).scale.set(0.9, 1.1, 0.6);
        else place(sphere(0.0048, M.main, 0, 0, 0, 6, 4), u, 0.928, 0.0075);
      }
      for (let i = 0; i < 40; i++) place(sphere(0.0026, M.main, 0, 0, 0, 5, 3), 0.02 + (i / 39) * 0.96, 0.84, 0.0068);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
        const u = 0.07 + (0.86 * (k + (r % 2) * 0.5)) / 6, v = 0.1 + r * 0.19;
        if (u > 0.94 || (v < 0.3 && (u < 0.12 || u > 0.88))) continue;
        place(fleurDeLis(M.gold, 0.5 + r * 0.1), u, v, 0.002);
      }
      for (const a of [PI - ha, PI + ha]) g.add(skirtEdge(M.gold, yT, yB, rT, rB, a, 0.006));
      g.add(skirtHem(M.gold, yB + 0.004, rB, ha, PI, 0.007));
      for (const sd of [1, -1]) for (let i = 0; i < 4; i++) {
        const y = 0.06 + i * 0.11, r = rB + (rT - rB) * (y / 0.5), a = PI + sd * (ha - 0.02);
        g.add(sphere(0.007, M.gold, Math.sin(a) * (r + 0.006), B + y, Math.cos(a) * (r + 0.006), 6, 5));
      }
    }
    const bod = lathe([[0, 0], [0.085, 0], [0.095, 0.1], [0.1, 0.16], [0.065, 0.21], [0, 0.22]], M.clothW, B + 0.5);
    bod.scale.z = 0.8;
    g.add(bod);
    g.add(ring(0.088, 0.012, M.gold, B + 0.5), ring(0.07, 0.01, M.gold, B + 0.7));
    {
      // embroidered stomacher: a gold V from the shoulders to a point at the waist, a lattice of gold
      // diamonds inside it, and a string of pearls along the neckline
      const bp = [[0.085, 0], [0.095, 0.1], [0.1, 0.16], [0.065, 0.21], [0, 0.22]];
      const rAt = (h) => { for (let i = 0; i < bp.length - 1; i++) if (h <= bp[i + 1][1]) return bp[i][0] + (bp[i + 1][0] - bp[i][0]) * (h - bp[i][1]) / (bp[i + 1][1] - bp[i][1]); return 0; };
      const on = (x, y, lift = 0.003) => { const r = rAt(y - B - 0.5) + lift; return [x, y, Math.sqrt(Math.max(0, r * r - x * x)) * 0.8 + lift * 0.4]; };
      for (const sd of [1, -1]) {
        const pts = [];
        for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(on(sd * 0.056 * (1 - t), B + 0.69 - t * 0.18)); }
        g.add(taper(pts, 0.0045, 0.0045, M.gold, 16, 5));
      }
      const dg = new THREE.OctahedronGeometry(0.006, 0);
      for (let row = 0; row < 5; row++) {
        const y = B + 0.535 + row * 0.03, half = 0.056 * (y - B - 0.51) / 0.18 - 0.012;
        for (let x = -half; x <= half + 1e-4; x += 0.02) {
          const p = on(x, y, 0.002), d = mesh(dg, M.gold, ...p);
          d.scale.set(0.8, 1.1, 0.35);
          d.rotation.y = Math.atan2(x, p[2]);
          g.add(d);
        }
      }
      g.add(sphere(0.011, M.gem, ...on(0, B + 0.672, 0.006), 8, 6), ring(0.012, 0.003, M.gold, B + 0.672, 0, on(0, B + 0.672, 0.004)[2]).rotateX(PI / 2));
      for (let i = -6; i <= 6; i++) {
        const a = i * 0.2;
        g.add(sphere(0.0042, M.main, Math.sin(a) * 0.072, B + 0.692 - Math.abs(i) * 0.0012, Math.cos(a) * 0.072 * 0.85, 6, 4));
      }
    }
    g.add(limb([0, B + 0.5, 0.096], [0.01, B + 0.32, 0.13], 0.003, 0.003, M.gold, 4), sphere(0.009, M.gem, 0.01, B + 0.315, 0.132, 6, 5));
    // the mantle falls wide enough to clear the blue overgown everywhere, even in the troughs of its
    // folds, so the gown never pushes through it
    const mantle = cape(g, M.clothW, B + 0.84, B + 0.005, 0.065, 0.262, PI * 1.15, -0.02, 0.06);
    hem(g, M.gold, 0.262, B + 0.008, { arc: PI * 1.15, z: -0.02, amp: 0.06, tube: 0.009 });
    {
      // embroidered mantle: a gold border band above the hem and up both edges, a fine line inside it,
      // a powdering of gold fleurs-de-lis over the back, and a jewelled clasp chain across the chest
      const { sample, strip, place } = clothSampler(g, mantle);
      strip(M.gold, 0.01, 0.99, 0.9, 0.95, 44, 1);
      strip(M.gold, 0.03, 0.97, 0.865, 0.873, 44, 1);
      for (const [u0, u1] of [[0, 0.022], [0.978, 1]]) strip(M.gold, u0, u1, 0.08, 0.95, 1, 8);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
        const u = 0.18 + (0.64 * (k + (r % 2) * 0.5)) / 3.5, v = 0.27 + r * 0.2;
        if (u > 0.83) continue;
        place(fleurDeLis(M.gold, 0.85 + r * 0.2), u, v, 0.003);
      }
      const L = sample(0.02, 0.12, 0.004), Rr = sample(0.98, 0.12, 0.004);
      for (const q of [L, Rr]) {
        g.add(sphere(0.0085, M.gem, q[0], q[1], q[2] + 0.004, 8, 6));
        g.add(mesh(new THREE.TorusGeometry(0.01, 0.0026, 5, 14), M.gold, q[0], q[1], q[2] + 0.003));
      }
      const cord = new THREE.CatmullRomCurve3([L.slice(0, 3), [-0.06, B + 0.67, 0.075], [0, B + 0.635, 0.092], [0.06, B + 0.67, 0.075], Rr.slice(0, 3)].map((q) => new THREE.Vector3(...q)));
      g.add(taper(cord.getPoints(16).map((v) => v.toArray()), 0.0024, 0.0024, M.gold, 40, 5));
      for (let i = 1; i < 12; i++) g.add(sphere(i === 6 ? 0.0075 : 0.0042, i === 6 ? M.gem : M.main, ...cord.getPointAt(i / 12).toArray(), 6, 4));
    }
    g.add(cyl(0.024, 0.028, 0.05, M.main, 0, B + 0.735, 0, 10));
    // sculpted head: an oval face narrowing to a soft chin, brow ridge over shallow eye sockets, high
    // cheekbones, and a fine nose rising out of the face itself rather than stuck onto it
    const head0 = g.children.length;
    const qhg = sculptedHeadGeo({ noseW: 0.72, jaw: 0.14 });
    const qh = mesh(qhg, M.main, 0, B + 0.8, 0.005);
    qh.scale.set(0.92, 1.06, 0.96);
    g.add(qh);
    {
      const fy = B + 0.8;
      // a fine straight nose, serene lowered lids with a dark lash line, soft cheeks and arched brows
      for (const s of [1, -1]) {
        // open almond eyes: a shallow dark socket line, a blue iris, an upper lid with a lash line, fine brows
        const sock = sphere(0.0095, M.shadow, s * 0.017, fy + 0.0055, 0.0395, 10, 8);
        sock.scale.set(1.35, 0.62, 0.6);
        const iris = sphere(0.0044, M.gem, s * 0.0168, fy + 0.0045, 0.0438, 8, 6);
        iris.scale.set(1, 1, 0.55);
        const lid = sphere(0.0088, M.main, s * 0.017, fy + 0.0095, 0.0405, 10, 8);
        lid.scale.set(1.4, 0.45, 0.62);
        g.add(sock, iris, lid);
        g.add(taper([[s * 0.0065, fy + 0.005, 0.0462], [s * 0.017, fy + 0.0085, 0.0468], [s * 0.0285, fy + 0.0055, 0.0405]], 0.0012, 0.0014, M.shadow, 8, 4));
        g.add(taper([[s * 0.007, fy + 0.0195, 0.0478], [s * 0.017, fy + 0.0235, 0.0468], [s * 0.029, fy + 0.0175, 0.0392]], 0.0023, 0.0014, M.main, 8, 5));
        // hair parted in the middle and swept to the sides under the veil
        g.add(taper([[s * 0.002, fy + 0.05, 0.026], [s * 0.02, fy + 0.045, 0.034], [s * 0.036, fy + 0.03, 0.032], [s * 0.044, fy + 0.006, 0.024]], 0.009, 0.007, M.main, 12, 6));
        g.add(taper([[s * 0.03, fy + 0.035, 0.03], [s * 0.044, fy + 0.0, 0.026], [s * 0.046, fy - 0.045, 0.012], [s * 0.04, fy - 0.09, -0.012]], 0.012, 0.006, M.main, 14, 7));
        // a braid falling forward over each shoulder
        const br = new THREE.CatmullRomCurve3([[s * 0.042, fy - 0.03, 0.02], [s * 0.056, fy - 0.07, 0.04], [s * 0.06, fy - 0.12, 0.062], [s * 0.056, fy - 0.175, 0.072]].map((p) => new THREE.Vector3(...p)));
        for (let i = 0; i <= 17; i++) {
          const t = i / 17, p = br.getPointAt(t), k = (1 - t * 0.4);
          const bead = sphere(0.0078 * k, M.main, p.x + (i % 2 ? 0.0032 : -0.0032) * s, p.y, p.z, 7, 5);
          bead.scale.set(0.95, 1.7, 0.8);
          bead.rotation.z = (i % 2 ? 0.5 : -0.5);
          g.add(bead);
        }
        const tie = br.getPointAt(1);
        g.add(ring(0.0055, 0.002, M.gold, tie.y - 0.006, tie.x, tie.z), cone(0.0065, 0.012, M.main, tie.x, tie.y - 0.014, tie.z, 6));
      }
      const lip = sphere(0.0068, M.main, 0, fy - 0.026, 0.043, 8, 6);
      lip.scale.set(1.6, 0.45, 0.6);
      const lip2 = sphere(0.006, M.main, 0, fy - 0.0315, 0.041, 8, 6);
      lip2.scale.set(1.4, 0.5, 0.6);
      g.add(lip, lip2);
    }
    g.add(mesh(new THREE.SphereGeometry(0.058, 16, 10, PI, PI, 0, PI * 0.7), M.clothW, 0, B + 0.805, 0));
    g.add(ring(0.054, 0.007, M.gold, B + 0.835));
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.35;
      g.add(cone(0.008, i === 3 ? 0.04 : 0.026, M.gold, Math.sin(a) * 0.054, B + 0.855, Math.cos(a) * 0.054, 4));
    }
    g.add(sphere(0.008, M.gem, 0, B + 0.835, 0.06, 6, 5));
    grow(g, head0, [0, B + 0.74, 0], 1.16);
    const halo0 = g.children.length;
    const halo = new THREE.Group();
    // the halo sits well behind the head and is mostly gold, with only a thin glowing inner ring, so it
    // frames her face instead of blooming over it
    halo.position.set(0, B + 0.84, -0.075);
    halo.userData.keep = true;
    halo.add(mesh(new THREE.TorusGeometry(0.092, 0.0032, 6, 48), M.glow));
    halo.add(mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 48), M.gold));
    halo.add(mesh(new THREE.TorusGeometry(0.112, 0.003, 6, 48), M.gold));
    // the halo animates as one group, so its fine work is merged per material to keep draw calls low
    const fil = new THREE.Group();
    // filigree band between the rings: open scroll loops with a bead between each pair
    const loop = new THREE.TorusGeometry(0.0046, 0.0012, 4, 12);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * PI * 2;
      fil.add(mesh(loop, M.gold, Math.cos(a) * 0.106, Math.sin(a) * 0.106, 0));
      fil.add(sphere(0.0016, M.gold, Math.cos(a + PI / 28) * 0.106, Math.sin(a + PI / 28) * 0.106, 0.001, 4, 3));
    }
    // a sunburst inside the inner ring, behind the head: flat gold rays fanning out from a beaded
    // ring, long and short by turns, the long ones flaring at the tip like a flame
    fil.add(mesh(new THREE.TorusGeometry(0.052, 0.0022, 4, 40), M.gold, 0, 0, -0.002));
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2, c = Math.cos(a), sn = Math.sin(a), long = i % 2 === 0, len = long ? 0.035 : 0.022;
      const ray = spike(long ? 0.0055 : 0.0042, len, M.gold, [c * 0.054, sn * 0.054, -0.002], [c, sn, 0]);
      ray.scale.z = 0.35;
      fil.add(ray);
      if (i % 3 === 0) fil.add(sphere(0.0019, M.gold, Math.cos(a + PI / 24) * 0.056, Math.sin(a + PI / 24) * 0.056, -0.001, 4, 3));
    }
    // rays: long straight rays tipped with pearls between short flame-waved ones
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2, c = Math.cos(a), sn = Math.sin(a);
      if (i % 2) {
        const pts = [];
        for (let k = 0; k <= 5; k++) { const r = 0.113 + k * 0.0055, w = Math.sin(k * 1.2) * 0.0035 * (1 - k / 7); pts.push([c * r - sn * w, sn * r + c * w, 0]); }
        fil.add(taper(pts, 0.0048, 0.0008, M.gold, 10, 5));
      } else {
        fil.add(spike(0.0065, 0.044, M.gold, [c * 0.113, sn * 0.113, 0], [c, sn, 0]));
        fil.add(sphere(0.0042, M.clothW, c * 0.16, sn * 0.16, 0, 6, 4));
      }
    }
    for (const [mat, geo] of bake(fil)) halo.add(new THREE.Mesh(geo, mat));
    g.add(halo);
    grow(g, halo0, [0, B + 0.79, -0.075], 1.45);
    ud.halos.push(halo);
    // arms with bell sleeves
    const ra = [[0.1, B + 0.67, 0], [0.15, B + 0.58, 0.04], [0.17, B + 0.6, 0.1]];
    rig(g, ud, ra[0], (g) => {
    chain(g, ra, [0.026, 0.022, 0.02], M.clothW);
    // long hanging sleeve: opens wide from the elbow and falls in a deep gold-hemmed drape below the wrist
    bellSleeve(g, lerp3(ra[0], ra[1], 0.8), lerp3(ra[1], ra[2], 0.8), 0.027, 0.06, M.clothW, M.gold, { drop: 0.075, folds: 7, amp: 0.12 });
    cuff(g, M.gold, ra[0], ra[1], 0.35, 0.03);
    fist(g, ra[2], ra[1], 0.017, M.main);
    rig(g, ud, [0.17, B + 0.6, 0.1], (g) => {
    g.add(limb([0.17, B + 0.005, 0.1], [0.17, B + 1.16, 0.1], 0.012, 0.012, M.gold, 8));
    for (const y of [0.3, 0.55, 0.8, 1.02]) g.add(cyl(0.017, 0.017, 0.014, M.gold, 0.17, B + y, 0.1, 8));
    g.add(sphere(0.02, M.gem, 0.17, B + 0.62, 0.1, 8, 6));
    const sun = new THREE.Group();
    sun.position.set(0.17, B + 1.25, 0.1);
    sun.scale.setScalar(1.55);
    sun.add(mesh(new THREE.TorusGeometry(0.045, 0.007, 8, 28), M.gold));
    sun.add(box(0.01, 0.08, 0.008, M.gold, 0, 0, 0), box(0.08, 0.01, 0.008, M.gold, 0, 0, 0));
    // a full sunburst: sixteen rays alternating long straight blades and shorter wavy flames,
    // with a beaded inner ring and a pearl at the tip of each straight ray
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2 + PI / 8, c = Math.cos(a), sn = Math.sin(a);
      if (i % 2 === 0) {
        sun.add(taper([[c * 0.048, sn * 0.048, 0], [c * 0.075, sn * 0.075, 0], [c * 0.1, sn * 0.1, 0]], 0.0065, 0.0012, M.gold, 4, 4));
        sun.add(sphere(0.0042, M.clothW, c * 0.103, sn * 0.103, 0, 6, 4));
      } else {
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const r = 0.047 + k * 0.0064, w = Math.sin(k * PI / 3.2) * 0.0042 * (1 - k / 9);
          pts.push([c * r - sn * w, sn * r + c * w, 0]);
        }
        sun.add(taper(pts, 0.0055, 0.0008, M.gold, 12, 5));
      }
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2;
      sun.add(sphere(0.0035, M.gold, Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0.004, 5, 4));
    }
    sun.add(sphere(0.018, M.glow, 0, 0, 0, 10, 8));
    g.add(sun);
    anchor(g, ud, 0.17, B + 1.25, 0.1);
    anchor(g, ud, 0.17, B + 1.35, 0.1, 'tip');
    }, 'wrist');
    });
    const la = [[-0.1, B + 0.67, 0], [-0.13, B + 0.58, 0.05], [-0.05, B + 0.6, 0.09]];
    chain(g, la, [0.026, 0.022, 0.02], M.clothW);
    bellSleeve(g, lerp3(la[0], la[1], 0.8), lerp3(la[1], la[2], 0.72), 0.027, 0.058, M.clothW, M.gold, { drop: 0.075, folds: 7, amp: 0.12 });
    cuff(g, M.gold, la[0], la[1], 0.35, 0.03);
    // raised hand of blessing cradling a mote of holy light
    // raised hand of benediction: two fingers straight, two curled, the thumb across them
    const hx = -0.05, hy = B + 0.632, hz = 0.098;
    const palm = sphere(0.0125, M.main, hx, hy, hz, 10, 8);
    palm.scale.set(0.95, 1.15, 0.45);
    g.add(palm);
    g.add(taper([[hx, hy - 0.022, hz - 0.004], [hx, hy - 0.008, hz]], 0.0095, 0.011, M.main, 4, 7));
    for (const [dx, len] of [[-0.0055, 0.03], [0.0012, 0.032]]) {
      g.add(taper([[hx + dx, hy + 0.008, hz + 0.001], [hx + dx * 1.1, hy + 0.008 + len * 0.55, hz + 0.002], [hx + dx * 1.15, hy + 0.008 + len, hz + 0.0005]], 0.0033, 0.0024, M.main, 8, 5));
    }
    for (const dx of [0.0075, 0.0128]) g.add(mesh(new THREE.TorusGeometry(0.0055, 0.003, 5, 8, PI * 1.2).rotateY(PI / 2).rotateX(-0.3), M.main, hx + dx, hy + 0.012, hz + 0.006));
    g.add(taper([[hx - 0.011, hy - 0.006, hz + 0.002], [hx - 0.006, hy + 0.006, hz + 0.008], [hx + 0.006, hy + 0.012, hz + 0.011]], 0.0036, 0.0028, M.main, 6, 5));
    const mote = new THREE.Group();
    mote.position.set(-0.06, B + 0.695, 0.122);
    mote.userData.keep = true;
    mote.add(sphere(0.008, M.glow, 0, 0, 0, 10, 8));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      mote.add(spike(0.0035, 0.016, M.gold, [Math.cos(a) * 0.014, Math.sin(a) * 0.014, 0], [Math.cos(a), Math.sin(a), 0]));
    }
    g.add(mote);
    ud.halos.push(mote);
  },

  // High King: armored, crowned, royal blue cape, glowing greatsword
  k(g, M, ud) {
    for (const s of [1, -1]) {
      chain(g, [[s * 0.06, B + 0.36, 0], [s * 0.065, B + 0.19, 0.02], [s * 0.065, B + 0.035, 0]], [0.042, 0.034, 0.028], M.steel);
      putFoot(g, sabaton(M.steel, M.gold, M.leather, 0.115, 0.058, 0.034), [s * 0.065, B, 0.012], [s * 0.12, 0, 1]);
      crusaderLeg(g, M, [s * 0.06, B + 0.36, 0], [s * 0.065, B + 0.19, 0.02], [s * 0.065, B + 0.035, 0], s, 1.12);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.11, 0.145, 0.16, 18, 1, true), M.steel, 0, B + 0.31, 0));
    // tassets
    for (const s of [1, -1]) {
      tasset(g, M.steel, M.gold, B + 0.35, 0.124, s * 0.62);
      tasset(g, M.steel, M.gold, B + 0.305, 0.136, s * 0.62);
    }
    // royal tabard wrapping the armour skirt, edged in gold, with a gold cross
    g.add(frontCloth(M.clothB, B + 0.39, B + 0.15, 0.118, 0.17, 0.5, { amp: 0.03 }));
    for (const a of [0.5, -0.5]) g.add(skirtEdge(M.gold, B + 0.39, B + 0.15, 0.118, 0.17, a));
    g.add(skirtHem(M.gold, B + 0.152, 0.17, 0.5));
    g.add(box(0.012, 0.07, 0.006, M.gold, 0, B + 0.25, 0.153).rotateX(-0.21), box(0.045, 0.012, 0.006, M.gold, 0, B + 0.268, 0.15));
    torso(g, M.steel, B + 0.38, 1.18);
    for (const [y, r] of [[0.43, 0.112], [0.47, 0.121]]) { const l = ring(r, 0.004, M.steel, B + y); l.scale.y = 0.78; g.add(l); }
    g.add(box(0.025, 0.1, 0.01, M.gold, 0, B + 0.53, 0.1), box(0.075, 0.022, 0.01, M.gold, 0, B + 0.555, 0.1));
    g.add(sphere(0.011, M.gem, 0, B + 0.555, 0.108, 8, 6));
    g.add(ring(0.108, 0.014, M.gold, B + 0.39));
    g.add(box(0.04, 0.032, 0.014, M.gold, 0, B + 0.39, 0.118), sphere(0.012, M.gem, 0, B + 0.39, 0.127, 8, 6));
    // deeper-folded royal cape, its hem trimmed with a thick roll of ermine above the gold cord, the
    // white fur dotted with black ermine tails
    const kc = grandCape(g, M.clothB, M.lining, M.gold, B + 0.66, B + 0.03, 0.13, 0.25, PI * 1.15, -0.02, 1, 0.009, 0, 1.7);
    capeEmbroidery(g, kc, M.gold, M.clothW);
    {
      const { sample } = clothSampler(g, kc), fur = [];
      for (let i = 0; i <= 36; i++) fur.push(sample(0.005 + (0.99 * i) / 36, 0.955, 0.004).slice(0, 3));
      g.add(taper(fur, 0.0115, 0.0115, M.clothW, 96, 7));
      for (let i = 0; i < 18; i++) {
        const u = 0.03 + (0.94 * i) / 17, v = 0.95 + (i % 2 ? -0.012 : 0.008);
        const a = sample(u, v - 0.006, 0.0135), b = sample(u, v + 0.002, 0.015), c = sample(u, v + 0.01, 0.0155);
        g.add(taper([a, b, c].map((q) => q.slice(0, 3)), 0.0016, 0.0042, M.shadow, 6, 6), sphere(0.0043, M.shadow, c[0], c[1], c[2], 7, 5));
      }
    }
    // ermine mantle: a plush roll of white fur in soft tufts, set with black ermine tails that hang down
    // over its outer face, each a plump tapering tuft
    // ermine mantle
    const ermGeo = new THREE.TorusGeometry(0.118, 0.028, 10, 56);
    {
      const ep = ermGeo.attributes.position, uv = ermGeo.attributes.uv, v = new THREE.Vector3(), c = new THREE.Vector3();
      for (let i = 0; i < ep.count; i++) {
        v.fromBufferAttribute(ep, i);
        const u = uv.getX(i) * PI * 2, w = uv.getY(i) * PI * 2;
        c.set(Math.cos(u) * 0.118, Math.sin(u) * 0.118, 0);
        const tuft = 1 + 0.14 * Math.sin(u * 23) * Math.sin(w * 3 + u * 5) + 0.05 * Math.sin(u * 41 + w * 2);
        v.sub(c).multiplyScalar(tuft).add(c);
        ep.setXYZ(i, v.x, v.y, v.z);
      }
      ermGeo.computeVertexNormals();
    }
    const erm = mesh(ermGeo, M.clothW, 0, B + 0.655, -0.005);
    erm.rotation.x = PI / 2;
    erm.scale.z = 0.75;
    g.add(erm);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2 + 0.2, sa = Math.sin(a), ca = Math.cos(a), at = (rr, y) => [sa * rr, B + y, ca * rr - 0.005];
      g.add(taper([at(0.136, 0.675), at(0.142, 0.6685), at(0.1465, 0.6615)], 0.0018, 0.005, M.shadow, 6, 6), sphere(0.0052, M.shadow, ...at(0.1465, 0.661), 7, 5));
    }
    for (const s of [1, -1]) {
      holyPauldron(g, M, s * 0.14, B + 0.6, 0.07, s);
    }
    // both hands meet on the hilt in front of the chest; the greatsword stands upright, point to the sky.
    // The arm rig pivots on the line through both shoulders, so an attack swings it as an overhead chop.
    const grip = [0, B + 0.44, 0.165];
    rig(g, ud, [0, B + 0.6, 0], (g) => {
      for (const s of [1, -1]) {
        const arm = [[s * 0.14, B + 0.6, 0], [s * 0.175, B + 0.47, 0.075], [s * 0.03, grip[1] + (s > 0 ? 0.03 : -0.03), grip[2] - 0.01]];
        chain(g, arm, [0.034, 0.03, 0.03], M.steel);
        armDetail(g, arm, 0.03, M.steel, M.gold);
        gauntlet(g, arm[1], arm[2], 0.028, M.steel, M.gold, [0.42, 1, 0.1]);
      }
      rig(g, ud, grip, (g) => {
      // the blade leans out over the sword-arm shoulder so its glow frames the crowned head rather than covering it
      const gs = orient(sword(0.58, M.blade, M.gold, M.leather, 0.056), grip, [0.42, 1, 0.1]);
      // gold inlay: a slim central line through the blade, a row of small crosses on its front face
      // only (the blade is thin, so detail on its far face would show through), and a gold ricasso
      // sleeve under the guard
      gs.add(box(0.0055, 0.46, 0.0122, M.gold, 0, 0.32, 0));
      for (const y of [0.15, 0.25, 0.35, 0.45]) {
        const z = 0.0062 * (1 - (y - 0.09) * 0.35);
        gs.add(box(0.022, 0.0045, 0.002, M.gold, 0, y, z), box(0.0045, 0.022, 0.002, M.gold, 0, y + 0.003, z));
      }
      gs.add(box(0.05, 0.026, 0.015, M.gold, 0, 0.074, 0), box(0.054, 0.004, 0.017, M.gold, 0, 0.088, 0));
      gs.add(sphere(0.016, M.gem, 0, 0.035, 0.014, 8, 6));
      g.add(gs);
      anchor(g, ud, 0, B + 0.5, 0.175);
      anchor(g, ud, 0.27, B + 1.06, 0.23, 'tip');
      }, 'wrist');
    });
    // a stern, bearded face in carved ivory, framed by a mail coif that falls onto the shoulders
    const head0 = g.children.length;
    priestHead(g, M, B + 0.748);
    {
      const open = 0.95, coifGeo = (r) => new THREE.SphereGeometry(r, 22, 14, PI / 2 + open, 2 * PI - 2 * open, 0, PI * 0.78);
      const coif = mesh(coifGeo(0.062), M.steel, 0, B + 0.752, -0.004);
      coif.scale.set(1, 1.08, 1.02);
      g.add(coif);
      const lin = mesh(insideOut(coifGeo(0.059)), M.shadow, 0, B + 0.752, -0.004);
      lin.scale.copy(coif.scale);
      g.add(lin);
      // mail mantle (aventail) down onto the shoulders
      g.add(mesh(new THREE.CylinderGeometry(0.058, 0.1, 0.07, 22, 1, true, 1.0, 2 * PI - 2.0), M.steel, 0, B + 0.682, -0.004));
      // mail detail: staggered courses of raised rings over the back and sides of the coif and down the
      // aventail, so the hood reads as mail rather than a smooth steel bulb
      const cg = new THREE.Group();
      cg.position.copy(coif.position);
      cg.scale.copy(coif.scale);
      const ringGeo = new THREE.TorusGeometry(0.0038, 0.0014, 3, 5);
      const put = (grp, x, y, z, nx, nz) => { const m = mesh(ringGeo, M.steel, x, y, z); m.rotation.y = Math.atan2(nx, nz); m.rotation.x = 0.4; grp.add(m); };
      for (let i = 0; i < 7; i++) {
        const th = 0.66 + i * 0.25, rr = 0.062 * Math.sin(th) + 0.0016, n = Math.round(rr * 2 * PI / 0.0098 * 0.62);
        for (let k = 0; k <= n; k++) {
          const t = PI - 0.57 + ((PI + 1.14) * (k + (i % 2) * 0.5)) / n;
          put(cg, Math.cos(t) * rr, Math.cos(th) * 0.062, Math.sin(t) * rr, Math.cos(t), Math.sin(t));
        }
      }
      g.add(cg);
      for (let i = 0; i < 2; i++) {
        const y = B + 0.705 - i * 0.02, rr = 0.058 + (0.1 - 0.058) * ((B + 0.717 - y) / 0.07) + 0.002, n = Math.round(rr * 2 * PI / 0.0098 * 0.62);
        for (let k = 0; k <= n; k++) {
          const t = PI - 0.6 + ((PI + 1.2) * (k + (i % 2) * 0.5)) / n;
          put(g, Math.cos(t) * rr, y, Math.sin(t) * rr - 0.004, Math.cos(t), Math.sin(t));
        }
      }
    }
    // arched royal crown: a tall jewelled circlet with alternating cross-pattée and fleur points, a blue
    // velvet cap, two crossing arches and an orb-and-cross on top, so the king reads at board distance
    const cy = B + 0.818, crown0 = g.children.length;
    g.add(mesh(new THREE.CylinderGeometry(0.071, 0.067, 0.05, 24, 1, true), M.gold, 0, cy, 0));
    g.add(ring(0.069, 0.006, M.gold, cy - 0.025), ring(0.072, 0.006, M.gold, cy + 0.025));
    const cap = dome(M.clothB, 0.066, 0.07, 0.066, 0, cy + 0.01, 0);
    g.add(cap);
    // a pearl row along the top rim
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2 + PI / 24;
      g.add(sphere(0.0048, M.clothW, Math.sin(a) * 0.072, cy + 0.033, Math.cos(a) * 0.072, 5, 4));
    }
    // four fleurs-de-lis and four pearl-tipped points, with a gem in a gold bezel under each
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2, x = Math.sin(a) * 0.07, z = Math.cos(a) * 0.07;
      const fg = new THREE.Group();
      fg.position.set(x, cy + 0.03, z);
      fg.rotation.y = a;
      if (i % 2 === 0) {
        fg.add(fleurDeLis(M.gold, 1.25));
      } else {
        fg.add(cone(0.009, 0.034, M.gold, 0, 0.014, 0, 6), sphere(0.0058, M.clothW, 0, 0.034, 0, 6, 5));
      }
      g.add(fg);
      // set gem: a domed stone in a bezel, facing out
      const sg = new THREE.Group();
      sg.position.set(x * 1.035, cy + 0.001, z * 1.035);
      sg.rotation.y = a;
      const st = sphere(i % 2 ? 0.0085 : 0.011, i % 2 ? M.glow : M.gem, 0, 0, 0.002, 8, 6);
      st.scale.z = 0.6;
      sg.add(st, mesh(new THREE.TorusGeometry(i % 2 ? 0.009 : 0.0115, 0.0022, 4, 14), M.gold));
      g.add(sg);
    }
    // arches studded with pearls
    for (const r of [0, PI / 2]) {
      const arch = mesh(new THREE.TorusGeometry(0.069, 0.0065, 6, 22, PI), M.gold, 0, cy + 0.02, 0);
      arch.scale.y = 1.05;
      arch.rotation.y = r;
      g.add(arch);
      for (let i = 1; i < 12; i++) {
        const t = (i / 12) * PI;
        g.add(sphere(0.0052, M.clothW, Math.cos(t) * 0.0755 * Math.cos(r), cy + 0.02 + Math.sin(t) * 0.0795, -Math.cos(t) * 0.0755 * Math.sin(r), 5, 4));
      }
    }
    g.add(sphere(0.019, M.gold, 0, cy + 0.11, 0, 12, 8), ring(0.019, 0.003, M.gem, cy + 0.11));
    g.add(box(0.011, 0.05, 0.011, M.gold, 0, cy + 0.145, 0), box(0.034, 0.011, 0.011, M.gold, 0, cy + 0.15, 0));
    grow(g, crown0, [0, B + 0.79, 0], 1.16);
    grow(g, head0, [0, B + 0.69, 0], 1.16);
  },
};

// ---------------------------------------------------------------- Dragons & Monsters
// spikes along the top/back of a tapered tail or neck curve
function ridge(g, mat, pts, r0, r1, n, size, from = 0.1, to = 0.9) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i < n; i++) {
    const t = from + ((to - from) * i) / Math.max(1, n - 1);
    const p = c.getPointAt(t), tg = c.getTangentAt(t);
    const r = r0 + (r1 - r0) * t;
    const d = new THREE.Vector3(0, 1, -Math.max(0, -tg.y) * 1.5).normalize();
    g.add(spike(size * 0.3, size * (1 - t * 0.5), mat, [p.x + d.x * r * 0.8, p.y + d.y * r * 0.8, p.z + d.z * r * 0.8], [d.x, d.y, d.z]));
  }
}
// tail dressing: a continuous comb of horn spines down the top, raised horn bands arching over the
// back between them so the tail reads as segmented, and a flat double-edged horn blade with swept-back
// barbs at the tip
function tailDetail(g, M, pts, r0, r1, o = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const up = new THREE.Vector3(0, 1, 0), n = o.spines ?? 16, nb = o.bands ?? 10;
  ridge(g, M.horn, pts, r0, r1, n, o.size ?? 0.03, o.from ?? 0.06, o.to ?? 0.94);
  for (let i = 0; i < nb; i++) {
    const t = 0.12 + (0.8 * i) / (nb - 1), p = c.getPointAt(t), tg = c.getTangentAt(t);
    const side = new THREE.Vector3().crossVectors(tg, up).normalize(), dn = new THREE.Vector3().crossVectors(side, tg).normalize();
    if (dn.y < 0) dn.negate();
    const r = (r0 + (r1 - r0) * t) * 1.0, ring = [];
    for (let k = 0; k <= 6; k++) {
      const a = -PI * 0.42 + (PI * 0.84 * k) / 6;
      ring.push(p.clone().addScaledVector(side, Math.sin(a) * r).addScaledVector(dn, Math.cos(a) * r).addScaledVector(tg, -0.004 * Math.cos(a)).toArray());
    }
    g.add(taper(ring, 0.0036 * (1 - t * 0.5), 0.0036 * (1 - t * 0.5), M.scale, 8, 4));
  }
  const tip = c.getPointAt(1), dir = c.getTangentAt(1), len = o.blade ?? 0.075;
  const X = new THREE.Vector3().crossVectors(dir, up).normalize(), Z = new THREE.Vector3().crossVectors(X, dir).normalize();
  const bl = new THREE.Group();
  bl.position.copy(tip).addScaledVector(dir, -len * 0.12);
  bl.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, dir, Z));
  const leaf = lathe([[0, 0], [len * 0.2, len * 0.22], [len * 0.25, len * 0.42], [len * 0.15, len * 0.75], [0, len]], M.horn, 0, 8);
  leaf.scale.z = 0.22;
  bl.add(leaf);
  bl.add(taper([[0, len * 0.05, 0], [0, len * 0.5, 0], [0, len * 0.92, 0]], len * 0.065, len * 0.02, M.scale, 6, 5));
  for (const sd of [1, -1]) bl.add(spike(len * 0.06, len * 0.42, M.horn, [sd * len * 0.2, len * 0.2, 0], [sd * 0.8, -0.6, 0]));
  g.add(bl);
}
// curved, overlapping belly scutes: open shell segments wrapped around the front of a neck curve,
// each a little wider than the next, so the throat reads as plated rather than stacked blocks
// one belly scute: a curved plate whose free edge (local -y, toward the tail) flares outward and comes
// to a shallow chevron point, so a row of them overlaps like real scales
function scuteGeo(r, len, arc = 0.95) {
  const rows = 3, cols = 10, pos = [], idx = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const v = j / rows, a = -arc + (2 * arc * i) / cols;
    const tip = 0.45 * len * (1 - Math.abs(a) / arc), rr = r * (1.0 + 0.15 * v * v);
    pos.push(Math.sin(a) * rr, len / 2 - v * (len + tip), Math.cos(a) * rr);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
function scutes(g, mat, trim, pts, radii, n, from = 0.06, to = 0.95) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const step = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const t = from + step * (i + 0.5);
    const p = c.getPointAt(t), tg = c.getTangentAt(t);
    const fi = t * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(fi));
    const r = radii[k] + (radii[k + 1] - radii[k]) * (fi - k);
    const len = c.getLength() * step * 1.12;
    const sc = orient(new THREE.Group(), [p.x, p.y, p.z], [tg.x, tg.y, tg.z]);
    sc.add(new THREE.Mesh(scuteGeo(r * 1.04, len), mat));
    // a thick rolled free edge along the pointed lower rim, so each plate reads as a heavy curved
    // scute with real thickness rather than a sheet of paper
    {
      const rim = [];
      for (let i = 0; i <= 8; i++) {
        const a = -0.95 + (1.9 * i) / 8, tip = 0.45 * len * (1 - Math.abs(a) / 0.95), rr = r * 1.04 * 1.15 - 0.0018;
        rim.push([Math.sin(a) * rr, len / 2 - (len + tip), Math.cos(a) * rr]);
      }
      sc.add(taper(rim, 0.0034, 0.0034, mat, 8, 4));
    }
    // growth ridges running across each plate, following its curve, so the scutes read as ridged horn
    for (const v of [0.3, 0.62]) {
      const gl = [];
      for (let i = 0; i <= 6; i++) {
        const a = -0.85 + (1.7 * i) / 6, tip = 0.45 * len * (1 - Math.abs(a) / 0.95), rr = r * 1.04 * (1 + 0.15 * v * v) + 0.0012;
        gl.push([Math.sin(a) * rr, len / 2 - v * (len + tip), Math.cos(a) * rr]);
      }
      sc.add(taper(gl, 0.0019, 0.0019, mat, 8, 3));
    }
    // a raised keel down the middle of each plate
    sc.add(taper([[0, len / 2, r * 1.05], [0, -len * 0.2, r * 1.1], [0, -len * 0.9, r * 1.18]], 0.0045, 0.002, mat, 4, 4));
    if (trim) sc.add(mesh(new THREE.TorusGeometry(r * 1.07, 0.0028, 4, 10, 1.9).rotateX(PI / 2).rotateY(-(PI / 2 - 0.95)), trim, 0, len / 2, 0));
    g.add(sc);
  }
}

// a battlement tooth for the Dragonspire: a block whose top breaks into jagged fangs
// a broken stone tooth for the Dragonspire's battlements: three fangs of uneven height with chipped
// tips and a bite knocked out of each side, all varied by seed so no two teeth match
function chippedMerlonGeo(seed) {
  let q = seed * 7919 + 13;
  const R = () => { q = (q * 9301 + 49297) % 233280; return q / 233280; };
  const pts = [[-0.052, 0], [0.052, 0]];
  const ry = 0.02 + R() * 0.03;
  pts.push([0.052, ry], [0.044, ry + 0.007], [0.047, ry + 0.013], [0.052, ry + 0.017], [0.052, 0.064 + R() * 0.01]);
  const tips = [[0.036, 0.118], [0.004, 0.146], [-0.031, 0.112]], vals = [[0.021, 0.07], [-0.013, 0.074]];
  tips.forEach(([x, h], i) => {
    h += (R() - 0.5) * 0.022;
    const c = 0.004 + R() * 0.006;
    if (R() > 0.5) pts.push([x + 0.007, h - c * 1.4], [x + 0.002, h - c * 0.3], [x - 0.004, h]);
    else pts.push([x + 0.004, h], [x - 0.002, h - c * 0.3], [x - 0.007, h - c * 1.4]);
    if (vals[i]) pts.push([vals[i][0] + (R() - 0.5) * 0.006, vals[i][1] + (R() - 0.5) * 0.014]);
  });
  const ly = 0.024 + R() * 0.03;
  pts.push([-0.052, 0.062 + R() * 0.01], [-0.052, ly + 0.016], [-0.045, ly + 0.01], [-0.048, ly + 0.004], [-0.052, ly]);
  const sh = new THREE.Shape();
  sh.moveTo(...pts[0]);
  for (const p of pts.slice(1)) sh.lineTo(...p);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
  geo.translate(0, 0, -0.021);
  return geo;
}
function fangMerlonGeo() {
  const sh = new THREE.Shape();
  const pts = [[-0.052, 0], [0.052, 0], [0.052, 0.07], [0.036, 0.115], [0.022, 0.078], [0.004, 0.14], [-0.012, 0.082], [-0.03, 0.11], [-0.052, 0.068]];
  sh.moveTo(...pts[0]);
  for (const p of pts.slice(1)) sh.lineTo(...p);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
  geo.translate(0, 0, -0.021);
  return geo;
}
// an irregular broken stone: a subdivided icosahedron whose vertices are pushed in and out by a hash of
// their position, so shared corners move together and the surface stays closed
function jaggedRock(r) {
  const geo = new THREE.IcosahedronGeometry(r, 1);
  const p = geo.attributes.position, seed = Math.random() * 100;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(Math.round(x * 1e4) * 12.9898 + Math.round(y * 1e4) * 78.233 + Math.round(z * 1e4) * 37.719 + seed) * 43758.5453;
    const f = 0.72 + 0.5 * (n - Math.floor(n));
    p.setXYZ(i, x * f, y * f, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

const dark = {
  // Dragonkin: hunched dragon-headed warrior with spear and claw shield
  p(g, M, ud) {
    for (const s of [1, -1]) {
      const leg = [[s * 0.06, B + 0.3, -0.02], [s * 0.07, B + 0.19, 0.06], [s * 0.065, B + 0.08, -0.04], [s * 0.065, B + 0.015, 0.02]];
      chain(g, leg, [0.036, 0.03, 0.022, 0.018], M.scale);
      g.add(limb(lerp3(leg[1], leg[2], 0.15), lerp3(leg[1], leg[2], 0.85), 0.033, 0.027, M.iron, 10));
      g.add(spike(0.01, 0.035, M.horn, [s * 0.07, B + 0.2, 0.085], [0, 0.4, 1]));
      for (const dx of [-0.015, 0.015]) g.add(spike(0.008, 0.03, M.horn, [s * 0.065 + dx, B + 0.012, 0.035], [0, -0.2, 1]));
    }
    // heavy tail sweeping round to the side, a crest of horn plates along its top
    const tail = [[0, B + 0.27, -0.07], [0, B + 0.15, -0.2], [0.06, B + 0.035, -0.29], [0.2, B + 0.028, -0.28], [0.29, B + 0.032, -0.16], [0.28, B + 0.045, -0.06]];
    g.add(taper(tail, 0.05, 0.007, M.scale, 30, 10));
    tailDetail(g, M, tail, 0.05, 0.007, { spines: 16, size: 0.03, bands: 10, blade: 0.07 });
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.1, 14, 1, true), M.iron, 0, B + 0.25, 0));
    // ragged loincloth hanging front and back from a studded belt
    // layered war-banner: a long torn underlayer, then a shorter banner over it edged in bronze and
    // raked with three glowing claw marks; a wider torn cloth hangs behind
    g.add(raggedCloth(M.cloth, B + 0.225, B + 0.025, 0.124, 0.15, 0.5, { tongues: 3, depth: 0.32, seed: 2 }));
    {
      const fb = raggedCloth(M.cloth, B + 0.222, B + 0.075, 0.13, 0.152, 0.3, { tongues: 2, depth: 0.28, seed: 5, folds: 4, amp: 0.004 });
      g.add(fb);
      const at = fb.userData.at, line = (pts) => taper(pts, 0.0028, 0.0028, M.trim, 10, 4);
      for (const u of [0.015, 0.985]) g.add(line([0, 0.25, 0.5, 0.75, 0.97].map((v) => at(u, v, 0.003))));
      g.add(line([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((u) => at(0.02 + u * 0.96, 0.95, 0.003))));
      for (let k = 0; k < 3; k++) g.add(taper([at(0.26 + k * 0.17, 0.12, 0.004), at(0.31 + k * 0.17, 0.32, 0.004), at(0.37 + k * 0.17, 0.52, 0.004)], 0.0035, 0.001, M.glow, 6, 4));
    }
    g.add(raggedCloth(M.cloth, B + 0.225, B + 0.04, 0.122, 0.152, 0.56, { center: PI, tongues: 4, depth: 0.3, seed: 9 }));
    g.add(ring(0.124, 0.009, M.iron, B + 0.225));
    for (let i = -3; i <= 3; i++) { const a = i * 0.32; g.add(sphere(0.007, M.trim, Math.sin(a) * 0.132, B + 0.225, Math.cos(a) * 0.132, 6, 4)); }
    const t = new THREE.Group();
    t.position.set(0, B + 0.29, 0);
    t.rotation.x = 0.2;
    g.add(t);
    torso(t, M.iron, 0, 1.0);
    cuirass(t, M.iron, M.trim, M.glow, 0, [[0, 0.085], [0.07, 0.095], [0.16, 0.115], [0.22, 0.11], [0.26, 0.06]], 0.78, 0.165, [0.03, 0.064, 0.098]);
    t.add(ring(0.09, 0.012, M.trim, 0.01));
    const sk = skull(M.bone, M.glow, 0.75);
    sk.position.set(0, 0.005, 0.098);
    t.add(sk);
    // sculpted breastplate: a row of overlapping keeled horn scales down the sternum, largest at the
    // collar
    {
      const cp = [[0, 0.085], [0.07, 0.095], [0.16, 0.115], [0.22, 0.11], [0.26, 0.06]];
      const rAt = (y) => { for (let i = 0; i < cp.length - 1; i++) if (y <= cp[i + 1][0]) return cp[i][1] + (cp[i + 1][1] - cp[i][1]) * (y - cp[i][0]) / (cp[i + 1][0] - cp[i][0]); return 0.06; };
      for (let i = 0; i < 6; i++) {
        const y = 0.2 - i * 0.017, r = 0.0165 - i * 0.0014, z = rAt(y) * 0.78 + 0.019 - (y > 0.18 ? (y - 0.18) * 0.6 : 0);
        const sc = mesh(new THREE.SphereGeometry(r, 10, 4, 0, 2 * PI, 0, PI / 2), M.horn, 0, y, z);
        sc.scale.set(1.2, 0.8, 1.3);
        sc.rotation.x = 1.3;
        t.add(sc);
        t.add(spike(r * 0.22, r * 0.75, M.horn, [0, y - r * 0.5, z + r * 0.5], [0, -0.7, 1]));
      }
      // each pectoral plate gets a rolled trim lower edge with rivets at its corners
      for (const sd of [1, -1]) {
        const inner = [sd * 0.004, 0.126, 0.1195], outer = [sd * 0.08, 0.126, 0.072];
        t.add(taper([inner, lerp3(inner, outer, 0.5).map((v, k) => v + (k === 2 ? 0.004 : 0)), outer], 0.0042, 0.0036, M.trim, 10, 5));
        for (const u of [0.18, 0.82]) { const q = lerp3(inner, outer, u); t.add(sphere(0.0048, M.trim, q[0], q[1] + 0.011, q[2] + 0.002, 5, 4)); }
      }
    }
    // ridged backplate: a shaped plate over the back edged in trim and riveted, a raised keel down the
    // spine and a row of horn spines along it, longest between the shoulders
    {
      const tp = [[0, 0.085], [0.07, 0.095], [0.16, 0.115], [0.22, 0.11], [0.26, 0.06]];
      const rAt = (y) => { for (let i = 0; i < tp.length - 1; i++) if (y <= tp[i + 1][0]) return tp[i][1] + (tp[i + 1][1] - tp[i][1]) * (y - tp[i][0]) / (tp[i + 1][0] - tp[i][0]); return 0.06; };
      const A = 0.95, y0 = 0.025, y1 = 0.215;
      const on = (a, y, o = 0.011) => { const k = 0.004 * Math.exp(-((a / 0.12) ** 2)), r = rAt(y) + o + k; return [Math.sin(PI + a) * r, y, Math.cos(PI + a) * r * 0.78 - (o + k) * 0.22]; };
      const cols = 16, rows = 8, pos = [], idx = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const a = -A + (2 * A * i) / cols, yt = y1 - 0.03 * Math.abs(a / A);
        pos.push(...on(a, y0 + (yt - y0) * (j / rows)));
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const q = j * (cols + 1) + i, w = q + cols + 1; idx.push(q, q + 1, w, q + 1, w + 1, w); }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      bg.setIndex(idx);
      bg.computeVertexNormals();
      t.add(mesh(bg, M.iron));
      const line = (f, n) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(i / n)); return taper(pts, 0.0045, 0.0045, M.trim, 24, 4); };
      t.add(line((u) => { const a = -A + 2 * A * u; return on(a, y0, 0.013); }, 10), line((u) => { const a = -A + 2 * A * u; return on(a, y1 - 0.03 * Math.abs(a / A), 0.013); }, 10));
      for (const yy of [0.085, 0.145]) t.add(line((u) => { const a = -A + 2 * A * u; return on(a, yy, 0.013); }, 10));
      for (const sd of [1, -1]) t.add(line((v) => on(sd * A, y0 + (y1 - 0.03 - y0) * v, 0.013), 4));
      t.add(taper([0, 0.25, 0.5, 0.75, 1].map((v) => on(0, y0 + 0.01 + (y1 - y0 - 0.02) * v, 0.015)), 0.0065, 0.005, M.iron, 12, 5));
      for (let i = 0; i < 5; i++) {
        const y = 0.04 + i * 0.038, p = on(0, y, 0.018);
        t.add(spike(0.01 + i * 0.0012, 0.032 + i * 0.006, M.horn, p, [0, 0.45, -1]));
      }
      for (const sd of [1, -1]) for (const y of [0.05, 0.1, 0.15]) t.add(sphere(0.0042, M.trim, ...on(sd * (A - 0.12), y, 0.014), 5, 4));
    }
    for (const s of [1, -1]) {
      t.add(half(0.052, M.iron, s * 0.11, 0.2, 0));
      t.add(ring(0.05, 0.005, M.trim, 0.2, s * 0.11));
      // three scalloped lames stepping down and out over the upper arm, alternating iron and scale,
      // each topped with a trim edge and pinned with a pair of rivets
      for (let i = 1; i <= 3; i++) {
        const lg = new THREE.Group();
        lg.position.set(s * (0.118 + i * 0.007), 0.198 - i * 0.025, 0);
        lg.rotation.z = s * (0.24 + i * 0.08);
        const r = 0.05 + i * 0.004, arc = 3.3, a0 = s * PI / 2 - arc / 2;
        lg.add(mesh(scaleLameGeo(r, 0.026, 7 + i, a0, arc), i % 2 ? M.iron : M.scale));
        lg.add(mesh(new THREE.TorusGeometry(r, 0.0032, 4, 18, arc).rotateZ(-a0 - arc + PI / 2).rotateX(PI / 2), M.trim, 0, 0.013, 0));
        for (const k of [-1, 1]) lg.add(sphere(0.0042, M.trim, Math.sin(s * PI / 2 + k * 0.6) * (r + 0.001), 0.004, Math.cos(s * PI / 2 + k * 0.6) * (r + 0.001), 5, 4));
        t.add(lg);
      }
      t.add(spike(0.012, 0.06, M.horn, [s * 0.12, 0.23, 0], [s * 0.5, 1, -0.2]));
      t.add(spike(0.009, 0.04, M.horn, [s * 0.15, 0.2, 0.0], [s, 0.4, 0]));
    }
    const head = dragonHead(M, null, 0.98, { horns: false });
    head.position.set(0, 0.335, 0.03);
    head.rotation.x = 0.12;
    t.add(head);
    // horned iron helm: a riveted skull cap tilted back off the brow, a nose plate down the snout, curling horns
    const hg = new THREE.Group();
    hg.position.set(0, 0.006, -0.008);
    hg.rotation.x = -0.25;
    head.add(hg);
    const cap = mesh(new THREE.SphereGeometry(0.061, 20, 8, 0, 2 * PI, 0, 1.22), M.iron);
    cap.scale.set(0.98, 0.9, 1.08);
    hg.add(cap);
    const rimY = 0.061 * 0.9 * Math.cos(1.22), rimR = 0.061 * Math.sin(1.22);
    const rim = mesh(new THREE.TorusGeometry(rimR, 0.0045, 5, 28).rotateX(PI / 2), M.trim, 0, rimY, 0);
    rim.scale.set(0.98, 1, 1.08);
    hg.add(rim);
    hg.add(taper([[0, 0.058, 0.0], [0, 0.05, 0.035], [0, rimY + 0.004, 0.066]], 0.005, 0.004, M.trim, 10, 5));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * PI + 0.31; hg.add(sphere(0.0035, M.trim, Math.sin(a) * rimR * 0.98, rimY + 0.008, Math.cos(a) * rimR * 1.08, 5, 4)); }
    hg.add(taper([[0, rimY + 0.004, 0.064], [0, rimY - 0.002, 0.088], [0, rimY - 0.006, 0.112]], 0.007, 0.0035, M.iron, 10, 5));
    // war-helm fittings: bronze-banded plates riveted down to the rim, a heavy jagged brow ridge over
    // the eyes, a flared nasal tip, and curved cheek guards with a downturned spike
    const onCap = (pa, a, k = 1.02) => [Math.sin(pa) * Math.sin(a) * 0.061 * 0.98 * k, Math.cos(pa) * 0.061 * 0.9 * k, Math.sin(pa) * Math.cos(a) * 0.061 * 1.08 * k];
    for (const a of [PI * 0.25, -PI * 0.25, PI * 0.75, -PI * 0.75]) {
      hg.add(taper([0.12, 0.45, 0.8, 1.2].map((pa) => onCap(pa, a)), 0.0036, 0.0036, M.trim, 10, 4));
      for (const pa of [0.55, 0.9]) hg.add(sphere(0.0028, M.trim, ...onCap(pa, a, 1.06), 4, 3));
    }
    {
      const arc = 1.7, bg = new THREE.TorusGeometry(rimR * 1.04, 0.0075, 5, 14, arc).rotateZ(PI / 2 - arc / 2).rotateX(PI / 2);
      const brow = mesh(bg, M.iron, 0, rimY + 0.006, 0);
      brow.scale.set(0.98, 1.1, 1.08);
      hg.add(brow);
      for (let i = 0; i < 5; i++) {
        const a = -0.6 + i * 0.3;
        hg.add(spike(0.0042, 0.014 - Math.abs(i - 2) * 0.002, M.horn, [Math.sin(a) * rimR * 1.1, rimY + 0.01, Math.cos(a) * rimR * 1.16], [Math.sin(a) * 0.6, 0.8, Math.cos(a) * 0.6]));
      }
    }
    hg.add(cone(0.009, 0.014, M.iron, 0, rimY - 0.007, 0.114, 4).rotateX(PI / 2 + 0.2));
    // ridged dragon crest: a saw-toothed iron fin running from brow to nape along the crown, its teeth
    // raked back, edged in bronze; and three overlapping lames flaring out from the rim over the nape
    {
      const cr = new THREE.Shape(), pts = [], n = 14;
      for (let i = 0; i <= n; i++) { const pa = 1.05 - (2.1 * i) / n; pts.push([Math.sin(pa) * 0.061 * 1.08, Math.cos(pa) * 0.061 * 0.9]); }
      cr.moveTo(pts[0][0] * 0.97, pts[0][1] * 0.97);
      for (let i = 0; i <= n; i++) {
        const [z, y] = pts[i], l = Math.hypot(z, y), tooth = i % 2 ? 0.02 * (1 - Math.abs(i - n / 2) / (n * 0.7)) : 0.004;
        cr.lineTo(z + (z / l) * tooth - (i % 2 ? 0.004 : 0), y + (y / l) * tooth);
      }
      for (let i = n; i >= 0; i--) cr.lineTo(pts[i][0] * 0.97, pts[i][1] * 0.97);
      const cg = new THREE.ExtrudeGeometry(cr, { depth: 0.005, bevelEnabled: false });
      cg.rotateY(-PI / 2);
      cg.translate(0.0025, 0, 0);
      hg.add(new THREE.Mesh(cg, M.iron));
      hg.add(taper(pts.map(([z, y]) => [0, y * 1.005, z * 1.005]), 0.0034, 0.0034, M.trim, 24, 4));
      for (let k = 0; k < 3; k++) {
        const r = rimR * (1.05 + k * 0.07), lg = new THREE.CylinderGeometry(r, r * 1.08, 0.016, 12, 1, true, PI - 1.1, 2.2);
        const lm = mesh(lg, M.iron, 0, rimY - 0.006 - k * 0.013, 0);
        lm.scale.set(0.98, 1, 1.08);
        hg.add(lm);
        const tr = mesh(new THREE.TorusGeometry(r * 1.08, 0.0022, 3, 12, 2.2).rotateZ(PI / 2 - 1.1 + PI).rotateX(PI / 2), M.trim, 0, rimY - 0.014 - k * 0.013, 0);
        tr.scale.set(0.98, 1, 1.08);
        hg.add(tr);
      }
    }
    for (const s of [1, -1]) {
      const tc = s * (PI / 2 - 0.42), L = 0.95;
      const ck = mesh(new THREE.CylinderGeometry(rimR * 1.02, rimR * 1.1, 0.042, 8, 1, true, tc - L / 2, L), M.iron, 0, rimY - 0.019, 0);
      ck.scale.set(0.98, 1, 1.08);
      hg.add(ck);
      const eg = new THREE.TorusGeometry(rimR * 1.1, 0.003, 4, 10, L).rotateZ(PI / 2 - tc - L / 2).rotateX(PI / 2);
      const ce = mesh(eg, M.trim, 0, rimY - 0.04, 0);
      ce.scale.set(0.98, 1, 1.08);
      hg.add(ce);
      hg.add(spike(0.005, 0.022, M.horn, [Math.sin(tc) * rimR * 1.08, rimY - 0.036, Math.cos(tc) * rimR * 1.16], [Math.sin(tc) * 0.5, -1, Math.cos(tc) * 0.3]));
      hg.add(sphere(0.0034, M.trim, Math.sin(tc) * rimR * 1.1, rimY - 0.014, Math.cos(tc) * rimR * 1.18, 4, 3));
    }
    for (const s of [1, -1]) {
      hg.add(sphere(0.012, M.trim, s * 0.052, 0.03, -0.004, 8, 6));
      hg.add(taper([[s * 0.052, 0.03, -0.004], [s * 0.095, 0.046, -0.02], [s * 0.128, 0.085, -0.008], [s * 0.128, 0.13, 0.022], [s * 0.112, 0.15, 0.05]], 0.017, 0.002, M.horn, 20, 7));
    }
    wingPair(t, ud, batWingGeo(0.22, 0.2), M.wing, 0.19, -0.07, 0.6, M.horn);
    const ra = [[0.11, 0.2, 0], [0.155, 0.1, 0.05], [0.14, 0.08, 0.13]];
    rig(t, ud, ra[0], (t) => {
      chain(t, ra, [0.03, 0.026, 0.024], M.scale);
      armDetail(t, ra, 0.026, M.iron, M.trim, M.horn);
      gauntlet(t, ra[1], ra[2], 0.022, M.iron, M.trim, [0, 1, 0], M.horn);
      rig(t, ud, [0.14, 0.08, 0.13], (t) => {
      t.add(limb([0.14, -0.3, 0.13], [0.14, 0.52, 0.13], 0.009, 0.009, M.iron, 6));
      // barbed, saw-edged iron head with hooked barbs, lashed on with bone rings and sinew, a fang
      // trophy hanging from the binding and a glowing ember seam in the blade
      t.add(mesh(bladeGeo(0.11, 0.019, 0.0045, { saw: 0.45, teeth: 4 }), M.iron, 0.14, 0.525, 0.13));
      t.add(box(0.003, 0.07, 0.0105, M.glow, 0.14, 0.565, 0.13));
      for (const s of [1, -1]) t.add(taper([[0.14 + s * 0.012, 0.535, 0.13], [0.14 + s * 0.026, 0.525, 0.13], [0.14 + s * 0.03, 0.505, 0.13], [0.14 + s * 0.024, 0.497, 0.13]], 0.005, 0.0012, M.iron, 8, 4));
      t.add(cyl(0.011, 0.009, 0.04, M.iron, 0.14, 0.51, 0.13, 8));
      for (const y of [0.497, 0.512, 0.527]) t.add(ring(0.0115, 0.0032, M.horn, y, 0.14, 0.13));
      t.add(taper([[0.14 - 0.012, 0.495, 0.13], [0.14 + 0.012, 0.52, 0.13]], 0.0018, 0.0018, M.horn, 2, 3), taper([[0.14 + 0.012, 0.495, 0.13], [0.14 - 0.012, 0.52, 0.13]], 0.0018, 0.0018, M.horn, 2, 3));
      t.add(taper([[0.15, 0.497, 0.138], [0.156, 0.475, 0.142], [0.154, 0.455, 0.14]], 0.0016, 0.0016, M.horn, 6, 3));
      t.add(spike(0.0045, 0.022, M.horn, [0.154, 0.455, 0.14], [0, -1, 0.1]));
      t.add(ring(0.013, 0.004, M.trim, 0.46, 0.14, 0.13));
      anchor(t, ud, 0.14, 0.58, 0.13);
      anchor(t, ud, 0.14, 0.62, 0.13, 'tip');
      }, 'wrist');
    });
    const la = [[-0.11, 0.2, 0], [-0.16, 0.1, 0.04], [-0.12, 0.06, 0.1]];
    chain(t, la, [0.03, 0.026, 0.024], M.scale);
    armDetail(t, la, 0.026, M.iron, M.trim, M.horn);
    const sh = shield(0.15, 0.24, M.iron, M.trim, skullEmblem(M));
    sh.add(spike(0.014, 0.05, M.horn, [0, 0.02, 0.02], [0, 0, 1]));
    // a thick raised iron rim round the face, horn spikes jutting from the edge, and on the back two
    // leather arm straps with iron buckles and a long carrying strap
    {
      const w = 0.15, h = 0.24, ol = kiteOutline(w * 0.97, h * 0.965, 10).map((p) => [p.x, p.y + h * 0.004, 0.019]), half = Math.round(ol.length / 2);
      sh.add(taper(ol.slice(0, half + 1), 0.0085, 0.0085, M.iron, 30, 5), taper(ol.slice(half), 0.0085, 0.0085, M.iron, 30, 5));
      const out = kiteOutline(w * 1.1, h * 1.07, 10);
      for (const k of [2, 4, 7, 9, 11, 13, 16, 18]) {
        const p = out[k], q = out[k + 1], d = [q.y - p.y, -(q.x - p.x), 0], l = Math.hypot(d[0], d[1]);
        sh.add(spike(0.0085, 0.042, M.horn, [p.x, p.y, -0.002], [d[0] / l, d[1] / l, 0.15]));
      }
      for (const y of [0.045, -0.04]) {
        sh.add(box(0.11, 0.014, 0.004, M.horn, 0, y, -0.016), box(0.016, 0.02, 0.006, M.iron, 0.035, y, -0.019));
        for (const x of [-0.05, 0.05]) sh.add(sphere(0.0035, M.trim, x, y, -0.017, 5, 4));
      }
      const guige = taper([[-0.045, 0.085, -0.014], [0, 0.11, -0.024], [0.045, 0.085, -0.014]], 0.003, 0.003, M.horn, 10, 4);
      guige.scale.set(1, 1, 1);
      sh.add(guige);
    }
    sh.position.set(-0.12, 0.04, 0.135);
    sh.rotation.set(-0.1, -0.22, 0);
    t.add(sh);
  },

  // Dragonspire: black brick tower crowned by dragon heads, lava in its seams
  r(g, M, ud) {
    g.add(mesh(new THREE.CylinderGeometry(0.23, 0.28, 0.62, 8), M.brick, 0, B + 0.31, 0).rotateY(-PI / 8));
    // broken rubble heaped around the foot of the wall: jagged, flattened chunks with smaller scree
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * PI * 2 + PI / 6 + r01(-0.15, 0.15);
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.4) continue; // keep the gate clear
      const big = k % 3 !== 1, r = big ? r01(0.045, 0.07) : r01(0.025, 0.035), d = big ? 0.27 : 0.31;
      const rk = mesh(jaggedRock(r), M.rock, Math.sin(a) * d, B + r * 0.35, Math.cos(a) * d);
      rk.rotation.set(r01(-0.4, 0.4), r01(0, 3), r01(-0.4, 0.4));
      rk.scale.y = 0.7;
      g.add(rk);
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * PI * 2;
      if (k % 2 === 0) {
        const slit = box(0.03, 0.09, 0.01, M.glow, Math.sin(a) * 0.24, B + 0.45, Math.cos(a) * 0.24);
        slit.rotation.y = a;
        g.add(slit);
        const fr = box(0.05, 0.11, 0.012, M.iron, Math.sin(a) * 0.237, B + 0.45, Math.cos(a) * 0.237);
        fr.rotation.y = a;
        g.add(fr);
      } else {
        let p = [Math.sin(a) * 0.262, B + 0.08, Math.cos(a) * 0.262];
        for (let i = 0; i < 4; i++) {
          const y = p[1] + r01(0.06, 0.11), rr = 0.262 - (y - B) * 0.055, da = r01(-0.12, 0.12);
          const q = [Math.sin(a + da) * rr, y, Math.cos(a + da) * rr];
          g.add(limb(p, q, 0.006, 0.005, M.glow, 4));
          p = q;
        }
      }
    }
    // two deep fissures split the back wall: wide molten seams climbing the brick, their lips
    // broken out into jagged chunks of black rock
    for (const [a0, h0, h1] of [[PI - 0.32, 0.04, 0.5], [PI + 0.4, 0.12, 0.38]]) {
      const r0 = ((0.28 - (h0 / 0.62) * 0.05) * Math.cos(PI / 8)) / Math.cos(a0 - Math.round(a0 / (PI / 4)) * (PI / 4)) + 0.003;
      let p = [Math.sin(a0) * r0, B + h0, Math.cos(a0) * r0];
      const n = 6;
      for (let i = 0; i < n; i++) {
        const y = B + h0 + ((h1 - h0) * (i + 1)) / n, a = a0 + r01(-0.08, 0.08);
        const fa = Math.round(a / (PI / 4)) * (PI / 4), rr = ((0.28 - ((y - B) / 0.62) * 0.05) * Math.cos(PI / 8)) / Math.cos(a - fa) + 0.003;
        const q = [Math.sin(a) * rr, y, Math.cos(a) * rr], w = 0.011 * (1 - (i / n) * 0.6);
        g.add(limb(p, q, w, w * 0.85, M.glow, 5));
        if (i % 2 === 0) {
          const rk = mesh(jaggedRock(w * 1.1), M.rock, ...lerp3(p, q, 0.5).map((v, j) => (j === 1 ? v : v * 1.025)));
          rk.rotation.set(r01(0, 3), r01(0, 3), r01(0, 3));
          rk.scale.set(1, 1.4, 0.6);
          g.add(rk);
        }
        p = q;
      }
    }
    // impaling spikes from the corners
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * PI * 2 + PI / 8 + (k % 2) * (PI / 4);
      g.add(spike(0.017, 0.1, M.horn, [Math.sin(a) * 0.25, B + 0.28, Math.cos(a) * 0.25], [Math.sin(a), -0.3, Math.cos(a)]));
    }
    // molten gate with portcullis and skull keystone
    g.add(box(0.085, 0.11, 0.008, M.glow, 0, B + 0.085, 0.252));
    const garch = cyl(0.0425, 0.0425, 0.008, M.glow, 0, B + 0.14, 0.252, 14);
    garch.rotation.x = PI / 2;
    g.add(garch);
    // portcullis: iron bars ending in fang points, raised a little so the fire shows beneath,
    // cross bars riveted in bronze
    for (const x of [-0.032, -0.016, 0, 0.016, 0.032]) {
      g.add(box(0.0065, 0.14, 0.008, M.iron, x, B + 0.118, 0.26));
      g.add(cone(0.0055, 0.022, M.iron, x, B + 0.037, 0.26, 5).rotateX(PI));
    }
    for (const y of [0.08, 0.135]) {
      g.add(box(0.084, 0.0065, 0.008, M.iron, 0, B + y, 0.2615));
      for (const x of [-0.032, -0.016, 0, 0.016, 0.032]) g.add(sphere(0.0034, M.trim, x, B + y, 0.2665, 5, 4));
    }
    // jawbone arch: a bone arch on bone jambs with hinge knobs at the foot, fangs along its inner edge
    // the arch is laid in carved bone voussoirs, each block bevelled, round a thinner bone core
    g.add(mesh(new THREE.TorusGeometry(0.056, 0.008, 5, 18, PI), M.bone, 0, B + 0.14, 0.256));
    for (let k = 0; k <= 8; k++) {
      const t = (k / 8) * PI, vb = box(k === 4 ? 0.022 : 0.0175, 0.026, 0.02, M.bone, Math.cos(t) * 0.057, B + 0.14 + Math.sin(t) * 0.057, 0.259);
      vb.rotation.z = t - PI / 2;
      g.add(vb);
    }
    // iron-bound door leaves swung open outward on either side of the gate, banded with bronze straps,
    // studded, and each hung on two hinge straps with a ring pull
    for (const s of [1, -1]) {
      const dg = new THREE.Group();
      dg.position.set(s * 0.069, B + 0.083, 0.262);
      dg.rotation.y = -s * 0.3;
      dg.add(box(0.042, 0.112, 0.007, M.iron, s * 0.021, 0, 0));
      for (const y of [-0.035, 0.035]) {
        dg.add(box(0.044, 0.008, 0.0035, M.trim, s * 0.021, y, 0.005), box(0.044, 0.008, 0.0035, M.trim, s * 0.021, y, -0.005));
        for (const x of [0.008, 0.021, 0.034]) dg.add(sphere(0.0026, M.trim, s * x, y, 0.0072, 4, 3));
      }
      for (const y of [-0.04, 0.0, 0.04]) for (const x of [0.012, 0.03]) if (y === 0) dg.add(sphere(0.0022, M.iron, s * x, y, 0.0045, 4, 3));
      dg.add(mesh(new THREE.TorusGeometry(0.0065, 0.0016, 4, 10), M.trim, s * 0.032, 0.0, 0.006));
      g.add(dg);
    }
    for (const s of [1, -1]) {
      g.add(taper([[s * 0.056, B + 0.03, 0.258], [s * 0.058, B + 0.09, 0.258], [s * 0.056, B + 0.142, 0.258]], 0.0125, 0.011, M.bone, 6, 8));
      const kn = sphere(0.017, M.bone, s * 0.058, B + 0.035, 0.258, 8, 6);
      kn.scale.set(0.9, 1.15, 0.9);
      g.add(kn);
      for (let k = 0; k < 4; k++) g.add(spike(0.0045, k === 0 ? 0.02 : 0.014, M.bone, [s * 0.046, B + 0.06 + k * 0.022, 0.263], [-s, 0.15, 0]));
    }
    for (let k = 0; k <= 8; k++) {
      const t = 0.18 + (k / 8) * (PI - 0.36), big = k === 1 || k === 7;
      g.add(spike(big ? 0.0055 : 0.0045, big ? 0.026 : 0.016, M.bone, [Math.cos(t) * 0.046, B + 0.14 + Math.sin(t) * 0.046, 0.263], [-Math.cos(t), -Math.sin(t), 0]));
    }
    const gs = skull(M.bone, M.glow, 1.0);
    gs.position.set(0, B + 0.235, 0.255);
    g.add(gs);
    g.add(mesh(new THREE.CylinderGeometry(0.29, 0.24, 0.07, 8), M.iron, 0, B + 0.655, 0).rotateY(-PI / 8));
    const pool = mesh(new THREE.CircleGeometry(0.2, 8), M.glow, 0, B + 0.692, 0);
    pool.rotation.x = -PI / 2;
    g.add(pool);
    // the lava: black crust gathered round the rim, rafts of cooling crust adrift, bursting bubbles
    // with dark rims, and embers rising from the surface
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * PI * 2 + r01(-0.1, 0.1), r = r01(0.16, 0.19);
      const c = mesh(jaggedRock(r01(0.03, 0.045)), M.rock, Math.sin(a) * r, B + 0.694, Math.cos(a) * r);
      c.scale.set(1, 0.22, 1);
      c.rotation.y = r01(0, 3);
      g.add(c);
    }
    // cooled crust broken into plates over most of the pool, each an irregular slab with a bevelled
    // edge, slightly tilted, with the lava glowing up through the cracks between them
    const bubbles = [[-0.03, -0.01, 0.018], [0.01, -0.1, 0.012], [-0.1, 0.05, 0.014], [0.11, 0.06, 0.01]];
    const hsh = (n) => { const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const id = j * 7 + i + 30, cx = (i + (j % 2 ? 0.5 : 0)) * 0.054 + (hsh(id) - 0.5) * 0.012, cz = j * 0.047 + (hsh(id + 99) - 0.5) * 0.012;
      if (Math.hypot(cx, cz) > 0.16 || bubbles.some(([x, z, r]) => Math.hypot(cx - x, cz - z) < r + 0.018)) continue;
      const sh = new THREE.Shape(), n = 6, a0 = hsh(id + 7) * PI;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * PI * 2 + (hsh(id * 3 + k) - 0.5) * 0.5, r = 0.0285 * (0.88 + 0.22 * hsh(id * 5 + k));
        if (k === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      sh.closePath();
      const pl = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0025, bevelSegments: 1, curveSegments: 1 }), M.rock, cx, B + 0.6935, cz);
      pl.rotation.set(-PI / 2 + (hsh(id + 3) - 0.5) * 0.14, 0, (hsh(id + 5) - 0.5) * 0.14);
      g.add(pl);
    }
    for (const [x, z, r] of bubbles) {
      g.add(mesh(new THREE.SphereGeometry(r, 10, 5, 0, 2 * PI, 0, PI / 2), M.glow, x, B + 0.692, z));
      g.add(mesh(new THREE.TorusGeometry(r * 1.1, 0.0028, 4, 14).rotateX(PI / 2), M.rock, x, B + 0.694, z));
    }
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4, r = 0.03 + (k % 4) * 0.035;
      g.add(sphere(0.0045 - (k % 3) * 0.001, M.glow, Math.sin(a) * r, B + 0.73 + (k % 5) * 0.035, Math.cos(a) * r, 5, 4));
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * PI * 2;
      // chipped stone tooth bound by a riveted iron band, an iron spike driven out through its face
      // and a nail on its tallest fang
      const mg = new THREE.Group();
      mg.position.set(Math.sin(a) * 0.25, B + 0.69, Math.cos(a) * 0.25);
      mg.rotation.y = a;
      mg.add(mesh(chippedMerlonGeo(k), M.rock));
      mg.add(box(0.111, 0.011, 0.053, M.iron, 0, 0.03, 0));
      for (const x of [-0.04, -0.014, 0.014, 0.04]) mg.add(sphere(0.0042, M.trim, x, 0.03, 0.028, 5, 4));
      mg.add(orient(cyl(0.015, 0.017, 0.006, M.iron, 0, 0, 0, 8), [0, 0.055, 0.027], [0, 0.25, 1]));
      mg.add(spike(0.011, 0.05, M.iron, [0, 0.055, 0.028], [0, 0.25, 1]));
      mg.add(spike(0.005, 0.026, M.iron, [0.004, 0.125, 0], [0.1, 1, 0.15]));
      g.add(mg);
      // a short chain swagged across the gap to the next tooth
      const sw = [];
      for (let i = 0; i <= 6; i++) {
        const f = i / 6, b = a + 0.2 + f * (PI / 4 - 0.4), sag = Math.sin(f * PI);
        sw.push([Math.sin(b) * (0.279 + sag * 0.004), B + 0.72 - sag * 0.03, Math.cos(b) * (0.279 + sag * 0.004)]);
      }
      chainLinks(g, M.iron, sw, 9, 0.0065, true);
    }
    for (let k = 0; k < 4; k++) {
      const a = PI / 4 + (k / 4) * PI * 2;
      const grp = new THREE.Group();
      grp.position.set(Math.sin(a) * 0.24, B + 0.8, Math.cos(a) * 0.24);
      grp.rotation.y = a;
      grp.add(taper([[0, -0.08, -0.06], [0, 0.0, 0.0], [0, 0.04, 0.04]], 0.04, 0.03, M.scale, 8, 8));
      // forefeet gripping the merlon
      for (const s of [1, -1]) {
        // forelegs reaching over the merlon, a broad foot on its top and hooked talons over the edge
        grp.add(limb([s * 0.03, 0.0, 0.0], [s * 0.045, -0.03, 0.03], 0.019, 0.014, M.scale, 8));
        const ft = sphere(0.017, M.scale, s * 0.046, -0.036, 0.04, 8, 6);
        ft.scale.set(1.1, 0.6, 1.3);
        grp.add(ft);
        for (const dx of [-0.014, 0, 0.014]) {
          grp.add(taper([[s * 0.046 + dx, -0.038, 0.05], [s * 0.046 + dx * 1.15, -0.04, 0.06], [s * 0.046 + dx * 1.2, -0.05, 0.066], [s * 0.046 + dx * 1.2, -0.06, 0.063]], 0.004, 0.001, M.horn, 8, 5));
        }
      }
      const hd = dragonHead(M, null, 0.62, { jaw: 0.45, sharp: true });
      hd.position.set(0, 0.06, 0.06);
      hd.rotation.x = 0.25;
      grp.add(hd);
      if (k === 0) anchor(hd, ud, 0, -0.03, 0.16);
      g.add(grp);
      // chains draped to the next head, hugging the wall
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const f = i / 6, b = a + f * (PI / 2), sag = Math.sin(f * PI);
        pts.push([Math.sin(b) * (0.268 - sag * 0.038), B + 0.672 - sag * 0.095, Math.cos(b) * (0.268 - sag * 0.038)]);
      }
      chainLinks(g, M.iron, pts, 24, 0.01);
    }
  },

  // Drake: crouching dragon, wings raised. A deep chest and heavy haunches, an S-curved neck with
  // overlapping throat scutes, and thick clawed forelegs braced in front.
  n(g, M, ud) {
    g.add(tube([[0, B + 0.19, -0.21], [0, B + 0.21, -0.12], [0, B + 0.25, -0.02], [0, B + 0.3, 0.08], [0, B + 0.32, 0.13]], [0.058, 0.1, 0.095, 0.118, 0.078], M.scale, 32, 16));
    g.add(sphere(0.058, M.scale, 0, B + 0.19, -0.21, 12, 8), sphere(0.078, M.scale, 0, B + 0.32, 0.13, 12, 8));
    const keel = sphere(0.075, M.scale, 0, B + 0.25, 0.1, 14, 10);
    keel.scale.set(1.05, 0.9, 0.9);
    g.add(keel);
    // chest plates and a glowing belly seam
    scutes(g, M.horn, M.trim, [[0, B + 0.21, -0.15], [0, B + 0.23, -0.06], [0, B + 0.255, 0.04], [0, B + 0.3, 0.11], [0, B + 0.36, 0.13]], [0.09, 0.098, 0.102, 0.1, 0.086], 13, 0.18, 0.98);
    g.add(box(0.05, 0.01, 0.12, M.glow, 0, B + 0.185, 0.0).rotateX(-0.32));
    const neck = [[0, B + 0.3, 0.1], [0, B + 0.41, 0.17], [0, B + 0.51, 0.12], [0, B + 0.6, 0.13], [0, B + 0.65, 0.17]];
    rig(g, ud, [0, B + 0.32, 0.1], (g) => {
    g.add(tube(neck, [0.074, 0.064, 0.054, 0.047, 0.042], M.scale, 28, 12));
    scutes(g, M.horn, M.trim, neck, [0.074, 0.064, 0.054, 0.047, 0.042], 13, 0.04, 0.9);
    {
      // spines down the back of the neck, raked toward the tail
      const nc = new THREE.CatmullRomCurve3(neck.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
      for (let i = 0; i < 7; i++) {
        const t = 0.08 + i * 0.13, p = nc.getPointAt(t), tg = nc.getTangentAt(t);
        const nb = new THREE.Vector3(0, tg.z, -tg.y).normalize(), r = 0.072 - t * 0.03;
        const d = nb.clone().addScaledVector(tg, -0.55).normalize();
        g.add(spike(0.012, 0.05 - i * 0.003, M.horn, p.clone().addScaledVector(nb, r * 0.85).toArray(), d.toArray()));
      }
    }
    const head = dragonHead(M, ud, 1.28, { jaw: 0.45, bigHorns: true });
    head.position.set(0, B + 0.68, 0.19);
    head.rotation.x = 0.22;
    g.add(head);
    });
    ud.emitter = ud.mouth;
    ud.tip = ud.mouth;
    for (const s of [1, -1]) {
      // shoulder, elbow, wrist, then a broad clawed forefoot
      g.add(sphere(0.068, M.scale, s * 0.08, B + 0.28, 0.1, 12, 10));
      const fl = [[s * 0.092, B + 0.28, 0.1], [s * 0.13, B + 0.17, 0.065], [s * 0.112, B + 0.065, 0.15], [s * 0.104, B + 0.03, 0.18]];
      chain(g, fl, [0.056, 0.042, 0.031, 0.026], M.scale);
      g.add(sphere(0.036, M.scale, ...fl[1], 10, 8), sphere(0.028, M.scale, ...fl[2], 8, 6));
      // forearm muscle bulging between elbow and wrist
      const fm = sphere(0.034, M.scale, ...lerp3(fl[1], fl[2], 0.35), 10, 8);
      fm.scale.set(1, 1.35, 1);
      g.add(fm);
      g.add(spike(0.011, 0.045, M.horn, [s * 0.13, B + 0.17, 0.05], [s * 0.3, 0.2, -1]));
      putFoot(g, clawFoot(M, M.scale, 0.098, 0.065, 0.032), [s * 0.104, B, 0.18], [s * 0.15, 0, 1]);
      const hl = [[s * 0.106, B + 0.18, -0.08], [s * 0.126, B + 0.12, 0.02], [s * 0.106, B + 0.05, -0.12], [s * 0.104, B + 0.025, -0.06]];
      // muscled thigh: a broad front muscle and a hamstring behind it, both running hip to knee
      const hip = [s * 0.098, B + 0.215, -0.11], th = new THREE.Vector3(...hl[1]).sub(new THREE.Vector3(...hip));
      const tl = th.length();
      const quad = orient(sphere(1, M.scale, 0, 0, 0, 14, 10), lerp3(hip, hl[1], 0.5), th.toArray());
      quad.scale.set(0.05, tl * 0.7, 0.066);
      const hc = lerp3(hip, hl[1], 0.3);
      const ham = orient(sphere(1, M.scale, 0, 0, 0, 12, 8), [hc[0] + s * 0.004, hc[1] - 0.012, hc[2] - 0.034], th.toArray());
      ham.scale.set(0.044, tl * 0.58, 0.05);
      g.add(quad, ham);
      // haunch guard: three overlapping horn plates fanned over the outside of the thigh, trim-edged,
      // so the haunch reads as an armoured muscle rather than a ball
      for (let i = 0; i < 3; i++) {
        const c = lerp3(hip, hl[1], 0.3 + i * 0.22), dir = [s, 0.3 - i * 0.1, -0.15 + i * 0.1];
        const hp = orient(half(0.042 - i * 0.006, M.scale, 0, 0, 0), [c[0] + s * 0.044, c[1] + 0.006, c[2] - 0.004], dir);
        hp.scale.set(0.95, 0.3, 1.3);
        const hr = orient(mesh(new THREE.TorusGeometry(0.05 - i * 0.008, 0.0025, 4, 18).rotateX(PI / 2), M.trim), hp.position.toArray(), dir);
        hr.scale.set(0.95, 1, 1.25);
        g.add(hp, hr);
      }
      chain(g, hl, [0.05, 0.04, 0.03, 0.024], M.scale);
      g.add(sphere(0.04, M.scale, ...hl[1], 10, 8), sphere(0.03, M.scale, ...hl[2], 8, 6));
      // three overlapping horn plates capping the knee, and a smaller row down the front of the shin
      const kdir = [s * 0.55, 0.2, 1];
      for (let i = 0; i < 3; i++) {
        const kp = orient(half(0.036 - i * 0.005, M.horn, 0, 0, 0), [hl[1][0] + s * 0.016, hl[1][1] + 0.026 - i * 0.022, hl[1][2] + 0.024 - i * 0.008], kdir);
        kp.scale.set(1.05, 0.4, 0.85);
        const kr = orient(mesh(new THREE.TorusGeometry(0.036 - i * 0.005, 0.0022, 4, 16).rotateX(PI / 2), M.trim), kp.position.toArray(), kdir);
        kr.scale.set(1.05, 1, 0.85);
        g.add(kp, kr);
      }
      const sd = new THREE.Vector3(...hl[2]).sub(new THREE.Vector3(...hl[1]));
      const sf = new THREE.Vector3(0, -sd.z, sd.y).normalize().multiplyScalar(-1);
      for (let i = 0; i < 3; i++) {
        const t = 0.3 + i * 0.22, p = new THREE.Vector3(...lerp3(hl[1], hl[2], t)).addScaledVector(sf, 0.032 - t * 0.01);
        const sp = orient(half(0.018 - i * 0.002, M.horn, 0, 0, 0), p.toArray(), sf.clone().add(new THREE.Vector3(s * 0.3, 0, 0)).toArray());
        sp.scale.set(1, 0.35, 1.3);
        g.add(sp);
      }
      g.add(spike(0.011, 0.045, M.horn, [s * 0.136, B + 0.15, 0.04], [s * 0.25, 0.45, 1]));
      putFoot(g, clawFoot(M, M.scale, 0.092, 0.06, 0.03), [s * 0.104, B, -0.05], [s * 0.1, 0, 1]);
    }
    // dorsal ridge: horn spines down the spine from the withers to the root of the tail, raked back
    {
      const spine = [[0, B + 0.39, 0.08], [0, B + 0.355, -0.02], [0, B + 0.31, -0.12], [0, B + 0.25, -0.2]];
      ridge(g, M.horn, spine, 0.012, 0.01, 8, 0.042, 0.02, 0.98);
      g.add(taper(spine, 0.012, 0.01, M.horn, 16, 6));
    }
    const tail = [[0, B + 0.18, -0.18], [0.15, B + 0.05, -0.27], [0.28, B + 0.03, -0.08], [0.25, B + 0.03, 0.12]];
    g.add(taper(tail, 0.05, 0.007, M.scale, 24, 8));
    tailDetail(g, M, tail, 0.05, 0.007, { spines: 14, size: 0.032, bands: 9, blade: 0.08 });
    wingPair(g, ud, batWingGeo(0.44, 0.46, { torn: true }), M.wing, B + 0.34, -0.02, 0.4, M.horn, M.glow, 2, M.scale);
  },

  // Flame Cultist: hooded dragon priest with a fire staff and scroll
  b(g, M, ud) {
    const prof = [[0.19, 0], [0.16, 0.08], [0.13, 0.3], [0.11, 0.45]];
    const rAt = (y) => { for (let i = 0; i < prof.length - 1; i++) if (y <= prof[i + 1][1]) return prof[i][0] + (prof[i + 1][0] - prof[i][0]) * (y - prof[i][1]) / (prof[i + 1][1] - prof[i][1]); return 0.11; };
    g.add(robe([[0, 0], [0.19, 0], [0.16, 0.08], [0.13, 0.3], [0.11, 0.45], [0, 0.46]], M.robe, B, 16, 0.08));
    hem(g, M.trim, 0.19, B + 0.006, { tube: 0.006 });
    // ember-stitched flame sigil on the front of the robe, and a dashed ember stitch round the hem;
    // points follow the robe's folds so the stitching lies on the cloth
    const onRobe = (a, y, lift = 0.004) => {
      const r = rAt(y) * (1 + 0.08 * Math.pow((0.46 - y) / 0.46, 0.8) * Math.sin(a * 16)) + lift;
      return [Math.sin(a) * r, B + y, Math.cos(a) * r];
    };
    const stitch = (pts, r0, r1) => g.add(taper(pts.map(([a, y]) => onRobe(a * 2, y)), r0 * 1.3, r1 * 1.3, M.glow, 24, 4));
    stitch([[0.0, 0.13], [-0.12, 0.16], [-0.17, 0.22], [-0.12, 0.28], [-0.07, 0.31], [-0.09, 0.36]], 0.0042, 0.0015);
    stitch([[0.0, 0.13], [0.12, 0.16], [0.16, 0.21], [0.12, 0.26], [0.06, 0.3], [0.02, 0.4]], 0.0042, 0.0015);
    stitch([[0.0, 0.15], [-0.06, 0.18], [-0.05, 0.23], [0.0, 0.27], [0.01, 0.31]], 0.0034, 0.0012);
    stitch([[0.0, 0.15], [0.06, 0.19], [0.04, 0.24]], 0.003, 0.0012);
    stitch([[0.11, 0.24], [0.15, 0.29], [0.13, 0.33]], 0.0026, 0.001);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * PI * 2, p = onRobe(a, 0.04, 0.003), st = box(0.016, 0.003, 0.004, M.glow, ...p);
      st.rotation.y = a;
      g.add(st);
    }
    // singed foot of the robe: a smouldering line of fire eating along the edge in broken runs, and
    // embers caught in the weave above it
    for (let k = 0; k < 9; k++) {
      const a0 = (k / 9) * PI * 2 + 0.2, run = 0.28 + 0.12 * ((k * 5) % 3) / 2;
      g.add(taper([0, 0.25, 0.5, 0.75, 1].map((u) => onRobe(a0 + u * run, 0.013 + 0.004 * Math.sin(u * 9 + k), 0.006)), 0.0024, 0.0012, M.glow, 12, 3));
    }
    for (let i = 0; i < 30; i++) {
      const a = i * 2.39996, y = 0.02 + ((i * 37) % 60) / 1000, e = mesh(new THREE.OctahedronGeometry(0.0015 + 0.0008 * (i % 3), 0), M.glow, ...onRobe(a, y, 0.004));
      g.add(e);
    }
    // tattered over-mantle
    const mant = cape(g, M.robe, B + 0.64, B + 0.17, 0.1, 0.21, PI * 1.3, -0.005);
    tatters(g, M.robe, 0.21, B + 0.175, 11, 0.07, { arc: PI * 1.3, z: -0.005, w: 0.035 });
    {
      // ember-stitched sigil on the back of the mantle: a three-tongued flame inside a broken ring of
      // stitches, with rune ticks round it; every point is sampled from the folded cloth
      const { sample } = clothSampler(g, mant);
      const at = (x, y) => sample(0.5 + x * 0.42, 0.52 - y * 0.6, 0.004).slice(0, 3);
      const st = (pts, r0, r1, n = 24) => g.add(taper(pts.map(([x, y]) => at(x, y)), r0, r1, M.glow, n, 4));
      st([[0, -0.3], [-0.14, -0.24], [-0.2, -0.1], [-0.13, 0.04], [-0.1, 0.16], [-0.16, 0.3]], 0.0048, 0.0016);
      st([[0, -0.3], [0.14, -0.24], [0.2, -0.1], [0.13, 0.04], [0.1, 0.16], [0.16, 0.3]], 0.0048, 0.0016);
      st([[0, -0.26], [-0.07, -0.14], [-0.03, 0.0], [0.03, 0.16], [0.0, 0.38]], 0.0044, 0.0014);
      st([[0, -0.2], [0.05, -0.1], [0.03, 0.02]], 0.0034, 0.0012, 10);
      for (let k = 0; k < 5; k++) {
        const a0 = -PI / 2 + 0.35 + k * (2 * PI / 5), pts = [];
        for (let i = 0; i <= 5; i++) { const a = a0 + (i / 5) * 0.95; pts.push([Math.cos(a) * 0.3, Math.sin(a) * 0.42 + 0.02]); }
        st(pts, 0.0026, 0.0026, 12);
        const am = a0 + 1.12, tick = [[Math.cos(am) * 0.3, Math.sin(am) * 0.42 + 0.02], [Math.cos(am) * 0.37, Math.sin(am) * 0.5 + 0.02]];
        st(tick, 0.0028, 0.0012, 4);
      }
    }
    torso(g, M.robe, B + 0.43, 1.0);
    // draped shoulder mantle with deep folds and a ragged hem
    g.add(folds(mesh(new THREE.CylinderGeometry(0.06, 0.155, 0.14, 40, 3, true), M.robe, 0, B + 0.625, 0), 11, 0.12));
    tatters(g, M.robe, 0.152, B + 0.56, 14, 0.035, { w: 0.03 });
    // knotted rope belt: two strands twisted round the waist, a knot at the hip and two hanging ends
    // finished in frayed tassels
    for (const ph of [0, PI]) {
      const pts = [];
      for (let i = 0; i <= 48; i++) { const a = (i / 48) * 2 * PI, r = 0.098 + 0.004 * Math.cos(a * 9 + ph); pts.push([Math.sin(a) * r, B + 0.45 + 0.005 * Math.sin(a * 9 + ph), Math.cos(a) * r]); }
      g.add(taper(pts, 0.0058, 0.0058, M.horn, 72, 5));
    }
    {
      const kn = [-0.06, B + 0.45, 0.085];
      g.add(sphere(0.012, M.horn, ...kn, 8, 6), sphere(0.009, M.horn, kn[0] - 0.008, kn[1] - 0.008, kn[2] + 0.004, 7, 5));
      for (const [dx, len] of [[-0.004, 0.13], [0.008, 0.1]]) {
        const end = [kn[0] + dx - 0.008, kn[1] - len, kn[2] + 0.035];
        g.add(taper([kn, [kn[0] + dx, kn[1] - len * 0.5, kn[2] + 0.025], end], 0.005, 0.0045, M.horn, 10, 5));
        for (let i = 0; i < 5; i++) { const a = (i / 5) * 2 * PI; g.add(taper([end, [end[0] + Math.sin(a) * 0.006, end[1] - 0.022, end[2] + Math.cos(a) * 0.006]], 0.0022, 0.0008, M.horn, 3, 3)); }
        g.add(ring(0.0055, 0.002, M.trim, end[1] + 0.004, end[0], end[2]));
      }
    }
    // rope belt with a hanging skull
    g.add(limb([0.04, B + 0.45, 0.095], [0.05, B + 0.34, 0.132], 0.004, 0.004, M.trim, 4));
    const sk = skull(M.bone, M.glow, 0.6);
    sk.position.set(0.05, B + 0.315, 0.138);
    g.add(sk);
    const hood0 = g.children.length;
    const head = dragonHead(M, null, 0.74, { horns: false, jaw: 0.25 });
    head.position.set(0, B + 0.742, 0.034);
    g.add(head);
    // eyes burning out of the dark of the hood
    for (const sd of [1, -1]) {
      const e = sphere(0.0095, M.glow, sd * 0.024, B + 0.753, 0.073, 8, 6);
      e.scale.set(1.4, 0.6, 1);
      e.rotation.z = sd * 0.35;
      g.add(e);
    }
    // deep peaked cowl: shadowed lining so the face sits in darkness, a drooping point behind
    const open = 0.74;
    const cowl = mesh(new THREE.SphereGeometry(0.08, 22, 14, PI / 2 + open, 2 * PI - 2 * open, 0, PI * 0.72), M.robe, 0, B + 0.752, -0.012);
    cowl.scale.set(1, 1.16, 1.1);
    folds(cowl, 9, 0.06, { uniform: true });
    g.add(cowl);
    const lining = mesh(insideOut(new THREE.SphereGeometry(0.077, 18, 12, PI / 2 + open, 2 * PI - 2 * open, 0, PI * 0.72)), M.shadow, 0, B + 0.752, -0.012);
    lining.scale.set(1, 1.16, 1.1);
    folds(lining, 9, 0.06, { uniform: true });
    g.add(lining);
    g.add(taper([[0, B + 0.83, -0.035], [0, B + 0.865, -0.075], [0, B + 0.87, -0.115], [0, B + 0.845, -0.15]], 0.042, 0.004, M.robe, 16, 9));
    // the outside of the hood: a raised centre seam from the brow over the crown to the drooping
    // point, cross-stitched in embers, and heavy creases dragging from the point down to the shoulders
    {
      const onCowl = (th, ph, out = 0.0065) => { const r = 0.08 + out; return [Math.sin(th) * Math.sin(ph) * r, B + 0.752 + Math.cos(th) * r * 1.16, -0.012 + Math.sin(th) * Math.cos(ph) * r * 1.1]; };
      const seam = [0.62, 0.35, 0.05, -0.3, -0.62, -0.9].map((th) => (th >= 0 ? onCowl(th, 0) : onCowl(-th, PI)));
      seam[0][2] += 0.006;
      g.add(taper(seam, 0.0042, 0.0042, M.robe, 20, 5));
      for (let i = 1; i < 9; i++) {
        const th = 0.6 - i * 0.16, q = th >= 0 ? onCowl(th, 0, 0.0095) : onCowl(-th, PI, 0.0095), st = box(0.011, 0.0022, 0.0022, M.glow, q[0], q[1], q[2]);
        st.rotation.set(th >= 0 ? -th : PI + th, 0, i % 2 ? 0.5 : -0.5);
        g.add(st);
      }
      for (const sd of [1, -1]) for (const [ph0, ph1] of [[PI * 0.92, PI * 0.62], [PI * 0.86, PI * 0.42]]) {
        const pts = [];
        for (let k = 0; k <= 4; k++) { const f = k / 4; pts.push(onCowl(0.75 + f * 1.4, sd * (ph0 + (ph1 - ph0) * f), 0.004 - 0.003 * f)); }
        g.add(taper(pts, 0.0062, 0.0022, M.robe, 12, 5));
      }
    }
    // a thick rolled hem round the face opening, drawn forward into a soft peak over the brow, with a
    // copper braid laid along its outer edge
    {
      const hemPt = (sd, th, r, fwd = 0) => {
        const peak = Math.exp(-((th / 0.45) ** 2));
        return [sd * r * Math.sin(open) * Math.sin(th) * (1 - 0.25 * peak), B + 0.752 + r * Math.cos(th) * 1.16 - 0.01 * peak, -0.012 + r * Math.cos(open) * Math.sin(th) * 1.1 + fwd + 0.03 * peak];
      };
      const arc = (r, fwd) => {
        const pts = [];
        for (let i = 0; i <= 18; i++) { const t = -1 + (2 * i) / 18, th = Math.abs(t) * PI * 0.72; pts.push(hemPt(t < 0 ? -1 : 1, Math.max(th, 0.02), r, fwd)); }
        return pts;
      };
      g.add(taper(arc(0.0795, 0.002), 0.0085, 0.0085, M.robe, 44, 7));
      g.add(taper(arc(0.087, 0.0035), 0.0028, 0.0028, M.trim, 44, 5));
      // embers smouldering along the inner lip, so the face is lit from the hood's edge
      g.add(taper(arc(0.0715, -0.004).slice(1, -1), 0.0022, 0.0022, M.glow, 40, 4));
    }
    for (const s of [1, -1]) g.add(taper([[s * 0.04, B + 0.8, -0.02], [s * 0.07, B + 0.86, -0.06], [s * 0.07, B + 0.92, -0.12]], 0.016, 0.002, M.horn, 12, 6));
    grow(g, hood0, [0, B + 0.67, 0], 1.2);
    const ra = [[0.11, B + 0.64, 0], [0.16, B + 0.54, 0.05], [0.16, B + 0.5, 0.1]];
    rig(g, ud, ra[0], (g) => {
    chain(g, [ra[0], ra[1], lerp3(ra[1], ra[2], 0.6)], [0.036, 0.032, 0.026], M.robe);
    bellSleeve(g, lerp3(ra[0], ra[1], 0.85), lerp3(ra[1], ra[2], 0.72), 0.03, 0.055, M.robe, M.horn, { drop: 0.06, folds: 7, amp: 0.12 });
    g.add(limb(lerp3(ra[1], ra[2], 0.6), ra[2], 0.014, 0.012, M.scale, 8));
    fist(g, ra[2], ra[1], 0.02, M.scale, [0, 1, 0], M.horn);
    rig(g, ud, [0.16, B + 0.5, 0.1], (g) => {
    g.add(limb([0.16, B + 0.005, 0.1], [0.16, B + 0.98, 0.1], 0.009, 0.011, M.iron, 6));
    for (const y of [0.25, 0.7]) g.add(cyl(0.014, 0.014, 0.014, M.trim, 0.16, B + y, 0.1, 8));
    const fire0 = g.children.length;
    // fire bowl: an iron brazier on clawed prongs, a bronze rim, and a tongue of flame rising from it
    g.add(lathe([[0.008, 0], [0.03, 0.008], [0.044, 0.028], [0.05, 0.05], [0.046, 0.052], [0.038, 0.032], [0.0, 0.03]], M.iron, B + 0.965, 16).translateX(0.16).translateZ(0.1));
    g.add(ring(0.049, 0.004, M.trim, B + 1.016, 0.16, 0.1));
    // a heap of coals: black crusted lumps with fire glowing between them
    g.add(sphere(0.034, M.glow, 0.16, B + 1.012, 0.1, 10, 6));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * PI * 2 + 0.4, r = 0.026 + (i % 2) * 0.006;
      const c = mesh(new THREE.IcosahedronGeometry(0.0105 + (i % 3) * 0.002, 0), M.rock, 0.16 + Math.cos(a) * r, B + 1.024 + (i % 2) * 0.004, 0.1 + Math.sin(a) * r);
      c.rotation.set(i, i * 2, 0);
      g.add(c);
    }
    // the flame: a wavering core with tongues twisting up around it, licking past each other
    {
      const fg = new THREE.LatheGeometry([[0, 0], [0.02, 0.008], [0.025, 0.026], [0.02, 0.05], [0.011, 0.075], [0.004, 0.095], [0, 0.11]].map(([x, y]) => V2(x, y)), 12, 0);
      const fp = fg.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const y = fp.getY(i), k = y / 0.11;
        fp.setX(i, fp.getX(i) + Math.sin(y * 55) * 0.006 * k);
        fp.setZ(i, fp.getZ(i) + Math.cos(y * 45) * 0.004 * k);
      }
      fg.computeVertexNormals();
      g.add(mesh(fg, M.glow, 0.16, B + 1.025, 0.1));
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * PI * 2, h = 0.07 + 0.03 * ((i * 7) % 4) / 3, pts = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5, a = a0 + t * 1.4, r = 0.022 * (1 - t * 0.7) + 0.006 * Math.sin(t * PI);
          pts.push([0.16 + Math.cos(a) * r, B + 1.03 + t * h, 0.1 + Math.sin(a) * r]);
        }
        g.add(taper(pts, 0.009, 0.0012, M.glow, 10, 6));
      }
      for (const [dx, dy, dz] of [[0.02, 0.16, 0.01], [-0.015, 0.19, -0.008], [0.006, 0.22, 0.014]]) g.add(sphere(0.003, M.glow, 0.16 + dx, B + 0.98 + dy, 0.1 + dz, 4, 3));
    }
    // wrought-iron cage: six bars rising from the rim, bowing out and gathering into a ring above the
    // flame, a scroll curl at the foot of each and a spiked finial on top
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + PI / 6, c = Math.cos(a), sn = Math.sin(a);
      const at = (r, y) => [0.16 + c * r, B + y, 0.1 + sn * r];
      g.add(taper([at(0.05, 1.016), at(0.058, 1.05), at(0.054, 1.1), at(0.03, 1.14), at(0.014, 1.152)], 0.0032, 0.0028, M.iron, 12, 5));
      g.add(taper([at(0.05, 1.018), at(0.062, 1.022), at(0.066, 1.012), at(0.06, 1.004), at(0.056, 1.01)], 0.0026, 0.0018, M.iron, 8, 4));
    }
    g.add(ring(0.014, 0.003, M.iron, B + 1.152, 0.16, 0.1), cone(0.006, 0.028, M.iron, 0.16, B + 1.168, 0.1, 6), ring(0.057, 0.0028, M.trim, B + 1.075, 0.16, 0.1));
    grow(g, fire0, [0.16, B + 0.965, 0.1], 1.4);
    const ssk = skull(M.bone, M.glow, 0.7);
    ssk.position.set(0.16, B + 0.915, 0.112);
    g.add(ssk);
    anchor(g, ud, 0.16, B + 1.02, 0.1);
    anchor(g, ud, 0.16, B + 1.08, 0.1, 'tip');
    }, 'wrist');
    });
    const la = [[-0.11, B + 0.64, 0], [-0.14, B + 0.54, 0.06], [-0.07, B + 0.52, 0.12]];
    chain(g, [la[0], la[1], lerp3(la[1], la[2], 0.6)], [0.036, 0.032, 0.026], M.robe);
    bellSleeve(g, lerp3(la[0], la[1], 0.85), lerp3(la[1], la[2], 0.72), 0.03, 0.055, M.robe, M.horn, { drop: 0.06, folds: 7, amp: 0.12 });
    // scaled, clawed hand gripping the scroll's roller
    g.add(limb(lerp3(la[1], la[2], 0.6), [-0.05, B + 0.52, 0.13], 0.014, 0.012, M.scale, 8));
    fist(g, [-0.045, B + 0.52, 0.14], la[1], 0.02, M.scale, [1, 0, 0], M.horn);
    const scroll = cyl(0.018, 0.018, 0.11, M.horn, -0.07, B + 0.52, 0.14, 10);
    scroll.rotation.z = PI / 2;
    g.add(scroll);
    // carved roller ends: a trim collar, a waisted neck and an onion knob with a horn point
    const finial = (pos, dir, k) => axialLathe([[0, 0], [0.021 * k, 0], [0.022 * k, 0.004 * k], [0.014 * k, 0.007 * k], [0.011 * k, 0.012 * k], [0.016 * k, 0.019 * k], [0.013 * k, 0.026 * k], [0.005 * k, 0.031 * k], [0, 0.036 * k]], M.trim, pos, dir, 12);
    for (const s of [1, -1]) {
      g.add(finial([-0.07 + s * 0.055, B + 0.52, 0.14], [s, 0, 0], 1));
      g.add(spike(0.003, 0.012, M.horn, [-0.07 + s * 0.09, B + 0.52, 0.14], [s, 0, 0]));
    }
    // the sheet hangs from the roller, bellies out and curls up into a second roll at the bottom
    {
      const sheet = new THREE.Group();
      sheet.position.set(-0.07, B + 0.52, 0.14);
      const zAt = (v) => 0.012 + Math.sin(v * PI) * 0.012 + v * 0.01;
      // scorched margins: the sheet's side edges are burnt back into ragged notches, a band of char
      // runs inside them and embers still smoulder along part of the burn line
      const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
      const rag = (v, sd) => 0.001 + 0.009 * hash(Math.round(v * 20) + sd * 31) * Math.sin(v * PI) ** 0.5;
      const burnt = (v, sd) => rag(v, sd) + 0.0025;
      const charW = (v, sd) => burnt(v, sd) + 0.003 + 0.003 * (0.5 + 0.5 * Math.sin(v * 17 + sd * 2));
      const band = (x0, x1, mat) => {
        const sg = new THREE.PlaneGeometry(1, 0.13, 1, 20), sp = sg.attributes.position;
        for (let i = 0; i < sp.count; i++) {
          const v = (0.065 - sp.getY(i)) / 0.13, x = sp.getX(i) < 0 ? x0(v) : x1(v);
          sp.setXYZ(i, x, -v * 0.13, zAt(v) + (mat === M.bone ? 0 : 0.0006));
        }
        sg.computeVertexNormals();
        sheet.add(new THREE.Mesh(sg, mat), new THREE.Mesh(insideOut(sg.clone()), mat));
      };
      const W = 0.05;
      band((v) => -W + charW(v, -1), (v) => W - charW(v, 1), M.bone);
      band((v) => -W + rag(v, -1), (v) => -W + burnt(v, -1) + 0.001, M.shadow);
      band((v) => W - burnt(v, 1) - 0.001, (v) => W - rag(v, 1), M.shadow);
      band((v) => -W + burnt(v, -1), (v) => -W + charW(v, -1) + 0.0015, M.robe);
      band((v) => W - charW(v, 1) - 0.0015, (v) => W - burnt(v, 1), M.robe);
      for (const [sd, v0, v1] of [[-1, 0.2, 0.55], [1, 0.45, 0.85]]) {
        const pts = [];
        for (let i = 0; i <= 8; i++) { const v = v0 + ((v1 - v0) * i) / 8; pts.push([sd * (W - burnt(v, sd)), -v * 0.13, zAt(v) + 0.0012]); }
        sheet.add(taper(pts, 0.0014, 0.0008, M.glow, 16, 4));
      }
      const roll = cyl(0.011, 0.011, 0.1, M.bone, 0, -0.136, zAt(1) + 0.008, 10);
      roll.rotation.z = PI / 2;
      sheet.add(roll);
      for (const s of [1, -1]) sheet.add(finial([s * 0.048, -0.136, zAt(1) + 0.008], [s, 0, 0], 0.62));
      // rune glyphs, three rows of little angular marks that glow like embers
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const v = 0.18 + r * 0.19, x = -0.032 + c * 0.021 + (r % 2) * 0.004;
        const gl = box(0.004, 0.014, 0.002, M.glow, x, -v * 0.13, zAt(v) + 0.0025);
        gl.rotation.z = ((r * 4 + c) % 3 - 1) * 0.6;
        sheet.add(gl);
        if ((r + c) % 2 === 0) sheet.add(box(0.01, 0.003, 0.002, M.glow, x, -v * 0.13 + 0.004, zAt(v) + 0.0028));
      }
      g.add(sheet);
    }
  },

  // Dragon Queen: winged dragon sorceress with a fire-orb staff
  q(g, M, ud) {
    // a gown of three flared tiers of dragon scale, each overlapping the one below with a trimmed hem,
    // a fringe of pointed scale dags and molten light glowing out from underneath
    g.add(robe([[0, 0], [0.2, 0], [0.17, 0.07], [0.12, 0.3], [0.09, 0.5], [0, 0.5]], M.scale, B, 10, 0.05));
    const tiers = [[0.232, 0.0, 0.25, 0.14], [0.2, 0.14, 0.37, 0.118], [0.168, 0.275, 0.49, 0.096]];
    // each tier is cut into separate scale panels; ember light glows out of the slits between them,
    // each panel has its own bronze edge, and the lowest tier ends in a hem of horn spikes
    tiers.forEach(([rHem, yHem, yTop, rTop], k) => {
      const h = yTop - yHem, P = 9 - k, gap = 0.07, off = k * 0.35;
      const prof = [[rTop, h], [rTop + (rHem - rTop) * 0.3, h * 0.6], [rTop + (rHem - rTop) * 0.72, h * 0.22], [rHem, 0.01], [rHem - 0.008, 0]];
      const rAt = (y) => { for (let i = 0; i < prof.length - 1; i++) if (y >= prof[i + 1][1]) return prof[i + 1][0] + (prof[i][0] - prof[i + 1][0]) * (y - prof[i + 1][1]) / (prof[i][1] - prof[i + 1][1]); return rHem; };
      for (let j = 0; j < P; j++) {
        const L = (PI * 2) / P - gap, p0 = (j * PI * 2) / P + off + gap / 2;
        const pg = new THREE.LatheGeometry(prof.map(([r, y]) => V2(r, y)).reverse(), 8, p0, L);
        g.add(mesh(pg, M.scale, 0, B + yHem, 0));
        const eg = new THREE.TorusGeometry(rHem + 0.001, 0.0045, 4, 8, L).rotateZ(PI / 2 - p0 - L).rotateX(PI / 2);
        g.add(mesh(eg, M.trim, 0, B + yHem + 0.006, 0));
        const ps = p0 - gap / 2;
        g.add(taper([0.9, 0.6, 0.3, 0.05].map((t) => { const y = t * h, r = rAt(y) - 0.005; return [Math.sin(ps) * r, B + yHem + y, Math.cos(ps) * r]; }), 0.0035, 0.005, M.glow, 6, 4));
      }
      const n = k === 0 ? 22 : 18 - k * 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2 + k * 0.4;
        if (k === 0) {
          g.add(spike(0.011, 0.05, M.horn, [Math.sin(a) * (rHem - 0.004), B + 0.016, Math.cos(a) * (rHem - 0.004)], [Math.sin(a), 0.12, Math.cos(a)]));
          continue;
        }
        const d = cone(0.014 - k * 0.002, 0.04 - k * 0.006, M.trim, Math.sin(a) * rHem, B + yHem - 0.006, Math.cos(a) * rHem, 4);
        d.rotation.order = 'YXZ';
        d.rotation.set(PI - 0.25, a, 0);
        d.scale.z = 0.35;
        g.add(d);
      }
    });
    // glowing seam down the front of the gown, between the tiers
    g.add(limb([0, B + 0.02, 0.205], [0, B + 0.48, 0.1], 0.006, 0.004, M.glow, 5));
    const bod = lathe([[0, 0], [0.085, 0], [0.095, 0.1], [0.1, 0.16], [0.07, 0.21], [0, 0.22]], M.iron, B + 0.5);
    bod.scale.z = 0.8;
    g.add(bod);
    cuirass(g, M.iron, M.trim, M.glow, B + 0.5, [[0, 0.085], [0.1, 0.095], [0.16, 0.1], [0.21, 0.07]], 0.8, 0.15, [0.03, 0.065, 0.1], false);
    // scaled corset: rows of pointed scale plates overlapping downward, laced up the front in trim
    {
      const bp = [[0.085, 0], [0.095, 0.1], [0.1, 0.16], [0.07, 0.21]];
      const rAt = (h) => { for (let i = 0; i < bp.length - 1; i++) if (h <= bp[i + 1][1]) return bp[i][0] + (bp[i + 1][0] - bp[i][0]) * (h - bp[i][1]) / (bp[i + 1][1] - bp[i][1]); return 0.07; };
      const sg = new THREE.OctahedronGeometry(0.013, 0);
      // the same scale rows wrap the back, with a ridge of horn spines up the spine between them
      for (const ctr of [0, PI]) for (let row = 0; row < 6; row++) {
        const yy = 0.035 + row * 0.026;
        for (let i = -3; i <= 3; i++) {
          const a0 = (i + (row % 2) * 0.5) * 0.2, a = ctr + a0;
          if (Math.abs(a0) > 0.62 || Math.abs(a0) < 0.05) continue;
          const rr = rAt(yy) + 0.012;
          const sc = mesh(sg, M.scale, Math.sin(a) * rr, B + 0.5 + yy, Math.cos(a) * rr * 0.8 + (ctr ? -0.002 : 0.002));
          sc.scale.set(0.95, 1.3, 0.14);
          sc.rotation.order = 'YXZ';
          sc.rotation.set(-0.22, a, 0);
          g.add(sc);
        }
      }
      for (let i = 0; i < 5; i++) {
        const yy = 0.03 + i * 0.03, z = -(rAt(yy) * 0.8 + 0.006);
        g.add(spike(0.006 + i * 0.0006, 0.022 + i * 0.003, M.horn, [0, B + 0.5 + yy, z], [0, 0.55, -1]));
        g.add(sphere(0.0035, M.trim, 0.014, B + 0.5 + yy + 0.012, z + 0.002, 5, 4), sphere(0.0035, M.trim, -0.014, B + 0.5 + yy + 0.012, z + 0.002, 5, 4));
      }
      {
        const bl = [];
        for (let i = 0; i <= 6; i++) { const yy = 0.03 + i * 0.024; bl.push([(i % 2 ? 1 : -1) * 0.013, B + 0.5 + yy + 0.012, -(rAt(yy) * 0.8 + 0.014)]); }
        g.add(taper(bl, 0.0022, 0.0022, M.trim, 24, 4));
      }
      const lace = [];
      for (let i = 0; i <= 6; i++) {
        const yy = 0.03 + i * 0.027, z = rAt(yy) * 0.8 + 0.016;
        lace.push([(i % 2 ? 1 : -1) * 0.012, B + 0.5 + yy, z]);
        g.add(sphere(0.0035, M.trim, 0.014, B + 0.5 + yy, z - 0.002, 5, 4), sphere(0.0035, M.trim, -0.014, B + 0.5 + yy, z - 0.002, 5, 4));
      }
      g.add(taper(lace, 0.0022, 0.0022, M.trim, 24, 4));
    }
    g.add(ring(0.088, 0.012, M.trim, B + 0.5));
    const nk = ring(0.076, 0.006, M.trim, B + 0.703);
    nk.scale.y = 0.8;
    g.add(nk);
    // heart brooch: a molten gem held in four trim claws at the neckline
    {
      const gem = mesh(new THREE.OctahedronGeometry(0.014, 0), M.glow, 0, B + 0.686, 0.07);
      gem.scale.set(0.85, 1.25, 0.6);
      g.add(gem, mesh(new THREE.TorusGeometry(0.016, 0.003, 5, 16), M.trim, 0, B + 0.686, 0.066));
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) g.add(spike(0.003, 0.014, M.trim, [dx * 0.013, B + 0.686 + dy * 0.016, 0.068], [-dx * 0.5, -dy * 0.6, 0.8]));
    }
    const collar0 = g.children.length;
    // high standing collar of wing membrane behind the head, ribbed in horn and ending in spikes
    {
      const open = 1.0, th0 = PI / 2 + open - PI / 2, thl = 2 * PI - 2 * open;
      // the membrane is stretched between the horn ribs: it sags inward between them and its top edge
      // dips in a scallop from rib tip to rib tip, hemmed with a trim cord
      const aS = PI - thl / 2 + 0.12, aE = PI + thl / 2 - 0.12, C = 48, R = 6, pos = [], uv = [], idx = [], edge = [];
      const tipY = (f) => { const x = f * 6, i = Math.min(5, Math.floor(x)), k = x - i, h = (n) => B + 0.85 + (n % 2 ? 0 : 0.02); return h(i) + (h(i + 1) - h(i)) * k; };
      for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
        const f = i / C, a = aS + f * (aE - aS), dip = Math.sin(PI * ((f * 6) % 1)), v = j / R;
        const yTop = tipY(f) - 0.006 - 0.032 * dip, y = B + 0.705 + (yTop - B - 0.705) * v;
        const r = (0.062 + 0.05 * (y - B - 0.705) / 0.145) * (1 - 0.07 * dip * v);
        const q = [Math.sin(a) * r, y, Math.cos(a) * r - 0.01];
        pos.push(...q);
        uv.push(f * 3, v);
        if (j === R) edge.push(q);
      }
      for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const q = j * (C + 1) + i, w = q + C + 1; idx.push(q, w, q + 1, q + 1, w, w + 1); }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      cg.setIndex(idx);
      cg.computeVertexNormals();
      g.add(new THREE.Mesh(cg, M.wing));
      g.add(taper(edge, 0.0034, 0.0034, M.glow, 96, 4));
      for (let i = 0; i < 7; i++) {
        const a = PI - thl / 2 + 0.12 + (i / 6) * (thl - 0.24);
        const b = [Math.sin(a) * 0.062, B + 0.705, Math.cos(a) * 0.062 - 0.01], t = [Math.sin(a) * 0.112, B + 0.85 + (i % 2 ? 0 : 0.02), Math.cos(a) * 0.112 - 0.01];
        g.add(taper([b, lerp3(b, t, 0.75), t], 0.0045, 0.0015, M.horn, 8, 5));
      }
      void th0;
    }
    // spread wide behind the horns, a dark answer to the Saint Queen's halo
    grow(g, collar0, [0, B + 0.7, -0.01], 1.6);
    // layered scale pauldrons: a small domed cap over three lames that step down and out over the
    // upper arm, each lame's lower edge cut into a row of pointed scales and its top edged in trim
    const lameGeo = scaleLameGeo;
    for (const s of [1, -1]) {
      g.add(half(0.04, M.iron, s * 0.1, B + 0.685, 0));
      g.add(ring(0.039, 0.0045, M.trim, B + 0.685, s * 0.1));
      for (let i = 1; i <= 3; i++) {
        const lg = new THREE.Group();
        lg.position.set(s * (0.104 + i * 0.008), B + 0.69 - i * 0.02, 0);
        lg.rotation.z = s * (0.32 + i * 0.1);
        const r = 0.04 + i * 0.004;
        lg.add(mesh(lameGeo(r, 0.022, 9 + i), i % 2 ? M.iron : M.scale));
        lg.add(mesh(new THREE.TorusGeometry(r, 0.0028, 4, 24).rotateX(PI / 2), M.trim, 0, 0.011, 0));
        g.add(lg);
      }
      g.add(spike(0.01, 0.05, M.horn, [s * 0.11, B + 0.715, 0], [s * 0.6, 1, -0.2]));
      g.add(spike(0.006, 0.026, M.horn, [s * 0.1, B + 0.72, 0.022], [s * 0.4, 1, 0.3]), spike(0.006, 0.026, M.horn, [s * 0.1, B + 0.72, -0.022], [s * 0.4, 1, -0.5]));
    }
    // a sinuous scaled neck rising forward into the head, its throat armoured with overlapping horn
    // plates, each banded across the front with its lower edge rolled, and a row of small spines
    // down the nape
    {
      const n0 = [0, B + 0.7, -0.006], n1 = [0, B + 0.74, 0.004], n2 = [0, B + 0.78, 0.02];
      g.add(taper([n0, n1, n2], 0.031, 0.025, M.scale, 10, 14));
      for (let i = 0; i < 5; i++) {
        const t = 0.08 + i * 0.19, c = t < 0.5 ? lerp3(n0, n1, t * 2) : lerp3(n1, n2, t * 2 - 1), r = 0.031 - 0.006 * t + 0.0035;
        const arc = 1.6, pg = new THREE.CylinderGeometry(r, r + 0.0035, 0.012, 10, 1, true, -arc / 2, arc);
        const pl = mesh(pg, M.horn, c[0], c[1], c[2]);
        pl.rotation.x = 0.28;
        const lip = mesh(new THREE.TorusGeometry(r + 0.0035, 0.0018, 4, 10, arc).rotateZ(PI / 2 - arc / 2).rotateX(PI / 2), M.horn, 0, -0.006, 0);
        pl.add(lip);
        g.add(pl);
        g.add(spike(0.0042, 0.016 - i * 0.0015, M.horn, [c[0], c[1] + 0.004, c[2] - r + 0.002], [0, 0.5, -1]));
      }
    }
    const head = dragonHead(M, ud, 1.12, { crown: true, bigHorns: true, crownMat: M.trim, jaw: 0.15 });
    head.position.set(0, B + 0.815, 0.02);
    head.rotation.x = 0.1;
    head.scale.set(1.12 * 0.86, 1.12 * 0.95, 1.12 * 1.22); // a longer, finer muzzle than the warlord's
    g.add(head);
    // circlet across the brow, under the crown spines, with a molten jewel
    g.add(mesh(new THREE.TorusGeometry(0.05, 0.0055, 5, 20, PI * 1.2), M.trim, 0, B + 0.85, 0.02).rotateX(PI / 2 - 0.25).rotateZ(-PI * 0.1));
    g.add(sphere(0.011, M.glow, 0, B + 0.858, 0.072, 8, 6));
    // wings half-open behind her, so they frame the figure from the front
    wingPair(g, ud, batWingGeo(0.36, 0.46), M.wing, B + 0.64, -0.08, 0.55, M.horn, M.glow);
    rig(g, ud, [0.1, B + 0.67, 0], (g) => {
      // the forearm stops at the wrist so the claw closes round the staff on its own
      chain(g, [[0.1, B + 0.67, 0], [0.15, B + 0.58, 0.04], [0.163, B + 0.593, 0.078]], [0.026, 0.022, 0.016], M.scale);
      armDetail(g, [[0.1, B + 0.67, 0], [0.15, B + 0.58, 0.04], [0.17, B + 0.6, 0.1]], 0.022, M.iron, M.trim, M.horn);
      fist(g, [0.17, B + 0.6, 0.1], [0.15, B + 0.58, 0.04], 0.021, M.scale, [0, 1, 0], M.horn);
      rig(g, ud, [0.17, B + 0.6, 0.1], (g) => {
      g.add(limb([0.17, B + 0.005, 0.1], [0.17, B + 1.16, 0.1], 0.012, 0.014, M.iron, 8));
      for (const y of [0.3, 0.55, 0.85, 1.05]) g.add(cyl(0.018, 0.018, 0.016, M.trim, 0.17, B + y, 0.1, 8));
      const orb0 = g.children.length;
      // a scaled dragon's claw rises from the staff and clutches the fire orb in four knuckled
      // fingers, each ending in a hooked horn talon that bites over the top of the orb
      g.add(lathe([[0.012, 0], [0.02, 0.012], [0.03, 0.03], [0.026, 0.042], [0, 0.046]], M.scale, B + 1.125, 10).translateX(0.17).translateZ(0.1));
      g.add(ring(0.018, 0.004, M.trim, B + 1.135, 0.17, 0.1));
      const oc = [0.17, B + 1.22, 0.1];
      const at = (a, f, R) => [oc[0] + Math.sin(f) * Math.cos(a) * R, oc[1] - Math.cos(f) * R, oc[2] + Math.sin(f) * Math.sin(a) * R];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI * 2 + PI / 4, th = i === 3 ? 1.2 : 1;
        g.add(taper([at(a, 0.42, 0.066), at(a, 0.85, 0.068), at(a, 1.3, 0.067), at(a, 1.72, 0.066)], 0.011 * th, 0.0065 * th, M.scale, 10, 6));
        g.add(sphere(0.0105 * th, M.scale, ...at(a, 0.88, 0.068), 7, 5), sphere(0.0085 * th, M.scale, ...at(a, 1.35, 0.067), 7, 5));
        g.add(taper([at(a, 1.68, 0.066), at(a, 1.98, 0.066), at(a, 2.25, 0.059)], 0.0065 * th, 0.0008, M.horn, 8, 5));
      }
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2;
        g.add(spike(0.004, 0.02, M.horn, [0.17 + Math.cos(a) * 0.026, B + 1.15, 0.1 + Math.sin(a) * 0.026], [Math.cos(a), -0.6, Math.sin(a)]));
      }
      g.add(sphere(0.055, M.glow, 0.17, B + 1.22, 0.1, 14, 10));
      grow(g, orb0, [0.17, B + 1.13, 0.1], 1.25);
      anchor(g, ud, 0.17, B + 1.24, 0.1, 'tip');
      }, 'wrist');
    });
    chain(g, [[-0.1, B + 0.67, 0], [-0.13, B + 0.56, 0.03], [-0.12, B + 0.46, 0.06]], [0.026, 0.022, 0.02], M.scale);
    armDetail(g, [[-0.1, B + 0.67, 0], [-0.13, B + 0.56, 0.03], [-0.12, B + 0.46, 0.06]], 0.022, M.iron, M.trim, M.horn);
    for (const dx of [-0.012, 0, 0.012]) g.add(spike(0.004, 0.028, M.horn, [-0.12 + dx, B + 0.45, 0.065], [0, -1, 0.3]));
    ud.emitter = ud.mouth;
  },

  // Dragon Lord: armored dragon warlord with great wings and a lava greatsword
  k(g, M, ud) {
    for (const s of [1, -1]) {
      chain(g, [[s * 0.065, B + 0.36, 0], [s * 0.07, B + 0.19, 0.02], [s * 0.068, B + 0.035, 0]], [0.044, 0.036, 0.03], M.iron);
      putFoot(g, clawFoot(M, M.iron, 0.15, 0.085, 0.04), [s * 0.068, B, 0.012], [s * 0.18, 0, 1]);
      // scaled greaves: keeled iron scales overlapping down the shin, each edged in trim
      scutes(g, M.iron, M.trim, [[s * 0.068, B + 0.06, 0.004], [s * 0.069, B + 0.12, 0.012], [s * 0.07, B + 0.175, 0.019]], [0.033, 0.035, 0.038], 4, 0.0, 1.0);
      // spiked knee: a domed cop ringed in trim, a fan wing on the outside, and three horn spikes
      const kc = sphere(0.04, M.iron, s * 0.07, B + 0.2, 0.028, 14, 10);
      kc.scale.set(1, 0.95, 0.75);
      g.add(kc, mesh(new THREE.TorusGeometry(0.035, 0.0035, 4, 18), M.trim, s * 0.07, B + 0.2, 0.046));
      const fan = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12, 1, false, 0, PI), M.iron, s * 0.106, B + 0.2, 0.02);
      fan.rotation.set(0, 0, s * PI / 2);
      fan.scale.set(1, 1, 0.9);
      g.add(fan);
      g.add(spike(0.014, 0.055, M.horn, [s * 0.07, B + 0.205, 0.055], [0, 0.35, 1]));
      g.add(spike(0.008, 0.03, M.horn, [s * 0.088, B + 0.225, 0.045], [s * 0.6, 0.6, 0.6]), spike(0.008, 0.03, M.horn, [s * 0.052, B + 0.225, 0.045], [-s * 0.6, 0.6, 0.6]));
      g.add(ring(0.035, 0.005, M.trim, B + 0.07, s * 0.068, 0.002));
      // knee cop shaped as a ridged poleyn: a keel down its front, two articulated lames below it
      // stepping down over the shin, each with a trim edge, rivets and a short spike
      g.add(taper([[s * 0.07, B + 0.232, 0.044], [s * 0.07, B + 0.2, 0.06], [s * 0.07, B + 0.168, 0.05]], 0.0045, 0.003, M.iron, 8, 5));
      for (let i = 0; i < 2; i++) {
        const arc = 2.6, a0 = -arc / 2, ly = B + 0.168 - i * 0.024, lr = 0.045 - i * 0.002;
        const lm = mesh(new THREE.CylinderGeometry(lr, lr + 0.005, 0.022, 12, 1, true, a0, arc), M.iron, s * 0.07, ly, 0.01 - i * 0.002);
        lm.rotation.x = -0.15;
        lm.add(mesh(new THREE.TorusGeometry(lr + 0.005, 0.0028, 4, 12, arc).rotateZ(PI / 2 - a0 - arc).rotateX(PI / 2), M.trim, 0, -0.011, 0));
        for (const k of [-1, 0, 1]) lm.add(sphere(0.0034, M.trim, Math.sin(k * 0.8) * (lr + 0.003), 0.002, Math.cos(k * 0.8) * (lr + 0.003), 5, 4));
        lm.add(spike(0.0065, 0.026 - i * 0.005, M.horn, [0, -0.004, lr + 0.004], [0, -0.35, 1]));
        g.add(lm);
      }
    }
    g.add(mesh(new THREE.CylinderGeometry(0.115, 0.15, 0.16, 18, 1, true), M.iron, 0, B + 0.31, 0));
    for (const s of [1, -1]) {
      tasset(g, M.iron, M.trim, B + 0.35, 0.128, s * 0.62);
      tasset(g, M.iron, M.trim, B + 0.305, 0.14, s * 0.62);
    }
    g.add(frontCloth(M.cloth, B + 0.39, B + 0.15, 0.122, 0.175, 0.5, { amp: 0.05 }));
    tatters(g, M.cloth, 0.172, B + 0.155, 4, 0.05, { arc: 0.9, center: 0, w: 0.022 });
    torso(g, M.iron, B + 0.38, 1.22);
    cuirass(g, M.iron, M.trim, M.glow, B + 0.38, [[0, 0.104], [0.07, 0.116], [0.16, 0.14], [0.22, 0.134], [0.26, 0.073]], 0.78, 0.17, [0.025, 0.06, 0.095]);
    // molten heart set in the sternum, ringed in bronze
    const hy = B + 0.575, hz = 0.142;
    // the heart is a faceted ember gem half sheathed in cracked black crust, its fire leaking out in
    // veins that branch across the breastplate
    const gem = mesh(new THREE.IcosahedronGeometry(0.021, 0), M.glow, 0, hy, hz);
    gem.scale.set(1, 1.15, 0.8);
    g.add(gem);
    for (const [a, sz] of [[0.6, 0.0085], [2.5, 0.008], [4.3, 0.009]]) {
      const c = mesh(jaggedRock(sz), M.rock, Math.cos(a) * 0.016, hy + Math.sin(a) * 0.018, hz + 0.009);
      c.scale.set(1, 1, 0.45);
      g.add(c);
    }
    g.add(mesh(new THREE.TorusGeometry(0.025, 0.0055, 5, 16), M.trim, 0, hy, hz + 0.003));
    const onPlate = (x, y) => [x, y, hz + 0.004 - 2.2 * x * x - Math.max(0, hy - 0.05 - y) * 0.25];
    for (const sd of [1, -1]) {
      for (const pts of [
        [[0.027, 0.004], [0.036, 0.012], [0.047, 0.01], [0.058, 0.022], [0.072, 0.024]],
        [[0.024, -0.012], [0.034, -0.028], [0.046, -0.032], [0.05, -0.05], [0.066, -0.062]],
        [[0.046, -0.032], [0.058, -0.026], [0.07, -0.036]],
        [[0.012, -0.026], [0.018, -0.042], [0.01, -0.058], [0.016, -0.076]],
      ]) g.add(taper(pts.map(([x, y]) => onPlate(sd * x, hy + y)), 0.0019, 0.0011, M.glow, 12, 4));
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + PI / 2; g.add(spike(0.0045, 0.02, M.horn, [Math.cos(a) * 0.028, hy + Math.sin(a) * 0.028, hz], [Math.cos(a), Math.sin(a), 0.3])); }
    g.add(ring(0.11, 0.014, M.trim, B + 0.39));
    const bs = skull(M.bone, M.glow, 1.0);
    bs.position.set(0, B + 0.39, 0.118);
    g.add(bs);
    {
      // tattered war cloak lined with dragon scale, a ridge of horn spines down its back
      const lc = grandCape(g, M.robe, M.scale, null, B + 0.66, B + 0.06, 0.13, 0.25, PI * 1.15, -0.02, 1, 0.008, 0.07);
      const { sample } = clothSampler(g, lc);
      // spiked mantle collar where the cloak is gathered: a heavy rolled edge of cloth over an iron
      // band edged in trim, with horn spikes fanning up and back from it, and bronze clasp bosses
      {
        const us = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
        g.add(taper(us.map((u) => sample(u, 0.015, 0.012).slice(0, 3)), 0.02, 0.02, M.robe, 40, 8));
        g.add(taper(us.map((u) => sample(u, 0.0, 0.026).map((v, i) => (i === 1 ? v + 0.012 : v)).slice(0, 3)), 0.011, 0.011, M.iron, 40, 6));
        g.add(taper(us.map((u) => sample(u, 0.0, 0.03).map((v, i) => (i === 1 ? v + 0.024 : v)).slice(0, 3)), 0.0035, 0.0035, M.trim, 40, 4));
        for (let i = 0; i < 9; i++) {
          const u = 0.1 + i * 0.1, q = sample(u, 0.0, 0.03), k = 1 - Math.abs(u - 0.5) * 1.2;
          g.add(spike(0.007 + 0.004 * k, 0.03 + 0.03 * k, M.horn, [q[0], q[1] + 0.02, q[2]], [q[3] * 0.8, 1, q[5] * 0.8]));
        }
        for (const u of [0.02, 0.98]) { const q = sample(u, 0.02, 0.03); g.add(sphere(0.012, M.trim, q[0], q[1], q[2], 8, 6)); }
      }
      // armoured spine down the cloak: overlapping iron plates, each a shallow keeled shell whose
      // lower edge lifts over the one below, riveted in bronze, with a horn spike raking down off its keel
      {
        const { place } = clothSampler(g, lc);
        const shell = new THREE.SphereGeometry(1, 10, 4, 0, 2 * PI, 0, PI / 2).rotateX(PI / 2);
        for (let i = 0; i < 9; i++) {
          const v = 0.05 + i * 0.096, k = 1 - i * 0.055;
          const pl = place(new THREE.Mesh(shell, M.iron), 0.5, v, 0.002);
          pl.scale.set(0.034 * k, 0.05 * k, 0.012 * k);
          pl.rotateX(-0.22);
          const pr = place(new THREE.Group(), 0.5, v, 0.002);
          pr.rotateX(-0.22);
          pr.add(spike(0.0095 * k, 0.04 * k, M.horn, [0, -0.012 * k, 0.009 * k], [0, -0.75, 0.65]));
          for (const sd of [1, -1]) pr.add(sphere(0.0036, M.trim, sd * 0.026 * k, 0.006 * k, 0.004, 5, 4));
        }
      }
      for (const u of [0.32, 0.68]) for (let i = 0; i < 5; i++) {
        const s0 = sample(u, 0.1 + i * 0.16, 0.002);
        g.add(spike(0.005, 0.016, M.horn, s0.slice(0, 3), [s0[3], s0[4] - 0.7, s0[5]]));
      }
    }
    g.add(cyl(0.05, 0.075, 0.035, M.iron, 0, B + 0.655, 0, 14));
    for (const s of [1, -1]) {
      g.add(half(0.08, M.iron, s * 0.15, B + 0.6, 0));
      g.add(ring(0.078, 0.007, M.trim, B + 0.6, s * 0.15));
      // three overlapping scalloped lames below the dome, each edged in trim, and a crested comb over the top
      for (let i = 1; i <= 3; i++) {
        const lg = new THREE.Group();
        lg.position.set(s * (0.153 + i * 0.009), B + 0.6 - i * 0.025, 0);
        lg.rotation.z = s * (0.33 + i * 0.04);
        // each lame's lower edge is cut into pointed scales, alternating iron and scale, riveted at the ends
        const r = 0.078 + i * 0.004, arc = 3.6, a0 = s * PI / 2 - arc / 2;
        lg.add(mesh(scaleLameGeo(r, 0.028, 8 + i, a0, arc), i % 2 ? M.iron : M.scale));
        lg.add(mesh(new THREE.TorusGeometry(r, 0.0032, 4, 22, arc).rotateZ(PI / 2 - a0 - arc).rotateX(PI / 2), M.trim, 0, 0.014, 0));
        for (const k of [-1, 0, 1]) { const a = s * PI / 2 + k * 0.85; lg.add(sphere(0.0048, M.trim, Math.sin(a) * (r + 0.002), 0.004, Math.cos(a) * (r + 0.002), 5, 4)); }
        g.add(lg);
      }
      const comb = [];
      for (let i = 0; i <= 6; i++) { const a = -1.2 + (i / 6) * 2.4; comb.push([s * 0.15 + s * Math.cos(a) * 0.0, B + 0.6 + Math.cos(a) * 0.082, Math.sin(a) * 0.082]); }
      g.add(taper(comb, 0.005, 0.005, M.trim, 16, 5));
      for (const a of [-0.8, 0.8]) g.add(spike(0.009, 0.04, M.horn, [s * 0.15, B + 0.6 + Math.cos(a) * 0.085, Math.sin(a) * 0.085], [s * 0.2, Math.cos(a), Math.sin(a)]));
      g.add(spike(0.018, 0.09, M.horn, [s * 0.16, B + 0.65, 0], [s * 0.5, 1, 0]));
      g.add(spike(0.014, 0.07, M.horn, [s * 0.2, B + 0.62, -0.02], [s, 0.6, -0.2]));
      g.add(spike(0.011, 0.05, M.horn, [s * 0.13, B + 0.67, 0.03], [s * 0.2, 1, 0.3]));
    }
    wingPair(g, ud, batWingGeo(0.53, 0.58), M.wing, B + 0.6, -0.09, 0.4, M.horn, M.glow);
    const ra = [[0.15, B + 0.6, 0], [0.19, B + 0.48, 0.05], [0.13, B + 0.44, 0.14]];
    const la = [[-0.15, B + 0.6, 0], [-0.19, B + 0.48, 0.05], [-0.13, B + 0.44, 0.14]];
    rig(g, ud, [0, B + 0.6, 0], (g) => {
      for (const arm of [ra, la]) {
        chain(g, arm, [0.036, 0.032, 0.03], M.iron);
        armDetail(g, arm, 0.032, M.iron, M.trim, M.horn);
        dragonGauntlet(g, arm[1], arm[2], 0.028, M);
      }
      rig(g, ud, [0, B + 0.46, 0.17], (g) => {
      const sw = orient(sword(0.56, M.iron, M.trim, M.cloth, 0.07, { saw: 0.3, teeth: 7, wing: true }), [0, B + 0.46, 0.17], [0, -1, 0.05]);
      // forged blade face: twin bronze-inlaid fullers flanking a jagged molten core that splits into
      // forked cracks toward the teeth (on the outward face only: the blade is thin enough that the far
      // face's detail shows through it); a bronze ricasso collar with glowing claw marks below the guard
      const BL = 0.61, BW = 0.035, BT = 0.0077;
      const onFace = (x, y, zs, lift = 0.0004) => {
        const v = Math.min(1, Math.max(0, (y - 0.04) / BL)), wv = BW * (1 - 0.18 * v);
        return [x, y, zs * (BT * (1 - 0.3 * v) * Math.max(0, 1 - Math.abs(x) / wv) + lift)];
      };
      for (const zs of [1]) {
        for (const fx of [-0.0105, 0.0105]) {
          const fp = [];
          for (let i = 0; i <= 6; i++) fp.push(onFace(fx * (1 - i * 0.04), 0.115 + i * 0.058, zs, 0.0002));
          sw.add(taper(fp, 0.0017, 0.0013, M.trim, 14, 4));
        }
        const core = [];
        for (let i = 0; i <= 14; i++) core.push(onFace(0.0016 * Math.sin(i * 2.3) + 0.0008 * Math.sin(i * 5.1), 0.1 + i * 0.033, zs, 0.0006));
        sw.add(taper(core, 0.003, 0.0012, M.glow, 36, 4));
        for (let i = 0; i < 6; i++) {
          const y = 0.15 + i * 0.062, sd = (i + (zs > 0 ? 0 : 1)) % 2 ? 1 : -1, x0 = 0.0016 * Math.sin(((y - 0.1) / 0.033) * 2.3);
          sw.add(taper([onFace(x0, y, zs), onFace(sd * 0.008, y + 0.01, zs), onFace(sd * 0.016, y + 0.016, zs), onFace(sd * 0.026, y + 0.03, zs)], 0.0019, 0.0006, M.glow, 8, 3));
          sw.add(taper([onFace(sd * 0.016, y + 0.016, zs), onFace(sd * 0.024, y + 0.014, zs), onFace(sd * 0.03, y + 0.008, zs)], 0.0012, 0.0005, M.glow, 4, 3));
        }
      }
      sw.add(box(0.05, 0.034, 0.02, M.trim, 0, 0.068, 0));
      for (const sd of [1, -1]) {
        sw.add(box(0.056, 0.006, 0.022, M.trim, 0, 0.068 + sd * 0.019, 0));
        // three raked claw marks glowing on each face of the collar
        for (const zs of [1, -1]) for (const dx of [-0.006, 0, 0.006]) {
          const cm = box(0.0026, 0.02, 0.002, M.glow, sd * 0.013 + dx, 0.068, zs * 0.0101);
          cm.rotation.z = 0.45;
          sw.add(cm);
        }
      }
      const sk = skull(M.bone, M.glow, 0.7);
      sk.position.set(0, -0.05, 0.012);
      sw.add(sk);
      g.add(sw);
      anchor(g, ud, 0, B + 0.5, 0.18);
      anchor(g, ud, 0, B - 0.1, 0.2, 'tip');
      }, 'wrist');
    });
    g.add(cyl(0.032, 0.036, 0.05, M.scale, 0, B + 0.67, 0, 10));
    const head = dragonHead(M, null, 1.34, { crown: true, bigHorns: true, crownMat: M.trim, crownK: 1.45, emberCrown: true });
    head.position.set(0, B + 0.78, 0.035);
    head.rotation.x = 0.12;
    g.add(head);
  },
};

const BUILDERS = { w: holy, b: dark };

// ---------------------------------------------------------------- baking
// Static meshes are merged per material (≈10 draw calls per piece). Each piece type is built and
// AO-baked once; later instances reuse the same merged geometry.
function staticMeshes(group) {
  const out = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== group; p = p.parent) if (p.userData.keep) return;
    out.push(o);
  });
  return out;
}
function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), rel = new THREE.Matrix4();
  const doomed = staticMeshes(group);
  for (const o of doomed) {
    // keep each part's own index, so a shared corner is stored (and shaded) once, not once per triangle
    const geo = o.geometry.clone();
    if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.clearGroups();
    geo.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    if (rel.determinant() < 0) flipWinding(geo);
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(geo);
  }
  for (const o of doomed) { if (o.parent) o.parent.remove(o); o.geometry.dispose(); }
  const out = [];
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (merged) { merged.userData.shared = true; merged.computeBoundingSphere(); out.push([mat, merged]); }
  }
  return out;
}
// mirrored geometry has reversed triangles; swap two corners of each triangle to restore them
function flipWinding(geo) {
  if (geo.index) {
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    return;
  }
  for (const a of Object.values(geo.attributes)) {
    const arr = a.array, k = a.itemSize;
    for (let i = 0; i < a.count; i += 3) {
      for (let c = 0; c < k; c++) {
        const p = (i + 1) * k + c, q = (i + 2) * k + c;
        const t = arr[p]; arr[p] = arr[q]; arr[q] = t;
      }
    }
  }
}
// render a surface from the inside (hood linings etc.): reverse the triangles and the normals
function insideOut(geo) {
  const g = geo.toNonIndexed();
  geo.dispose();
  flipWinding(g);
  const n = g.attributes.normal.array;
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return g;
}
function strip(group) {
  for (const o of staticMeshes(group)) { if (o.parent) o.parent.remove(o); o.geometry.dispose(); }
}

// ---- ambient occlusion bake: depth maps from ~44 directions, per-vertex cosine-weighted visibility
let bakeRenderer = null;
export function setBakeRenderer(r) { bakeRenderer = r; }
const AO_RES = 96, AO_GRID = 7; // every direction's depth map is one cell of a 7 x 7 sheet
const AO_DIRS = (() => {
  const n = 44, out = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
})();
let aoRT = null, aoMat = null, aoCam = null;
function setOnes(geo) {
  if (!geo.attributes.ao) geo.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(1), 1));
}
function bakeAO(root, receivers) {
  if (!bakeRenderer) { receivers.forEach((m) => setOnes(m.geometry)); return; }
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  if (!aoRT) {
    aoRT = new THREE.WebGLRenderTarget(AO_RES * AO_GRID, AO_RES * AO_GRID, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    aoRT.scissorTest = true;
    aoMat = new THREE.ShaderMaterial({
      uniforms: { uFar: { value: 1 } },
      side: THREE.DoubleSide,
      vertexShader: 'varying float vD; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uFar; varying float vD; void main() { gl_FragColor = vec4(1.0 - vD / uFar, 0.0, 0.0, 1.0); }',
    });
    aoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, 10);
  }
  const sc = new THREE.Scene();
  const box = new THREE.Box3(), tmpBox = new THREE.Box3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m.transparent || m.isMeshBasicMaterial) return;
    const c = new THREE.Mesh(o.geometry, aoMat);
    c.matrixAutoUpdate = false;
    c.matrix.multiplyMatrices(inv, o.matrixWorld);
    c.matrixWorld.copy(c.matrix);
    sc.add(c);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(tmpBox.copy(o.geometry.boundingBox).applyMatrix4(c.matrix));
  });
  const sph = box.getBoundingSphere(new THREE.Sphere());
  const R = sph.radius * 1.02, C = sph.center, far = 4 * R;
  aoMat.uniforms.uFar.value = far;
  Object.assign(aoCam, { left: -R, right: R, top: R, bottom: -R, near: 0.001, far });
  aoCam.updateProjectionMatrix();
  const r = bakeRenderer;
  const prevRT = r.getRenderTarget(), prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
  const prevAuto = r.autoClear, prevShadow = r.shadowMap.autoUpdate;
  r.shadowMap.autoUpdate = false;
  r.autoClear = true;
  r.setClearColor(0x000000, 0);
  // draw all the depth maps into one sheet, then read it back once (a readback stalls the GPU, so
  // one per direction made up most of the loading time)
  const maps = [];
  AO_DIRS.forEach((d, k) => {
    aoCam.position.copy(C).addScaledVector(d, 2 * R);
    if (Math.abs(d.y) > 0.95) aoCam.up.set(1, 0, 0); else aoCam.up.set(0, 1, 0);
    aoCam.lookAt(C);
    aoCam.updateMatrixWorld();
    const cx = (k % AO_GRID) * AO_RES, cy = ((k / AO_GRID) | 0) * AO_RES;
    aoRT.viewport.set(cx, cy, AO_RES, AO_RES);
    aoRT.scissor.set(cx, cy, AO_RES, AO_RES);
    r.setRenderTarget(aoRT);
    r.render(sc, aoCam);
    maps.push({ dx: d.x, dy: d.y, dz: d.z, e: aoCam.matrixWorldInverse.elements.slice(), at: cy * AO_RES * AO_GRID + cx });
  });
  const W = AO_RES * AO_GRID, buf = new Uint16Array(W * W * 4), depth = new Float32Array(W * W);
  r.readRenderTargetPixels(aoRT, 0, 0, W, W, buf);
  for (let i = 0; i < depth.length; i++) depth[i] = 1 - THREE.DataUtils.fromHalfFloat(buf[i * 4]);
  r.setRenderTarget(prevRT);
  r.setClearColor(prevClear, prevAlpha);
  r.autoClear = prevAuto;
  r.shadowMap.autoUpdate = prevShadow;
  const bias = 0.012 / far, nm = new THREE.Matrix3(), mw = new THREE.Matrix4(), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (const m of receivers) {
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal;
    mw.multiplyMatrices(inv, m.matrixWorld);
    nm.getNormalMatrix(mw);
    const ao = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) {
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      p.fromBufferAttribute(P, i).applyMatrix4(mw).addScaledVector(n, 0.004);
      let sw = 0, sv = 0;
      for (const mp of maps) {
        const w = n.x * mp.dx + n.y * mp.dy + n.z * mp.dz;
        if (w <= 0.02) continue;
        const e = mp.e;
        const vx = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12];
        const vy = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13];
        const vz = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14];
        const ix = Math.min(AO_RES - 1, Math.max(0, ((vx / R) * 0.5 + 0.5) * AO_RES | 0));
        const iy = Math.min(AO_RES - 1, Math.max(0, ((vy / R) * 0.5 + 0.5) * AO_RES | 0));
        sw += w;
        if (-vz / far <= depth[mp.at + iy * W + ix] + bias) sv += w;
      }
      ao[i] = sw > 0 ? Math.pow(sv / sw, 0.85) : 1;
    }
    g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  }
}

const TEMPLATES = new Map();
export function buildPiece(type, color, MATS) {
  const M = MATS[color];
  const root = new THREE.Group();
  const fig = new THREE.Group();
  const ped = new THREE.Group();
  const body = new THREE.Group();
  root.add(fig);
  fig.add(ped, body);
  const ud = { type, color, wings: [], spin: [], halos: [], flags: [], emitter: null, mouth: null, fig, body, ped, phase: Math.random() * 10 };
  base(ped, M, color);
  // builders model figures with weapons in +x; mirroring puts them in the figure's right hand
  const mir = new THREE.Group();
  const fs = FIGURE[color + type];
  mir.scale.set(-fs, fs, fs);
  mir.position.y = B * PLINTH.h - B * fs; // feet on the slimmer plinth
  ped.scale.set(PLINTH.r, PLINTH.h, PLINTH.r);
  body.add(mir);
  BUILDERS[color][type](mir, M, ud);
  if (!ud.emitter) anchor(body, ud, 0, 0.8, 0.15);
  const subs = [];
  body.traverse((o) => { if (o.userData.sub) subs.push(o); });
  const groups = [ped, body, ...subs];
  const key = color + type;
  let tpl = TEMPLATES.get(key);
  if (!tpl) {
    tpl = groups.map((g) => bake(g));
    TEMPLATES.set(key, tpl);
    const receivers = [];
    groups.forEach((g, i) => { for (const [mat, geo] of tpl[i]) { const m = new THREE.Mesh(geo, mat); g.add(m); receivers.push(m); } });
    bakeAO(fig, receivers);
  } else {
    groups.forEach(strip);
    groups.forEach((g, i) => { for (const [mat, geo] of tpl[i]) g.add(new THREE.Mesh(geo, mat)); });
  }
  root.traverse((o) => {
    if (!o.isMesh) return;
    setOnes(o.geometry);
    const m = o.material;
    const glowy = m.isMeshBasicMaterial || m.emissiveIntensity > 1.8;
    o.castShadow = !glowy && !m.userData.noCast;
    o.receiveShadow = !glowy;
  });
  root.userData = ud;
  return root;
}

// per-frame material animation shared by all pieces (dragon glow breathing)
export function animateMaterials(MATS, t) {
  setSurfaceTime(t);
  MATS.b.glow.emissiveIntensity = 3.6 * (0.82 + 0.18 * Math.sin(t * 1.7));
}

// idle animation, called every frame
export function animateIdle(root, t) {
  const ud = root.userData;
  const p = t + ud.phase;
  ud.fig.position.y = ud.lift || 0;
  const b = ud.body;
  if (b) {
    if (ud.busy) {
      b.scale.setScalar(1); // attack choreography owns the body's lean while busy
    } else {
      b.position.set(0, 0, 0);
      const dragon = ud.color === 'b' && ud.type !== 'r' && ud.type !== 'b';
      const breath = Math.sin(p * (dragon ? 1.5 : 1.9));
      const amp = ud.type === 'r' ? 0 : dragon ? 0.011 : 0.006;
      b.scale.set(1 + breath * amp * 0.5, 1 + breath * amp, 1 + breath * amp * 0.5);
      if (ud.type === 'n') {
        b.rotation.z = Math.sin(p * 0.7) * 0.012;
        b.rotation.x = Math.sin(p * 1.13) * 0.009;
      } else {
        b.rotation.set(0, 0, 0);
      }
    }
  }
  // weapon arm: a gentle idle sway; attack choreography takes over while busy
  if (ud.arm && !ud.busy) {
    ud.arm.position.copy(ud.arm.userData.rest);
    ud.arm.rotation.set(Math.sin(p * 1.6) * 0.03, 0, 0);
  }
  if (ud.wrist && !ud.busy) ud.wrist.rotation.set(0, 0, 0);
  const flapSpeed = ud.flapFast ? 14 : 2.2;
  const flapAmp = ud.flapFast ? 0.45 : 0.08;
  for (const w of ud.wings) {
    // folded wings only breathe a little against the back
    const a = w.spread + Math.sin(p * flapSpeed) * flapAmp * (w.folded ? 0.25 : 1);
    w.r.rotation.y = a;
    w.l.rotation.y = -a;
  }
  for (const s of ud.spin) s.rotation.y = p * 1.5;
  for (const h of ud.halos) { h.rotation.z = p * 0.4; h.scale.setScalar(1 + Math.sin(p * 3) * 0.04); }
}
