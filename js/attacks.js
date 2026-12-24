// Move / attack / death choreography.
import * as THREE from 'three';
import { ease, rand } from './effects.js';
import { sfx } from './audio.js';
import { secondStyles, secondWarm } from './attacks2.js';
import { breakable, makeBreakable, shatter, chips, cutPiece, chipGeometry, breakableShadow } from './debris.js';

const PI = Math.PI;
export const PAL = {
  w: { main: 0xffd27a, hot: 0xfff3cf, alt: 0xbfe0ff },
  b: { main: 0xff4a1a, hot: 0xffc46a, alt: 0xa24dff },
};
export const defaultYaw = (c) => (c === 'w' ? PI : 0);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const wpos = (o) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(new THREE.Vector3()); };
const col = (hex, s = 1) => new THREE.Color(hex).multiplyScalar(s);

function turn(fx, obj, yaw, dur = 0.22) {
  const a0 = obj.rotation.y;
  let d = yaw - a0;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) < 0.01) return Promise.resolve();
  return fx.tween(dur, (e) => { obj.rotation.y = a0 + d * e; });
}
function glide(fx, obj, to, { arc, dur } = {}) {
  const from = obj.position.clone();
  const dist = from.distanceTo(to);
  dur = dur ?? 0.25 + dist * 0.09;
  const h = arc ?? Math.min(0.18, dist * 0.08);
  return fx.tween(dur, (e) => {
    obj.position.lerpVectors(from, to, e);
    obj.position.y = from.y + (to.y - from.y) * e + Math.sin(PI * e) * h;
  }, ease.travel);
}
function tilt(fx, ud, to, dur, e = ease.inOut) {
  const f = ud.fig, a0 = f.rotation.x;
  return fx.tween(dur, (k) => { f.rotation.x = a0 + (to - a0) * k; }, e);
}
function lift(fx, ud, to, dur, e = ease.inOut) {
  const a0 = ud.lift || 0;
  return fx.tween(dur, (k) => { ud.lift = a0 + (to - a0) * k; }, e);
}
function dust(fx, pos, color) {
  fx.burst(pos.clone().setY(0.06), { count: 14, speed: 1.4, flat: true, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.18, size1: 0.4, life: 0.7, drag: 3 });
  fx.burst(pos.clone().setY(0.08), { count: 10, speed: 1.6, flat: true, color: PAL[color].main, size: 0.06, life: 0.5, drag: 2 });
}
// A knight's landing kicks up a ring of dust that rolls outward over the squares, with grit
// hopping out of it
function landingDust(fx, pos, power = 1) {
  const v = new THREE.Vector3(), p = new THREE.Vector3();
  const c0 = col(0xb0a69c, 1.0), c1 = col(0x7a7078, 0.6);
  const n = Math.round(36 * power);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + rand(-0.08, 0.08);
    const sp = rand(1.6, 2.3) * power;
    v.set(Math.cos(a) * sp, rand(0.05, 0.25), Math.sin(a) * sp);
    p.set(pos.x + Math.cos(a) * 0.18, 0.06, pos.z + Math.sin(a) * 0.18);
    fx.smoke.spawn(p, v, c0, c1, rand(0.18, 0.26), rand(0.5, 0.7), rand(0.8, 1.1), -0.1, 3.2);
  }
  fx.burst(pos.clone().setY(0.05), { count: Math.round(14 * power), speed: 1.3, up: 1.8, color: 0x9a8a78, bright: 0.9, size: 0.035, size1: 0.02, life: 0.6, gravity: 7, drag: 0.6 });
}

// particles converge on a point (charging up)
function converge(fx, getPos, color, dur, radius = 0.7, rate = 160) {
  const c = col(color, 3), p = new THREE.Vector3(), v = new THREE.Vector3();
  return fx.during(dur, (dt) => {
    const target = getPos();
    const n = Math.max(1, Math.round(rate * dt));
    for (let i = 0; i < n; i++) {
      p.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(radius * rand(0.7, 1.2)).add(target);
      v.copy(target).sub(p).divideScalar(0.28);
      fx.glow.spawn(p, v, c, c, 0.04, 0.09, 0.28, 0, 0);
    }
  });
}

// ---------------------------------------------------------------- death
function samplePoints(obj, n) {
  obj.updateMatrixWorld(true);
  const meshes = [];
  obj.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const out = [];
  for (let i = 0; i < n; i++) {
    const m = meshes[(Math.random() * meshes.length) | 0];
    const pa = m.geometry.attributes.position;
    out.push(new THREE.Vector3().fromBufferAttribute(pa, (Math.random() * pa.count) | 0).applyMatrix4(m.matrixWorld));
  }
  return out;
}
// Get everything a capture needs ready while the game loads, so the first blow doesn't stall: the
// breakable copies of every piece material, rubble, cracks and the light effects. They are drawn
// for a few frames hidden under the board, then dropped (the renderer keeps the compiled shaders,
// see pinPrograms in scene.js). After that the piece models are cut into chunks, one at a time.
export function warmEffects(fx, roots) {
  const group = new THREE.Group();
  group.position.set(0, -2.5, 0); // under the board: drawn, but never seen
  group.scale.setScalar(0.01);
  const add = (o) => {
    o.frustumCulled = false;
    group.add(o);
    return o;
  };
  const mats = new Map(), kinds = new Map();
  for (const root of roots) {
    kinds.set(root.userData.color + root.userData.type, root);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry || Array.isArray(o.material) || mats.has(o.material)) return;
      const m = breakable(o.material);
      mats.set(o.material, m);
      const w = add(new THREE.Mesh(o.geometry, m));
      w.castShadow = true;
      w.customDepthMaterial = breakableShadow(m);
    });
  }
  const stone = breakable(STONE), extra = [...fx.warmObjects(), ...secondWarm()];
  const chip = add(new THREE.Mesh(chipGeometry(), stone));
  chip.castShadow = true;
  chip.customDepthMaterial = breakableShadow(stone);
  for (const o of extra) add(o);
  fx.scene.add(group);
  let frames = 0;
  const todo = [...kinds.values()];
  fx.run(() => {
    frames++;
    if (frames === 3) {
      // (one slash and one beam material are kept: their shaders are forgotten with the last copy)
      for (const o of extra) { o.geometry.dispose(); if (!o.material.isShaderMaterial && !o.material.isMeshStandardMaterial) o.material.dispose(); }
      group.clear();
    }
    if (frames < 20 || frames % 8) return true;
    // one model every few frames; drawing it once also sends it to the graphics card
    group.clear();
    const o = todo.pop();
    if (o) {
      const mat = mats.values().next().value;
      for (const g of cutPiece(o).parts) add(new THREE.Mesh(g, mat));
      return true;
    }
    fx.scene.remove(group);
    for (const m of mats.values()) m.dispose();
    stone.dispose();
    return false;
  });
}

// How hard each attacker hits (scales flashes, shake, hit-stop, debris and fragment speed)
export const FORCE = { p: 0.85, n: 1.15, b: 1.1, r: 1.35, q: 1.5, k: 1.7 };
const STONE = new THREE.MeshStandardMaterial({ color: 0x5a5560, roughness: 0.9, flatShading: true });
const LAVA_STONE = new THREE.MeshStandardMaterial({ color: 0x2a2024, roughness: 0.8, flatShading: true, emissive: 0x501000 });

// The moment a blow lands: hit-stop, one flash of light, one ring of sparks, a roll of dust, floor
// cracks and stone chips torn from the board. Scaled by `force`. Attack styles leave all of this
// to smash and only add what is their own.
function smash(ctx, pos, color, force = 1) {
  const { fx } = ctx;
  const ground = pos.clone().setY(0.05);
  if (ctx.actionCam && ctx.actionCam.punch) ctx.actionCam.punch(force);
  fx.hitstop(0.05 + 0.045 * force);
  fx.screenFlash(pos.clone().setY(0.45), color, 0.1 + 0.14 * force, 0.24 + 0.08 * force);
  fx.flash(pos.clone().setY(0.7), color, 40 * force, 0.6);
  fx.shake(0.12 + 0.16 * force);
  fx.shockwave(pos, color, 1.6 + 1.2 * force, 0.55);
  fx.cracks(pos, color, 0.9 + 0.55 * force);
  // dust wall rolling outward along the floor
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * PI * 2 + rand(-0.08, 0.08);
    const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    fx.smoke.spawn(ground.clone().addScaledVector(d, 0.2), d.multiplyScalar(rand(1.4, 2.4) * force).setY(rand(0.2, 0.6)),
      new THREE.Color(0x9a909e), new THREE.Color(0x5a5460), rand(0.16, 0.24), rand(0.4, 0.6), rand(0.55, 0.85), -0.2, 3.5);
  }
  fx.burst(ground, { count: Math.round(50 * force), speed: 4 * force, up: 2.5, color, color2: 0xffffff, size: 0.07, size1: 0.01, life: 0.7, gravity: 6, drag: 0.8 });
  chips(fx, ground, STONE, new THREE.Vector3(), Math.round(8 + 8 * force), 0.8 + 0.3 * force);
  sfx.impact(0.8 + 0.5 * force);
  if (ctx.pieces) flinchAround(ctx, pos, force);
}

// Bystanders: pieces near a blow lean away from it, wobble back upright and get dusted
function flinchAround(ctx, pos, force) {
  const { fx } = ctx, R = 1.75;
  for (const o of ctx.pieces.values()) {
    const ud = o.userData;
    if (ud.busy || ud.dying || ud.flinch || !o.visible || !o.parent) continue;
    const dx = o.position.x - pos.x, dz = o.position.z - pos.z, dist = Math.hypot(dx, dz);
    if (dist < 0.3 || dist > R) continue;
    // the blast direction in the piece's own frame (it is turned by its yaw)
    const c = Math.cos(-o.rotation.y), s = Math.sin(-o.rotation.y);
    const lx = (dx * c - dz * s) / dist, lz = (dx * s + dz * c) / dist;
    const amt = 0.2 * Math.min(1.6, force) * (1 - dist / R) + 0.04;
    const f = ud.fig;
    ud.flinch = true;
    fx.burst(o.position.clone().setY(0.06), { count: 6, speed: 0.6, flat: true, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.1, size1: 0.25, life: 0.5, drag: 3 });
    fx.wait(dist * 0.04).then(() => fx.tween(0.75, (_e, k) => {
      if (ud.busy) return;
      const env = k < 0.1 ? k / 0.1 : Math.exp(-(k - 0.1) * 6) * Math.cos((k - 0.1) * 16);
      f.rotation.x = lz * amt * env;
      f.rotation.z = -lx * amt * env;
    }, ease.linear)).then(() => {
      if (!ud.busy) { f.rotation.x = 0; f.rotation.z = 0; }
      ud.flinch = false;
    });
  }
}

