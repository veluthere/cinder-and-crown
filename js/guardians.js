// The two guardians of the hall: Cinderwyrm, coiled around the Dragon Legion's end of the dais, and
// Auriel the gryphon, couched on a plinth behind the Holy Kingdom. They breathe, blink, follow the
// battle with their eyes and answer its great moments (react). Pure scenery: no game rules here.
//
// The heads, paws and the gryphon's body are sculpts (models/*.json: quantised positions with baked
// occlusion). Everything that bends (spines, necks, tails, wings) is built and posed here each frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ease } from './effects.js';

const PI = Math.PI, TAU = PI * 2;
const FLOOR = -1.75, DAIS = -0.45;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const rnd = (a, b) => a + Math.random() * (b - a);
const polar = (th, r, y) => V(Math.sin(th) * r, y, -Math.cos(th) * r); // th = 0 is the Dragon end

// ---------------------------------------------------------------- sculpts
async function loadSculpt(file) {
  const url = (globalThis.__ccAssets && globalThis.__ccAssets[file]) || new URL(`../${file}`, import.meta.url).href;
  const packed = atob((await (await fetch(url)).json()).data);
  const buf = Uint8Array.from(packed, (c) => c.charCodeAt(0)).buffer;
  const n = new DataView(buf).getUint32(0, true), base = 4 + n, out = {};
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  for (const [name, h] of Object.entries(head)) {
    const q = new Uint16Array(buf, base + h.p, h.n * 4), nr = new Int8Array(buf, base + h.nr, h.n * 4);
    const pos = new Float32Array(h.n * 3), nor = new Float32Array(h.n * 3), ao = new Float32Array(h.n);
    for (let i = 0; i < h.n; i++) {
      for (let c = 0; c < 3; c++) { pos[i * 3 + c] = h.lo[c] + q[i * 4 + c] * h.s; nor[i * 3 + c] = nr[i * 4 + c] / 127; }
      ao[i] = q[i * 4 + 3] / 65535;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
    g.setIndex(new THREE.BufferAttribute(h.w === 16 ? new Uint16Array(buf, base + h.ix, h.i) : new Uint32Array(buf, base + h.ix, h.i), 1));
    out[name] = g;
  }
  return out;
}
// Texture coordinates wrapped around the long (z) axis, plus the shading attributes `hide` wants:
// tint(x, y, z) 0 = back colour, 1 = belly colour; heat(x, y, z) where the inner fire shows through
function wrapUV(g, { around = 8, along = 3, cy = 0, tint = () => 0, heat = () => 0 }) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), ti = new Float32Array(p.count), he = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    uv[i * 2] = (Math.atan2(x, y - cy) / TAU) * around;
    uv[i * 2 + 1] = z * along;
    ti[i] = tint(x, y, z); he[i] = heat(x, y, z);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aTint', new THREE.BufferAttribute(ti, 1));
  g.setAttribute('aHeat', new THREE.BufferAttribute(he, 1));
  return g;
}

// ---------------------------------------------------------------- surface textures
// Tileable relief: rgb = normal, a = height. `cover(u, v)` returns a height for a point of the unit tile.
function reliefTex(n, cover, strength) {
  const h = new Float32Array(n * n), px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = cover((x + 0.5) / n, (y + 0.5) / n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)]) * strength;
    const dy = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    px[i] = 127.5 + (-dx / l) * 127.5; px[i + 1] = 127.5 + (-dy / l) * 127.5; px[i + 2] = 127.5 + (1 / l) * 127.5;
    px[i + 3] = clamp(h[y * n + x]) * 255;
  }
  const t = new THREE.DataTexture(px, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// overlapping leaves in staggered rows (dragon scales, short feathers); v runs from tip to root
const leaves = (rows, keel, shaft) => (u, v) => {
  let best = 0;
  for (let r = -1; r <= rows; r++) for (let c = -1; c <= 2; c++) {
    const cx = (c + (((r % 2) + 2) % 2 ? 0.5 : 0)) / 2, x = (u - cx) * 2; // two leaves per tile
    let y = v * rows - r; // 0 at the tip, about 1.9 at the root
    if (y < 0 || y > 1.9 || Math.abs(x) > 0.62) continue;
    const w = 0.6 * Math.sqrt(clamp(y * 1.7)); // rounded tip
    if (Math.abs(x) > w) continue;
    const edge = 1 - Math.pow(Math.abs(x) / w, 3);
    const z = (0.55 + 0.45 * (1 - y / 1.9)) * (0.45 + 0.55 * edge) + (Math.abs(x) < shaft ? keel : 0);
    if (z > best) best = z;
  }
  return best;
};
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const furRelief = (u, v) => {
  let s = 0;
  for (const [f, g, w] of [[24, 4, 0.5], [48, 8, 0.32], [96, 14, 0.18]]) {
    const x = u * f + Math.sin(v * TAU) * 0.8, y = v * g, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const at = (a, b) => hash(((a % f) + f) % f, (((b % g) + g) % g) + f);
    const k = fy * fy * (3 - 2 * fy);
    s += w * mix(mix(at(i, j), at(i + 1, j), fx), mix(at(i, j + 1), at(i + 1, j + 1), fx), k);
  }
  return s;
};

// ---------------------------------------------------------------- the hide shader
const fade = { b: { value: 0 }, w: { value: 0 } }; // 1 = gone (the camera is too close, see update)
const DITHER = /* glsl */`
  { float fr = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (fr < uFade) discard; }`;
function dithered(m, side) { // the plain materials (horn, eyes, feathers) fade the same way
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.uniforms.uFade = fade[side];
    sh.fragmentShader = `uniform float uFade;\n${sh.fragmentShader}`.replace('void main() {', `void main() {${DITHER}`);
  };
  m.customProgramCacheKey = () => `guardian-${m.type}-${m.userData.key || ''}`;
  return m;
}
function hide(side, tex, { back, belly, rough = 0.6, metal = 0, relief = 1, rim = 0x000000, heat = null, side2 = THREE.FrontSide }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: metal, side: side2 });
  const u = {
    tRelief: { value: tex }, uBack: { value: new THREE.Color(back) }, uBelly: { value: new THREE.Color(belly) }, uRelief: { value: relief },
    uRim: { value: new THREE.Color(rim) }, uHeatCol: { value: new THREE.Color(0xff4a10) }, uHeat: heat || { value: 0 }, uFade: fade[side],
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = `attribute float aAO, aTint, aHeat; varying float vAO, vTint, vHeat; varying vec2 vRUv;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vAO = aAO; vTint = aTint; vHeat = aHeat; vRUv = uv;');
    sh.fragmentShader = `uniform sampler2D tRelief; uniform vec3 uBack, uBelly, uRim, uHeatCol; uniform float uRelief, uHeat, uFade;
varying float vAO, vTint, vHeat; varying vec2 vRUv;
vec3 bent(vec3 N, vec3 eye, vec3 t, float s) { // tangent frame from screen derivatives
  vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 st0 = dFdx(vRUv), st1 = dFdy(vRUv);
  vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * st0.x + b * st1.x, B = a * st0.y + b * st1.y;
  float d = max(dot(T, T), dot(B, B)), k = d < 1e-20 ? 0.0 : inversesqrt(d);
  return normalize(T * (t.x * s * k) + B * (t.y * s * k) + N * t.z);
}
${sh.fragmentShader}`
      .replace('void main() {', `void main() {${DITHER}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec4 rel = texture2D(tRelief, vRUv);
  diffuseColor.rgb *= mix(uBack, uBelly, vTint) * (0.45 + 0.75 * rel.a) * (0.3 + 0.7 * vAO);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = bent(normal, -vViewPosition, rel.xyz * 2.0 - 1.0, uRelief);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float seam = pow(1.0 - rel.a, 3.0);
    totalEmissiveRadiance += uHeatCol * uHeat * vHeat * (seam * 5.0 + 0.10);
    float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += uRim * edge * (0.25 + 0.75 * vAO); }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= vAO; reflectedLight.indirectSpecular *= vAO * vAO;`);
  };
  m.customProgramCacheKey = () => 'guardian-hide';
  return m;
}

// ---------------------------------------------------------------- a bending tube (spine, neck, tail)
const _t = V(), _u = V(), _s = V(), _p = V(), _q = V(), _m = new THREE.Matrix4();
class Tube {
  // radius(k), k = 0..1 along the tube; section(k, a) scales the radius around the ring (a = 0 on top)
  constructor(mat, { n, m = 26, radius, section = () => 1, around = 8, tint, heat = () => 0, length = 10, dens = 1 }) {
    this.n = n; this.m = m;
    this.P = Array.from({ length: n }, () => V());
    this.T = Array.from({ length: n }, () => V(0, 0, 1));
    this.S = Array.from({ length: n }, () => V(1, 0, 0));
    this.U = Array.from({ length: n }, () => V(0, 1, 0));
    this.R = Float32Array.from({ length: n }, (_, i) => radius(i / (n - 1)));
    this.swell = new Float32Array(n).fill(1);
    const W = m + 1, N = n * W, uv = new Float32Array(N * 2), ti = new Float32Array(N), he = new Float32Array(N), idx = [];
    this.sec = new Float32Array(N);
    this.ang = Float32Array.from({ length: W }, (_, j) => (j / m) * TAU + PI); // the seam runs along the belly
    let v = 0;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      if (i) v += (length / (n - 1)) / Math.max(0.05, ((this.R[i] * TAU) / around) * dens);
      for (let j = 0; j < W; j++) {
        const o = i * W + j, a = this.ang[j];
        this.sec[o] = section(k, a);
        uv[o * 2] = (j / m) * around; uv[o * 2 + 1] = v;
        ti[o] = tint ? tint(k, a) : 0; he[o] = heat(k, a);
        if (i < n - 1 && j < m) idx.push(o, o + W, o + 1, o + 1, o + W, o + W + 1);
      }
    }
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3); this.nor = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(N).fill(1), 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(ti, 1));
    g.setAttribute('aHeat', new THREE.BufferAttribute(he, 1));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
  }
  // after P has been set: frames that stay upright, then the skin
  update(upHint = null) {
    const { n, m, P, T, S, U, R, pos, nor, sec, ang, swell } = this, W = m + 1;
    for (let i = 0; i < n; i++) {
      T[i].subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      _u.set(0, 1, 0); if (upHint) upHint(i / (n - 1), _u);
      S[i].crossVectors(_u, T[i]);
      if (S[i].lengthSq() < 1e-4) S[i].copy(S[Math.max(0, i - 1)]);
      S[i].normalize();
      U[i].crossVectors(T[i], S[i]).normalize();
    }
    for (let i = 0; i < n; i++) {
      const r = R[i] * swell[i], ds = P[Math.min(n - 1, i + 1)].distanceTo(P[Math.max(0, i - 1)]) || 1;
      const slope = (R[Math.min(n - 1, i + 1)] - R[Math.max(0, i - 1)]) / ds, p = P[i], s = S[i], u = U[i], t = T[i];
      for (let j = 0; j < W; j++) {
        const o = (i * W + j) * 3, sa = Math.sin(ang[j]), ca = Math.cos(ang[j]), q = r * sec[i * W + j];
        const dx = s.x * sa + u.x * ca, dy = s.y * sa + u.y * ca, dz = s.z * sa + u.z * ca;
        pos[o] = p.x + dx * q; pos[o + 1] = p.y + dy * q; pos[o + 2] = p.z + dz * q;
        const l = 1 / Math.hypot(1, slope);
        nor[o] = (dx - t.x * slope) * l; nor[o + 1] = (dy - t.y * slope) * l; nor[o + 2] = (dz - t.z * slope) * l;
      }
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
  }
  // darken the skin where it rests on the floor (once, in the resting pose)
  bakeFloor(y, k = 0.55) {
    const a = this.geo.attributes.aAO;
    for (let i = 0; i < a.count; i++) a.setX(i, 0.62 * mix(1 - k, 1, smooth((this.pos[i * 3 + 1] - y) / 0.9)));
  }
}
const bez = (out, a, b, c, d, t) => {
  const u = 1 - t;
  return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
};

// a curved, tapering horn along +z from the origin, bending toward +y; `rings` ridges it
function hornGeo(len, r0, bend, rings = 0, n = 14, m = 10, twist = 0) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, a = bend * k, R = len / (Math.abs(bend) > 0.01 ? bend : 0.01);
    const y = R * (1 - Math.cos(a)), z = R * Math.sin(a), r = r0 * Math.pow(1 - k, 0.8) * (1 + (rings ? 0.09 * Math.sin(k * rings * TAU) * (1 - k) : 0)) + 0.002;
    for (let j = 0; j <= m; j++) {
      const q = (j / m) * TAU, c = Math.cos(q) * r, s = Math.sin(q) * r;
      pos.push(c + twist * k * k, y + s * Math.cos(a), z - s * Math.sin(a));
      if (i < n && j < m) { const o = i * (m + 1) + j; idx.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// place a copy of g at p, its +z turned to dir and its +y toward up
function placed(g, p, dir, up = V(0, 1, 0), s = 1) {
  const z = dir.clone().normalize(), x = V().crossVectors(up, z).normalize(), y = V().crossVectors(z, x);
  return g.clone().applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).scale(V(s, s, s)).setPosition(p));
}
const mirrored = (g) => {
  const c = g.clone().applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)), ix = c.index;
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
  return c;
};

// ---------------------------------------------------------------- eyes
// Local +z looks out of the socket. The iris slides toward the gaze; the lids are drawn in the shader.
function eyeMaterial(side, { iris, rim, slit, lid, gain }) {
  return dithered(new THREE.ShaderMaterial({
    uniforms: {
      uIris: { value: new THREE.Color(iris) }, uRing: { value: new THREE.Color(rim) }, uLidCol: { value: new THREE.Color(lid) },
      uSlit: { value: slit }, uGain: { value: gain }, uGaze: { value: new THREE.Vector2() }, uLid: { value: 0 }, uFade: fade[side],
    },
    vertexShader: /* glsl */`varying vec3 vP, vN, vE;
void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 e = modelViewMatrix * vec4(position, 1.0); vE = -e.xyz; gl_Position = projectionMatrix * e; }`,
    fragmentShader: /* glsl */`uniform vec3 uIris, uRing, uLidCol; uniform float uSlit, uGain, uLid; uniform vec2 uGaze; varying vec3 vP, vN, vE;
