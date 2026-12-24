// Breaking pieces apart. A piece's model is cut into chunks once per type and kept; when it shatters,
// the chunks are moved on the graphics card from a small table of positions and turns. A whole
// broken piece costs about as much to draw as the piece did, and nothing is built at the moment of
// the blow.
import * as THREE from 'three';
import { shadowMaterial, shadowFor } from './batch.js';

const rand = (a, b) => a + Math.random() * (b - a);

// two texels per chunk: its turn (quaternion), then its shift and size
function chunkTable(n) {
  const tex = new THREE.DataTexture(new Float32Array(n * 8), 2, n, THREE.RGBAFormat, THREE.FloatType);
  for (let i = 0; i < n; i++) { tex.image.data[i * 8 + 3] = 1; tex.image.data[i * 8 + 7] = 1; }
  tex.needsUpdate = true;
  return tex;
}
const STILL = chunkTable(1); // "nothing has moved": a whole piece drawn with a breakable material

const PARS = /* glsl */`
attribute float chunk;
uniform highp sampler2D uChunks;
vec3 chunkTurn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;
const MOVE = /* glsl */`
  vec4 chunkQ = texelFetch(uChunks, ivec2(0, int(chunk + 0.5)), 0);
  vec4 chunkP = texelFetch(uChunks, ivec2(1, int(chunk + 0.5)), 0);
`;
const PROJECT = /* glsl */`
  vec4 chunkWorld = modelMatrix * vec4(transformed, 1.0);
  chunkWorld.xyz = chunkTurn(chunkQ, chunkWorld.xyz * chunkP.w) + chunkP.xyz;
  vec4 mvPosition = viewMatrix * chunkWorld;
  gl_Position = projectionMatrix * mvPosition;
`;
const tables = new WeakMap(); // breakable material -> { table, plain (the material it copies) }
function addChunks(mat, table, plain = mat) {
  const prev = plain.onBeforeCompile, key = plain.customProgramCacheKey();
  tables.set(mat, { table, plain });
  mat.onBeforeCompile = (sh, r) => {
    prev.call(plain, sh, r);
    sh.uniforms.uChunks = table;
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', PARS + 'void main() {\n' + MOVE)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
  transformedNormal = mat3(viewMatrix) * chunkTurn(chunkQ, transpose(mat3(viewMatrix)) * transformedNormal);`)
      .replace('#include <project_vertex>', PROJECT)
      .replace('#include <worldpos_vertex>', `#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = chunkWorld;
#endif`);
  };
  mat.customProgramCacheKey = () => key + '|chunks';
}

// A copy of a piece's material that can fade, darken or break apart. Every such copy (dying,
// defeated and ghost pieces, rubble) uses the same shader, prepared while the game loads.
export function breakable(src) {
  const m = src.clone();
  m.transparent = true;
  if (!m.isShaderMaterial) addChunks(m, { value: STILL }, tables.has(src) ? tables.get(src).plain : src);
  return m;
}
// the same, one copy per material, put on every mesh of a piece; returns the copies
export function makeBreakable(obj) {
  const copies = new Map();
  obj.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    let m = copies.get(o.material);
    if (!m) {
      m = breakable(o.material);
      m.userData.temp = true;
      copies.set(o.material, m);
    }
    o.material = m;
    o.customDepthMaterial = breakableShadow(m);
  });
  return [...copies.values()];
}
// their shadows, one material for single-sided parts and one for double-sided
function chunkShadow(table) {
  return [shadowMaterial(), shadowMaterial(THREE.DoubleSide)].map((m) => { addChunks(m, table); return m; });
}
const wholeShadow = chunkShadow({ value: STILL }); // for a breakable piece still in one piece
export const breakableShadow = (mat) => shadowFor(mat, wholeShadow);

// ---------------------------------------------------------------- cutting a model
// Every triangle goes to the cell of a coarse, slightly warped 3D grid its centre falls in.
const CELL = 0.15;
const cuts = new Map(); // piece type and army -> { parts, n, reach }
const solid = (o) => o.isMesh && !Array.isArray(o.material) && !o.material.isShaderMaterial && o.material.blending !== THREE.AdditiveBlending;