export async function kill(ctx, obj, { dir, power = 1, style = 'shatter' }) {
  const { fx } = ctx;
  const ud = obj.userData;
  ud.busy = true;
  ud.dying = true;
  ud.fig.rotation.z = 0;
  const mats = makeBreakable(obj);
  const d = dir.clone().setY(0).normalize();
  const axis = new THREE.Vector3(d.z, 0, -d.x);
  const q0 = obj.quaternion.clone(), p0 = obj.position.clone(), qa = new THREE.Quaternion();
  const center = p0.clone().setY(0.45);
  const force = ctx.force ?? 1;
  const blowColor = ctx.attackColor ? PAL[ctx.attackColor].main : 0xffffff;
  smash(ctx, p0, blowColor, force);

  if (style === 'burn') {
    for (const m of mats) if (m.emissive) { m.userData.e0 = m.emissive.clone(); }
    fx.tween(0.5, (e, _k, dt) => {
      const darkFactor = Math.pow(0.16, dt || 0.016);
      for (const m of mats) {
        if (!m.emissive) continue;
        m.emissive.copy(m.userData.e0).lerp(new THREE.Color(0xff5a10), e);
        m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.9 * e);
        m.color.multiplyScalar(darkFactor);
      }
    });
    fx.during(1.0, (dt) => fx.burst(center, { count: Math.round(220 * dt), radius: 0.25, speed: 0.6, up: 2.5, color: 0xffb040, color2: 0xff2000, size: 0.16, size1: 0.02, life: 0.7, drag: 1 }));
  }

  if (style === 'smite') {
    await fx.tween(0.45, (e, _k, dt) => {
      obj.position.copy(p0).setY(0.6 * e);
      obj.rotation.y += 15 * (dt || 0.016);
    }, ease.out);
  } else if (style !== 'burn') {
    // knocked off its feet: hurled back, lifted and spun over before breaking apart
    await fx.tween(0.22, (e) => {
      obj.position.copy(p0).addScaledVector(d, 0.6 * power * force * e);
      obj.position.y = Math.sin(e * PI * 0.8) * 0.35 * power * force;
      obj.quaternion.copy(q0).premultiply(qa.setFromAxisAngle(axis, 1.1 * e * Math.min(power * force, 1.8)));
    }, ease.out);
  }

  if (style === 'smite') return dissolve(ctx, obj, mats);
  if (style === 'burn') return crumble(ctx, obj, d, force);

  sfx.shatter();
  const pts = samplePoints(obj, 90);
  const isHoly = ud.color === 'w';
  for (const p of pts) {
    const v = p.clone().sub(obj.position).setY(0).normalize().multiplyScalar(rand(0.3, 1.4)).addScaledVector(d, power * 0.8);
    if (isHoly) {
      v.y = rand(1, 3.2);
      fx.glow.spawn(p, v, col(0xfff3d0, 3), col(0xffb848, 2), rand(0.05, 0.12), 0.01, rand(0.8, 1.6), -0.3, 1.2);
    } else {
      v.y = rand(0.5, 2.2);
      fx.glow.spawn(p, v, col(style === 'consume' ? 0xff4a3a : 0xff7a2a, 3), col(0x601000, 1), rand(0.05, 0.12), 0.01, rand(0.7, 1.3), -0.5, 1.2);
    }
  }
  if (isHoly) fx.burst(center, { count: 30, speed: 1.4, up: 1.5, color: 0xffffff, color2: 0xffd27a, size: 0.2, size1: 0.02, life: 1.2 });
  fx.burst(center, { count: 26, radius: 0.2, speed: 0.6, up: 1.4, smoke: true, color: isHoly ? 0xb8b0a0 : 0x140c12, bright: 1, size: 0.3, size1: 0.75, life: 1.5, gravity: -0.4, drag: 1 });
  // the model itself breaks apart; the piece is gone as soon as its fragments exist
  const debris = shatter(fx, obj, { dir: d, power: Math.max(0.5, power), force });
  obj.visible = false;
  ctx.removePiece(obj);
  await Promise.race([debris, fx.wait(0.45)]);
}

// Holy deaths: the piece flares white-hot and dissolves upward into motes of light
async function dissolve(ctx, obj, mats) {
  const { fx } = ctx;
  sfx.shatter();
  const hot = new THREE.Color(0xfff3d0), c0 = col(0xfff3d0, 3), c1 = col(0xffb848, 1.5), v = new THREE.Vector3();
  for (const m of mats) m.depthWrite = false;
  fx.burst(obj.position.clone().setY(0.5), { count: 40, speed: 1.2, up: 2, color: 0xffffff, color2: 0xffd27a, size: 0.16, size1: 0.02, life: 1.1 });
  await fx.during(0.8, (dt, k) => {
    obj.position.y += dt * 0.4;
    obj.rotation.y += dt * 5 * (1 - k);
    obj.scale.set(1 - 0.25 * k, 1 + 0.15 * k, 1 - 0.25 * k);
    for (const m of mats) {
      if (m.emissive) { m.emissive.copy(hot); m.emissiveIntensity = 1.2 * Math.min(1, k * 3); }
      m.opacity = 1 - Math.pow(k, 1.4);
    }
    for (const p of samplePoints(obj, Math.round(320 * dt) + 2)) {
      v.set(rand(-0.15, 0.15), rand(0.9, 2.4), rand(-0.15, 0.15));
      fx.glow.spawn(p, v, c0, c1, rand(0.04, 0.09), 0.01, rand(0.6, 1.1), -0.3, 0.8);
    }
  });
  obj.visible = false;
  ctx.removePiece(obj);
}

// Fire deaths: the charred piece slumps, crumbles where it stands and leaves a smouldering ash heap
const ASH = new THREE.Color(0x1c1614);
async function crumble(ctx, obj, d, force) {
  const { fx } = ctx;
  const base = obj.position.clone();
  const embers = { count: 4, radius: 0.25, speed: 0.4, up: 1.5, color: 0xffa040, color2: 0x801000, size: 0.06, size1: 0.01, life: 0.8 };
  await fx.during(0.3, (dt, k) => {
    obj.scale.set(1 + 0.08 * k, 1 - 0.22 * k, 1 + 0.08 * k);
    fx.burst(base.clone().setY(0.3 + 0.3 * Math.random()), embers);
  });
  sfx.shatter();
  // collapse: slow, heavy chunks that fall in place rather than fly
  const debris = shatter(fx, obj, { dir: d, power: 0.15, force: 0.32, cooling: true });
  obj.visible = false;
  ctx.removePiece(obj);
  fx.burst(base.clone().setY(0.35), { count: 20, radius: 0.3, speed: 0.6, up: 0.9, smoke: true, color: 0x3a3230, bright: 1, size: 0.3, size1: 0.8, life: 1.6, gravity: -0.4, drag: 1 });
  ashHeap(fx, base, force);
  await Promise.race([debris, fx.wait(0.45)]);
}
function ashHeap(fx, pos, force = 1) {
  const geo = new THREE.ConeGeometry(0.26 + 0.04 * force, 0.13, 9, 2);
  const pa = geo.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i);
    if (y < 0.06) { pa.setX(i, pa.getX(i) * rand(0.8, 1.15)); pa.setZ(i, pa.getZ(i) * rand(0.8, 1.15)); }
    if (y < -0.06) continue;
    pa.setY(i, y + rand(-0.015, 0.015));
  }
  geo.translate(0, 0.065, 0);
  geo.computeVertexNormals();
  geo.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(pa.count).fill(1), 1));
  const mat = breakable(STONE);
  mat.color.copy(ASH);
  mat.emissive = new THREE.Color(0xff3a00);
  mat.emissiveIntensity = 0.9;
  const heap = new THREE.Mesh(geo, mat);
  heap.position.set(pos.x, 0, pos.z);
  heap.scale.setScalar(0.01);
  heap.receiveShadow = true;
  fx.scene.add(heap);
  let t = 0;
  fx.run((dt) => {
    t += dt;
    heap.scale.set(Math.min(1, t * 2.5), Math.min(1, t * 1.6), Math.min(1, t * 2.5));
    mat.emissiveIntensity = 0.9 * Math.max(0, 1 - t / 2.2) * (0.75 + 0.25 * Math.sin(t * 9));
    if (Math.random() < 0.25 && t < 2) fx.burst(heap.position.clone().setY(0.12), { count: 1, radius: 0.15, speed: 0.2, up: 1.2, color: 0xffa040, color2: 0x801000, size: 0.05, size1: 0.01, life: 0.7 });
    if (t > 2.8) mat.opacity = Math.max(0, 1 - (t - 2.8) / 0.8);
    if (t > 3.6) { fx.scene.remove(heap); geo.dispose(); mat.dispose(); return false; }
  });
}

// ---------------------------------------------------------------- posing helpers
// Attack choreography drives three things on a piece: the weapon arm (shoulder pivot), the wrist
// (weapon pivot) and the body lean (pivoting at the top of the pedestal so feet stay planted).
// `fwd` slides the whole piece toward its target for lunges.
const PED = 0.16;
function setLean(ud, L) {
  const b = ud.body;
  b.rotation.x = L;
  b.position.set(0, PED * (1 - Math.cos(L)), -PED * Math.sin(L));
}
function pose(fx, ud, o = {}, dur = 0.2, e = ease.inOut) {
  const A = ud.arm, W = ud.wrist, f = ud.fig;
  const a0 = A ? A.rotation.x : 0, w0 = W ? W.rotation.x : 0;
  const rest = A ? A.userData.rest : null;
  const z0 = A ? A.position.z : 0, y0 = A ? A.position.y : 0;
  const l0 = ud.body.rotation.x, f0 = f.position.z;
  return fx.tween(dur, (k) => {
    if (A && o.arm !== undefined) {
      A.rotation.x = a0 + (o.arm - a0) * k;
      A.position.z = z0 + (rest.z + (o.dz || 0) - z0) * k;
      A.position.y = y0 + (rest.y + (o.dy || 0) - y0) * k;
    }
    if (W && o.wrist !== undefined) W.rotation.x = w0 + (o.wrist - w0) * k;
    if (o.lean !== undefined) setLean(ud, l0 + (o.lean - l0) * k);
    if (o.fwd !== undefined) f.position.z = f0 + (o.fwd - f0) * k;
  }, e);
}
const REST = { arm: 0, wrist: 0, dz: 0, dy: 0, lean: 0, fwd: 0 };
// glowing ribbon swept by the weapon (sampled between the wrist and the weapon tip)
function trail(fx, ud, color, dur, size = 0.085, life = 0.3) {
  const c0 = col(color, 1.5), c1 = col(color, 0.2);
  const fracs = [0.35, 0.6, 0.8, 1.0];
  const last = fracs.map(() => new THREE.Vector3());
  let first = true;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), zero = new THREE.Vector3();
  return fx.during(dur, () => {
    if (!ud.tip) return;
    b.copy(wpos(ud.tip));
    a.copy(ud.wrist ? wpos(ud.wrist) : wpos(ud.arm || ud.tip));
    fracs.forEach((t, i) => {
      p.lerpVectors(a, b, t);
      if (!first) {
        const n = Math.min(24, Math.max(1, Math.ceil(last[i].distanceTo(p) / 0.025)));
        for (let j = 0; j < n; j++) {
          q.lerpVectors(last[i], p, j / n);
          fx.glow.spawn(q, zero, c0, c1, size * (0.5 + t * 0.6), 0.01, life * (0.6 + 0.4 * t), 0, 0);
        }
      }
      last[i].copy(p);
    });
    first = false;
  });
}
// a spear strike: a straight streak of light driven through the target along the thrust
function pierce(fx, hit, dir, pal) {
  const d = dir.clone().setY(0).normalize();
  const c0 = col(pal.hot, 2.6), c1 = col(pal.main, 0.4), p = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < 46; i++) {
    const t = rand(-0.35, 0.45);
    p.copy(hit).addScaledVector(d, t).add(new THREE.Vector3(rand(-0.015, 0.015), rand(-0.015, 0.015), rand(-0.015, 0.015)));
    v.copy(d).multiplyScalar(rand(1.5, 3.5));
    fx.glow.spawn(p, v, c0, c1, rand(0.03, 0.06), 0.005, rand(0.12, 0.25), 0, 3);
  }
  // a burst of sparks out the far side
  fx.burst(hit.clone().addScaledVector(d, 0.2), { count: 18, speed: 2.4, color: 0xffffff, color2: pal.hot, size: 0.06, size1: 0.01, life: 0.3, drag: 2 });
}
function impact(fx, hit, pal, power = 1) {
  fx.burst(hit, { count: Math.round(36 * power), speed: 4.5 * power, color: pal.main, color2: pal.hot, size: 0.09, life: 0.5, gravity: 5 });
  fx.burst(hit, { count: 16, speed: 1.2, color: 0xffffff, color2: pal.hot, size: 0.2, size1: 0.02, life: 0.25 });
  sfx.impact(0.7 * power);
}