void main() {
  vec3 p = normalize(vP); vec2 q = p.xy - uGaze; float r = length(q);
  float pupil = uSlit > 0.0 ? smoothstep(0.02, 0.09, abs(q.x) - uSlit * sqrt(max(0.0, 1.0 - q.y * q.y / 0.3))) : smoothstep(0.22, 0.28, r);
  float fib = 0.75 + 0.25 * sin(atan(q.y, q.x + 1e-4) * 34.0 + sin(r * 30.0));
  vec3 c = mix(uIris, uRing, smoothstep(0.15, 0.62, r)) * fib * pupil * uGain;
  c *= 1.0 - 0.85 * smoothstep(0.58, 0.72, r);
  float top = 0.62 - uLid * 1.1 + p.x * 0.18, bottom = -0.62 + uLid * 0.5;
  float open = smoothstep(top + 0.03, top - 0.05, p.y) * smoothstep(bottom - 0.03, bottom + 0.05, p.y);
  float light = 0.35 + 0.65 * clamp(vN.y * 0.5 + 0.5, 0.0, 1.0);
  c = mix(uLidCol * light, c, open);
  float gl = pow(max(0.0, dot(vN, normalize(normalize(vE) + vec3(0.2, 0.9, 0.3)))), 60.0) * open;
  gl_FragColor = vec4(min(c + gl * 0.9, vec3(2.4)), 1.0);
  #include <colorspace_fragment>
}`,
  }), side);
}

// ---------------------------------------------------------------- dragon wings
// Arm, forearm and four fingers with skin stretched between them. Every point is a blend between a
// folded and a spread pose, in the body frame (t = along the spine, s = outward, u = up).
class DragonWing {
  constructor(sideSign, bone, skin) {
    this.k = sideSign; this.fingers = 5; this.segs = 10; this.rows = 5;
    const F = this.fingers, S = this.segs, R = this.rows;
    const N = (F - 1) * (S + 1) * (R + 1), idx = [], uv = new Float32Array(N * 2);
    for (let f = 0; f < F - 1; f++) for (let i = 0; i <= S; i++) for (let j = 0; j <= R; j++) {
      const o = (f * (S + 1) + i) * (R + 1) + j;
      uv[o * 2] = (f + j / R) * 1.2; uv[o * 2 + 1] = (i / S) * 4;
      if (i < S && j < R) idx.push(o, o + 1, o + R + 1, o + 1, o + R + 2, o + R + 1);
    }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(N).fill(1), 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(Float32Array.from({ length: N }, (_, o) => (Math.floor(o / (R + 1)) % (S + 1)) / S), 1));
    g.setAttribute('aHeat', new THREE.BufferAttribute(new Float32Array(N), 1));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, skin);
    this.mesh.frustumCulled = false;
    this.tubes = [];
    const rad = (r) => (k) => r * (1.05 - 0.8 * k);
    this.arm = new Tube(bone, { n: 8, m: 8, radius: (k) => 0.17 - 0.05 * k + 0.05 * Math.exp(-(((k - 1) / 0.12) ** 2)), around: 3, length: 1.6 });
    this.fore = new Tube(bone, { n: 8, m: 8, radius: (k) => 0.13 - 0.04 * k + 0.05 * Math.exp(-(((k - 1) / 0.1) ** 2)), around: 3, length: 1.8 });
    this.tubes.push(this.arm, this.fore);
    for (let f = 0; f < F - 1; f++) { const t = new Tube(bone, { n: S + 1, m: 6, radius: rad(0.07 - f * 0.006), around: 2, length: 3.4 }); this.tubes.push(t); }
    this.tips = Array.from({ length: F }, () => Array.from({ length: S + 1 }, () => V()));
    this.fold = -1;
  }
  add(group) { this.mesh.name = this.k > 0 ? 'wing+' : 'wing-'; group.add(this.mesh); for (const t of this.tubes) group.add(t.mesh); }
  // o: shoulder; T, S, U: its frame; lay(out, d, a, h): a point on the back, d behind the shoulder, a radians
  // round from the crest and h off the skin; open: 0 folded .. 1 spread; beat, late: flap angle at the arm and,
  // a moment behind it, at the finger tips
  pose(o, T, S, U, lay, open, beat = 0, late = beat) {
    const sg = this.k, F = this.fingers, N = this.segs;
    // the arm lifts clear of the back first, then the fingers fan
    const up = smooth(open * 1.5), fan = smooth(open * 1.45 - 0.45), lift = Math.sin(clamp(open * 1.1) * PI);
    const spread = (out, t, s, u, w) => { // a point of the open wing, swung round the shoulder by the beat
      const a = mix(beat, late, w), c = Math.cos(a), n = Math.sin(a);
      return out.copy(o).addScaledVector(T, t + 0.55 * a * w).addScaledVector(S, sg * (s * c - u * n)).addScaledVector(U, u * c + s * n);
    };
    const el = lay(V(), 1.05, sg * 0.66, 0.30).lerp(spread(_u, -0.55, 1.15, 1.25, 0.2), up);
    const wr = lay(V(), -0.05, sg * 0.50, 0.62).addScaledVector(U, lift * 0.5).lerp(spread(_u, -0.45, 2.05, 2.75, 0.5), up);
    for (let i = 0; i < 8; i++) {
      const k = i / 7;
      this.arm.P[i].lerpVectors(o, el, k).addScaledVector(U, Math.sin(k * PI) * 0.12);
      this.fore.P[i].lerpVectors(el, wr, k).addScaledVector(U, Math.sin(k * PI) * 0.1);
    }
    for (let f = 0; f < F; f++) {
      const q = f / (F - 1), last = f === F - 1;
      const a = mix(1.12, -0.82, q), len = mix(3.4, 2.3, q); // the open finger's angle above the horizon, and its length
      const root = last ? lay(V(), 0.75, sg * 0.6, -0.04).lerp(spread(_u, -0.55, 0.12, -0.02, 0), fan) : wr;
      for (let i = 0; i <= N; i++) {
        const k = i / N, p = this.tips[f][i];
        // folded: the fingers lie back along the spine like a closed fan
        lay(p, mix(last ? 0.75 : -0.05, 3.7 - 0.38 * f, k), sg * mix(last ? 0.6 : 0.50, 0.42 + 0.13 * f, k), mix(last ? -0.04 : 0.62, 0.16, Math.pow(k, 0.7)) + 0.12 * Math.sin(k * PI));
        p.addScaledVector(U, lift * mix(0.5, 1.5, k)).addScaledVector(S, sg * lift * 0.8 * k); // swung up and out while it opens
        // spread: a fan from the wrist, cupped forward at the tips
        const s0 = last ? 0.12 : 2.05, u0 = last ? -0.02 : 2.75, bow = Math.sin(k * PI) * 0.42;
        spread(_t, mix(last ? -0.55 : -0.45, 0.8 - 0.9 * q, k * k), mix(s0, 2.05 + Math.cos(a) * len, k) + bow * 0.5 * (1 - q), mix(u0, 2.75 + Math.sin(a) * len, k) + bow * (last ? 0.1 : 0.55), mix(last ? 0 : 0.5, 1, k));
        p.lerp(_t, fan);
        if (i === 0) p.copy(root);
        if (!last) this.tubes[2 + f].P[i].copy(p);
      }
    }
    const e = fan;
    for (const t of this.tubes) t.update();
    const pos = this.geo.attributes.position, R = this.rows;
    for (let f = 0; f < F - 1; f++) for (let i = 0; i <= N; i++) for (let j = 0; j <= R; j++) {
      const k = i / N, w = j / R, a = this.tips[f], b = this.tips[f + 1];
      // the free edge hangs back between the finger tips in a curve
      const kk = k * (1 - Math.sin(w * PI) * 0.26 * k), x = kk * N, i0 = Math.min(N - 1, Math.floor(x)), fr = x - i0;
      _p.lerpVectors(a[i0], a[i0 + 1], fr); _q.lerpVectors(b[i0], b[i0 + 1], fr);
      _p.lerp(_q, w).addScaledVector(T, -Math.sin(w * PI) * Math.sin(k * PI * 0.8) * mix(0.06, 0.28, e));
      pos.setXYZ((f * (N + 1) + i) * (R + 1) + j, _p.x, _p.y, _p.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

// ---------------------------------------------------------------- feathered wings (instanced quills)
function featherGeo() {
  // a cupped blade along +z, one unit long, with a parted vane
  const n = 7, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, w = 0.125 * Math.pow(Math.sin(PI * clamp(0.1 + k * 0.86)), 0.55) * (k > 0.96 ? 0.35 : 1), y = -0.10 * k * k;
    for (const [x, d] of [[-w, -0.022], [0, 0.012], [w, -0.022]]) { pos.push(x, y + d, k); uv.push(x / 0.25 + 0.5, k); }
    if (i < n) for (const j of [0, 1]) { const o = i * 3 + j; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
class FeatherWing {
  constructor(sign, geo, mat) {
    this.k = sign;
    // rows from the longest flight feathers up to the small coverts over the arm
    this.list = [];
    const row = (n, a0, a1, l0, l1, wide, lift, tone) => {
      for (let i = 0; i < n; i++) { const q = n > 1 ? i / (n - 1) : 0; this.list.push({ q, a: mix(a0, a1, q), len: mix(l0, l1, Math.sin(q * PI * 0.62)), wide, lift, tone: tone * rnd(0.94, 1.04) }); }
    };
    row(17, 0.05, 1, 1.0, 2.5, 1.25, 0.0, 0.62);
    row(15, 0.05, 0.97, 0.75, 1.55, 1.15, 0.035, 0.86);
    row(13, 0.03, 0.96, 0.55, 0.95, 1.05, 0.07, 1.0);
    row(11, 0.02, 0.95, 0.4, 0.55, 0.95, 0.10, 1.08);
    this.mesh = new THREE.InstancedMesh(geo, mat, this.list.length);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    this.list.forEach((f, i) => this.mesh.setColorAt(i, c.setRGB(f.tone, f.tone * 0.965, f.tone * 0.9)));
  }
  pose(o, T, S, U, open, beat = 0, late = beat) {
    const sg = this.k, e = smooth(open), away = Math.sin(clamp(open) * PI), L = V(), D = V(), N = V(), X = V(), P = V();
    const at = (out, t, s, u) => out.copy(o).addScaledVector(T, t).addScaledVector(S, s * sg).addScaledVector(U, u);
    // folded: the leading edge runs from the withers down across the shoulder; the quills cover the flank
    const A = [at(V(), mix(-0.25, 0, e), mix(-0.06, 0, e), mix(0.24, 0, e)), at(V(), mix(0.12, -0.2, e), mix(0.16, 0.95, e), mix(0.12, 0.95, e)), at(V(), mix(0.30, 0.2, e), mix(0.24, 1.75, e), mix(-0.16, 1.95, e))];
    const hand = at(V(), mix(0.34, 0.05, e), mix(0.27, 2.3, e), mix(-0.46, 2.75, e));
    A.push(hand);
    this.list.forEach((f, i) => {
      const x = f.a * 3, j = Math.min(2, Math.floor(x)), k = x - j;
      P.lerpVectors(A[j], A[j + 1], k);
      // folded: swept straight back along the flank; spread: fanned from down-and-back to up-and-out
      const ang = mix(-0.95, 1.15, Math.pow(f.a, 1.2)), sp = mix(0.45, 0.5, f.a);
      L.set(0, 0, 0).addScaledVector(T, -1).addScaledVector(U, mix(-0.10, 0.10, f.a)).addScaledVector(S, sg * mix(0.02, 0.10, f.a)).normalize();
      D.set(0, 0, 0).addScaledVector(S, sg * Math.cos(ang) * (0.35 + sp)).addScaledVector(U, Math.sin(ang)).addScaledVector(T, -0.55 + 0.35 * f.a).normalize();
      D.lerpVectors(L, D, e).addScaledVector(S, sg * 0.45 * away).normalize(); // swung clear of the flank on the way
      const turn = mix(beat, late, f.a) * e, c = Math.cos(turn), n = Math.sin(turn); // the beat runs out along the wing
      const roll = (v) => { const a = v.dot(S) * sg, b = v.dot(U); v.addScaledVector(S, sg * (a * c - b * n - a)).addScaledVector(U, b * c + a * n - b); };
      roll(P.sub(o)); P.add(o); roll(D);
      N.copy(S).multiplyScalar(sg * mix(1, -0.15, e)).addScaledVector(U, mix(0.35, 0.1, e)).addScaledVector(T, mix(0, 0.95, e)); // the side the vane faces
      X.crossVectors(N, D).normalize(); N.crossVectors(D, X).normalize();
      P.addScaledVector(N, f.lift + 0.012 * (i % 3));
      const len = f.len * mix(0.86, 1.12, e);
      _m.makeBasis(X.multiplyScalar(f.wide * (0.7 + 0.45 * f.len) * (sg > 0 ? 1 : 1)), N.multiplyScalar(len), D.multiplyScalar(len)).setPosition(P);
      this.mesh.setMatrixAt(i, _m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- shared behaviour
// Smoothly driven numbers: pose values chase their goals, so any reaction can interrupt another
class Spring {
  constructor(v = 0, k = 4) { this.v = v; this.goal = v; this.vel = 0; this.k = k; }
  step(dt) {
    const w = this.k * 2, a = (this.goal - this.v) * w * w - this.vel * 2 * w * 0.82; // a touch of overshoot
    this.vel += a * dt; this.v += this.vel * dt;
    return this.v;
  }
}
class Creature {
  constructor(home) {
    this.home = home; // resting head position
    this.head = home.clone(); this.vel = V();
    this.focus = V(0, 0.3, 0); this.gaze = V(0, 0.3, 0); this.boredom = 0; this.idleLook = V(0, 0.3, 0);
    this.rise = new Spring(0, 1.5); this.jaw = new Spring(0, 4); this.wing = new Spring(0, 1.3); this.lid = new Spring(0.15, 6); this.heat = new Spring(0.35, 1.6);
    this.back = new Spring(0, 1.8); this.pitch = new Spring(0, 2.4);
    this.nextBlink = 2; this.blink = 0; this.mood = 0; this.sleepy = 0;
    this.jobs = []; this.quat = new THREE.Quaternion(); this.beat = 0; this.flap = 0;
  }
  look(p) { this.focus.copy(p); this.boredom = 0; }
  // run a little script: [[time, fn], ...]
  play(steps) { const t0 = this.time || 0; this.jobs = steps.map(([t, fn]) => [t0 + t, fn]); }
  think(dt, t) {
    this.time = t; this.boredom += dt;
    while (this.jobs.length && this.jobs[0][0] <= t) this.jobs.shift()[1]();
    if (this.boredom > 9 && Math.random() < dt * 0.35) { this.idleLook.set(rnd(-3.5, 3.5), 0.3, rnd(-3, 3)); this.boredom = 5; this.focus.copy(this.idleLook); }
    this.gaze.lerp(this.focus, 1 - Math.exp(-dt * 2.6));
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) { this.nextBlink = rnd(2.5, 7); this.blink = 1; }
    this.blink = Math.max(0, this.blink - dt * 5.5);
    for (const k of ['rise', 'jaw', 'wing', 'lid', 'heat', 'back', 'pitch']) this[k].step(Math.min(dt, 1 / 30));
    this.flap = Math.max(0, this.flap - dt);
  }
  // a wing beat: a quick downstroke and a slower recovery, easing in and out; `lag` delays it
  flapAngle(t, w, lag) {
    if (this.flap <= 0) return 0;
    const a = t * w - lag;
    return Math.sin(a + 0.35 * Math.sin(a)) * smooth(this.flap);
  }
  // 0..1 while a wing comes back up, when it half closes
  upstroke(t, w) { return this.flap > 0 ? Math.max(0, Math.cos(t * w)) * smooth(this.flap) : 0; }
  lids() { return clamp(Math.max(this.lid.v, Math.sin(this.blink * PI) * 1.05), 0, 1.05); }
}
// head orientation: +z of the head toward a point, limited to what the neck can turn
const _look = new THREE.Matrix4(), _quat = new THREE.Quaternion(), _eul = new THREE.Euler(0, 0, 0, 'YXZ');
function aimHead(c, forwardYaw, maxYaw, pitchAdd, dt, minYaw = -maxYaw) {
  _p.subVectors(c.gaze, c.head);
  let yaw = Math.atan2(_p.x, _p.z) - forwardYaw;
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  yaw = clamp(yaw, minYaw, maxYaw);
  const pitch = clamp(-Math.atan2(_p.y, Math.hypot(_p.x, _p.z)) * 0.55, -0.4, 0.6);
  _eul.set(pitch + pitchAdd, forwardYaw + yaw, yaw * -0.12);
  _quat.setFromEuler(_eul);
  c.quat.slerp(_quat, 1 - Math.exp(-dt * 3.2));
  return yaw;
}

const _layU = V();

// ================================================================ Cinderwyrm
function buildDragon(parts, group) {
  const scaleTex = reliefTex(256, leaves(4, 0.1, 0.05), 5);
  const heat = { value: 0.35 };
  const skin = hide('b', scaleTex, { back: 0x5a2018, belly: 0x9a6a48, rough: 0.46, metal: 0.25, relief: 1.1, rim: 0x5a1408, heat });
  const membrane = hide('b', reliefTex(64, furRelief, 1.2), { back: 0x5c1410, belly: 0xa8301c, rough: 0.7, relief: 0.5, rim: 0x481006, side2: THREE.DoubleSide, heat });
  const horn = dithered(new THREE.MeshStandardMaterial({ color: 0xb9a488, roughness: 0.42, metalness: 0.05 }), 'b');
  const claw = dithered(new THREE.MeshStandardMaterial({ color: 0x2a2220, roughness: 0.32, metalness: 0.2 }), 'b');
  const mouthMat = dithered(new THREE.MeshStandardMaterial({ color: 0x8a2a24, roughness: 0.5, emissive: 0xff4010, emissiveIntensity: 0 }), 'b');
  const c = new Creature(V(0.05, 0.28, -7.02));
  const HS = 1.18; // head scale

  // ---- spine: tail tip at 0, the back of the skull at 1; the last part is the neck
  const NB = 118, NECK = 0.62; // station where the neck leaves the shoulders
  const prof = [[0, 0.03], [0.1, 0.13], [0.22, 0.3], [0.34, 0.58], [0.42, 0.8], [0.49, 0.76], [0.55, 0.93], [0.60, 0.86], [0.655, 0.66], [0.72, 0.49], [0.80, 0.42], [0.9, 0.40], [1, 0.41]];
  const radius = (k) => { let i = 0; while (i < prof.length - 2 && k > prof[i + 1][0]) i++; const [a, ra] = prof[i], [b, rb] = prof[i + 1]; return mix(ra, rb, smooth((k - a) / (b - a))); };
  const spine = new Tube(skin, {
    n: NB, m: 30, radius, around: 14, length: 27, dens: 1.15,
    section: (_k, a) => 1 - 0.07 * Math.max(0, Math.cos(a)) ** 6 + 0.05 * Math.abs(Math.sin(a)),
    tint: (_k, a) => smooth((-Math.cos(a) - 0.35) * 1.8),
    heat: (k, a) => smooth((k - 0.45) * 5) * (0.35 + 0.65 * smooth((-Math.cos(a) + 0.4) * 0.9)),
  });
  spine.mesh.name = 'spine';
  group.add(spine.mesh);
  const bodyPath = new THREE.CatmullRomCurve3([
    polar(-2.05, 9.9, -1.60), polar(-1.8, 10.5, -1.62), polar(-1.5, 10.1, -1.58), polar(-1.22, 10.55, -1.42), polar(-0.92, 10.45, -1.18),
    polar(-0.62, 10.35, -1.0), polar(-0.34, 10.6, -0.98), V(-1.5, -0.98, -10.7), V(-0.1, -0.92, -10.75),
    V(1.1, -0.68, -10.4), V(1.76, -0.12, -9.8), V(1.88, 0.45, -9.3), // round behind the head, then up to a chest that faces the board
  ], false, 'centripetal');
  const bodyPts = bodyPath.getSpacedPoints(Math.round(NB * NECK) - 1), nBody = bodyPts.length;
  const shoulderT = bodyPts[nBody - 1].clone().sub(bodyPts[nBody - 3]).normalize();

  // ---- head
  wrapUV(parts.head, { around: 13, along: 5.2, cy: 0.05, tint: (_x, y, z) => smooth((-y - 0.02) * 4) * 0.8 + (z > 0.75 ? 0.15 : 0), heat: (x, y, z) => smooth((-z + 0.1) * 1.2) * 0.7 + smooth((-y) * 5) * 0.5 });
  wrapUV(parts.jaw, { around: 11, along: 5.2, cy: -0.2, tint: () => 0.75, heat: () => 0.8 });
  const head = new THREE.Group(), jaw = new THREE.Group();
  head.scale.setScalar(HS);
  const skull = new THREE.Mesh(parts.head, skin), mandible = new THREE.Mesh(parts.jaw, skin), tongue = new THREE.Mesh(parts.tongue, mouthMat);
  jaw.position.set(0, -0.12, -0.2);
  mandible.position.copy(jaw.position).negate(); tongue.position.copy(mandible.position);
  jaw.add(mandible, tongue);
  skull.name = 'skull'; mandible.name = 'jaw';
  head.add(skull, jaw);
  // horns, brow spikes, teeth and claws
  const hg = [];
  const big = hornGeo(1.25, 0.125, 0.95, 9, 22, 12, 0.12), mid = hornGeo(0.55, 0.075, 0.7, 5, 12, 8), small = hornGeo(0.24, 0.045, 0.5, 0, 8, 7);
  const bothHorns = (g, p, d, up, s) => { const a = placed(g, p, d, up, s); hg.push(a, mirrored(a)); };
  bothHorns(big, V(0.395, 0.51, -0.42), V(0.32, 0.42, -1), V(0.1, 1, 0.3), 1);
  bothHorns(mid, V(0.42, 0.34, -0.5), V(0.75, 0.12, -1), V(0, 1, 0), 1);
  bothHorns(small, V(0.30, 0.47, 0.06), V(0.4, 1, -0.55), V(0, 0.5, -1), 1);
  const tooth = hornGeo(0.13, 0.027, 0.35, 0, 6, 6), lipY = (z) => -0.135 + 0.075 * Math.sin(clamp((z + 0.1) / 0.95) * PI) - 0.05 * clamp((z - 0.8) / 0.2) ** 2;
  const teethUp = [], teethLow = [];
  const bothTeeth = (list, p, d, s) => { const a = placed(tooth, p, d, V(0, 0, 1), s); list.push(a, mirrored(a)); };
  for (let i = 0; i < 9; i++) {
    const q = i / 8, z = mix(0.88, 0.06, q), x = 0.12 + 0.235 * Math.pow(q, 0.6), big1 = i === 1 ? 2.1 : i === 4 ? 1.5 : 1;
    bothTeeth(teethUp, V(x, lipY(z) + 0.03, z), V(0.08, -1, -0.12), big1);
    if (i < 8) bothTeeth(teethLow, V(x - 0.03, lipY(z - 0.04) - 0.06, z - 0.05), V(0.1, 1, -0.1), i === 0 ? 1.9 : 0.95);
  }
  const horns = new THREE.Mesh(mergeGeometries([...hg, ...teethUp]), horn);
  horns.name = 'horns';
  head.add(horns);
  const low = new THREE.Mesh(mergeGeometries(teethLow), horn);
  low.position.copy(mandible.position);
  jaw.add(low);
  const eyeM = eyeMaterial('b', { iris: 0xffd040, rim: 0xff3a08, slit: 0.075, lid: 0x3a1610, gain: 1.7 });
  const eyes = [1, -1].map((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.118, 22, 16), eyeM);
    e.position.set(s * 0.292, 0.232, 0.15);
    e.rotation.set(-0.05, s * 0.98, 0, 'YXZ');
    head.add(e);
    return e;
  });
  group.add(head);

  // ---- forepaws on the dais, one either side of the chin
  wrapUV(parts.paw, { around: 9, along: 5, cy: 0.3, tint: (_x, y) => smooth(0.3 - y * 3) * 0.7 });
  const clawG = hornGeo(0.24, 0.05, -0.9, 0, 8, 7), toes = [[-0.33, 0.42], [-0.12, 0.56], [0.12, 0.56], [0.33, 0.40]];
  const claws = mergeGeometries(toes.map(([x, z]) => placed(clawG, V(x * 1.15, 0.13, z + 0.045), V(x * 0.4, 0.12, 1))));
  for (const [x, z, ry, flip] of [[3.3, -7.55, 0.1, 1], [-1.9, -7.2, -0.42, -1]]) {
    const p = new THREE.Group();
    p.position.set(x, DAIS, z); p.rotation.y = ry; p.scale.setScalar(1.12);
    const arm = new THREE.Mesh(flip < 0 ? mirroredAttr(parts.paw) : parts.paw, skin);
    p.add(arm, new THREE.Mesh(claws, claw));
    group.add(p);
    // the upper leg, from the raised elbow down into the coil behind it
    p.updateMatrix();
    const el = V(0, 1.0, -1.78).applyMatrix4(p.matrix), low0 = V(0, 0.74, -1.3).applyMatrix4(p.matrix), hip = flip > 0 ? V(1.85, 0.0, -9.95) : V(1.2, -0.25, -9.3);
    const leg = new Tube(skin, { n: 16, m: 20, around: 9, length: 2.4, dens: 1, radius: (k) => 0.2 + 0.29 * smooth(k * 3.6) + 0.12 * smooth(k * 1.6 - 0.5) });
    const d = el.clone().sub(low0).normalize();
    const turn = flip > 0 ? V(2.6, 0.85, -10.5) : V(0.15, -0.16, -9.22); // the shoulder it runs into
    for (let i = 0; i < 16; i++) bez(leg.P[i], low0, el.clone().addScaledVector(d, 0.85), turn, hip, i / 15);
    leg.update((k, up) => { up.set(0, 1, -0.6 + k * 0.8).normalize(); });
    leg.bakeFloor(FLOOR - 1);
    leg.mesh.name = 'leg'; arm.name = 'paw';
    group.add(leg.mesh);
  }

  // ---- crest of spikes down the back
  const spikeN = 46, spikes = new THREE.InstancedMesh(hornGeo(0.42, 0.075, 0.7, 0, 8, 7), claw, spikeN);
  spikes.frustumCulled = false;
  group.add(spikes);
  const wings = [1, -1].map((s) => { const w = new DragonWing(s, skin, membrane); w.add(group); return w; });

  // a point over the back: d behind the shoulders along the spine, a radians round from the crest, h off the skin
  const step = bodyPath.getLength() / (nBody - 1);
  const lay = (out, d, a, h) => {
    const x = clamp(nBody - 5 - d / step, 0, NB - 1.001), i = Math.floor(x), k = x - i, r = mix(spine.R[i], spine.R[i + 1], k) + h;
    out.lerpVectors(spine.P[i], spine.P[i + 1], k);
    if (a < 0) a *= 0.72; // the inside of the bend is tighter: that wing lies closer to the crest
    return out.addScaledVector(_layU.lerpVectors(spine.U[i], spine.U[i + 1], k), Math.cos(a) * r).addScaledVector(_layU.lerpVectors(spine.S[i], spine.S[i + 1], k), Math.sin(a) * r);
  };
  // the open wings stand across the hall behind the head, whichever way the shoulders lean
  const WT = V(0, 0.12, 1).normalize(), WS = V(), WU = V().crossVectors(WT, V(1, 0, 0));
  const back = V(), hb = V(), c1 = V(), c2 = V(), mouth = new THREE.Object3D();
  mouth.position.set(0, -0.13, 0.75); head.add(mouth);
  c.mouth = mouth; c.headGroup = head;
  c.update = (dt, t) => {
    c.think(dt, t);
    const breath = Math.sin(t * 0.85), rise = c.rise.v;
    // where the head floats: low over its paws at rest, up and back when roused
    _p.copy(c.home);
    _p.x += Math.sin(t * 0.23) * 0.14 + clamp(c.gaze.x * 0.08, -0.4, 0.12);
    _p.y += breath * 0.035 + rise * 1.75 - c.flapAngle(t, 5.2, 1.4) * 0.10; // each beat lifts it a little
    _p.z += -rise * 0.4 - c.back.v * 0.5;
    c.head.lerp(_p, 1 - Math.exp(-dt * 5));
    const yaw = aimHead(c, 0, clamp(0.34 - rise * 0.3, 0.04, 0.34), 0.05 - rise * 0.10 + c.pitch.v, dt, -0.7); // the neck comes in from its left, so it turns less that way
    head.position.copy(c.head);
    head.quaternion.copy(c.quat);
    jaw.rotation.x = Math.max(0, c.jaw.v) * 0.62 + Math.max(0, breath) * 0.02;
    heat.value = Math.max(0, c.heat.v) * (0.8 + 0.2 * Math.sin(t * 2.1)) + 0.06 * breath;
    mouthMat.emissiveIntensity = Math.max(0, c.jaw.v) * heat.value * 1.4;
    eyeM.uniforms.uLid.value = c.lids();
    eyeM.uniforms.uGain.value = 1.3 + 1.1 * clamp(c.heat.v);
    eyeM.uniforms.uGaze.value.set(clamp(yaw * 0.12, -0.12, 0.12), 0.02);

    // spine: the body as laid out, the tail tip stirring, and a neck that finds the head
    for (let i = 0; i < nBody; i++) {
      const P = spine.P[i].copy(bodyPts[i]), k = i / nBody, w = Math.max(0, 1 - k * 2.6);
      if (w > 0) { const a = Math.sin(t * 0.7 - k * 9) * w * w * 0.32; P.x += P.x / 10 * a; P.z += P.z / 10 * a; P.y += Math.max(0, Math.sin(t * 0.45 - k * 7)) * w * w * w * 0.5; }
      P.y += (rise * 0.35 - c.flapAngle(t, 5.2, 0.5) * 0.06) * smooth((k - 0.72) * 4);
      spine.swell[i] = 1 + 0.028 * breath * smooth((k - 0.55) * 4);
    }
    const S0 = spine.P[nBody - 1];
    hb.set(0, 0.03, -0.72 * HS).applyQuaternion(c.quat).add(c.head);
    back.set(0, -0.05, -1).applyQuaternion(c.quat);
    c1.copy(S0).addScaledVector(shoulderT, 1.6); c1.y += 0.55 + rise * 1.3;
    c2.copy(hb).addScaledVector(back, 1.95 - rise * 0.2); c2.y += 0.68 - rise * 0.4; // straight out of the skull, between the horns
    for (let i = nBody; i < NB; i++) bez(spine.P[i], S0, c1, c2, hb, (i - nBody + 1) / (NB - nBody));
    // blend the frame at the skull into the head's own up, so the join stays clean when it turns
    _s.set(0, 1, 0).applyQuaternion(c.quat);
    spine.update((k, up) => { const w = smooth((k - 0.9) * 10); if (w > 0) up.lerp(_s, w).normalize(); });
    for (let i = 0; i < spikeN; i++) {
      const at = 14 + i * ((NB - 20) / spikeN), j = Math.floor(at), P = spine.P[j], T = spine.T[j], U = spine.U[j], S = spine.S[j], r = spine.R[j] * spine.swell[j];
      const s = (0.35 + 1.1 * Math.min(1, r / 0.7)) * (1 + 0.25 * (i % 2)) * (i > spikeN - 7 ? 0.75 : 1);
      _t.copy(U).multiplyScalar(0.95).addScaledVector(T, -0.55).normalize(); // lean toward the tail
      _q.crossVectors(S, _t).normalize();
      _m.makeBasis(_u.crossVectors(_q, _t).multiplyScalar(s * 0.55), _q.clone().multiplyScalar(s), _t.clone().multiplyScalar(s)).setPosition(_p.copy(P).addScaledVector(U, r * 0.9));
      spikes.setMatrixAt(i, _m);
    }
    spikes.instanceMatrix.needsUpdate = true;
    // wings
    const j = nBody - 5, r = spine.R[j], open = clamp(c.wing.v + breath * 0.006 - c.upstroke(t, 5.2) * 0.1, 0, 1.1);
    const beat = c.flapAngle(t, 5.2, 0) * 0.34 + breath * 0.02, late = c.flapAngle(t, 5.2, 0.9) * 0.44 + Math.sin(t * 0.85 - 0.6) * 0.04;
    for (const w of wings) WS.set(0.94, 0, w.k > 0 ? 0.37 : -0.24), w.pose(_p.copy(spine.P[j]).addScaledVector(spine.U[j], r * 0.62).addScaledVector(spine.S[j], w.k * r * 0.62).clone(), WT, WS, WU, lay, open, beat, late);
  };
  c.update(1 / 60, 0);
  spine.bakeFloor(FLOOR);
  spine.geo.attributes.aAO.needsUpdate = true;
  void eyes;
  return c;
}
function mirroredAttr(g) { // a mirrored copy that keeps the shading attributes
  const c = mirrored(g);
  for (const k of ['aAO', 'aTint', 'aHeat', 'uv']) c.setAttribute(k, g.attributes[k]);
  return c;
}

// ================================================================ Auriel
function buildGryphon(parts, group, stone, gold) {
  const heat = { value: 0 };
  const fur = hide('w', reliefTex(256, furRelief, 3), { back: 0xc79a5c, belly: 0xe9d6ae, rough: 0.82, relief: 0.7, rim: 0x2a3050, heat });
  const plume = hide('w', reliefTex(256, leaves(4, 0.12, 0.04), 4), { back: 0xe6dcc8, belly: 0xffffff, rough: 0.72, relief: 0.9, rim: 0x303858, heat });
  const beakM = dithered(new THREE.MeshStandardMaterial({ color: 0xd99a2e, roughness: 0.3, metalness: 0.25 }), 'w');
  const claw = dithered(new THREE.MeshStandardMaterial({ color: 0x2c2826, roughness: 0.35 }), 'w');
  const quill = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, side: THREE.DoubleSide });
  quill.onBeforeCompile = (sh) => {
    sh.vertexShader = `varying vec2 vQ;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vQ = uv;');
    sh.fragmentShader = `varying vec2 vQ;\n${sh.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
  { float shaft = 1.0 - smoothstep(0.02, 0.06, abs(vQ.x - 0.5));
    float barb = 0.96 + 0.04 * sin((vQ.y * 44.0) - abs(vQ.x - 0.5) * 40.0);
    vec3 tip = mix(vec3(1.0), vec3(0.80, 0.55, 0.22), smoothstep(0.62, 0.95, vQ.y)); // gilded ends
    diffuseColor.rgb *= tip * barb * mix(0.62, 1.0, smoothstep(0.0, 0.5, vQ.y)) + shaft * 0.12; }`);
  };
  quill.userData.key = 'quill';
  dithered(quill, 'w');

  const SC = 0.98, base = V(0, DAIS, 9.1);
  const root = new THREE.Group();
  root.position.copy(base); root.rotation.y = PI; root.scale.setScalar(SC);
  group.add(root);
  // the plinth it lies on: a tongue of the dais with a gilded lip
  {
    const sh = new THREE.Shape();
    sh.moveTo(-1.75, 0); sh.lineTo(-1.75, 3.1); sh.quadraticCurveTo(-1.75, 4.2, 0, 4.2); sh.quadraticCurveTo(1.75, 4.2, 1.75, 3.1); sh.lineTo(1.75, 0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.24, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 18 });
    g.rotateX(PI / 2); g.translate(0, DAIS - 0.03, 7.35);
    const p = new THREE.Mesh(g, stone); p.receiveShadow = true;
    const pts = sh.getPoints(18).map((q) => V(q.x * 1.035, DAIS - 0.08, 7.35 + q.y * 1.015)).filter((q) => q.z > 8.4);
    const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.035, 6), gold);
    group.add(p, lip);
  }
  const ruff = (x, y, z) => smooth((z - 0.28 + (y - 1) * 0.35) * 3.2); // where feathers take over from fur
  wrapUV(parts.body, { around: 7, along: 1.3, cy: 0.8, tint: (x, y, z) => clamp(smooth((0.55 - y) * 1.6) * 0.7 + ruff(x, y, z) * 0.9) });
  const torso = new THREE.Mesh(parts.body, fur);
  torso.name = 'torso';
  root.add(torso);
  wrapUV(parts.talon, { around: 5, along: 4, cy: 0.1, tint: () => 0 });
  const clawG = hornGeo(0.16, 0.034, -1.0, 0, 7, 6);
  const talons = mergeGeometries([[-0.17, 0.30], [0, 0.38], [0.17, 0.30]].map(([x, z]) => placed(clawG, V(x * 1.15, 0.085, z + 0.03), V(x * 0.7, 0.1, 1))));
  for (const s of [1, -1]) {
    const g = new THREE.Group();
    g.position.set(s * 0.57, 0, 1.92);
    g.add(new THREE.Mesh(parts.talon, beakM), new THREE.Mesh(talons, claw));
    root.add(g);
  }

  const c = new Creature(V(0, 1.36, 7.46));
  const HS = 1.02;
  wrapUV(parts.head, { around: 9, along: 4.2, cy: 0.05, tint: (_x, y) => 0.5 + 0.5 * smooth(-y * 4) });
  const head = new THREE.Group(), jaw = new THREE.Group();
  head.scale.setScalar(HS);
  jaw.position.set(0, -0.13, 0.18);
  const low = new THREE.Mesh(parts.lower, beakM);
  low.position.copy(jaw.position).negate();
  jaw.add(low);
  const beakGeo = parts.beak;
  const skull = new THREE.Mesh(parts.head, plume), beak = new THREE.Mesh(beakGeo, beakM);
  skull.name = 'skull'; beak.name = 'beak';
  head.add(skull, beak, jaw);
  const eyeM = eyeMaterial('w', { iris: 0xffc850, rim: 0xd07010, slit: 0, lid: 0xb8a078, gain: 1.25 });
  for (const s of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), eyeM);
    e.position.set(s * 0.196, 0.152, 0.185);
    e.rotation.set(0, s * 0.92, 0, 'YXZ');
    head.add(e);
  }
  group.add(head);
  c.headGroup = head;
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.1, 0.7); head.add(mouth); c.mouth = mouth;

  const NN = 26, fg = featherGeo();
  const neck = new Tube(plume, {
    n: NN, m: 26, around: 8, length: 1.6, dens: 1.1, radius: (k) => mix(0.52, 0.37, smooth(k * 1.2)),
    tint: (_k, a) => smooth(-Math.cos(a) + 0.3), section: (k, a) => 1 + 0.06 * Math.sin(k * 40) * (1 - k) * 0.4 + 0.05 * Math.max(0, -Math.cos(a)),
  });
  neck.mesh.name = 'neck';
  group.add(neck.mesh);
  const TN = 40, tail = new Tube(fur, { n: TN, m: 12, around: 2, length: 3.4, radius: (k) => 0.10 - 0.035 * k, tint: () => 0.1 });
  tail.mesh.name = 'tail';
  group.add(tail.mesh);
  const tuftG = [];
  for (let i = 0; i < 16; i++) { const a = i * 2.4; tuftG.push(placed(hornGeo(rnd(0.32, 0.5), 0.06, 0.5, 0, 6, 6), V(), V(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 1))); }
  const tuft = new THREE.Mesh(mergeGeometries(tuftG), dithered(new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.85 }), 'w'));
  group.add(tuft);
  const wings = [1, -1].map((s) => { const w = new FeatherWing(s, fg, quill); w.mesh.name = s > 0 ? 'wing+' : 'wing-'; group.add(w.mesh); return w; });

  // plumage: short feathers laid over the chest and shoulders, and down the neck
  const down = fg.clone();
  {
    const g = parts.body, P = g.attributes.position, N = g.attributes.normal, taken = [], q = V(), nrm = V(), D = V(), X = V(), m4 = new THREE.Matrix4(), mats = [];
    for (let i = 0; i < P.count; i += 3) {
      q.fromBufferAttribute(P, i); nrm.fromBufferAttribute(N, i);
      const front = q.z - 0.20 + (q.y - 1) * 0.35 - Math.max(0, 0.75 - q.y) * 1.6;
      if (front < 0 || q.y < 0.72 || nrm.y < -0.75) continue;
      if (Math.hypot(Math.abs(q.x) - 0.47, q.y - 1.45, q.z - 0.42) < 0.2) continue; // the wing grows here
      if (taken.some((o) => o.distanceToSquared(q) < 0.0105)) continue;
      taken.push(q.clone());
      D.set(q.x * 0.1, -1, -0.55).addScaledVector(nrm, -D.set(q.x * 0.1, -1, -0.55).dot(nrm)).normalize();
      D.addScaledVector(nrm, 0.16).normalize();
      X.crossVectors(nrm, D).normalize();
      const n2 = V().crossVectors(D, X), s = 0.30 + 0.16 * smooth((1.5 - q.y) * 1.4) + rnd(-0.02, 0.03);
      mats.push(m4.makeBasis(X.multiplyScalar(s * 2.1), n2.multiplyScalar(s), D.multiplyScalar(s)).setPosition(q.addScaledVector(nrm, 0.012)).clone());
    }
    const im = new THREE.InstancedMesh(down, quill, mats.length), cc = new THREE.Color();
    mats.forEach((m, i) => { im.setMatrixAt(i, m); const t = rnd(0.86, 1.02); im.setColorAt(i, cc.setRGB(t, t * 0.95, t * 0.86)); });
    root.add(im);
  }
  const RINGS = 9, PER = 15, neckF = new THREE.InstancedMesh(down, quill, RINGS * PER);
  neckF.frustumCulled = false;
  { const cc = new THREE.Color(); for (let i = 0; i < RINGS * PER; i++) { const t = rnd(0.9, 1.06); neckF.setColorAt(i, cc.setRGB(t, t * 0.97, t * 0.91)); } }
  group.add(neckF);
  const poseNeck = () => {
    for (let r = 0; r < RINGS; r++) {
      const j = Math.round(mix(NN - 2, 5, r / (RINGS - 1))), P = neck.P[j], T = neck.T[j], S = neck.S[j], U = neck.U[j], rad = neck.R[j];
      for (let i = 0; i < PER; i++) {
        const a = ((i + (r % 2) * 0.5) / PER) * TAU, s = 0.30 + 0.12 * (r / RINGS);
        _u.set(0, 0, 0).addScaledVector(S, Math.sin(a)).addScaledVector(U, Math.cos(a));
        _t.copy(T).negate().addScaledVector(_u, 0.17).normalize();
        _q.crossVectors(_u, _t).normalize(); _s.crossVectors(_t, _q);
        _m.makeBasis(_q.multiplyScalar(s * 2.2), _s.multiplyScalar(s), _p.copy(_t).multiplyScalar(s)).setPosition(_u.multiplyScalar(rad * 1.02).add(P));
        neckF.setMatrixAt(r * PER + i, _m);
      }
    }
    neckF.instanceMatrix.needsUpdate = true;
  };

  const toW = (x, y, z, out = V()) => out.set(-x * SC, y * SC, -z * SC).add(base);
  const A0 = toW(0, 1.42, 0.72), tailPts = Array.from({ length: 7 }, () => V());
  const tailCurve = new THREE.CatmullRomCurve3(tailPts);
  const hb = V(), back = V(), c1 = V(), c2 = V(), T = V(0, 0, -1), S = V(-1, 0, 0), U = V(0, 1, 0);
  c.update = (dt, t) => {
    c.think(dt, t);
    const breath = Math.sin(t * 1.1 + 1), rise = c.rise.v;
    root.scale.set(SC * (1 + 0.008 * breath), SC * (1 + 0.010 * breath), SC);
    _p.copy(c.home);
    _p.x += Math.sin(t * 0.31 + 2) * 0.05 + clamp(c.gaze.x * 0.05, -0.2, 0.2);
    _p.y += breath * 0.02 + rise * 0.62 - c.back.v * 0.5 - c.flapAngle(t, 6, 1.4) * 0.04;
    _p.z += rise * 0.28;
    c.head.lerp(_p, 1 - Math.exp(-dt * 6));
    const yaw = aimHead(c, PI, 1.0, 0.02 - rise * 0.05 + c.pitch.v, dt);
    head.position.copy(c.head); head.quaternion.copy(c.quat);
    jaw.rotation.x = Math.max(0, c.jaw.v) * 0.55;
    eyeM.uniforms.uLid.value = c.lids();
    eyeM.uniforms.uGaze.value.set(clamp(yaw * 0.1, -0.1, 0.1), 0);
    heat.value = 0;
    hb.set(0, -0.10, -0.50).applyQuaternion(c.quat).add(c.head);
    back.set(0, -0.35, -1).applyQuaternion(c.quat);
    c1.copy(A0); c1.y += 0.34 + rise * 0.45; c1.z -= 0.24;
    c2.copy(hb).addScaledVector(back, 0.42);
    for (let i = 0; i < NN; i++) bez(neck.P[i], A0, c1, c2, hb, i / (NN - 1));
    _s.set(0, 1, 0).applyQuaternion(c.quat);
    neck.update((k, up) => { up.set(0, 0.5, 1).lerp(_s, smooth(k)).normalize(); });
    poseNeck();
    // the tail lies around the haunch and flicks at the tip
    [[0, 0.95, -1.75], [0.25, 0.62, -2.05], [0.85, 0.28, -2.0], [1.25, 0.14, -1.55], [1.42, 0.12, -1.0], [1.46, 0.15, -0.5], [1.48, 0.28, -0.1]].forEach(([x, y, z], i) => {
      toW(x, y, z, tailPts[i]);
      const w = (i / 6) ** 3; tailPts[i].x += Math.sin(t * 1.3 - i * 0.5) * 0.14 * w; tailPts[i].y += Math.max(0, Math.sin(t * 0.9 - i * 0.4)) * 0.28 * w;
    });
    for (let i = 0; i < TN; i++) tailCurve.getPoint(i / (TN - 1), tail.P[i]);
    tail.update();
    tuft.position.copy(tail.P[TN - 1]);
    tuft.quaternion.setFromUnitVectors(_q.set(0, 0, 1), tail.T[TN - 1]);
    const beat = c.flapAngle(t, 6, 0) * 0.26 + breath * 0.012, late = c.flapAngle(t, 6, 0.8) * 0.36 + Math.sin(t * 1.1 + 0.3) * 0.02;
    const open = clamp(c.wing.v + breath * 0.004 - c.upstroke(t, 6) * 0.12, 0, 1.1);
    for (const w of wings) w.pose(toW(w.k * mix(0.42, 0.52, smooth(open)), 1.45, 0.42), T, S, U, open, beat, late);
  };
  c.update(1 / 60, 0);
  neck.geo.attributes.aAO.array.forEach((_, i, a) => { a[i] = mix(0.55, 1, smooth(Math.floor(i / 27) / 7)); });
  return c;
}