function cutGeometry(g, toPiece, cellOf, meshNo, spots) {
  const pos = g.attributes.position, idx = g.index;
  const nT = (idx ? idx.count : pos.count) / 3;
  const names = Object.keys(g.attributes);
  const from = [], chunk = [], index = new Uint32Array(nT * 3);
  const seen = new Map(); // (vertex, chunk) -> new vertex: only vertices on a cut are doubled
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], c = new THREE.Vector3();
  for (let t = 0; t < nT; t++) {
    c.set(0, 0, 0);
    for (let k = 0; k < 3; k++) c.add(v[k].fromBufferAttribute(pos, idx ? idx.getX(t * 3 + k) : t * 3 + k));
    c.multiplyScalar(1 / 3);
    const lx = c.x, ly = c.y, lz = c.z;
    const id = cellOf(c.applyMatrix4(toPiece));
    const key = meshNo * 4096 + id;
    let s = spots.get(key);
    if (!s) spots.set(key, s = { mesh: meshNo, id, x: 0, y: 0, z: 0, n: 0 });
    s.x += lx; s.y += ly; s.z += lz; s.n++;
    for (let k = 0; k < 3; k++) {
      const a = idx ? idx.getX(t * 3 + k) : t * 3 + k, ka = a * 4096 + id;
      let to = seen.get(ka);
      if (to === undefined) { to = from.length; from.push(a); chunk.push(id); seen.set(ka, to); }
      index[t * 3 + k] = to;
    }
  }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const a = g.attributes[name], sz = a.itemSize;
    if (a.isInterleavedBufferAttribute) continue;
    const data = new a.array.constructor(from.length * sz);
    for (let i = 0; i < from.length; i++) for (let q = 0; q < sz; q++) data[i * sz + q] = a.array[from[i] * sz + q];
    out.setAttribute(name, new THREE.BufferAttribute(data, sz, a.normalized));
  }
  out.setAttribute('chunk', new THREE.BufferAttribute(new Float32Array(chunk), 1));
  out.setIndex(new THREE.BufferAttribute(from.length < 65536 ? new Uint16Array(index) : index, 1));
  out.userData.shared = true;
  return out;
}

// Cut a piece's model (or fetch the finished cut). `obj` may be in any pose.
export function cutPiece(obj) {
  const key = obj.userData.color + obj.userData.type;
  const done = cuts.get(key);
  if (done) return done;
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  const ids = new Map(), spots = new Map(), parts = [];
  const cellOf = (p) => {
    const x = p.x + Math.sin(p.y * 17 + p.z * 9) * 0.03, z = p.z + Math.sin(p.y * 14 + p.x * 11 + 2) * 0.03;
    const y = p.y + Math.sin(p.x * 16 + p.z * 13 + 1) * 0.04;
    const k = ((Math.floor(x / CELL + 0.37) + 64) * 128 + Math.floor(y / (CELL * 1.25) + 0.11) + 64) * 128 + Math.floor(z / CELL + 0.19) + 64;
    let id = ids.get(k);
    if (id === undefined) ids.set(k, id = ids.size);
    return id;
  };
  let no = 0;
  obj.traverse((o) => {
    if (!solid(o)) return;
    parts.push(cutGeometry(o.geometry, m.multiplyMatrices(inv, o.matrixWorld), cellOf, no++, spots));
  });
  const cut = { parts, n: ids.size, spots: [...spots.values()] };
  for (const s of cut.spots) { s.x /= s.n; s.y /= s.n; s.z /= s.n; }
  cuts.set(key, cut);
  return cut;
}