// ---------------------------------------------------------------- gaits (ordinary moves)
// landing squash: the figure compresses and springs back to full height
function settle(fx, ud, amt = 0.1, dur = 0.34) {
  const f = ud.fig;
  return fx.tween(dur, (_e, k) => {
    const s = 1.6 * Math.sin(PI * 2.2 * k) * (1 - k) * (1 - k); // squash, a small rebound, rest
    f.scale.set(1 + amt * 0.5 * s, 1 - amt * s, 1 + amt * 0.5 * s);
  }, ease.linear).then(() => { f.scale.setScalar(1); });
}

// Each piece type walks its own way: pawns hop square by square, towers grind heavily across the
// floor, bishops and queens float, the king strides; anything else keeps the plain glide.
async function gait(ctx, obj, to) {
  const { fx } = ctx, ud = obj.userData, f = ud.fig, pal = PAL[ud.color];
  const from = obj.position.clone();
  const dist = from.distanceTo(to);
  if (dist < 0.05) return;
  const type = ud.type;
  if (type === 'p') {
    const hops = Math.min(3, Math.max(1, Math.round(dist)));
    pose(fx, ud, { lean: 0.12 }, 0.1, ease.out);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < hops; i++) {
      a.lerpVectors(from, to, i / hops);
      b.lerpVectors(from, to, (i + 1) / hops);
      await fx.tween(0.2, (e) => {
        obj.position.lerpVectors(a, b, e);
        obj.position.y = from.y + (to.y - from.y) * ((i + e) / hops) + Math.sin(PI * e) * 0.13;
      }, ease.inOut);
      settle(fx, ud, 0.09, 0.16);
      if (i < hops - 1) await fx.wait(0.05);
    }
    pose(fx, ud, { lean: 0 }, 0.16);
    return;
  }
  if (type === 'r') {
    // brace, then grind across the floor, rocking slightly and kicking up dust, and land with a thud
    await fx.tween(0.14, (e) => { f.scale.set(1 + 0.04 * e, 1 - 0.07 * e, 1 + 0.04 * e); }, ease.out);
    const dur = 0.32 + dist * 0.11;
    let acc = 0;
    // a long slide makes the squares around the tower rattle in their beds
    const rumble = dist >= 2.5 && ctx.tiles ? ctx.tiles : null;
    if (rumble) { for (const t of rumble) t.userData.y0 ??= t.position.y; fx.shake(0.05); }
    await fx.tween(dur, (e, k, dt) => {
      obj.position.lerpVectors(from, to, e);
      obj.position.y = from.y + Math.sin(PI * e) * 0.025;
      if (rumble) {
        const amp = 0.02 * Math.sin(PI * k);
        for (const t of rumble) {
          const w = Math.max(0, 1 - Math.hypot(t.position.x - obj.position.x, t.position.z - obj.position.z) / 1.4);
          t.position.y = t.userData.y0 + (w > 0 ? (Math.random() - 0.5) * amp * w : 0);
          if (w > 0.3 && Math.random() < 0.03) fx.burst(t.position.clone().setY(0.03), { count: 1, radius: 0.3, speed: 0.3, up: 0.6, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.08, size1: 0.2, life: 0.5, drag: 3 });
        }
      }
      const r = Math.max(0, 1 - k * 4);
      f.scale.set(1 + 0.04 * r, 1 - 0.07 * r, 1 + 0.04 * r);
      f.rotation.z = Math.sin(k * PI * 7) * 0.025 * Math.sin(PI * k);
      acc += dt || 0;
      if (acc > 0.045) {
        acc = 0;
        fx.burst(obj.position.clone().setY(0.05), { count: 2, radius: 0.25, speed: 0.5, flat: true, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.12, size1: 0.32, life: 0.55, drag: 3 });
      }
    }, ease.heavy);
    f.rotation.z = 0;
    if (rumble) for (const t of rumble) t.position.y = t.userData.y0;
    fx.shake(rumble ? 0.16 : 0.1);
    dust(fx, to, ud.color);
    // it stops dead: the top carries on for a moment, then rocks back
    fx.tween(0.42, (_e, q) => { f.rotation.x = 0.075 * Math.sin(PI * 2.1 * q) * (1 - q) ** 2; }, ease.linear);
    await settle(fx, ud, 0.1, 0.3);
    return;
  }
  if (type === 'b' || type === 'q') {
    // rise, drift across on a trail of motes, and come down softly
    const H = type === 'q' ? 0.26 : 0.2;
    const c0 = col(pal.hot, 2), c1 = col(pal.main, 0.3), zero = new THREE.Vector3(), p = new THREE.Vector3();
    await fx.tween(0.16, (e) => { obj.position.y = from.y + H * e; }, ease.out);
    const dur = 0.32 + dist * 0.1;
    // a bishop scores its diagonal on the floor: a thin line of light that lingers and fades
    const line = type === 'b' ? { last: from.clone().setY(0.03), c0: col(pal.hot, 1.7), c1: col(pal.main, 0.2) } : null;
    await Promise.all([
      pose(fx, ud, { lean: 0.08 }, dur * 0.4, ease.out),
      fx.tween(dur, (e, k) => {
        obj.position.lerpVectors(from, to, e);
        obj.position.y = from.y + (to.y - from.y) * e + H + Math.sin(k * PI * 2) * 0.025;
        if (line) {
          const cur = p.copy(obj.position).setY(0.03), d = line.last.distanceTo(cur), n = Math.floor(d / 0.035);
          for (let i = 1; i <= n; i++) {
            const q = line.last.clone().lerp(cur, i / n);
            fx.glow.spawn(q, zero, line.c0, line.c1, 0.07, 0.02, 1.6, 0, 0);
          }
          if (n) line.last.copy(cur);
        }
        for (let i = 0; i < 2; i++) {
          p.copy(obj.position).add(new THREE.Vector3(rand(-0.16, 0.16), 0, rand(-0.16, 0.16))).setY(rand(0.08, 0.35));
          fx.glow.spawn(p, zero, c0, c1, rand(0.03, 0.06), 0.005, rand(0.35, 0.6), -0.4, 0);
        }
      }, ease.travel),
    ]);
    await Promise.all([
      pose(fx, ud, { lean: 0 }, 0.18),
      fx.tween(0.18, (e) => { obj.position.y = to.y + H * (1 - e); }, ease.in),
    ]);
    settle(fx, ud, 0.06, 0.22);
    return;
  }
  if (type === 'k') {
    // two measured steps with the weight shifting from side to side
    const dur = 0.5 + dist * 0.12;
    await Promise.all([
      pose(fx, ud, { lean: 0.07 }, 0.16),
      fx.tween(dur, (e, k) => {
        obj.position.lerpVectors(from, to, e);
        obj.position.y = from.y + (to.y - from.y) * e + Math.abs(Math.sin(PI * 2 * k)) * 0.04;
        f.rotation.z = Math.sin(PI * 2 * k) * 0.035;
      }, ease.inOut),
    ]);
    f.rotation.z = 0;
    pose(fx, ud, { lean: 0 }, 0.2);
    fx.shake(0.04);
    settle(fx, ud, 0.05, 0.22);
    return;
  }
  await glide(fx, obj, to);
}

// Knight on an ordinary move: crouch, spring up nose first, beat the wings, and land hard
async function knightLeap(ctx, obj, to) {
  const { fx } = ctx, ud = obj.userData, f = ud.fig;
  const from = obj.position.clone(), dist = from.distanceTo(to);
  await Promise.all([
    fx.tween(0.16, (e) => { f.scale.set(1 + 0.06 * e, 1 - 0.13 * e, 1 + 0.06 * e); }, ease.out),
    pose(fx, ud, { lean: -0.12 }, 0.16, ease.out),
    tilt(fx, ud, -0.22, 0.16, ease.out),
  ]);
  ud.flapFast = true;
  sfx.whoosh(0.25);
  const h = 0.75 + dist * 0.08;
  pose(fx, ud, { lean: 0.04 }, 0.3);
  await fx.tween(0.5, (e, k) => {
    obj.position.lerpVectors(from, to, e);
    obj.position.y = from.y + (to.y - from.y) * e + Math.sin(PI * e) * h;
    const s = Math.min(1, k * 5); // spring out of the crouch, stretch a little in the air
    const st = 0.05 * Math.sin(PI * k);
    f.scale.set(1 + 0.06 * (1 - s) - st * 0.4, 0.87 + 0.13 * s + st, 1 + 0.06 * (1 - s) - st * 0.4);
    f.rotation.x = -0.35 + 0.62 * e;
  }, (k) => k * k * (3 - 2 * k) * 0.3 + k * 0.7);
  ud.flapFast = false;
  f.scale.setScalar(1);
  fx.shockwave(to, PAL[ud.color].main, 0.9, 0.4);
  landingDust(fx, to);
  fx.shake(0.07);
  await Promise.all([settle(fx, ud, 0.14, 0.24), tilt(fx, ud, 0, 0.24, ease.out), pose(fx, ud, { lean: 0 }, 0.24)]);
}

// The victim notices the attacker: turns to face it, raises its guard, leans away and trembles
// until the blow lands
function brace(ctx, V, A) {
  const { fx } = ctx, ud = V.userData, f = ud.fig;
  ud.busy = true;
  turn(fx, V, yawTo(V.position, A.position), 0.3).then(() => {
    if (!ud.dying) pose(fx, ud, ud.arm ? { arm: -0.6, wrist: 0.4, lean: -0.12, fwd: -0.04 } : { lean: -0.08, fwd: -0.04 }, 0.25, ease.out);
  });
  let t = 0;
  fx.run((dt) => {
    if (ud.dying || !V.parent) return false;
    t += dt;
    f.rotation.z = Math.sin(t * 38) * 0.012 * Math.min(1, t * 2);
  });
}

