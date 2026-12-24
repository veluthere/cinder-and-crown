// The second attack of every piece. Each capture picks between a piece's two styles (see STYLE in
// attacks.js). `secondStyles(h)` receives the shared choreography helpers and returns the styles;
// like the originals, each resolves to true when the attacker already stands on its destination.
import * as THREE from 'three';
import { ease, rand } from './effects.js';
import { sfx } from './audio.js';

const PI = Math.PI, TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- conjured things
// Weapons and beasts made of light or fire: bright at the silhouette, streaked by moving noise,
// appearing and vanishing along a burning edge (uShow 0..1)
const spiritMaterial = (inner, outer, { fire = 0, solid = 0.35 } = {}) => new THREE.ShaderMaterial({
  uniforms: {
    uIn: { value: new THREE.Color(inner) }, uOut: { value: new THREE.Color(outer) }, uTime: { value: 0 }, uShow: { value: 0 },
    uFire: { value: fire }, uSolid: { value: solid }, uAlpha: { value: 1 },
  },
  vertexShader: /* glsl */`varying vec3 vN, vE, vP;
void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 e = modelViewMatrix * vec4(position, 1.0); vE = -e.xyz; gl_Position = projectionMatrix * e; }`,
  fragmentShader: /* glsl */`uniform vec3 uIn, uOut; uniform float uTime, uShow, uFire, uSolid, uAlpha; varying vec3 vN, vE, vP;
float h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 q = vP * 7.0 + (uFire > 0.5 ? vec3(0.0, -uTime * 1.5, uTime * 4.0) : vec3(0.0, uTime * 1.6, 0.0));
  float n = n3(q) * 0.65 + n3(q * 2.3) * 0.35, gate = uShow * 1.25 - n;
  if (gate < 0.0) discard;
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vE))), 1.6);
  float edge = smoothstep(0.18, 0.0, gate) * step(uShow, 0.999);
  vec3 c = mix(uOut, uIn, clamp(rim * 0.9 + n * 0.5 * uFire, 0.0, 1.0)) * (uSolid + rim * 1.7 + n * n * uFire * 1.3) + uIn * edge * 1.6;
  gl_FragColor = vec4(c, uAlpha);
}`,
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});
const lathe = (pts, seg = 8) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

function lightSword(mat) { // point down at the origin, 0.72 tall
  const g = new THREE.Group();
  const blade = new THREE.Mesh(lathe([[0, 0], [0.034, 0.1], [0.03, 0.5], [0.02, 0.52]], 4), mat);
  blade.scale.z = 0.45;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.022, 0.03), mat);
  guard.position.y = 0.52;
  const grip = new THREE.Mesh(lathe([[0.013, 0.52], [0.013, 0.66], [0.025, 0.685], [0, 0.72]], 8), mat);
  g.add(blade, guard, grip);
  return g;
}
function warHammer(mat) { // the striking face at the origin, haft rising along +y
  const g = new THREE.Group();
  const head = new THREE.Mesh(lathe([[0, 0], [0.25, 0], [0.29, 0.04], [0.29, 0.08], [0.23, 0.12], [0.23, 0.42], [0.29, 0.46], [0.29, 0.5], [0.22, 0.54], [0, 0.56]], 8), mat);
  head.rotation.z = PI / 2; head.position.set(0.28, 0.26, 0);
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.25, 8), mat); haft.position.y = 1.0;
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), mat); pommel.position.y = 1.66;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.02, 6, 28), mat); ring.rotation.y = PI / 2; ring.position.y = 0.26;
  g.add(head, haft, pommel, ring);
  return g;
}
const dropAll = (scene, o) => { scene.remove(o); const mats = new Set(); o.traverse((m) => { if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose(); if (m.material) mats.add(m.material); }); for (const m of mats) m.dispose(); };

const SPIKE = new THREE.MeshStandardMaterial({ color: 0x1b161c, roughness: 0.28, metalness: 0.35, flatShading: true, emissive: 0xff3a08, emissiveIntensity: 0 });
function spikeGeo(h, r) { // a leaning, faceted shard of obsidian
  const g = new THREE.CylinderGeometry(r * 0.04, r, h, 5, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = (p.getY(i) + h / 2) / h;
    if (k > 0.05 && k < 0.95) { p.setX(i, p.getX(i) * rand(0.85, 1.2)); p.setZ(i, p.getZ(i) * rand(0.85, 1.2)); }
    p.setY(i, p.getY(i) + h / 2);
  }
  g.computeVertexNormals();
  return g;
}

// materials to compile at load, so the first use of a style doesn't stall
export const secondWarm = () => [new THREE.Mesh(new THREE.PlaneGeometry(1, 1), spiritMaterial(0, 0)), new THREE.Mesh(new THREE.PlaneGeometry(1, 1), SPIKE)];