// ---------------------------------------------------------------- flying chunks
const _q = new THREE.Quaternion(), _axis = new THREE.Vector3(), _c = new THREE.Vector3();
class Chunks {
  constructor(n) {
    this.n = n;
    this.table = { value: chunkTable(n) };
    const f = (k) => new Float32Array(n * k);
    this.home = f(3); this.pos = f(3); this.vel = f(3); this.axis = f(3);
    this.angle = f(1); this.spin = f(1); this.floor = f(1); this.end = f(1); this.size = f(1).fill(1);
    this.bounced = new Uint8Array(n);
    this.t = 0;
  }
  launch(i, x, y, z, vx, vy, vz, spin, floor, end) {
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    _axis.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().toArray(this.axis, k);
    this.spin[i] = spin; this.floor[i] = floor; this.end[i] = end;
  }
  // returns false when every chunk is gone
  step(dt, onLand) {
    this.t += dt;
    const { pos, vel, axis, home } = this, d = this.table.value.image.data;
    let alive = false;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, o = i * 8;
      // each chunk shrinks into the floor in its own time
      const left = Math.min(1, Math.max(0, (this.end[i] - this.t) / 0.4));
      if (left <= 0) { d[o + 7] = 0; continue; }
      alive = true;
      vel[k + 1] -= 11 * dt;
      pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      const fl = this.floor[i];
      if (pos[k + 1] < fl && vel[k + 1] < 0) {
        pos[k + 1] = fl;
        if (!this.bounced[i] && onLand) onLand(pos[k], pos[k + 2]);
        this.bounced[i] = 1;
        vel[k + 1] *= vel[k + 1] < -0.7 ? -0.32 : 0;
        vel[k] *= 0.55; vel[k + 2] *= 0.55;
        this.spin[i] *= 0.45;
      }
      this.angle[i] += this.spin[i] * dt;
      const s = left * this.size[i];
      _q.setFromAxisAngle(_axis.fromArray(axis, k), this.angle[i]);
      _c.set(home[k], home[k + 1], home[k + 2]).multiplyScalar(s).applyQuaternion(_q);
      d[o] = _q.x; d[o + 1] = _q.y; d[o + 2] = _q.z; d[o + 3] = _q.w;
      d[o + 4] = pos[k] - _c.x; d[o + 5] = pos[k + 1] - _c.y - fl * (1 - left); d[o + 6] = pos[k + 2] - _c.z; d[o + 7] = s;
    }
    this.table.value.needsUpdate = true;
    return alive;
  }
}

// Shatter a piece whose meshes already wear breakable copies (see makeBreakable). The chunks take
// those copies over and free them when the last chunk is gone; the promise resolves then.
export function shatter(fx, obj, { dir, power = 1, force = 1, cooling = false }) {
  const cut = cutPiece(obj);
  obj.updateMatrixWorld(true);
  const src = [];
  obj.traverse((o) => { if (solid(o)) src.push(o); });
  const C = new Chunks(cut.n), group = new THREE.Group(), mats = new Set();
  const depth = chunkShadow(C.table);
  src.forEach((o, i) => {
    const mat = o.material;
    mats.add(mat);
    const m = new THREE.Mesh(cut.parts[i], mat);
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    m.castShadow = o.castShadow;
    m.receiveShadow = o.receiveShadow;
    m.customDepthMaterial = shadowFor(mat, depth);
    m.frustumCulled = false;
    m.visible = o.visible;
    group.add(m);
  });
  for (const m of mats) {
    m.userData.temp = false; // now ours to free
    tables.get(m).table.value = C.table.value;
    m.depthWrite = true;
    m.opacity = 1;
  }
  // where each chunk is right now, in the pose the piece died in
  const w = new Float32Array(cut.n);
  for (const s of cut.spots) {
    _c.set(s.x, s.y, s.z).applyMatrix4(src[s.mesh].matrixWorld);
    w[s.id] += s.n;
    for (let k = 0; k < 3; k++) C.home[s.id * 3 + k] += _c.getComponent(k) * s.n;
  }
  const cx = obj.position.x, cy = 0.4, cz = obj.position.z, out = new THREE.Vector3();
  for (let i = 0; i < cut.n; i++) {
    const k = i * 3;
    for (let q = 0; q < 3; q++) C.home[k + q] /= w[i];
    const x = C.home[k], y = C.home[k + 1], z = C.home[k + 2];
    // outward from the blow, pushed along the attack, thrown upward; bigger lumps fly less far
    out.set(x - cx, (y - cy) * 0.5, z - cz);
    if (out.lengthSq() < 1e-4) out.set(rand(-1, 1), 0, rand(-1, 1));
    out.normalize().multiplyScalar(rand(0.8, 2.6) * force).addScaledVector(dir, rand(1.2, 2.8) * power * force);
    out.y += rand(1.6, 4.2) * force * (0.6 + Math.max(0, y));
    C.launch(i, x, y, z, out.x, out.y, out.z, rand(4, 18) * Math.min(1.2, 0.4 + force), rand(0.02, 0.05), rand(1.5, 2.6));
  }
  C.step(0);
  fx.scene.add(group);
  const puff = new THREE.Vector3();
  let puffs = 0;
  return new Promise((resolve) => {
    fx.run((dt) => {
      const alive = C.step(dt, (x, z) => {
        if (puffs > 40 || Math.random() > 0.3) return;
        puffs++;
        fx.burst(puff.set(x, 0.04, z), { count: 3, speed: 0.6, flat: true, smoke: true, color: 0x6a6070, bright: 0.7, size: 0.1, size1: 0.25, life: 0.5, drag: 3 });
      });
      if (cooling) for (const m of mats) if (m.emissive) m.emissiveIntensity *= Math.pow(0.12, dt); // embers going out
      if (alive) return true;
      fx.scene.remove(group);
      for (const m of mats) m.dispose();
      for (const m of depth) m.dispose();
      C.table.value.dispose();
      resolve();
      return false;
    });
  });
}