// ---------------------------------------------------------------- attack styles
// each returns true if the attacker already stands on its destination
const ATTACKS = {
  // Crusader / Dragonkin — advance, brace, then a driving spear thrust (dragonkin strike twice)
  async melee(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData, pal = PAL[ud.color];
    const stand = info.victimPos.clone().addScaledVector(info.dir, -0.72);
    await Promise.all([glide(fx, A, stand, { arc: 0.12 }), pose(fx, ud, { arm: -0.5, wrist: 0.5, lean: 0.06 }, 0.3)]);
    sfx.whoosh(0.25);
    // couch the spear level (lean + arm + wrist stays about 1.6 rad, so the shaft points at the target) and
    // draw it back, then drive it straight forward: a thrust, not a cut
    await pose(fx, ud, { arm: -0.7, wrist: 2.44, dz: -0.14, lean: -0.14, fwd: -0.06 }, 0.26, ease.out);
    const hit = info.victimPos.clone().setY(0.42);
    const thrusts = 1; // one driving thrust for both crusader and dragonkin
    let death = null;
    for (let i = 0; i < thrusts; i++) {
      if (ud.color === 'b') ud.flapFast = true;
      trail(fx, ud, pal.hot, 0.12, 0.06, 0.2);
      await pose(fx, ud, { arm: -0.85, wrist: 2.23, dz: 0.26, lean: 0.22, fwd: 0.24 }, 0.09, ease.in);
      pierce(fx, hit, info.dir, pal);
      impact(fx, hit, pal, 1);
      sfx.slash();
      if (!death) death = kill(ctx, V, { dir: info.dir, power: 1 });
      await fx.wait(0.1);
      if (i < thrusts - 1) await pose(fx, ud, { arm: -0.7, wrist: 2.38, dz: -0.1, lean: -0.08, fwd: 0.02 }, 0.14, ease.out);
    }
    ud.flapFast = false;
    await fx.wait(0.12);
    await pose(fx, ud, REST, 0.32);
    await death;
    return false;
  },

  // Paladin Rider / Drake — rear up, leap onto the target and strike (sword cut / bite) on landing
  async charge(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData, f = ud.fig, pal = PAL[ud.color];
    const holy = ud.color === 'w';
    await Promise.all([
      fx.tween(0.24, (e) => { f.scale.y = 1 - 0.14 * e; }),
      pose(fx, ud, holy ? { arm: -0.35, wrist: -0.75, lean: -0.22 } : { arm: -0.6, lean: -0.15 }, 0.3, ease.out),
    ]);
    sfx.whoosh(0.6);
    ud.flapFast = true;
    const from = A.position.clone(), to = info.destPos.clone();
    const dist = from.distanceTo(to);
    const h = 1.1 + dist * 0.15;
    let impacted = false, struck = false, death = null;
    const p = new THREE.Vector3();
    const hit = info.victimPos.clone().setY(0.45);
    await fx.tween(0.66, (e, k) => {
      p.lerpVectors(from, to, e);
      p.y = Math.sin(PI * e) * h;
      A.position.copy(p);
      f.scale.y = Math.min(1, 0.86 + k * 2);
      f.rotation.x = -0.35 + 0.6 * e;
      fx.burst(p.clone().setY(p.y + 0.45), holy
        ? { count: 3, speed: 0.4, color: 0xffffff, color2: pal.main, size: 0.09, size1: 0.02, life: 0.7, gravity: 0.6 }
        : { count: 4, speed: 0.4, color: pal.hot, color2: 0x8a1000, size: 0.09, size1: 0.02, life: 0.6, gravity: -0.5 });
      if (!struck && e > 0.68) {
        struck = true;
        sfx.slash();
        trail(fx, ud, pal.hot, 0.24, holy ? 0.09 : 0.07, 0.3);
        pose(fx, ud, holy ? { arm: 0.95, wrist: 1.4, lean: 0.2 } : { arm: 0.8, lean: 0.25 }, 0.13, ease.in);
      }
      if (!impacted && e > 0.86) {
        impacted = true;
        death = kill(ctx, V, { dir: info.dir, power: 1.6 });
      }
    }, (k) => k * k * (3 - 2 * k) * 0.3 + k * 0.7);
    ud.flapFast = false;
    if (holy) {
      fx.slash(hit, from, pal.hot, 1.3, PI / 2.6, 0.3);
    } else {
      // jaws snap: twin crescents closing on the victim
      fx.slash(hit, from, pal.hot, 1.0, PI / 2 + 0.3, 0.22);
      fx.slash(hit, from, pal.hot, 1.0, -PI / 2 - 0.3, 0.22);
    }
    landingDust(fx, to, 1.25);
    sfx.impact(1.4);
    settle(fx, ud, 0.14, 0.36);
    await Promise.all([pose(fx, ud, REST, 0.35), tilt(fx, ud, 0, 0.3)]);
    await death;
    return true;
  },

  // Templar Priest — lifts the holy book overhead and calls down a pillar of light
  async holyBeam(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData;
    sfx.holy();
    await Promise.all([lift(fx, ud, 0.16, 0.4), pose(fx, ud, { arm: -1.35, lean: -0.12 }, 0.45, ease.out)]);
    const hit = info.victimPos.clone().setY(0.45);
    await converge(fx, () => wpos(ud.emitter), 0xffe6a0, 0.32);
    // a ray from the book to the heavens, then the pillar on the target
    fx.lightning(wpos(ud.emitter), wpos(ud.emitter).add(new THREE.Vector3(0, 6, 0)), 0xfff0c0, 0.35, 1);
    await pose(fx, ud, { arm: -1.1, lean: 0.1 }, 0.12, ease.in);
    fx.beam(info.victimPos, 0xffe2a0, 0.42, 1.0);
    sfx.impact(1);
    await fx.wait(0.1);
    fx.burst(hit, { count: 50, speed: 3, up: 2.5, color: 0xffffff, color2: 0xffc860, size: 0.1, life: 0.9 });
    info.death = kill(ctx, V, { dir: info.dir, power: 0.4, style: 'smite' });
    await fx.wait(0.35);
    await Promise.all([lift(fx, ud, 0, 0.45), pose(fx, ud, REST, 0.45)]);
    return false;
  },

  // Dragonspire — hurls a molten boulder
  async boulder(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData, f = ud.fig;
    sfx.rumble(0.7);
    const rockMat = breakable(STONE);
    rockMat.color.set(0x2a2024);
    rockMat.emissive.set(0xff5a10);
    rockMat.emissiveIntensity = 2.2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), rockMat);
    rock.scale.setScalar(0.01);
    fx.scene.add(rock);
    await fx.during(0.5, (dt, k) => {
      rock.position.copy(wpos(ud.emitter));
      rock.scale.setScalar(0.01 + k);
      rock.rotation.y += dt * 3;
      f.scale.y = 1 - 0.05 * k;
      fx.burst(rock.position, { count: 2, speed: 0.4, color: 0xff7020, color2: 0x501000, size: 0.07, life: 0.4 });
    });
    sfx.whoosh(0.4);
    fx.tween(0.25, (e) => { f.scale.y = 0.95 + 0.05 * e; }, ease.back);
    const from = rock.position.clone(), hit = info.victimPos.clone().setY(0.4);
    const dist = from.distanceTo(hit);
    await fx.projectile(rock, from, hit, 1.0 + dist * 0.15, 0.32 + dist * 0.07, (p) => {
      fx.burst(p, { count: 8, speed: 0.6, color: 0xffb040, color2: 0xff2000, size: 0.14, size1: 0.02, life: 0.45 });
      fx.burst(p, { count: 2, speed: 0.2, smoke: true, color: 0x1a1414, bright: 1, size: 0.2, size1: 0.5, life: 1, gravity: -0.4 });
    }, 9);
    fx.dispose(rock);
    chips(fx, hit, LAVA_STONE, info.dir, 14, 1.3);
    fx.burst(hit, { count: 70, speed: 5.5, up: 2, color: 0xffd080, color2: 0xff2a00, size: 0.12, life: 0.8, gravity: 4 });
    fx.burst(hit, { count: 30, speed: 1.6, smoke: true, color: 0x1a1214, bright: 1, size: 0.35, size1: 0.9, life: 1.6, gravity: -0.5 });
    sfx.impact(1.7);
    info.death = kill(ctx, V, { dir: info.dir, power: 1.5 });
    await fx.wait(0.35);
    return false;
  },

  // Saint Queen — rises, lifts the sun staff to the heavens, then points it to call down judgement
  async judgement(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData;
    sfx.holy();
    await Promise.all([
      lift(fx, ud, 0.42, 0.6, ease.out),
      pose(fx, ud, { arm: -1.45, wrist: 1.45, lean: -0.1 }, 0.5, ease.out),
      converge(fx, () => wpos(ud.emitter), 0xe0f0ff, 0.6, 0.8, 220),
    ]);
    const hit = info.victimPos.clone().setY(0.45);
    sfx.zap();
    fx.lightning(wpos(ud.emitter), wpos(ud.emitter).add(new THREE.Vector3(rand(-0.3, 0.3), 7, rand(-0.3, 0.3))), 0xcfe4ff, 0.3, 2);
    trail(fx, ud, 0xcfe4ff, 0.16, 0.08, 0.35);
    await pose(fx, ud, { arm: -1.15, wrist: 2.35, lean: 0.12 }, 0.12, ease.in);
    const sky = info.victimPos.clone().add(new THREE.Vector3(rand(-1, 1), 8, rand(-1, 1)));
    fx.lightning(sky, hit, 0xcfe4ff, 0.6, 3);
    fx.lightning(wpos(ud.emitter), hit, 0xffe0a0, 0.45, 2);
    fx.burst(hit, { count: 60, speed: 5, color: 0xffffff, color2: 0x9fc8ff, size: 0.09, life: 0.6, gravity: 2 });
    sfx.impact(1.3);
    info.death = kill(ctx, V, { dir: info.dir, power: 0.6, style: 'smite' });
    await fx.wait(0.35);
    await Promise.all([lift(fx, ud, 0, 0.45), pose(fx, ud, REST, 0.45)]);
    return false;
  },

  // Dragon Queen — raises the orb staff, rears back and breathes a torrent of fire
  async fireBreath(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData;
    sfx.charge(0.5);
    ud.flapFast = true;
    await Promise.all([
      pose(fx, ud, { arm: -1.4, wrist: 1.4, lean: -0.22 }, 0.5, ease.out),
      converge(fx, () => wpos(ud.mouth), 0xffa040, 0.5, 0.5),
      converge(fx, () => wpos(ud.tip), 0xff6020, 0.5, 0.35, 90),
    ]);
    ud.flapFast = false;
    sfx.fire(1.3);
    trail(fx, ud, 0xff7a2a, 0.16, 0.07, 0.3);
    await pose(fx, ud, { arm: -0.95, wrist: 2.1, lean: 0.14, fwd: 0.06 }, 0.14, ease.in);
    const hit = info.victimPos.clone().setY(0.45);
    const mouth = (out) => { A.updateMatrixWorld(true); return ud.mouth.getWorldPosition(out); };
    const dist = wpos(ud.mouth).distanceTo(hit);
    let death = null;
    fx.during(1.15, (dt, k) => {
      fx.shake(0.03);
      if (!death && k > 0.3) death = kill(ctx, V, { dir: info.dir, power: 0.8, style: 'burn' });
    });
    await Promise.all([
      fx.stream(mouth, hit, { color: 0xffd070, color2: 0xff2a00, bright: 1.4, bright2: 0.9, rate: 300, travel: 0.32 + dist * 0.03, spread: 0.1, size: 0.06, size1: 0.5, life: 0.5, gravity: -1.2, drag: 0.5 }, 1.15),
      fx.during(1.15, () => fx.burst(hit, { count: 3, radius: 0.2, speed: 0.4, smoke: true, color: 0x1a1214, bright: 1, size: 0.25, size1: 0.7, life: 1.2, gravity: -1 })),
    ]);
    await pose(fx, ud, REST, 0.35);
    await death;
    return false;
  },

  // High King — raises the greatsword overhead as it fills with light, steps in and cleaves,
  // sending a wave of radiance along the floor
  async royalSlash(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData;
    sfx.charge(0.55);
    await Promise.all([
      pose(fx, ud, { arm: -2.0, wrist: -0.45, lean: -0.16, fwd: -0.05 }, 0.5, ease.out),
      converge(fx, () => wpos(ud.tip), 0xffe6a0, 0.6, 0.6),
    ]);
    await fx.wait(0.08);
    sfx.whoosh(0.5);
    sfx.slash();
    trail(fx, ud, 0xfff0c0, 0.22, 0.12, 0.4);
    await pose(fx, ud, { arm: -0.55, wrist: 2.55, lean: 0.28, fwd: 0.3 }, 0.13, ease.in);
    const start = A.position.clone().addScaledVector(info.dir, 0.45);
    fx.shake(0.1);
    const end = info.victimPos.clone();
    const dist = start.distanceTo(end);
    const p = new THREE.Vector3();
    await fx.tween(0.12 + dist * 0.05, (e) => {
      p.lerpVectors(start, end, e).setY(0.05);
      fx.burst(p, { count: 10, speed: 1.2, up: 3, color: 0xfff3cf, color2: 0xffb040, size: 0.11, size1: 0.02, life: 0.5, radius: 0.12 });
    }, ease.linear);
    const hit = end.clone().setY(0.5);
    fx.slash(hit, A.position, 0xfff3cf, 1.6, PI / 2, 0.35);
    fx.burst(hit, { count: 60, speed: 5, color: 0xffffff, color2: 0xffc860, size: 0.1, life: 0.7, gravity: 3 });
    sfx.impact(1.5);
    info.death = kill(ctx, V, { dir: info.dir, power: 1.4 });
    await fx.wait(0.2);
    await pose(fx, ud, REST, 0.45);
    return false;
  },

  // Dragon Lord — heaves the lava greatsword overhead and drives it into the floor; the sigil under
  // the target erupts in hellfire
  async hellfire(ctx, A, V, info) {
    const { fx } = ctx, ud = A.userData;
    sfx.dark();
    sfx.rumble(1.0);
    ud.flapFast = true;
    const sigil = new THREE.Group();
    const mk = (r0, r1, segs = 64) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, segs), new THREE.MeshBasicMaterial({ color: col(0xff3010, 3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -PI / 2;
      sigil.add(m);
      return m;
    };
    mk(0.44, 0.5); mk(0.3, 0.33); mk(0.12, 0.42, 5); // the 5-segment ring reads as a pentagon
    sigil.position.copy(info.victimPos).setY(0.025);
    sigil.scale.setScalar(0.01);
    fx.scene.add(sigil);
    await Promise.all([
      pose(fx, ud, { arm: -2.4, wrist: -1.5, lean: -0.18 }, 0.6, ease.out),
      fx.during(0.66, (dt, k) => {
        sigil.scale.setScalar(0.01 + Math.min(1, k * 1.6));
        sigil.rotation.y += dt * 4;
        fx.shake(0.03);
        fx.burst(info.victimPos.clone().setY(0.05), { count: 3, radius: 0.35, speed: 0.3, up: 2, color: 0xff6020, color2: 0x600000, size: 0.07, life: 0.6 });
        if (ud.tip) fx.burst(wpos(ud.tip), { count: 2, speed: 0.3, color: 0xffa040, color2: 0x801000, size: 0.08, life: 0.4 });
      }),
    ]);
    ud.flapFast = false;
    sfx.whoosh(0.6);
    trail(fx, ud, 0xff6a20, 0.2, 0.12, 0.4);
    await pose(fx, ud, { arm: -0.8, wrist: 0.45, lean: 0.3, fwd: 0.12 }, 0.13, ease.in);
    // blade strikes the floor: a fissure of fire races to the target
    const start = A.position.clone().addScaledVector(info.dir, 0.3);
    fx.shake(0.12);
    const p = new THREE.Vector3();
    await fx.tween(0.1 + start.distanceTo(info.victimPos) * 0.04, (e) => {
      p.lerpVectors(start, info.victimPos, e).setY(0.04);
      fx.burst(p, { count: 9, radius: 0.08, speed: 0.6, up: 2.5, color: 0xffb040, color2: 0xa01000, size: 0.1, size1: 0.02, life: 0.5 });
    }, ease.linear);
    sfx.fire(0.9);
    sfx.impact(1.6);
    info.death = kill(ctx, V, { dir: new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)), power: 0.4, style: 'burn' });
    const base = info.victimPos.clone().setY(0.05);
    const v = new THREE.Vector3(), q = new THREE.Vector3();
    await fx.during(0.8, (dt, k) => {
      const n = Math.round(700 * dt * (1 - k * 0.6));
      for (let i = 0; i < n; i++) {
        const a = rand(0, PI * 2), r = rand(0, 0.38);
        q.set(base.x + Math.cos(a) * r, base.y, base.z + Math.sin(a) * r);
        v.set(Math.cos(a) * rand(0, 0.6), rand(4, 8), Math.sin(a) * rand(0, 0.6));
        fx.glow.spawn(q, v, col(0xffe0a0, 3), col(0xff1a00, 1.5), rand(0.08, 0.16), 0.4, rand(0.35, 0.6), 0, 2.2);
      }
      fx.burst(base.clone().setY(0.6), { count: 2, radius: 0.3, speed: 0.4, up: 2, smoke: true, color: 0x140c0c, bright: 1, size: 0.3, size1: 0.8, life: 1.3, gravity: -0.6 });
      sigil.children.forEach((m) => { m.material.opacity = 1 - k; });
      sigil.rotation.y += dt * 6;
    });
    fx.dispose(sigil);
    await pose(fx, ud, REST, 0.4);
    return false;
  },
};