// ================================================================ public
export async function buildGuardians({ scene, fx, camera, sound = () => {} }) {
  const [dp, gp] = await Promise.all([loadSculpt('models/dragon.json'), loadSculpt('models/gryphon.json')]);
  const group = new THREE.Group();
  group.name = 'guardians';
  const dg = new THREE.Group(), gg = new THREE.Group();
  group.add(dg, gg);
  const stone = new THREE.MeshStandardMaterial({ color: 0x2b2930, roughness: 0.72, metalness: 0.1 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xb8934a, roughness: 0.35, metalness: 1 });
  const b = buildDragon(dp, dg), w = buildGryphon(gp, gg, stone, gold);
  // their own light, so they read against the dark hall without brightening the board
  const lb = new THREE.PointLight(0xff7a3a, 26, 9, 1.7), lw = new THREE.PointLight(0xffe2b8, 15, 7, 1.7);
  lb.position.set(-1.2, 3.4, -6.4); lw.position.set(1.4, 3.4, 6.6);
  group.add(lb, lw);
  scene.add(group);
  const beasts = { b, w };
  const col = (hex, s) => new THREE.Color(hex).multiplyScalar(s);
  const hot = col(0xffc060, 2.6), red = col(0xff2a00, 1), gold1 = col(0xfff0c8, 2.2), gold2 = col(0xffb040, 0.6), blue = col(0xbfe0ff, 1.6);
  const mouth = V(), dir = V(), v = V();
  // breath: fire for the dragon, a gust of light for the gryphon; always over the players' heads
  function exhale(side, dur, power) {
    const c = beasts[side];
    let left = dur;
    fx.run((dt) => {
      left -= dt;
      c.mouth.getWorldPosition(mouth);
      dir.set(0, side === 'b' ? 0.75 : 0.55, 1).normalize().applyQuaternion(c.quat);
      const n = Math.round(rnd(0.6, 1.4) * 260 * power * dt);
      for (let i = 0; i < n; i++) {
        v.copy(dir).multiplyScalar(rnd(2.6, 5.2) * (0.6 + power * 0.4)); v.x += rnd(-0.7, 0.7); v.y += rnd(-0.3, 0.7); v.z += rnd(-0.5, 0.5);
        if (side === 'b') fx.glow.spawn(mouth, v, hot, red, rnd(0.08, 0.16), rnd(0.35, 0.7), rnd(0.4, 0.85), -1.6, 1.1);
        else fx.glow.spawn(mouth, v, i % 3 ? gold1 : blue, gold2, rnd(0.03, 0.08), 0.01, rnd(0.6, 1.2), -0.5, 1.2);
      }
      if (side === 'b' && Math.random() < 0.5) fx.smoke.spawn(mouth, v.multiplyScalar(0.4), col(0x1a1214, 1), col(0x1a1214, 1), 0.3, 1.0, 1.6, -0.5, 0.8);
      return left > 0;
    });
  }
  const api = {
    group, beasts, enabled: true, dragonParts: dp,
    setEnabled(on) { api.enabled = on; group.visible = on; },
    look(p) { b.look(p); w.look(p); },
    // kind: 'hunt' (its army took a strong piece), 'loss', 'check', 'roar' (a queen falls), 'win', 'lose', 'rest'
    react(side, kind) {
      if (!api.enabled) return;
      const c = beasts[side], foe = side === 'b' ? 'dragon' : 'gryphon';
      if (kind === 'rest') { c.jobs = []; c.rise.goal = 0; c.wing.goal = 0; c.jaw.goal = 0; c.lid.goal = 0.15; c.heat.goal = 0.35; c.back.goal = 0; c.pitch.goal = 0; c.flap = Math.min(c.flap, 0.8); return; }
      if (kind === 'greet') { // on the title screen: up on its feet, looking at the player
        c.jobs = []; c.rise.goal = side === 'b' ? 1 : 0.8; c.wing.goal = side === 'b' ? 0.9 : 0.8; c.lid.goal = 0; c.heat.goal = 1; c.jaw.goal = side === 'b' ? 0.12 : 0; c.back.goal = 0; c.pitch.goal = 0;
        return;
      }
      if (kind === 'hunt') c.play([[0, () => { c.heat.goal = 0.9; c.rise.goal = 0.18; c.lid.goal = 0.3; }], [0.25, () => { c.jaw.goal = 0.45; sound(`${foe}Growl`); }], [1.1, () => { c.jaw.goal = 0; }], [2.4, () => { c.heat.goal = 0.35; c.rise.goal = 0; c.lid.goal = 0.15; }]]);
      else if (kind === 'loss') c.play([[0, () => { c.rise.goal = 0.12; c.back.goal = 0.35; c.lid.goal = 0; }], [0.5, () => { c.pitch.goal = 0.16; }], [1.8, () => { c.pitch.goal = 0; c.back.goal = 0; c.rise.goal = 0; c.lid.goal = 0.15; }]]);
      else if (kind === 'check') c.play([[0, () => { c.rise.goal = 0.42; c.heat.goal = 0.95; c.lid.goal = 0; c.wing.goal = 0.10; }], [2.2, () => { c.rise.goal = 0; c.heat.goal = 0.35; c.wing.goal = 0; c.lid.goal = 0.15; }]]);
      else if (kind === 'roar') c.play([
        [0, () => { c.rise.goal = 0.55; c.back.goal = 0.4; c.heat.goal = 1.2; c.lid.goal = 0; }],
        [0.55, () => { c.back.goal = -0.1; c.jaw.goal = 1; c.pitch.goal = side === 'b' ? -0.3 : -0.42; c.wing.goal = 0.34; sound(`${foe}Roar`); }],
        [0.7, () => exhale(side, 0.9, 0.7)],
        [2.0, () => { c.jaw.goal = 0; c.pitch.goal = 0; }], [2.9, () => { c.rise.goal = 0; c.wing.goal = 0; c.heat.goal = 0.35; c.lid.goal = 0.15; }]]);
      else if (kind === 'win') c.play([
        [0, () => { c.rise.goal = -0.05; c.back.goal = 0.35; c.heat.goal = 1.5; c.lid.goal = 0; }], // gathers itself, then rises
        [0.22, () => { c.rise.goal = 1; c.wing.goal = 1; }], [0.75, () => { c.flap = 3.4; }],
        [0.9, () => { c.back.goal = -0.1; c.jaw.goal = 1.1; c.pitch.goal = side === 'b' ? -0.38 : -0.5; sound(`${foe}Roar`, 1); }],
        [1.05, () => exhale(side, 1.8, 1.2)],
        [3.1, () => { c.jaw.goal = 0; c.pitch.goal = 0; }], [5.2, () => { c.rise.goal = 0.5; c.wing.goal = 0.8; c.heat.goal = 0.6; }]]);
      else if (kind === 'lose') c.play([
        [0, () => { c.rise.goal = 0.3; c.back.goal = 0.4; c.lid.goal = 0; c.jaw.goal = 0.22; c.wing.goal = 0.12; }], // flinches, then sinks
        [0.9, () => { c.jaw.goal = 0; c.back.goal = 0; c.wing.goal = 0; c.rise.goal = side === 'b' ? 0.04 : -0.3; c.pitch.goal = side === 'b' ? 0.08 : 0.28; c.heat.goal = 0.05; }],
        [1.8, () => { c.lid.goal = 0.95; c.rise.goal = side === 'b' ? -0.02 : -0.35; }]]);
    },
    update(dt, t) {
      if (!api.enabled) return;
      b.update(dt, t); w.update(dt, t);
      lb.intensity = 22 + 26 * clamp(b.heat.v, 0, 1.5) + Math.sin(t * 9) * 0.8;
      lw.intensity = 14 + 10 * clamp(w.rise.v);
      // a low camera behind an army looks through its guardian: fade it away
      const p = camera.position, fades = (z) => {
        const inX = smooth((4.6 - Math.abs(p.x)) / 1.6), depth = smooth((p.z * z - 5.2) / 1.6), low = smooth((4.4 - p.y) / 1.2);
        return inX * depth * low;
      };
      fade.b.value = fades(-1); fade.w.value = fades(1);
      dg.visible = fade.b.value < 0.98; gg.visible = fade.w.value < 0.98;
    },
  };
  return api;
}
void ease;