export function secondStyles(h) {
  const { PAL, REST, wpos, col, turn, glide, pose, lift, tilt, trail, converge, kill, impact, pierce, settle, landingDust, dust, chips, LAVA_STONE } = h;

  // the victim is shoved: slides back along `dir` and rocks on its heels
  const stagger = (fx, V, dir, dist = 0.14, dur = 0.16) => {
    const ud = V.userData, p0 = V.position.clone(), f = ud.fig;
    return fx.tween(dur, (e) => { V.position.copy(p0).addScaledVector(dir, dist * e); f.rotation.x = -0.32 * e; }, ease.out);
  };
  const spin = (ud) => { if (ud.wrist) ud.wrist.rotation.x -= TAU; }; // same grip after a full twirl

  return {
    // Crusader: charges behind the shield, slams the enemy off balance, twirls the spear overhead
    // and drives it down
    async shieldBash(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, pal = PAL[ud.color], hit = info.victimPos.clone().setY(0.42);
      const stand = info.victimPos.clone().addScaledVector(info.dir, -0.62);
      await pose(fx, ud, { arm: -0.25, wrist: 0.25, lean: -0.1, fwd: -0.08 }, 0.2, ease.out);
      sfx.whoosh(0.3);
      await Promise.all([glide(fx, A, stand, { arc: 0.05, dur: 0.2 + A.position.distanceTo(stand) * 0.08 }), pose(fx, ud, { lean: 0.3, fwd: 0.16 }, 0.2, ease.in)]);
      sfx.clang(0.9); fx.shake(0.12); fx.hitstop(0.05);
      fx.burst(hit, { count: 26, speed: 3.6, color: 0xffffff, color2: pal.main, size: 0.06, size1: 0.01, life: 0.35, gravity: 4 });
      fx.shockwave(info.victimPos, pal.hot, 0.7, 0.3, 0.4);
      const shove = stagger(fx, V, info.dir);
      const y0 = A.position.y;
      await pose(fx, ud, { lean: -0.12, fwd: -0.04, arm: -2.0, wrist: 2.4 }, 0.16, ease.out);
      sfx.whoosh(0.35);
      await Promise.all([ // up with the spear twirling
        pose(fx, ud, { arm: -2.35, wrist: 4.85, lean: -0.18 }, 0.26, ease.inOut),
        fx.tween(0.26, (e) => { A.position.y = y0 + 0.42 * e; }, ease.out), shove,
      ]);
      trail(fx, ud, pal.hot, 0.16, 0.09, 0.3);
      sfx.slash();
      const p0 = A.position.clone();
      await Promise.all([
        pose(fx, ud, { arm: -1.35, wrist: 3.95, lean: 0.34, fwd: 0.22 }, 0.11, ease.in),
        fx.tween(0.11, (e) => { A.position.y = p0.y * (1 - e) + y0 * e; }, ease.in),
      ]);
      pierce(fx, hit, info.dir.clone().setY(-0.6), pal);
      impact(fx, hit, pal, 1.1);
      const death = kill(ctx, V, { dir: info.dir, power: 0.8 });
      await fx.wait(0.24);
      spin(ud);
      await pose(fx, ud, REST, 0.34);
      await death;
      return false;
    },

    // Dragonkin: springs into the air on beating wings and falls on the enemy spear first
    async wingDive(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, pal = PAL[ud.color];
      await Promise.all([fx.tween(0.16, (e) => { f.scale.y = 1 - 0.16 * e; }, ease.out), pose(fx, ud, { lean: 0.12, arm: -0.4, wrist: 0.4 }, 0.16)]);
      ud.flapFast = true;
      sfx.whoosh(0.5);
      const from = A.position.clone(), top = info.victimPos.clone().addScaledVector(info.dir, -0.35).setY(1.6), to = info.destPos.clone();
      fx.burst(from.clone().setY(0.1), { count: 16, speed: 1.6, flat: true, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.18, size1: 0.45, life: 0.6, drag: 3 });
      await Promise.all([
        fx.tween(0.42, (e) => { A.position.lerpVectors(from, top, e); f.scale.y = Math.min(1, 0.84 + e); f.rotation.x = -0.25 * Math.sin(PI * e); }, ease.out),
        pose(fx, ud, { arm: -1.7, wrist: 3.6, lean: 0 }, 0.4, ease.inOut),
      ]);
      await fx.during(0.2, (_dt, k) => { A.position.y = 1.6 + 0.06 * Math.sin(PI * k); f.rotation.x = 0.35 * k; });
      sfx.dive();
      trail(fx, ud, pal.hot, 0.24, 0.1, 0.35);
      let death = null;
      const hit = info.victimPos.clone().setY(0.5);
      await fx.tween(0.2, (e, k) => {
        A.position.lerpVectors(top, to, e);
        f.rotation.x = 0.35 + 0.35 * (1 - Math.abs(2 * k - 1));
        fx.burst(A.position.clone().setY(A.position.y + 0.3), { count: 7, speed: 0.4, color: pal.hot, color2: 0xa01800, size: 0.12, size1: 0.02, life: 0.4 });
        if (!death && e > 0.62) { pierce(fx, hit, info.dir.clone().setY(-1), pal); sfx.slash(); death = kill(ctx, V, { dir: info.dir, power: 1.2 }); }
      }, ease.in);
      A.position.copy(to);
      ud.flapFast = false;
      landingDust(fx, to, 1.1);
      fx.burst(to.clone().setY(0.1), { count: 40, speed: 2.6, flat: true, color: 0xffb060, color2: 0xa01800, size: 0.1, size1: 0.02, life: 0.5, drag: 2 });
      settle(fx, ud, 0.16, 0.36);
      await Promise.all([pose(fx, ud, REST, 0.4), tilt(fx, ud, 0, 0.2, ease.out)]);
      await death;
      return true;
    },

    // Paladin Rider: gallops up and around the enemy on the air, binding it in a ribbon of light,
    // then rides down through it
    async ribbonRide(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, pal = PAL[ud.color], c = info.victimPos;
      sfx.vow();
      await Promise.all([pose(fx, ud, { arm: -0.5, wrist: -0.6, lean: -0.24 }, 0.28, ease.out), tilt(fx, ud, -0.3, 0.28, ease.out)]);
      ud.flapFast = true;
      const from = A.position.clone(), a0 = Math.atan2(-info.dir.x, -info.dir.z), R = 0.82;
      const P = V3(), Q = V3(), at = (k, out) => {
        const j = Math.min(1, k / 0.22), s = j * j * (3 - 2 * j), a = a0 + TAU * 1.0 * Math.max(0, (k - 0.12) / 0.88), r = R * (1 - 0.15 * k);
        out.set(c.x + Math.sin(a) * r, 0.42 + 0.55 * k, c.z + Math.cos(a) * r);
        return out.set(from.x + (out.x - from.x) * s, from.y + (out.y - from.y) * s, from.z + (out.z - from.z) * s);
      };
      const c0 = col(pal.hot, 2.2), c1 = col(pal.main, 0.5), zero = V3(), last = V3().copy(from);
      let hoof = 0;
      pose(fx, ud, { arm: 0.2, wrist: 1.2, lean: 0.12 }, 0.3);
      await fx.tween(0.95, (_e, k, dt) => {
        at(k, P); at(Math.min(1, k + 0.02), Q);
        A.position.copy(P);
        if (k < 0.97) { let d = Math.atan2(Q.x - P.x, Q.z - P.z) - A.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); A.rotation.y += d * Math.min(1, (dt || 0) * 16); }
        f.rotation.x = Math.sin(k * PI * 8) * 0.12; f.rotation.z = 0.2 * Math.min(1, k * 5); // leaning into the turn
        const n = Math.max(1, Math.ceil(last.distanceTo(P) / 0.03));
        for (let i = 0; i < n; i++) { Q.lerpVectors(last, P, i / n); Q.y += 0.35; fx.glow.spawn(Q, zero, c0, c1, 0.10, 0.03, 1.15 - k * 0.4, 0, 0); if (i % 2) { Q.y -= 0.18; fx.glow.spawn(Q, zero, c0, c1, 0.05, 0.02, 0.9 - k * 0.3, 0, 0); } }
        last.copy(P);
        if ((hoof -= dt || 0) <= 0) { hoof = 0.12; sfx.hoof(); fx.burst(P, { count: 5, speed: 0.8, color: 0xffffff, color2: pal.main, size: 0.06, size1: 0.01, life: 0.35, gravity: 2 }); }
      }, ease.linear);
      // turn in and ride down through the bound enemy
      const s = A.position.clone(), hit = c.clone().setY(0.45);
      await Promise.all([turn(fx, A, Math.atan2(c.x - s.x, c.z - s.z), 0.16), pose(fx, ud, { arm: -0.9, wrist: -0.7, lean: -0.15 }, 0.16, ease.out), fx.tween(0.16, (e) => { f.rotation.z = 0.2 * (1 - e); f.rotation.x = -0.35 * e; })]);
      sfx.whoosh(0.4); sfx.slash();
      trail(fx, ud, pal.hot, 0.24, 0.11, 0.4);
      pose(fx, ud, { arm: 0.95, wrist: 1.4, lean: 0.24 }, 0.14, ease.in);
      let death = null;
      await fx.tween(0.2, (e) => {
        A.position.lerpVectors(s, info.destPos, e);
        f.rotation.x = -0.35 + 0.5 * e;
        if (!death && e > 0.45) { fx.slash(hit, s, pal.hot, 1.5, PI / 2.4, 0.34); fx.slash(hit, s, 0xffffff, 1.2, -PI / 3, 0.3); death = kill(ctx, V, { dir: info.dir, power: 1.3 }); }
      }, ease.in);
      ud.flapFast = false;
      landingDust(fx, info.destPos, 1.2);
      settle(fx, ud, 0.14, 0.36);
      await Promise.all([pose(fx, ud, REST, 0.35), tilt(fx, ud, 0, 0.28)]);
      await death;
      return true;
    },

    // Drake: seizes the enemy in its claws, carries it high over the board and hurls it down
    async skyDrop(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, vf = V.userData.fig, pal = PAL[ud.color], c = info.victimPos;
      await Promise.all([fx.tween(0.2, (e) => { f.scale.y = 1 - 0.14 * e; }), pose(fx, ud, { arm: -0.6, lean: -0.2 }, 0.22, ease.out)]);
      ud.flapFast = true;
      sfx.whoosh(0.5);
      const from = A.position.clone(), over = c.clone().setY(0.72), p = V3();
      await fx.tween(0.34, (e, k) => { // the swoop
        p.lerpVectors(from, over, e); p.y += Math.sin(PI * e) * 0.55; A.position.copy(p);
        f.scale.y = Math.min(1, 0.86 + k * 2); f.rotation.x = -0.3 + 0.65 * e;
      }, ease.inOut);
      sfx.slash(); fx.shake(0.08); fx.hitstop(0.05);
      fx.burst(c.clone().setY(0.75), { count: 22, speed: 2.6, color: pal.hot, color2: 0xa01800, size: 0.07, size1: 0.01, life: 0.4, gravity: 3 });
      const TOP = 1.45, v0 = V.position.clone(), yaw0 = A.rotation.y;
      let beat = 0;
      await fx.tween(0.8, (e, k, dt) => { // up it goes, struggling
        const y = TOP * e;
        A.position.set(c.x + Math.sin(k * 7) * 0.05, 0.72 + y, c.z);
        A.rotation.y = yaw0 + 1.6 * e;
        f.rotation.x = 0.35 - 0.2 * e;
        V.position.set(A.position.x, v0.y + y, A.position.z);
        V.rotation.y += (dt || 0) * 2.4;
        vf.rotation.x = 0.25 * Math.sin(k * 26); vf.rotation.z = 0.2 * Math.cos(k * 21);
        if ((beat -= dt || 0) <= 0) { beat = 0.2; sfx.wing(); fx.burst(c.clone().setY(0.06), { count: 10, speed: 1.6 * (1 - k) + 0.4, flat: true, smoke: true, color: 0x8a8090, bright: 0.6, size: 0.16, size1: 0.45, life: 0.6, drag: 3 }); }
      }, ease.inOut);
      await fx.during(0.12, () => {});
      sfx.dive();
      const y1 = V.position.y;
      const swing = pose(fx, ud, { arm: 0.8, lean: 0.3 }, 0.14, ease.in);
      await fx.tween(0.26, (e) => { // and down
        V.position.set(c.x, y1 * (1 - e) + v0.y * e, c.z);
        vf.rotation.x = 2.6 * e;
        fx.burst(V.position.clone().setY(V.position.y + 0.4), { count: 4, speed: 0.3, smoke: true, color: 0x8a8090, bright: 0.5, size: 0.12, size1: 0.3, life: 0.4 });
      }, ease.in);
      V.position.copy(v0); vf.rotation.set(0, 0, 0);
      const death = kill(ctx, V, { dir: info.dir, power: 0.5 });
      landingDust(fx, c, 1.6);
      await swing;
      const s = A.position.clone(), t = info.destPos;
      await fx.tween(0.42, (e) => { A.position.lerpVectors(s, t, e); A.rotation.y = yaw0 + 1.6 * (1 - e); f.rotation.x = 0.15 + 0.2 * Math.sin(PI * e); }, ease.inOut);
      ud.flapFast = false;
      landingDust(fx, t, 0.9);
      sfx.impact(0.8);
      settle(fx, ud, 0.13, 0.34);
      await Promise.all([pose(fx, ud, REST, 0.35), tilt(fx, ud, 0, 0.3)]);
      await death;
      return true;
    },

    // Templar Priest: a hammer of light takes shape over the enemy, swings back and falls
    async lightHammer(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, c = info.victimPos;
      sfx.holy();
      await Promise.all([lift(fx, ud, 0.16, 0.35), pose(fx, ud, { arm: -1.2, lean: -0.12 }, 0.38, ease.out)]);
      const mat = spiritMaterial(0xfff2cc, 0xffa838, { solid: 0.3 }), ham = warHammer(mat), g = new THREE.Group();
      // it swings from the end of its haft, so hang it from a pivot
      ham.position.y = -1.62; g.add(ham);
      g.position.copy(c).setY(1.62 + 0.75).addScaledVector(info.dir, -1.0);
      const yaw = Math.atan2(info.dir.x, info.dir.z);
      g.rotation.set(0, yaw, 0, 'YXZ');
      ham.rotation.y = PI / 2; // the striking face looks along the swing
      fx.scene.add(g);
      const piv = V3(c.x, 0, c.z).addScaledVector(info.dir, -1.45).setY(0.62);
      const put = (a) => { g.position.copy(piv); g.rotation.x = a; };
      ham.position.y = -1.62; ham.rotation.x = 0;
      // pivot by the pommel, head outward: angle 0 points straight up, PI/2 lies toward the enemy
      ham.rotation.set(PI, PI / 2, 0, 'YXZ'); ham.position.set(0, 1.62, 0);
      put(-0.2);
      await fx.during(0.55, (dt, k) => {
        mat.uniforms.uTime.value += dt; mat.uniforms.uShow.value = k;
        put(-0.2 - 0.45 * k * k);
        const tip = V3(0, 1.4, 0).applyEuler(g.rotation).add(g.position);
        fx.burst(tip, { count: 3, radius: 0.35, speed: 0.4, color: 0xffffff, color2: 0xffc860, size: 0.06, size1: 0.01, life: 0.5 });
      });
      sfx.whoosh(0.6);
      pose(fx, ud, { arm: -0.8, lean: 0.14 }, 0.16, ease.in);
      const vf = V.userData.fig, c0 = col(0xfff0c8, 1.6), c1 = col(0xffb040, 0.3), zero = V3(), tip = V3();
      await fx.tween(0.2, (e, _k, dt) => {
        mat.uniforms.uTime.value += dt || 0;
        put(-0.65 + (PI / 2 + 0.55) * e);
        for (let i = 0; i < 12; i++) { tip.set(rand(-0.25, 0.25), rand(1.2, 1.6), 0).applyEuler(g.rotation).add(g.position); fx.glow.spawn(tip, zero, c0, c1, 0.12, 0.02, 0.3, 0, 0); }
      }, (k) => k * k * k);
      vf.scale.set(1.35, 0.35, 1.35); // crushed
      fx.beam(c, 0xffe2a0, 0.3, 0.6);
      fx.burst(c.clone().setY(0.3), { count: 60, speed: 4.4, flat: true, up: 1, color: 0xffffff, color2: 0xffc860, size: 0.1, life: 0.7, drag: 1.5 });
      sfx.anvil();
      info.death = kill(ctx, V, { dir: info.dir, power: 0.45 });
      await fx.during(0.45, (dt, k) => { mat.uniforms.uTime.value += dt; put(PI / 2 - 0.1 - 0.16 * Math.sin(PI * Math.min(1, k * 1.6))); mat.uniforms.uShow.value = 1 - k; });
      dropAll(fx.scene, g);
      await Promise.all([lift(fx, ud, 0, 0.35), pose(fx, ud, REST, 0.35)]);
      return false;
    },

    // Flame Cultist: strikes the floor with the staff; three serpents of fire race out, coil up
    // around the enemy and burn it where it stands
    async serpents(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, c = info.victimPos;
      sfx.dark();
      await Promise.all([lift(fx, ud, 0.16, 0.34), pose(fx, ud, { arm: -1.35, wrist: 1.35, lean: -0.14 }, 0.36, ease.out), converge(fx, () => wpos(ud.emitter), 0xff7a20, 0.36, 0.5)]);
      await Promise.all([lift(fx, ud, 0, 0.1, ease.in), pose(fx, ud, { arm: -0.7, wrist: 0.7, lean: 0.16 }, 0.1, ease.in)]);
      const start = A.position.clone().addScaledVector(info.dir, 0.34).setY(0.05);
      fx.shockwave(start, 0xff5a10, 0.9, 0.35); fx.shake(0.08); sfx.serpent();
      const side = V3(info.dir.z, 0, -info.dir.x), dist = start.distanceTo(c), run = 0.3 + dist * 0.07, coil = 0.75;
      const hot = col(0xffd070, 2.4), red = col(0xff2400, 1.2), dim = col(0x500800, 1), p = V3(), zero = V3(), v = V3();
      const path = (i, t, out) => { // t: 0..1 on the floor, 1..2 winding up around the victim
        const ph = (i / 3) * TAU, end = Math.atan2(-info.dir.x, -info.dir.z) + ph;
        if (t < 1) {
          const w = Math.sin(t * PI * 3 + ph) * 0.26 * Math.sin(PI * Math.min(1, t * 1.05)) + (i - 1) * 0.3 * Math.sin(PI * t);
          out.lerpVectors(start, c, t).addScaledVector(side, w);
          const r = Math.min(1, Math.max(0, (t - 0.6) / 0.4));
          out.x += Math.sin(end) * 0.36 * r; out.z += Math.cos(end) * 0.36 * r; out.y = 0.07;
        } else { const u = t - 1, a = end + u * TAU * 1.5, r = 0.36 - 0.1 * u; out.set(c.x + Math.sin(a) * r, 0.07 + u * 0.95, c.z + Math.cos(a) * r); }
        return out;
      };
      const vf = V.userData.fig;
      let t = 0;
      await fx.during(run + coil, (dt) => {
        const t0 = t; t += dt;
        const T = (x) => (x < run ? x / run : 1 + (x - run) / coil);
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 9; j++) { path(i, T(t0 + ((t - t0) * j) / 9), p); fx.glow.spawn(p, zero, hot, red, 0.10, 0.03, 0.42, 0, 0); if (j % 4 === 0) fx.glow.spawn(p, v.set(rand(-0.3, 0.3), rand(0.3, 1.2), rand(-0.3, 0.3)), red, dim, 0.05, 0.01, 0.5, -0.5, 1); }
          path(i, T(t), p); fx.glow.spawn(p, zero, hot, hot, 0.24, 0.10, 0.06, 0, 0); // the head
        }
        if (t > run) { const u = (t - run) / coil; vf.scale.set(1 - 0.1 * u, 1 + 0.05 * u, 1 - 0.1 * u); vf.rotation.z = Math.sin(t * 60) * 0.03; }
      });
      vf.scale.setScalar(1); vf.rotation.z = 0;
      sfx.fire(1);
      fx.burst(c.clone().setY(0.6), { count: 90, speed: 3.6, up: 1.5, color: 0xffd080, color2: 0xff2000, size: 0.13, size1: 0.02, life: 0.8, drag: 1.5 });
      info.death = kill(ctx, V, { dir: info.dir, power: 0.8, style: 'burn' });
      await fx.wait(0.3);
      await pose(fx, ud, REST, 0.4);
      return false;
    },

    // Cathedral Tower: a volley of light goes up from the battlements and rains down on the enemy
    async lightRain(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, c = info.victimPos, N = 11, KILL = 6;
      sfx.charge(0.4);
      await converge(fx, () => wpos(ud.emitter), 0xffd27a, 0.34, 0.5);
      const mat = new THREE.MeshBasicMaterial({ color: col(0xffd27a, 4) }), geo = lathe([[0, -0.3], [0.016, -0.26], [0.016, 0.1], [0.045, 0.1], [0, 0.26]], 6);
      geo.rotateX(PI / 2);
      const from = wpos(ud.emitter);
      const jobs = [];
      for (let i = 0; i < N; i++) {
        jobs.push((async () => {
          await fx.wait(i * 0.055);
          const b = new THREE.Mesh(geo, mat), a = i * 2.4, r = i === KILL ? 0 : rand(0.08, 0.34);
          fx.scene.add(b);
          const to = V3(c.x + Math.cos(a) * r, i === KILL ? 0.4 : 0.05, c.z + Math.sin(a) * r);
          if (i % 2 === 0) sfx.arrow();
          f.position.y = -0.012; fx.tween(0.08, (e) => { f.position.y = -0.012 * (1 - e); });
          await fx.projectile(b, from, to, 2.1 + rand(-0.2, 0.3), 0.62, (p) => fx.burst(p, { count: 2, speed: 0.15, color: 0xfff3cf, color2: 0xffa030, size: 0.07, size1: 0.01, life: 0.32 }));
          fx.scene.remove(b);
          fx.burst(to, { count: 14, speed: 2.4, up: 1, color: 0xffffff, color2: 0xffc050, size: 0.07, size1: 0.01, life: 0.4, gravity: 4 });
          if (i !== KILL) { fx.shake(0.04); sfx.boltHit(); }
          if (i === KILL) { fx.beam(c, 0xffe2a0, 0.24, 0.4); info.death = kill(ctx, V, { dir: info.dir, power: 1.0 }); }
        })());
      }
      await Promise.all(jobs);
      f.position.y = 0;
      geo.dispose(); mat.dispose();
      await fx.wait(0.1);
      return false;
    },

    // Dragonspire: the floor splits; shards of obsidian erupt in a running line and impale the enemy
    async obsidian(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, c = info.victimPos;
      sfx.rumble(0.9);
      await fx.during(0.4, (_dt, k) => { f.position.y = 0.16 * k; f.rotation.z = Math.sin(k * 40) * 0.02; fx.shake(0.03); });
      await fx.tween(0.09, (e) => { f.position.y = 0.16 * (1 - e); }, ease.in);
      f.rotation.z = 0; settle(fx, ud, 0.12, 0.3); fx.shake(0.16); sfx.thud(1);
      const start = A.position.clone().addScaledVector(info.dir, 0.55), dist = start.distanceTo(c), side = V3(info.dir.z, 0, -info.dir.x);
      const mat = SPIKE.clone(), all = [];
      const erupt = (x, z, hgt, r, lean, dur) => {
        const m = new THREE.Mesh(spikeGeo(hgt, r), mat);
        m.position.set(x, -0.02, z); m.quaternion.setFromUnitVectors(V3(0, 1, 0), lean.setY(1).normalize()); m.rotateY(rand(0, TAU));
        m.castShadow = true; m.scale.set(1, 0.01, 1); fx.scene.add(m); all.push(m);
        fx.tween(dur, (e) => { m.scale.y = Math.max(0.01, e); }, ease.back);
        fx.burst(V3(x, 0.05, z), { count: 7, speed: 1.6, up: 2, color: 0xff9040, color2: 0x801000, size: 0.06, size1: 0.01, life: 0.45, gravity: 6 });
        if (Math.random() < 0.6) chips(fx, V3(x, 0.05, z), LAVA_STONE, info.dir, 2, 0.5);
      };
      mat.emissiveIntensity = 0.05;
      const n = Math.max(2, Math.round(dist / 0.24));
      for (let i = 0; i < n - 1; i++) {
        const k = i / n, q = start.clone().lerp(c, k), s = (i % 2 ? 1 : -1) * rand(0.02, 0.14);
        erupt(q.x + side.x * s, q.z + side.z * s, 0.24 + 0.34 * k + rand(-0.04, 0.05), 0.075, info.dir.clone().multiplyScalar(0.35).addScaledVector(side, s * 2), 0.16);
        fx.shake(0.05); if (i % 2 === 0) sfx.crack();
        await fx.wait(Math.min(0.045, 0.4 / n));
      }
      // the last shards burst up beneath the enemy and heave it off the floor
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU, r = i ? 0.3 : 0; erupt(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, i ? rand(0.6, 0.85) : 1.05, 0.1, V3(-Math.cos(a) * 0.3 * (i ? 1 : 0), 0, -Math.sin(a) * 0.3 * (i ? 1 : 0)), 0.14); }
      sfx.crack(); sfx.impact(1.3);
      const v0 = V.position.clone(), vf = V.userData.fig;
      await fx.tween(0.18, (e) => { V.position.y = v0.y + 0.55 * e; vf.rotation.x = -0.3 * e; }, ease.out);
      await fx.during(0.16, () => fx.shake(0.02));
      vf.rotation.x = 0;
      V.position.y = v0.y;
      info.death = kill(ctx, V, { dir: info.dir, power: 1.1 });
      fx.tween(0.7, (e) => { mat.emissiveIntensity = 0.05 + 0.45 * (1 - e); });
      await fx.wait(0.45);
      fx.tween(0.42, (e) => { for (const m of all) m.position.y = -0.02 - 1.1 * e; }, ease.in).then(() => { for (const m of all) { fx.scene.remove(m); m.geometry.dispose(); } mat.dispose(); });
      await fx.wait(0.22);
      return false;
    },

    // Saint Queen: a crown of swords made of light gathers around the enemy, then closes on it
    async swordCrown(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, c = info.victimPos, N = 8;
      sfx.holy();
      const mat = spiritMaterial(0xffffff, 0x7fb4ff, { solid: 0.5 }), ring = new THREE.Group(), swords = [];
      ring.position.copy(c); fx.scene.add(ring);
      for (let i = 0; i < N; i++) {
        const s = lightSword(mat), pivot = new THREE.Group(); // each pivot's -y runs from the grip to the heart of the target
        s.position.y = -0.36; s.scale.setScalar(1.15); pivot.add(s); ring.add(pivot);
        swords.push(pivot);
      }
      const place = (p, i, r, y, aim) => { const a = (i / N) * TAU; p.position.set(Math.sin(a) * r, y, Math.cos(a) * r); p.rotation.set(aim, a, 0, 'YXZ'); };
      let tm = 0;
      const spinRing = (dt, w) => { ring.rotation.y += dt * w; tm += dt; mat.uniforms.uTime.value = tm; };
      const rise = Promise.all([lift(fx, ud, 0.4, 0.6, ease.out), pose(fx, ud, { arm: -1.45, wrist: 1.45, lean: -0.1 }, 0.5, ease.out), converge(fx, () => wpos(ud.emitter), 0xe0f0ff, 0.6, 0.8, 160)]);
      await fx.during(0.85, (dt, k) => {
        const e = 1 - (1 - k) ** 3;
        spinRing(dt, 1.2 + 3 * k); mat.uniforms.uShow.value = Math.min(1, k * 1.5);
        swords.forEach((s, i) => place(s, i, 0.5 + 0.55 * e, 0.6 + 0.85 * e, 0.95 * e));
      });
      await rise;
      trail(fx, ud, 0xcfe4ff, 0.14, 0.08, 0.35);
      await pose(fx, ud, { arm: -1.1, wrist: 2.35, lean: 0.12 }, 0.1, ease.in);
      const heart = V3(), dive = (i, d) => fx.tween(d, (e) => {
        const r = 1.05 - 0.85 * e, y = 1.45 - 0.8 * e; place(swords[i], i, r, y, 0.95);
        swords[i].getWorldPosition(heart); fx.glow.spawn(heart, V3(), col(0xffffff, 1.6), col(0x7fb4ff, 0.4), 0.09, 0.01, 0.25, 0, 0);
      }, ease.in);
      const vf = V.userData.fig;
      const order = [0, 4, 2, 6, 1, 5, 3, 7];
      const runs = order.map(async (i, j) => {
        await fx.wait(j < 4 ? j * 0.075 : 0.36);
        await dive(i, 0.12);
        if (j < 4 || j === 4) sfx.boltHit();
        const a = ring.rotation.y + (i / N) * TAU;
        if (!V.userData.dying) { vf.rotation.x = 0.1 * Math.cos(a); vf.rotation.z = -0.1 * Math.sin(a); }
        fx.burst(c.clone().setY(0.55), { count: 10, speed: 2.4, color: 0xffffff, color2: 0x9fc8ff, size: 0.06, size1: 0.01, life: 0.35 });
        fx.shake(0.05);
      });
      await Promise.all(runs);
      vf.rotation.set(0, 0, 0);
      fx.beam(c, 0xcfe4ff, 0.34, 0.8);
      sfx.zap(); sfx.impact(1.2);
      info.death = kill(ctx, V, { dir: info.dir, power: 0.6, style: 'smite' });
      fx.during(0.6, (dt, k) => { spinRing(dt, 1); mat.uniforms.uShow.value = 1 - k; swords.forEach((s, i) => place(s, i, 0.2 + 0.5 * k, 0.65 + 1.2 * k, 0.95 + k)); }).then(() => dropAll(fx.scene, ring));
      await fx.wait(0.3);
      await Promise.all([lift(fx, ud, 0, 0.45), pose(fx, ud, REST, 0.45)]);
      return false;
    },

    // Dragon Queen: her staff looses a dragon of living flame, which soars up, turns and
    // swallows the enemy whole
    async spectreDragon(ctx, A, V, info) {
      const { fx } = ctx, parts = ctx.dragonParts && ctx.dragonParts();
      if (!parts) return h.first('fireBreath')(ctx, A, V, info);
      const ud = A.userData, c = info.victimPos;
      sfx.charge(0.6); ud.flapFast = true;
      await Promise.all([lift(fx, ud, 0.25, 0.5, ease.out), pose(fx, ud, { arm: -1.4, wrist: 1.4, lean: -0.2 }, 0.5, ease.out), converge(fx, () => wpos(ud.tip), 0xff8a30, 0.55, 0.7, 240)]);
      const mat = spiritMaterial(0xff9a30, 0xa81800, { fire: 1, solid: 0.10 }), beast = new THREE.Group(), jaw = new THREE.Group();
      const share = (g) => { g.userData.shared = true; return new THREE.Mesh(g, mat); };
      jaw.position.set(0, -0.12, -0.2); const jm = share(parts.jaw); jm.position.copy(jaw.position).negate(); jaw.add(jm);
      const horn = new THREE.ConeGeometry(0.1, 1.0, 8); horn.translate(0, 0.5, 0);
      const hr = [1, -1].map((s) => { const m = new THREE.Mesh(s > 0 ? horn : horn.clone(), mat); m.position.set(s * 0.39, 0.5, -0.45); m.rotation.set(-1.15, 0, -s * 0.28); return m; });
      beast.add(share(parts.head), jaw, ...hr);
      beast.scale.setScalar(0.01); beast.rotation.order = 'YXZ';
      fx.scene.add(beast);
      const s0 = wpos(ud.tip), side = V3(info.dir.z, 0, -info.dir.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
      const mid = s0.clone().lerp(c, 0.5);
      const path = new THREE.CatmullRomCurve3([s0, s0.clone().addScaledVector(info.dir, -0.9).addScaledVector(side, 0.9).setY(2.1), mid.clone().addScaledVector(side, 1.7).setY(2.3), c.clone().addScaledVector(side, 0.8).addScaledVector(info.dir, 0.9).setY(2.4), c.clone().setY(1.6), c.clone().setY(0.35)], false, 'centripetal');
      sfx.dragonRoar(0.7);
      trail(fx, ud, 0xff7a2a, 0.3, 0.08, 0.35);
      pose(fx, ud, { arm: -1.6, wrist: 1.9, lean: 0.05 }, 0.3);
      const P = V3(), D = V3(), b = V3(), body = col(0xff8a28, 0.8), tail = col(0xc01800, 0.6), vv = V3();
      let tm = 0, death = null, prev = 0;
      const size = 0.62;
      await fx.tween(1.45, (_e, k, dt) => {
        tm += dt || 0; mat.uniforms.uTime.value = tm; mat.uniforms.uShow.value = Math.min(1, k * 5);
        const u = k < 0.72 ? 0.80 * (k / 0.72) : 0.80 + 0.2 * ((k - 0.72) / 0.28) ** 1.6; // it hangs, then plunges
        path.getPoint(u, P); path.getTangent(Math.min(0.999, u), D);
        beast.position.copy(P); beast.lookAt(b.copy(P).add(D)); beast.rotateZ(Math.sin(tm * 6) * 0.12);
        beast.scale.setScalar(size * Math.min(1, 0.15 + k * 3.2));
        jaw.rotation.x = 0.15 + 0.75 * Math.max(0, (k - 0.6) / 0.4);
        const n = Math.round(700 * (dt || 0)); // the body: a thick rope of flame along the path just flown
        for (let i = 0; i < n; i++) {
          path.getPoint(prev + (u - prev) * (i / n), b);
          const a = rand(0, TAU), r = 0.17 * Math.sqrt(Math.random());
          vv.set(Math.cos(a) * 0.12, rand(0, 0.25), Math.sin(a) * 0.12); b.x += Math.cos(a) * r; b.y += Math.sin(a) * r; b.z += rand(-r, r);
          fx.glow.spawn(b, vv, body, tail, rand(0.12, 0.2), 0.03, rand(0.5, 0.85), -0.2, 1);
        }
        prev = u;
        if (!death && k > 0.93) { sfx.fire(1.3); death = kill(ctx, V, { dir: info.dir, power: 0.6, style: 'burn' }); }
      }, ease.linear);
      ud.flapFast = false;
      fx.burst(c.clone().setY(0.4), { count: 130, speed: 4.6, up: 2.2, color: 0xffd080, color2: 0xff2000, size: 0.16, size1: 0.02, life: 0.9, drag: 1.6 });
      fx.shockwave(c, 0xff5a10, 2.4, 0.6);
      fx.burst(c.clone().setY(0.5), { count: 22, radius: 0.3, speed: 1.2, up: 1.4, smoke: true, color: 0x1a1214, bright: 1, size: 0.3, size1: 0.9, life: 1.4, gravity: -0.6 });
      fx.during(0.25, (dt, k) => { tm += dt; mat.uniforms.uTime.value = tm; mat.uniforms.uShow.value = 1 - k; beast.scale.setScalar(size * (1 + k * 0.6)); }).then(() => dropAll(fx.scene, beast));
      info.death = death;
      await fx.wait(0.25);
      await Promise.all([lift(fx, ud, 0, 0.4), pose(fx, ud, REST, 0.4)]);
      return false;
    },

    // High King: leaps with the greatsword raised and plunges it through the enemy into the floor;
    // a cross of light opens around the blade
    async crossPlunge(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, c = info.victimPos;
      sfx.charge(0.45);
      await Promise.all([pose(fx, ud, { arm: -0.5, wrist: 0.2, lean: 0.14, fwd: -0.06 }, 0.34, ease.out), fx.tween(0.34, (e) => { f.scale.y = 1 - 0.12 * e; }), converge(fx, () => wpos(ud.tip), 0xffe6a0, 0.4, 0.6)]);
      sfx.whoosh(0.6);
      const from = A.position.clone(), to = info.destPos.clone(), p = V3();
      pose(fx, ud, { arm: -2.2, wrist: -0.3, lean: -0.2, fwd: 0 }, 0.3, ease.out);
      await fx.tween(0.44, (e, k) => { p.lerpVectors(from, to, e * 0.62); p.y = 1.7 * e; A.position.copy(p); f.scale.y = Math.min(1, 0.88 + k); f.rotation.x = -0.18 * e; }, ease.out);
      await fx.during(0.14, (dt) => { fx.burst(wpos(ud.tip), { count: Math.round(160 * dt), speed: 0.8, color: 0xffffff, color2: 0xffd27a, size: 0.09, size1: 0.01, life: 0.4 }); });
      const s = A.position.clone();
      let death = null;
      trail(fx, ud, 0xfff0c0, 0.22, 0.13, 0.4);
      sfx.slash();
      pose(fx, ud, { arm: -1.0, wrist: 3.6, lean: 0.24 }, 0.15, ease.in);
      await fx.tween(0.17, (e) => { A.position.lerpVectors(s, to, e); f.rotation.x = -0.18 + 0.34 * e; if (!death && e > 0.6) death = kill(ctx, V, { dir: info.dir, power: 1.2 }); }, ease.in);
      A.position.copy(to);
      sfx.anvil(); sfx.bellToll();
      // the cross: four bars of light racing out along the floor, and a wall of sparks above them
      const mat = new THREE.MeshBasicMaterial({ color: col(0xffe2a0, 1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const cross = new THREE.Group(), bars = [1.5, 0.95, 0.95, 0.95].map((len, i) => {
        const g = new THREE.PlaneGeometry(0.2, 1); g.rotateX(-PI / 2); g.translate(0, 0, 0.5);
        const m = new THREE.Mesh(g, mat); m.rotation.y = (i * PI) / 2; m.userData.len = len; m.scale.set(1, 1, 0.01); cross.add(m); return m;
      });
      cross.position.set(to.x, 0.035, to.z); cross.rotation.y = Math.atan2(info.dir.x, info.dir.z) + PI;
      fx.scene.add(cross);
      const v = V3(), q = V3(), c0 = col(0xfff3d0, 2.4), c1 = col(0xffb040, 0.7);
      fx.during(1.0, (dt, k) => {
        const g = 1 - (1 - Math.min(1, k * 3.5)) ** 3;
        for (const m of bars) {
          m.scale.set(1 - 0.75 * k, 1, m.userData.len * g);
          for (let i = 0; i < Math.round(110 * dt * (1 - k)); i++) { q.set(rand(-0.06, 0.06), 0, rand(0.1, 1) * m.userData.len * g).applyAxisAngle(V3(0, 1, 0), m.rotation.y + cross.rotation.y).add(cross.position); fx.glow.spawn(q, v.set(0, rand(1.4, 3.4), 0), c0, c1, rand(0.05, 0.1), 0.01, rand(0.4, 0.7), 0, 1.2); }
        }
        mat.opacity = 1 - k * k;
      }).then(() => dropAll(fx.scene, cross));
      landingDust(fx, to, 1.5);
      settle(fx, ud, 0.14, 0.36);
      await fx.wait(0.42); // kneeling over the blade
      await Promise.all([pose(fx, ud, { ...REST }, 0.45), tilt(fx, ud, 0, 0.3)]);
      await death;
      return true;
    },

    // Dragon Lord: rises on his wings, wraps himself in fire and falls like a meteor
    async meteor(ctx, A, V, info) {
      const { fx } = ctx, ud = A.userData, f = ud.fig, c = info.victimPos;
      sfx.dark(); sfx.rumble(0.9);
      await Promise.all([pose(fx, ud, { arm: -0.6, lean: 0.12 }, 0.24, ease.out), fx.tween(0.24, (e) => { f.scale.y = 1 - 0.14 * e; })]);
      ud.flapFast = true; sfx.wing(); sfx.whoosh(0.6);
      fx.shockwave(A.position, 0xff5a10, 1.1, 0.4);
      const from = A.position.clone(), top = from.clone().lerp(c, 0.45).setY(2.1), p = V3();
      await Promise.all([
        fx.tween(0.55, (e, k) => { p.lerpVectors(from, top, e); A.position.copy(p); f.scale.y = Math.min(1, 0.86 + k * 2); }, ease.out),
        pose(fx, ud, { arm: -2.3, wrist: -1.2, lean: -0.2 }, 0.5, ease.out),
      ]);
      const shellM = spiritMaterial(0xffc050, 0xe02800, { fire: 1, solid: 0.12 }), shell = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 18), shellM);
      fx.scene.add(shell);
      let tm = 0;
      const around = () => wpos(A).add(V3(0, 0.5, 0));
      await Promise.all([converge(fx, around, 0xff8a30, 0.4, 1.3, 320), fx.during(0.42, (dt, k) => { tm += dt; shellM.uniforms.uTime.value = tm; shellM.uniforms.uShow.value = 0.75 * k; shell.position.copy(around()); A.position.y = 2.1 + 0.12 * Math.sin(PI * k); f.rotation.x = 0.3 * k; })]);
      sfx.dive(1);
      const s = A.position.clone(), hot = col(0xffd080, 2.2), red = col(0xff2400, 1.1), b = V3(), v = V3();
      pose(fx, ud, { arm: -0.9, wrist: 0.7, lean: 0.3 }, 0.24, ease.in);
      await fx.tween(0.26, (e, _k, dt) => {
        A.position.lerpVectors(s, info.destPos, e);
        tm += dt || 0; shellM.uniforms.uTime.value = tm; shell.position.copy(around());
        for (let i = 0; i < 26; i++) { b.copy(shell.position).add(V3(rand(-0.4, 0.4), rand(-0.3, 0.5), rand(-0.4, 0.4))); v.set(rand(-0.4, 0.4), rand(0.4, 1.6), rand(-0.4, 0.4)); fx.glow.spawn(b, v, hot, red, rand(0.12, 0.24), 0.02, rand(0.35, 0.7), 0, 1); }
      }, (k) => k * k);
      A.position.copy(info.destPos);
      const death = kill(ctx, V, { dir: info.dir, power: 1.6 });
      sfx.fire(1.2); sfx.impact(1.9); sfx.thud(1.4);
      fx.shake(0.34);
      fx.burst(c.clone().setY(0.3), { count: 140, speed: 5.4, up: 2.4, color: 0xffd080, color2: 0xff2000, size: 0.16, size1: 0.02, life: 0.9, drag: 1.4 });
      chips(fx, c, LAVA_STONE, info.dir, 22, 1.5);
      fx.during(0.3, (dt, k) => { tm += dt; shellM.uniforms.uTime.value = tm; shell.scale.setScalar(1 + 2.2 * k); shellM.uniforms.uShow.value = 0.75 * (1 - k); }).then(() => dropAll(fx.scene, shell));
      // a wall of fire rolls outward over the squares
      fx.during(0.55, (_dt, k) => {
        const r = 0.35 + 1.55 * k;
        for (let i = 0; i < 26; i++) { const a = rand(0, TAU); b.set(c.x + Math.cos(a) * r, 0.05, c.z + Math.sin(a) * r); v.set(Math.cos(a) * 0.8, rand(0.8, 2.2) * (1 - k), Math.sin(a) * 0.8); fx.glow.spawn(b, v, hot, red, 0.12, 0.02, 0.45, 0, 1.5); }
      });
      ud.flapFast = false;
      settle(fx, ud, 0.18, 0.4);
      await fx.wait(0.3);
      await Promise.all([pose(fx, ud, REST, 0.45), tilt(fx, ud, 0, 0.3)]);
      await death;
      return true;
    },
  };
}