Object.assign(ATTACKS, secondStyles({
  PAL, REST, wpos, col, turn, glide, pose, lift, tilt, trail, converge, kill, impact, pierce, settle, landingDust, dust, chips, LAVA_STONE,
  first: (name) => ATTACKS[name],
}));

// Two attacks per piece. A piece starts with either one and then alternates, so a war never shows
// the same blow twice in a row from the same kind of warrior.
export const STYLE = {
  w: { p: ['melee', 'shieldBash'], n: ['charge', 'ribbonRide'], b: ['holyBeam', 'lightHammer'], r: ['lightRain'], q: ['judgement', 'swordCrown'], k: ['royalSlash', 'crossPlunge'] },
  b: { p: ['melee', 'wingDive'], n: ['charge', 'skyDrop'], b: ['serpents'], r: ['boulder', 'obsidian'], q: ['fireBreath', 'spectreDragon'], k: ['hellfire', 'meteor'] },
};
const turnOf = {};
function pickStyle(color, type) {
  const key = color + type;
  const list = STYLE[color][type];
  turnOf[key] = key in turnOf ? (turnOf[key] + 1) % list.length : Math.floor(Math.random() * list.length);
  return list[turnOf[key]];
}

// ---------------------------------------------------------------- public: animate one move
export async function animateMove(ctx, prev, move) {
  // the move that ends the war plays at half speed, framed wide
  if (!ctx.finale || ctx.reducedMotion) return animateMoveInner(ctx, prev, move);
  const { fx } = ctx;
  const s0 = fx.speed;
  fx.speed = s0 * 0.5;
  sfx.whoosh(0.5);
  try {
    return await animateMoveInner(ctx, prev, move);
  } finally {
    if (fx.speed === s0 * 0.5) fx.speed = s0;
  }
}

async function animateMoveInner(ctx, prev, move) {
  const { fx } = ctx;
  const mover = ctx.pieces.get(prev.board[move.from].id);
  const ud = mover.userData;
  const destPos = ctx.sqPos(move.to);
  ud.busy = true;
  if (ctx.queenDebut && !ctx.reducedMotion) await queenEntrance(ctx, mover);

  if (move.capSq >= 0) {
    const victim = ctx.pieces.get(prev.board[move.capSq].id);
    const victimPos = ctx.sqPos(move.capSq);
    const dir = victimPos.clone().sub(mover.position).setY(0).normalize();
    if (ctx.actionCam) ctx.actionCam.focus(mover.position, victimPos, ctx.finale ? 'wide' : false);
    ctx.force = FORCE[ud.type] ?? 1;
    ctx.attackColor = ud.color;
    brace(ctx, victim, mover);
    let arrived, dying = null;
    if (move.ep) {
      await enPassantEcho(ctx, victim, destPos, victimPos, ud.color);
      arrived = await epJab(ctx, mover, victim, { victimPos, destPos });
    } else {
      await turn(fx, mover, yawTo(mover.position, victimPos), 0.25);
      const info = { victimPos, destPos, dir, death: null };
      arrived = await ATTACKS[ctx.attackStyle || pickStyle(ud.color, ud.type)](ctx, mover, victim, info);
      dying = info.death;
    }
    if (!arrived) {
      // step over the falling rubble rather than wait for it to settle
      await Promise.race([turn(fx, mover, yawTo(mover.position, destPos), 0.15), fx.wait(0.08)]);
      await gait(ctx, mover, destPos);
      sfx.movePiece(ud.type, ud.color);
    }
    if (ctx.actionCam) ctx.actionCam.release();
    await dying;
  } else {
    const isKnight = ud.type === 'n';
    const wide = ctx.finale && ctx.actionCam && !move.castle;
    if (wide) ctx.actionCam.focus(mover.position, destPos, 'wide');
    await Promise.race([turn(fx, mover, yawTo(mover.position, destPos), 0.18), fx.wait(0.1)]); // set off while still turning
    const castle = move.castle ? (async () => {
      const rook = ctx.pieces.get(prev.board[move.rookFrom].id);
      rook.userData.busy = true;
      await fx.wait(0.1);
      await rookWalk(ctx, rook, ctx.sqPos(move.rookTo));
      dust(fx, rook.position, rook.userData.color);
      sfx.movePiece('r', rook.userData.color);
      return rook;
    })() : null;
    if (isKnight) await knightLeap(ctx, mover, destPos);
    else await gait(ctx, mover, destPos);
    dust(fx, destPos, ud.color);
    sfx.movePiece(ud.type, ud.color);
    if (castle) {
      const rook = await castle;
      await castleBow(ctx, mover, rook);
      await castleFlourish(ctx, destPos, ctx.sqPos(move.rookTo), ud.color, [ctx.sqPos(move.from), ctx.sqPos(move.rookFrom)]);
      turn(fx, rook, defaultYaw(rook.userData.color), 0.22).then(() => { rook.userData.busy = false; });
    }
    if (wide) { await fx.wait(0.35); ctx.actionCam.release(); }
  }
  mover.position.copy(destPos);
  ud.fig.position.z = 0;
  ud.fig.rotation.x = 0;
  ud.fig.rotation.z = 0;
  setLean(ud, 0);
  await turn(fx, mover, defaultYaw(ud.color), 0.2);
  ud.busy = false;

  if (move.promo) await promote(ctx, mover, move);
}

// Castling: the tower walks around the king (off the back rank and in again) instead of hopping
// over it, then king and tower turn to face each other and bow
async function rookWalk(ctx, rook, to) {
  const { fx } = ctx, ud = rook.userData, f = ud.fig;
  const from = rook.position.clone();
  const inward = new THREE.Vector3(0, 0, from.z > 0 ? -0.8 : 0.8);
  const P = [from, from.clone().add(inward), to.clone().add(inward), to.clone()];
  const bez = (t, out) => {
    const u = 1 - t;
    return out.set(0, 0, 0).addScaledVector(P[0], u * u * u).addScaledVector(P[1], 3 * u * u * t)
      .addScaledVector(P[2], 3 * u * t * t).addScaledVector(P[3], t * t * t);
  };
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  let acc = 0;
  await fx.tween(1.0, (e, k, dt) => {
    bez(e, p);
    bez(Math.min(1, e + 0.03), q);
    rook.position.copy(p);
    if (e < 0.97) {
      let dy = yawTo(p, q) - rook.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      rook.rotation.y += dy * Math.min(1, (dt || 0) * 12);
    }
    f.rotation.z = Math.sin(k * PI * 8) * 0.022 * Math.sin(PI * k);
    acc += dt || 0;
    if (acc > 0.05) {
      acc = 0;
      fx.burst(p.clone().setY(0.05), { count: 2, radius: 0.25, speed: 0.5, flat: true, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.12, size1: 0.3, life: 0.55, drag: 3 });
    }
  }, ease.inOut);
  f.rotation.z = 0;
  rook.position.copy(to);
  fx.shake(0.06);
  settle(fx, ud, 0.08, 0.24);
}
async function castleBow(ctx, king, rook) {
  const { fx } = ctx, kud = king.userData, rud = rook.userData;
  await Promise.all([
    turn(fx, king, yawTo(king.position, rook.position), 0.25),
    turn(fx, rook, yawTo(rook.position, king.position), 0.25),
  ]);
  await Promise.all([pose(fx, kud, { lean: 0.22 }, 0.22, ease.out), pose(fx, rud, { lean: 0.08 }, 0.22, ease.out)]);
  await fx.wait(0.12);
  await Promise.all([pose(fx, kud, { lean: 0 }, 0.22), pose(fx, rud, { lean: 0 }, 0.22)]);
}