// ---------------------------------------------------------------- loose stone chips
const CHIPS = 32;
let chipGeo = null;
export function chipGeometry() {
  if (chipGeo) return chipGeo;
  const P = [], N = [], A = [], I = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < CHIPS; i++) {
    const g = new THREE.TetrahedronGeometry(0.06), p = g.attributes.position;
    const sx = rand(0.6, 1.4), sy = rand(0.5, 1.1), sz = rand(0.6, 1.4);
    for (let t = 0; t < p.count; t += 3) {
      const v = [0, 1, 2].map((k) => new THREE.Vector3(p.getX(t + k) * sx, p.getY(t + k) * sy, p.getZ(t + k) * sz));
      a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0])).normalize();
      for (const q of v) { P.push(q.x, q.y, q.z); N.push(a.x, a.y, a.z); A.push(1); I.push(i); }
    }
    g.dispose();
  }
  chipGeo = new THREE.BufferGeometry();
  chipGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  chipGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  chipGeo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(I.length * 2), 2));
  chipGeo.setAttribute('ao', new THREE.Float32BufferAttribute(A, 1));
  chipGeo.setAttribute('chunk', new THREE.Float32BufferAttribute(I, 1));
  return chipGeo;
}
export function chips(fx, pos, material, dir, count = 14, power = 1) {
  const n = Math.min(CHIPS, count), C = new Chunks(CHIPS);
  const mat = breakable(material), depth = chunkShadow(C.table);
  tables.get(mat).table.value = C.table.value;
  const m = new THREE.Mesh(chipGeometry(), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  m.customDepthMaterial = depth[0];
  m.frustumCulled = false;
  for (let i = 0; i < n; i++) {
    C.size[i] = rand(0.5, 1.4);
    C.launch(i, pos.x + rand(-0.15, 0.15), pos.y + rand(0, 0.5), pos.z + rand(-0.15, 0.15),
      rand(-2.4, 2.4) * power + dir.x * 1.5 * power, rand(1.5, 3.9) * power, rand(-2.4, 2.4) * power + dir.z * 1.5 * power,
      rand(6, 18), 0.025, rand(1.2, 1.9));
  }
  C.step(0);
  fx.scene.add(m);
  fx.run((dt) => {
    if (C.step(dt)) return true;
    fx.scene.remove(m);
    mat.dispose(); depth.forEach((d) => d.dispose()); C.table.value.dispose();
    return false;
  });
}