// Castling seals a vow: a ring of light (or fire) under king and rook, joined by an arc
async function castleFlourish(ctx, kingPos, rookPos, color, left = []) {
  const { fx } = ctx, pal = PAL[color];
  sfx.vow();
  // the crests go on the squares the two left behind (the new ones are hidden under their bases)
  for (const p of left) crest(fx, p, color);
  for (const p of [kingPos, rookPos]) {
    fx.shockwave(p, pal.main, 1.4, 0.55);
    fx.burst(p.clone().setY(0.1), { count: 26, speed: 1.6, up: 1.2, color: pal.hot, color2: pal.main, size: 0.08, life: 0.6, drag: 1.5 });
  }
  const a = kingPos.clone().setY(0.7), b = rookPos.clone().setY(0.9);
  const mid = a.clone().add(b).multiplyScalar(0.5).setY(1.5);
  const c0 = col(pal.hot, 2.4), c1 = col(pal.main, 0.6), p = new THREE.Vector3(), zero = new THREE.Vector3();
  await fx.during(0.45, (dt, k) => {
    for (let i = 0; i < 6; i++) {
      const t = Math.min(1, k * 1.4 + rand(-0.05, 0.05));
      const u = 1 - t;
      p.set(u * u * a.x + 2 * u * t * mid.x + t * t * b.x, u * u * a.y + 2 * u * t * mid.y + t * t * b.y, u * u * a.z + 2 * u * t * mid.z + t * t * b.z);
      fx.glow.spawn(p, zero, c0, c1, 0.09, 0.01, 0.45, 0, 0);
    }
  });
}

// The queen's first move of the war: she draws herself up inside a spiral of shimmering motes
// that climbs around her, then a soft ring rolls out from her feet
async function queenEntrance(ctx, o) {
  const { fx } = ctx, ud = o.userData, pal = PAL[ud.color];
  const base = o.position.clone();
  const c0 = col(0xffffff, 1.8), c1 = col(pal.main, 0.35), p = new THREE.Vector3(), v = new THREE.Vector3();
  sfx.vow();
  pose(fx, ud, { lean: -0.06, dy: 0.04 }, 0.3, ease.out);
  await fx.during(0.55, (dt, k) => {
    for (let i = 0; i < 3; i++) {
      const a = k * PI * 5 + (i * PI * 2) / 3, r = 0.38 - 0.12 * k;
      p.set(base.x + Math.cos(a) * r, 0.05 + k * 1.1, base.z + Math.sin(a) * r);
      v.set(-Math.sin(a) * 0.3, 0.25, Math.cos(a) * 0.3);
      fx.glow.spawn(p, v, c0, c1, 0.07, 0.01, 0.6, 0, 0.8);
    }
  });
  fx.shockwave(base, pal.main, 0.8, 0.45);
  const top = (ud.tip ? wpos(ud.tip) : base.clone().setY(1.1));
  fx.burst(top, { count: 18, speed: 0.8, up: 0.6, color: 0xffffff, color2: pal.hot, size: 0.07, size1: 0.01, life: 0.6 });
  await pose(fx, ud, { lean: 0, dy: 0 }, 0.18);
}

// En passant: the pawn sidesteps onto the square the enemy skipped, wheels round and jabs the
// spear back into the pawn beside it
async function epJab(ctx, A, V, info) {
  const { fx } = ctx, ud = A.userData, pal = PAL[ud.color];
  await turn(fx, A, yawTo(A.position, info.destPos), 0.12);
  sfx.whoosh(0.3);
  await Promise.all([
    glide(fx, A, info.destPos, { arc: 0.2, dur: 0.24 }),
    pose(fx, ud, { arm: -0.5, wrist: 0.5, lean: 0.1 }, 0.22),
  ]);
  dust(fx, info.destPos, ud.color);
  const d = info.victimPos.clone().sub(info.destPos).setY(0).normalize();
  await Promise.all([
    turn(fx, A, yawTo(A.position, info.victimPos), 0.14),
    pose(fx, ud, { arm: -0.7, wrist: 2.44, dz: -0.14, lean: -0.14, fwd: -0.06 }, 0.16, ease.out),
  ]);
  const stand = info.destPos.clone().addScaledVector(d, 0.22);
  trail(fx, ud, pal.hot, 0.1, 0.06, 0.2);
  await Promise.all([
    glide(fx, A, stand, { arc: 0, dur: 0.08 }),
    pose(fx, ud, { arm: -0.85, wrist: 2.23, dz: 0.26, lean: 0.22, fwd: 0.24 }, 0.08, ease.in),
  ]);
  const hit = info.victimPos.clone().setY(0.42);
  pierce(fx, hit, d, pal);
  impact(fx, hit, pal, 1);
  sfx.slash();
  const death = kill(ctx, V, { dir: d, power: 1 });
  await fx.wait(0.12);
  await Promise.all([glide(fx, A, info.destPos, { arc: 0, dur: 0.22 }), pose(fx, ud, REST, 0.26)]);
  await death;
  return true;
}

// Castling: each square the king and rook take is stamped with their house crest, drawn in light
// that traces the outline and fades (white: a shield with a cross; black: a shield raked by claws)
function crest(fx, pos, color) {
  const pal = PAL[color], s = color === 'w' ? -1 : 1; // the crest's top points away from its army
  const c0 = col(pal.hot, 2), c1 = col(pal.main, 0.3), zero = new THREE.Vector3(), p = new THREE.Vector3();
  // shield outline, u across, v up (top at v = 0.3, point at v = -0.34)
  const outline = (t) => {
    const L = [[-0.27, 0.3], [0.27, 0.3], [0.27, 0.02], [0, -0.34], [-0.27, 0.02], [-0.27, 0.3]];
    const seg = Math.min(4, Math.floor(t * 5)), k = t * 5 - seg;
    const a = L[seg], b = L[seg + 1];
    if (seg === 2 || seg === 3) { // the lower edges curve in toward the point
      const bow = Math.sin(PI * k) * 0.06 * (seg === 2 ? 1 : -1);
      return [a[0] + (b[0] - a[0]) * k + bow, a[1] + (b[1] - a[1]) * k + bow * 0.4];
    }
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const emblem = color === 'w'
    ? (t) => (t < 0.55 ? [0, 0.2 - 0.46 * (t / 0.55)] : [-0.15 + 0.3 * ((t - 0.55) / 0.45), 0.08])
    : (t) => { const i = Math.min(2, Math.floor(t * 3)), k = t * 3 - i; const x = -0.12 + i * 0.12; return [x - 0.07 + 0.14 * k, 0.2 - 0.4 * k]; };
  const put = (uv, size) => {
    p.set(pos.x + uv[0] * 1.3, 0.035, pos.z + s * uv[1] * 1.3);
    fx.glow.spawn(p, zero, c0, c1, size, 0.01, 1.8, 0, 0);
  };
  let done = 0;
  fx.during(0.4, (dt, k) => {
    const n = Math.floor(k * 70);
    for (; done < n; done++) {
      const t = done / 70;
      put(outline(t), 0.075);
      put(emblem(t), 0.065);
    }
  });
}

// En passant: the captured pawn's echo lingers on the square it skipped; the attacker strikes
// the echo and the real pawn is torn from its square
async function enPassantEcho(ctx, victim, ghostPos, victimPos, color) {
  const { fx } = ctx;
  const vc = victim.userData.color;
  const c0 = col(PAL[vc].alt, 2.2), c1 = col(PAL[vc].main, 0.4), p = new THREE.Vector3(), v = new THREE.Vector3();
  sfx.whoosh(0.3);
  await fx.during(0.4, (dt, k) => {
    for (let i = 0; i < 8; i++) {
      p.lerpVectors(victimPos, ghostPos, k).add(new THREE.Vector3(rand(-0.18, 0.18), rand(0.05, 0.75), rand(-0.18, 0.18)));
      v.set(rand(-0.1, 0.1), rand(0.1, 0.4), rand(-0.1, 0.1));
      fx.glow.spawn(p, v, c0, c1, rand(0.05, 0.1), 0.01, 0.5, 0, 0.5);
    }
  });
  fx.shockwave(ghostPos, PAL[color].main, 1, 0.4);
}

// Promotion: the pawn rises spinning inside a column of light that gathers around it, bursts, and
// the new piece takes shape in the beam, spins down and lands with a shockwave
async function promote(ctx, obj, move) {
  const { fx } = ctx, ud = obj.userData, pal = PAL[ud.color];
  const pos = obj.position.clone();
  ud.busy = true;
  sfx.promote();
  fx.beam(pos, pal.main, 0.42, 1.9);
  fx.shockwave(pos, pal.main, 1.1, 0.5);
  converge(fx, () => obj.position.clone().setY(obj.position.y + 0.45), pal.hot, 0.75, 0.65, 220);
  await fx.tween(0.75, (e, k, dt) => {
    obj.position.y = pos.y + 0.6 * e;
    obj.rotation.y += (dt || 0) * (3 + 26 * k);
  }, ease.inOut);
  fx.flash(pos.clone().setY(1.0), pal.main, 45, 0.7);
  fx.burst(pos.clone().setY(1.0), { count: 90, speed: 3.2, up: 0.6, color: 0xffffff, color2: pal.hot, size: 0.1, size1: 0.01, life: 0.8 });
  await fx.tween(0.12, (e) => obj.scale.set(1 - e * 0.99, 1 + e * 0.4, 1 - e * 0.99), ease.in);
  const id = ud.id;
  ctx.removePiece(obj);
  const n = ctx.spawnPiece(id, move.promo, ud.color, move.to);
  const nud = n.userData;
  if (!nud || !nud.fig) return; // the game was replaced while this played
  nud.busy = true;
  const yaw = n.rotation.y;
  n.position.y = pos.y + 0.6;
  n.scale.setScalar(0.01);
  await fx.tween(0.5, (e, k) => {
    n.scale.setScalar(Math.max(0.01, ease.back(Math.min(1, k * 1.6))));
    n.rotation.y = yaw + PI * 4 * (1 - e);
    n.position.y = pos.y + 0.6 * (1 - k * k);
  }, ease.out);
  n.position.y = pos.y;
  n.rotation.y = yaw;
  n.scale.setScalar(1);
  fx.shockwave(pos, pal.main, 1.7, 0.6);
  fx.burst(pos.clone().setY(0.1), { count: 40, speed: 2.4, flat: true, color: pal.hot, color2: pal.main, size: 0.08, life: 0.6, drag: 2 });
  fx.shake(0.12);
  sfx.impact(0.6);
  await settle(fx, nud, 0.12, 0.26);
  nud.busy = false;
}

// cinematic final blow on a checkmated king
export async function finisher(ctx, king, winner) {
  const { fx } = ctx;
  const pos = king.position.clone();
  const hit = pos.clone().setY(0.5);
  if (ctx.actionCam) ctx.actionCam.focus(pos, pos, true);
  await fx.wait(0.35);
  if (winner === 'w') {
    sfx.holy();
    sfx.zap();
    fx.beam(pos, 0xffe2a0, 0.65, 1.8);
    fx.lightning(pos.clone().add(new THREE.Vector3(0.5, 9, -0.5)), hit, 0xcfe4ff, 0.7, 4);
    fx.burst(hit, { count: 200, speed: 6, up: 2, color: 0xffffff, color2: 0xffc860, size: 0.12, life: 1.1 });
  } else {
    sfx.fire(1.4);
    fx.during(1.1, (dt, k) => {
      const n = Math.round(900 * dt * (1 - k * 0.5));
      for (let i = 0; i < n; i++) {
        const a = rand(0, PI * 2), r = rand(0, 0.5);
        fx.glow.spawn(new THREE.Vector3(pos.x + Math.cos(a) * r, 0.05, pos.z + Math.sin(a) * r),
          new THREE.Vector3(Math.cos(a) * rand(0, 0.8), rand(4, 9), Math.sin(a) * rand(0, 0.8)),
          col(0xffe0a0, 3), col(0xff1a00, 1.5), rand(0.1, 0.2), 0.5, rand(0.4, 0.7), 0, 2);
      }
    });
  }
  fx.flash(hit, PAL[winner].main, 90, 1.2);
  fx.shockwave(pos, PAL[winner].main, 4, 1.0);
  fx.shake(0.3);
  sfx.impact(2);
  await kill(ctx, king, { dir: new THREE.Vector3(0, 0, winner === 'w' ? -1 : 1), power: 0.6, style: winner === 'w' ? 'smite' : 'burn' });
  if (ctx.actionCam) ctx.actionCam.release();
}

// ---------------------------------------------------------------- check
// Kept short, because checks can come in long runs: the checking piece's weapon flares, a threat
// ray streaks to the king and the king recoils a step (about 0.45 s). With `quick` (the same side
// checking again right after its last check) only the flare and the ray play, and nothing waits.
export async function checkReaction(ctx, king, attackers, { quick = false } = {}) {
  const { fx } = ctx, kud = king.userData;
  attackers = attackers.filter(Boolean);
  if (!attackers.length) return;
  const target = king.position.clone().setY(0.55);
  const rays = attackers.map((a) => {
    const ud = a.userData, pal = PAL[ud.color];
    const src = ud.tip ? wpos(ud.tip) : ud.emitter ? wpos(ud.emitter) : a.position.clone().setY(0.7);
    fx.burst(src, { count: quick ? 8 : 14, speed: 1.1, color: 0xffffff, color2: pal.main, size: 0.09, size1: 0.01, life: 0.3 });
    fx.flash(src, pal.main, quick ? 8 : 12, 0.3);
    return threatRay(fx, src, target, pal, quick ? 0.14 : 0.16);
  });
  if (quick) {
    Promise.all(rays).then(() => fx.flash(target, 0xff2a1a, 10, 0.3));
    return;
  }
  await Promise.all(rays);
  fx.burst(target, { count: 18, speed: 1.4, color: 0xffd0c0, color2: 0xff1a1a, size: 0.08, size1: 0.01, life: 0.35 });
  fx.flash(target, 0xff2a1a, 14, 0.35);
  fx.shake(0.04);
  if (kud.busy) return;
  kud.busy = true;
  await pose(fx, kud, { lean: -0.16, fwd: -0.08 }, 0.1, ease.out);
  await pose(fx, kud, { lean: 0, fwd: 0 }, 0.2);
  kud.busy = false;
}
function threatRay(fx, a, b, pal, dur = 0.22) {
  const c0 = col(pal.hot, 2.6), c1 = col(0xff1a1a, 0.7), p = new THREE.Vector3(), zero = new THREE.Vector3();
  const len = a.distanceTo(b);
  let k0 = 0;
  return fx.during(dur, (_dt, k) => {
    // fill the stretch the ray's head covered this frame, so it reads as one line at any frame rate
    const n = Math.max(4, Math.round(len * (k - k0) * 70));
    for (let i = 0; i < n; i++) {
      p.lerpVectors(a, b, rand(Math.max(0, k0 - 0.05), k));
      fx.glow.spawn(p, zero, c0, c1, rand(0.06, 0.1), 0.005, rand(0.35, 0.5), 0, 0);
    }
    k0 = k;
  });
}

// ---------------------------------------------------------------- end of the war
// The winning army raises its weapons in a wave from the front line back; the losing army sags
// and darkens. Pieces are marked so the next sync rebuilds them fresh.
// The winning king thrusts its weapon to the sky: a column of light, a ring and a shower of motes
async function kingTriumph(ctx, o, y0) {
  const { fx } = ctx, ud = o.userData, pal = PAL[ud.color];
  await fx.wait(0.15);
  sfx.vow();
  fx.beam(o.position.clone().setY(0), col(pal.main, 0.3), 0.5, 1.8);
  await Promise.all([
    pose(fx, ud, ud.arm ? { arm: -2.75, wrist: -0.15, lean: -0.12, dy: 0.04 } : { lean: -0.1, dy: 0.04 }, 0.4, ease.back),
    fx.tween(0.4, (e) => { o.position.y = y0 + 0.16 * e; }, ease.out),
  ]);
  const src = ud.tip ? wpos(ud.tip) : ud.emitter ? wpos(ud.emitter) : o.position.clone().setY(1.1);
  fx.shockwave(o.position.clone().setY(0), pal.main, 1.7, 0.7);
  fx.flash(src, pal.main, 12, 0.6);
  fx.burst(src, { count: 46, speed: 2, up: 1.6, color: 0xffffff, color2: pal.hot, size: 0.09, size1: 0.01, life: 0.9, gravity: 1.2 });
  const c0 = col(pal.hot, 2), c1 = col(pal.main, 0.3), v = new THREE.Vector3();
  fx.during(1.4, () => {
    if (Math.random() < 0.5) return;
    const p = ud.tip ? wpos(ud.tip) : src;
    v.set(rand(-0.3, 0.3), rand(0.2, 0.7), rand(-0.3, 0.3));
    fx.glow.spawn(p, v, c0, c1, 0.07, 0.01, 0.9, -0.2, 0.6);
  });
  await fx.tween(0.7, (e) => { o.position.y = y0 + 0.16 * (1 - e); }, ease.inOut);
}

export async function tableau(ctx, winner) {
  const { fx } = ctx;
  const adv = (o) => (o.userData.color === 'w' ? -o.position.z : o.position.z);
  const all = [...ctx.pieces.values()].filter((o) => o.visible && o.parent && !o.userData.dying);
  const win = all.filter((o) => o.userData.color === winner);
  const lose = all.filter((o) => o.userData.color !== winner);
  const front = Math.max(-9, ...win.map(adv));
  const jobs = win.map((o) => {
    const ud = o.userData, pal = PAL[ud.color], y0 = o.position.y;
    ud.busy = true; ud.tableau = true;
    return fx.wait((front - adv(o)) * 0.08 + rand(0, 0.05)).then(async () => {
      await Promise.all([
        pose(fx, ud, ud.arm ? { arm: -2.1, wrist: -0.3, lean: -0.06 } : { lean: -0.04 }, 0.35, ease.back),
        fx.tween(0.35, (e) => { o.position.y = y0 + Math.sin(PI * e) * 0.12; }, ease.out),
      ]);
      if (ud.wings.length) ud.flapFast = true;
      const src = ud.tip ? wpos(ud.tip) : ud.emitter ? wpos(ud.emitter) : o.position.clone().setY(0.9);
      fx.burst(src, { count: 14, speed: 0.9, up: 1, color: pal.hot, color2: pal.main, size: 0.08, size1: 0.01, life: 0.6 });
      if (ud.type === 'k') await kingTriumph(ctx, o, y0);
      else await fx.wait(0.5);
      ud.flapFast = false;
    });
  });
  for (const o of lose) {
    const ud = o.userData;
    ud.busy = true; ud.tableau = true;
    const mats = makeBreakable(o);
    for (const m of mats) {
      m.userData.c0 = m.color ? m.color.clone() : null;
      m.userData.e0 = m.emissiveIntensity ?? 0;
    }
    const f = ud.fig;
    jobs.push(fx.wait(rand(0.1, 0.35)).then(() => Promise.all([
      pose(fx, ud, ud.arm ? { arm: 0.45, wrist: 0.3, lean: ud.type === 'r' ? 0.05 : 0.3 } : { lean: ud.type === 'r' ? 0.05 : 0.3 }, 0.8, ease.inOut),
      fx.tween(0.8, (e) => {
        f.scale.set(1, 1 - 0.06 * e, 1);
        for (const m of mats) {
          if (m.userData.c0) m.color.copy(m.userData.c0).multiplyScalar(1 - 0.55 * e);
          if (m.emissiveIntensity !== undefined) m.emissiveIntensity = m.userData.e0 * (1 - 0.7 * e);
        }
      }, ease.inOut),
    ])));
  }
  await Promise.all(jobs);
}

// ---------------------------------------------------------------- deployment (new game)
// Holy pieces descend in pillars of light; dragons burst up out of fire vents in the floor.
export async function deploy(ctx, o, delay) {
  const { fx } = ctx, ud = o.userData, pal = PAL[ud.color];
  const pos = o.position.clone();
  o.visible = false;
  ud.busy = true;
  await fx.wait(delay);
  if (!o.parent) return;
  if (ud.color === 'w') {
    // a faint shaft per piece: a whole rank lands together, so full-strength beams would white out
    fx.beam(pos, col(pal.main, 0.16), 0.22, 0.7);
    await fx.wait(0.12);
    o.visible = true;
    o.position.y = 2.4;
    await fx.tween(0.45, (e) => { o.position.y = pos.y + 2.4 * (1 - e); }, (k) => k * k);
    fx.burst(pos.clone().setY(0.1), { count: 14, speed: 1.6, flat: true, color: pal.hot, color2: pal.main, size: 0.07, life: 0.5, drag: 2 });
  } else {
    fx.shockwave(pos, pal.main, 0.7, 0.35);
    fx.burst(pos.clone().setY(0.05), { count: 26, radius: 0.22, speed: 0.6, up: 3.2, color: 0xffd070, color2: 0xff2a00, size: 0.1, size1: 0.02, life: 0.55 });
    fx.burst(pos.clone().setY(0.2), { count: 6, radius: 0.2, speed: 0.4, smoke: true, color: 0x140c0c, bright: 1, size: 0.25, size1: 0.6, life: 1.1, gravity: -0.6 });
    o.visible = true;
    o.position.y = pos.y - 1.0;
    await fx.tween(0.42, (e) => { o.position.y = pos.y - 1.0 * (1 - e); }, ease.back);
  }
  o.position.y = pos.y;
  await settle(fx, ud, 0.12, 0.24);
  ud.busy = false;
}

// ---------------------------------------------------------------- take-backs
// Rewind to `state`: pieces slide back to their old squares on a trail of motes, captured pieces
// reform from converging sparks, pieces that no longer exist (a promoted queen) dwindle away.
// Also used for stepping through a finished game in review: `fast` shortens it, and a `token`
// lets the next step cancel this one (pieces then carry on from wherever they are).
export async function rewindAnim(ctx, state, { token = null, fast = false, streak = false } = {}) {
  const { fx, pieces } = ctx;
  const T = fast ? 0.6 : 1;
  const want = new Map();
  state.board.forEach((p, s) => { if (p) want.set(p.id, { p, s }); });
  const jobs = [];
  const zero = new THREE.Vector3(), q = new THREE.Vector3();
  const fade = (o) => {
    o.userData.busy = true;
    const c = col(PAL[o.userData.color].alt, 2);
    return fx.tween(0.3 * T, (e) => {
      o.scale.setScalar(Math.max(0.01, 1 - e));
      q.copy(o.position).add(new THREE.Vector3(rand(-0.2, 0.2), rand(0.1, 0.8), rand(-0.2, 0.2)));
      fx.glow.spawn(q, new THREE.Vector3(0, rand(0.2, 0.8), 0), c, c, 0.06, 0.01, 0.5, 0, 0);
    }, ease.in, token).then((ok) => { if (ok !== false) ctx.removePiece(o); });
  };
  for (const [id, o] of [...pieces]) {
    const w = want.get(id);
    const same = w && o.userData.type === w.p.t && o.userData.color === w.p.c;
    if (!same) { jobs.push(fade(o)); continue; }
    const to = ctx.sqPos(w.s);
    const from = o.position.clone();
    if (from.distanceTo(to) < 0.02) continue;
    o.userData.busy = true;
    const c0 = col(PAL[o.userData.color].alt, 1.8), c1 = col(PAL[o.userData.color].main, 0.2);
    // undo: a blue streak of light is left along the path the piece slides back on
    const last = from.clone();
    if (streak) sfx.whoosh(0.2);
    jobs.push(fx.tween((0.4 + from.distanceTo(to) * 0.05) * T, (e) => {
      o.position.lerpVectors(from, to, e);
      o.position.y = Math.sin(PI * e) * 0.12;
      if (streak) {
        const d = last.distanceTo(o.position), n = Math.ceil(d / 0.025);
        for (let i = 0; i < n; i++) {
          q.lerpVectors(last, o.position, (i + 1) / n);
          const y = q.y;
          for (const h of [0.18, 0.34, 0.5]) {
            q.y = y + h + rand(-0.03, 0.03);
            fx.glow.spawn(q, zero, streakHot, streakCool, h === 0.34 ? 0.12 : 0.08, 0.01, 0.8, 0, 0);
          }
        }
        last.copy(o.position);
      }
      for (let i = 0; i < 2; i++) {
        q.copy(o.position).add(new THREE.Vector3(rand(-0.15, 0.15), 0, rand(-0.15, 0.15))).setY(rand(0.1, 0.6));
        fx.glow.spawn(q, zero, c0, c1, rand(0.04, 0.07), 0.005, 0.45, 0, 0);
      }
    }, ease.inOut, token));
  }
  await fx.wait(0.12 * T);
  if (token && token.cancelled) return;
  for (const [id, w] of want) {
    const o = pieces.get(id);
    if (o && o.userData.type === w.p.t && o.userData.color === w.p.c) continue;
    jobs.push((async () => {
      if (o) await fx.wait(0.3 * T); // a promoted piece dwindles first (above), then its pawn reforms
      const pos = ctx.sqPos(w.s);
      const pal = PAL[w.p.c];
      await converge(fx, () => pos.clone().setY(0.45), pal.alt, 0.35 * T, 0.6, 200);
      if (pieces.get(id) || (token && token.cancelled)) return;
      const n = ctx.spawnPiece(id, w.p.t, w.p.c, w.s);
      if (!n.userData || !n.userData.fig) return;
      n.userData.busy = true;
      n.scale.setScalar(0.01);
      fx.burst(pos.clone().setY(0.45), { count: 30, speed: 1.4, color: 0xffffff, color2: pal.alt, size: 0.08, size1: 0.01, life: 0.45 });
      await fx.tween(0.3 * T, (e) => n.scale.setScalar(Math.max(0.01, e)), ease.back, token);
      n.scale.setScalar(1);
    })());
  }
  await Promise.all(jobs);
}

const streakHot = col(0xbfe0ff, 1.6), streakCool = col(0x1c4cff, 0.35);

// ---------------------------------------------------------------- time runs out
// The army whose clock ran dry crumbles like sand: each piece sinks into a pouring heap of grains
export async function sandCollapse(ctx, color) {
  const { fx } = ctx;
  const sand0 = col(0xd8c08a, 0.9), sand1 = col(0x8a7450, 0.6);
  const all = [...ctx.pieces.values()].filter((o) => o.visible && o.parent && !o.userData.dying && o.userData.color === color);
  sfx.whoosh(0.4);
  await Promise.all(all.map((o) => fx.wait(rand(0, 0.7)).then(async () => {
    const ud = o.userData;
    ud.busy = true;
    ud.tableau = true; // rebuilt fresh by the next sync
    const base = o.position.clone(), p = new THREE.Vector3(), v = new THREE.Vector3();
    await fx.tween(1.1, (e) => {
      o.scale.set(1 + 0.14 * e, Math.max(0.01, 1 - e), 1 + 0.14 * e);
      for (let i = 0; i < 3; i++) {
        const a = rand(0, PI * 2), r = rand(0.03, 0.18);
        p.set(base.x + Math.cos(a) * r, 0.05 + rand(0.1, 0.9) * (1 - e), base.z + Math.sin(a) * r);
        v.set(Math.cos(a) * rand(0.1, 0.5), rand(-0.1, 0.2), Math.sin(a) * rand(0.1, 0.5));
        fx.smoke.spawn(p, v, sand0, sand1, rand(0.04, 0.08), 0.03, rand(0.6, 1), 3, 1.5);
      }
    }, ease.in);
    o.visible = false;
    fx.burst(base.clone().setY(0.05), { count: 18, radius: 0.18, speed: 0.35, flat: true, smoke: true, color: 0xc8b07a, bright: 0.8, size: 0.14, size1: 0.2, life: 2.6, drag: 4 });
  })));
}

// ---------------------------------------------------------------- turn handoff
// The side to move straightens up in a quick wave across the files
export function readyWave(ctx, color) {
  const { fx } = ctx;
  for (const o of ctx.pieces.values()) {
    const ud = o.userData;
    if (ud.color !== color || ud.busy || !o.visible) continue;
    const x = color === 'w' ? o.position.x : -o.position.x; // left to right from that side
    fx.wait((x + 3.5) * 0.045).then(() => fx.tween(0.3, (_e, k) => {
      if (ud.busy) return;
      const s = Math.sin(PI * k);
      ud.fig.scale.set(1 - 0.02 * s, 1 + 0.06 * s, 1 - 0.02 * s);
    }, ease.linear)).then(() => { if (!ud.busy) ud.fig.scale.setScalar(1); });
  }
}

// ---------------------------------------------------------------- draws
// The two kings turn to each other and bow; everyone else lowers their weapons
export async function drawBow(ctx) {
  const { fx } = ctx;
  const all = [...ctx.pieces.values()].filter((o) => o.visible && o.parent && !o.userData.dying);
  const kings = { w: all.find((o) => o.userData.type === 'k' && o.userData.color === 'w'), b: all.find((o) => o.userData.type === 'k' && o.userData.color === 'b') };
  for (const o of all) { o.userData.busy = true; o.userData.tableau = true; }
  const jobs = all.filter((o) => o.userData.type !== 'k').map((o) => fx.wait(rand(0, 0.3)).then(() =>
    pose(fx, o.userData, o.userData.arm ? { arm: 0.4, wrist: 0.25, lean: o.userData.type === 'r' ? 0 : 0.08 } : { lean: o.userData.type === 'r' ? 0 : 0.06 }, 0.6)));
  if (kings.w && kings.b) {
    jobs.push((async () => {
      await Promise.all([
        turn(fx, kings.w, yawTo(kings.w.position, kings.b.position), 0.4),
        turn(fx, kings.b, yawTo(kings.b.position, kings.w.position), 0.4),
      ]);
      await Promise.all(['w', 'b'].map((c) => pose(fx, kings[c].userData, { lean: 0.3, arm: 0.3 }, 0.4, ease.out)));
      for (const c of ['w', 'b']) fx.burst(kings[c].position.clone().setY(0.1), { count: 18, speed: 1.2, flat: true, color: PAL[c].hot, color2: PAL[c].main, size: 0.07, life: 0.6, drag: 2 });
      await fx.wait(0.35);
      await Promise.all(['w', 'b'].map((c) => pose(fx, kings[c].userData, { lean: 0.06, arm: 0 }, 0.4)));
    })());
  }
  await Promise.all(jobs);
}

// ---------------------------------------------------------------- ghosts
// A see-through copy of a piece (premove and hint previews). It shares the piece's
// geometry; only its tinted, transparent materials are its own (freed by removeGhost).
const _inv = new THREE.Matrix4();
export function makeGhost(piece, hex, opacity = 0.35) {
  piece.updateMatrixWorld(true);
  _inv.copy(piece.matrixWorld).invert();
  const g = new THREE.Group();
  const mats = new Map();
  const tint = new THREE.Color(hex);
  piece.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry) return;
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    let m = mats.get(src);
    if (!m) {
      m = breakable(src);
      m.depthWrite = false;
      m.opacity = opacity;
      if (m.emissive) { m.emissive.copy(tint); m.emissiveIntensity = 0.7; } else if (m.color) m.color.lerp(tint, 0.5);
      mats.set(src, m);
    }
    const c = new THREE.Mesh(o.geometry, m);
    c.matrixAutoUpdate = false;
    c.matrix.multiplyMatrices(_inv, o.matrixWorld);
    c.renderOrder = 4;
    g.add(c);
  });
  g.position.copy(piece.position);
  g.quaternion.copy(piece.quaternion);
  g.userData.mats = [...mats.values()];
  g.userData.opacity = opacity;
  return g;
}
export function setGhostOpacity(g, a) { for (const m of g.userData.mats) m.opacity = a; }
export function removeGhost(g) {
  if (!g || g.userData.gone) return;
  g.userData.gone = true;
  if (g.parent) g.parent.remove(g);
  for (const m of g.userData.mats) m.dispose();
}

// Hint: a cyan ghost of the piece glides along the suggested move twice, then fades out.
// Returns a stop() that removes it early (when the hint is cleared or a move is made).
export function hintGhost(ctx, piece, toPos) {
  const { fx } = ctx;
  const g = makeGhost(piece, 0x67d6ff, 0.0);
  fx.scene.add(g);
  const from = piece.position.clone(), to = toPos.clone();
  g.rotation.y = yawTo(from, to);
  const token = { cancelled: false };
  const dist = from.distanceTo(to);
  const arc = piece.userData.type === 'n' ? 0.7 : Math.min(0.18, dist * 0.08);
  const c0 = col(0x67d6ff, 2), zero = new THREE.Vector3(), p = new THREE.Vector3();
  (async () => {
    for (let loop = 0; loop < 2 && !token.cancelled; loop++) {
      await fx.tween(0.55 + dist * 0.06, (e, k) => {
        g.position.lerpVectors(from, to, e);
        g.position.y = Math.sin(PI * e) * arc;
        setGhostOpacity(g, 0.42 * Math.min(1, k * 5) * Math.min(1, (1 - k) * 4 + (loop === 0 ? 0.6 : 0)));
        p.copy(g.position).setY(g.position.y + rand(0.1, 0.5));
        fx.glow.spawn(p, zero, c0, c0, 0.04, 0.005, 0.35, 0, 0);
      }, ease.inOut, token);
      if (!token.cancelled) await fx.wait(0.25);
    }
    removeGhost(g);
  })();
  return () => { token.cancelled = true; removeGhost(g); };
}
