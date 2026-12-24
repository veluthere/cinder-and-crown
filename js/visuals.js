// Cinematic layer: the reflective board, light shafts through the cathedral windows, focus, adaptive
// resolution, and the switches of the Graphics menu (settings persist in localStorage). The passes
// themselves (ambient occlusion, depth of field, bloom, grade) live in pipeline.js.
import * as THREE from 'three';

const PREFS_KEY = 'crown_cinder_visuals_v1';
const DEFAULTS = { quality: 'high', ao: true, dof: true, shafts: true, reflections: true, envReflect: true, grade: true, stage: true, cathedral: true, marble: true, mist: true, guardians: true, autoRes: true };

export function loadVisualPrefs() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
}

const NOISE_GLSL = /* glsl */`
float vh31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vh31(i), vh31(i + vec3(1, 0, 0)), f.x), mix(vh31(i + vec3(0, 1, 0)), vh31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(vh31(i + vec3(0, 0, 1)), vh31(i + vec3(1, 0, 1)), f.x), mix(vh31(i + vec3(0, 1, 1)), vh31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

// ---------------------------------------------------------------- board reflection
// Additive reflection over the playing surface: fresnel-weighted, clear on the dark polished tiles
// and only a hint on the pale honed ones, softer the further the mirrored thing stands from the
// stone, broken up by smudges and masked out of the grout lines.
class BoardMirror {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.cam = new THREE.PerspectiveCamera();
    this.matrix = new THREE.Matrix4();
    this.hidden = []; // scenery that can't show up in the stone (everything below the board)
    this.material = new THREE.ShaderMaterial({
      name: 'BoardReflection',
      uniforms: { tDiffuse: { value: this.rt.texture }, uMatrix: { value: this.matrix }, uTexel: { value: new THREE.Vector2() }, uStrength: { value: 1 } },
      vertexShader: /* glsl */`
uniform mat4 uMatrix;
varying vec4 vUv;
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vUv = uMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      fragmentShader: /* glsl */`
uniform sampler2D tDiffuse;
uniform float uStrength;
uniform vec2 uTexel;
varying vec4 vUv;
varying vec3 vWorld;
${NOISE_GLSL}
void main() {
  vec2 sq = vWorld.xz + 4.0;
  vec2 cell = floor(sq), f = fract(sq) - 0.5;
  float light = 1.0 - mod(cell.x + cell.y, 2.0);
  float inTile = 1.0 - smoothstep(0.462, 0.482, max(abs(f.x), abs(f.y)));
  float smudge = vn3(vec3(vWorld.xz * 2.2, 0.0)) * 0.6 + vn3(vec3(vWorld.xz * 9.0, 3.0)) * 0.4;
  vec2 uv = vUv.xy / vUv.w;
  float rough = mix(0.7, 2.6, light) + smudge * 0.8;
  vec2 r1 = vec2(0.9, 0.4) * rough * uTexel, r2 = vec2(-0.4, 0.9) * rough * uTexel;
  vec3 refl = (min(texture2D(tDiffuse, uv + r1).rgb, 4.0) + min(texture2D(tDiffuse, uv - r1).rgb, 4.0)
             + min(texture2D(tDiffuse, uv + r2).rgb, 4.0) + min(texture2D(tDiffuse, uv - r2).rgb, 4.0)) * 0.25;
  if (any(isnan(refl)) || any(isinf(refl))) refl = vec3(0.0);
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = mix(0.42, 1.0, pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0));
  float k = mix(0.40, 0.05, light) * mix(0.6, 1.0, smoothstep(0.25, 0.75, smudge)) * fres * inTile * uStrength;
  // roll off bright reflected sources (flames, braziers) so they add a sheen, never a hot spot
  vec3 add = refl * k;
  float l = dot(add, vec3(0.2126, 0.7152, 0.0722));
  if (l > 0.06) add *= (0.06 + 0.12 * (1.0 - exp(-(l - 0.06) / 0.12))) / l;
  gl_FragColor = vec4(add, 1.0);
}`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.0015;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }
  setSize(w, h) {
    this.rt.setSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    this.material.uniforms.uTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
  }
  // Draw the scene mirrored in the plane y = 0. The picture keeps the matrix it was taken with, so it
  // stays put on the stone when it is a frame old.
  update() {
    const { cam, camera, renderer, scene } = this;
    if (camera.position.y <= 0.05) return;
    const v = _v.setFromMatrixPosition(camera.matrixWorld);
    const look = _t.set(0, 0, -1).transformDirection(camera.matrixWorld), up = _u.set(0, 1, 0).transformDirection(camera.matrixWorld);
    cam.position.set(v.x, -v.y, v.z);
    cam.up.set(up.x, -up.y, up.z);
    cam.lookAt(v.x + look.x, -(v.y + look.y), v.z + look.z);
    cam.updateMatrixWorld(true);
    cam.near = camera.near; cam.far = camera.far;
    cam.projectionMatrix.copy(camera.projectionMatrix);
    // a mirrored view is flipped left to right; undo that in the projection's horizontal offset
    cam.projectionMatrix.elements[8] *= -1;
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // oblique near plane: clip everything under the board (Lengyel)
    _plane.set(_u.set(0, 1, 0), 0).applyMatrix4(cam.matrixWorldInverse);
    const e = cam.projectionMatrix.elements, c = _c.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    _q.set((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    c.multiplyScalar(2 / c.dot(_q));
    e[2] = c.x; e[6] = c.y; e[10] = c.z + 1 - 0.002; e[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const was = this.hidden.map((o) => o.visible);
    for (const o of this.hidden) o.visible = false;
    this.mesh.visible = false;
    renderer.setRenderTarget(this.rt);
    renderer.render(scene, cam);
    this.mesh.visible = true;
    this.hidden.forEach((o, i) => { o.visible = was[i]; });
  }
}
const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _plane = new THREE.Plane(), _c = new THREE.Vector4(), _q = new THREE.Vector4();

// ---------------------------------------------------------------- light shafts
const shaftMat = (color, seed) => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uColor: { value: color }, uSeed: { value: seed }, uIntensity: { value: 1 } },
  vertexShader: /* glsl */`
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = -mv.xyz;
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`,
  fragmentShader: /* glsl */`
uniform float uTime, uSeed, uIntensity;
uniform vec3 uColor;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
${NOISE_GLSL}
void main() {
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float edge = pow(facing, 2.2);
  float len = smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
  float dust = 0.55 + 0.45 * vn3(vec3(vUv.x * 16.0 + uSeed, vUv.y * 5.0 - uTime * 0.12, uTime * 0.07));
  float breathe = 0.8 + 0.2 * sin(uTime * 0.35 + uSeed);
  gl_FragColor = vec4(uColor * edge * len * dust * breathe * uIntensity, 1.0);
}`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
});

function buildShafts(scene) {
  const group = new THREE.Group();
  const holy = new THREE.Color(0.42, 0.55, 1.0).multiplyScalar(0.14);
  const dark = new THREE.Color(1.0, 0.42, 0.14).multiplyScalar(0.15);
  const N = 14, R = 12.5;
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i += 2) {
    const wa = (i / N) * Math.PI * 2 + Math.PI / N;
    const W = new THREE.Vector3(Math.sin(wa) * (R + 0.9), 5.6, Math.cos(wa) * (R + 0.9));
    const fa = wa + 0.22;
    const F = new THREE.Vector3(Math.sin(fa) * 5.6, -0.5, Math.cos(fa) * 5.6);
    const dir = W.clone().sub(F);
    const L = dir.length();
    const geo = new THREE.CylinderGeometry(0.95, 1.9, L, 28, 1, true);
    const c = dark.clone().lerp(holy, THREE.MathUtils.smoothstep(W.z / (R + 0.6), -0.6, 0.6));
    const m = new THREE.Mesh(geo, shaftMat(c, i * 1.7));
    m.position.copy(W).add(F).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    m.renderOrder = 3;
    m.frustumCulled = false;
    m.userData.W = W.clone(); m.userData.F = F.clone(); m.userData.c = c;
    group.add(m);
  }
  scene.add(group);
  return group;
}

// ---------------------------------------------------------------- adaptive resolution
// Watches the time between frames. When the game can't keep up it lowers the internal resolution one
// step at a time; if a step doesn't help (the graphics card isn't what is slow), it is taken back.
const STEPS = [1, 0.85, 0.72, 0.6];
class AutoRes {
  constructor(apply) { this.apply = apply; this.step = 0; this.reset(3); this.stuck = false; this.before = 0; }
  get scale() { return STEPS[this.step]; }
  // ignore the next `skip` seconds (loading, resizing, returning to the tab)
  reset(skip = 1) { this.skip = skip; this.t = 0; this.n = 0; }
  restart() { this.step = 0; this.stuck = false; this.before = 0; this.reset(2); }
  frame(dt) {
    if (this.stuck || !(dt > 0)) return;
    if (dt > 0.25) { this.reset(1); return; }
    if (this.skip > 0) { this.skip -= dt; return; }
    this.t += dt; this.n++;
    if (this.t < 2) return;
    const avg = this.t / this.n;
    this.reset(0.3);
    if (this.before) {
      const helped = avg < this.before * 0.93;
      this.before = 0;
      if (!helped) { this.step--; this.stuck = true; this.apply(); return; }
    }
    if (avg > 1 / 48 && this.step < STEPS.length - 1) { this.before = avg; this.step++; this.apply(); this.reset(0.5); }
  }
}

// ---------------------------------------------------------------- setup
const MAX_PIXELS = 5.2e6; // the scene is never drawn with more pixels than this (a 4K screen has 8.3e6)

export function createVisuals({ renderer, scene, camera, pipeline, controls, basePixelRatio }) {
  const prefs = loadVisualPrefs();
  const size = new THREE.Vector2();
  const mirror = new BoardMirror(renderer, scene, camera);
  const shafts = buildShafts(scene);
  const auto = new AutoRes(() => resize());
  const isLow = () => prefs.quality === 'low';

  const hooks = [];
  function onApply(fn) { hooks.push(fn); fn(prefs, isLow()); }
  function apply() {
    const low = isLow();
    renderer.setPixelRatio(low ? 1 : basePixelRatio);
    pipeline.ao = prefs.ao && !low;
    pipeline.dof = prefs.dof && !low;
    pipeline.grade = prefs.grade;
    mirror.mesh.visible = mirror.on = prefs.reflections && !low;
    shafts.visible = prefs.shafts;
    for (const fn of hooks) fn(prefs, low);
    resize();
  }
  // internal size of the picture; returns its height in pixels
  function resize() {
    renderer.getDrawingBufferSize(size);
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (size.x * size.y))) * (prefs.autoRes ? auto.scale : 1);
    pipeline.setSize(size.x * k, size.y * k, isLow() ? 2 : 4);
    mirror.setSize(pipeline.w / 2, pipeline.h / 2);
    pipeline.mFinal.uniforms.uSharpen.value = k < 0.98 ? 0.35 : 0;
    pipeline.mFinal.uniforms.uRes.value.copy(size);
    if (api.onResize) api.onResize(pipeline.h);
  }
  // `close` (0 to 1): the Action Cam's shallow focus on a duel, against the whole board in focus
  function update(t, close = 0) {
    for (const m of shafts.children) m.material.uniforms.uTime.value = t;
    pipeline.mFinal.uniforms.uTime.value = t;
    if (!pipeline.dof) return;
    const d = camera.position.distanceTo(controls.target);
    // nearest and farthest things on the board, along the line of sight
    const dir = _t.set(0, 0, -1).transformDirection(camera.matrixWorld);
    let near = Infinity, far = 0;
    for (const x of [-4.4, 4.4]) for (const z of [-4.4, 4.4]) for (const y of [0, 1.1]) {
      const k = _v.set(x, y, z).sub(camera.position).dot(dir);
      near = Math.min(near, k); far = Math.max(far, k);
    }
    near = Math.max(0.5, near);
    pipeline.sharp.set(near + (d * 0.8 - near) * close, far + (d * 1.25 - far) * close);
    pipeline.grow.set(2.2, 1.5 + 1.1 * close);
  }
  function set(key, value) {
    prefs[key] = value;
    savePrefs(prefs);
    if (key === 'quality' || key === 'autoRes') auto.restart();
    apply();
  }
  const api = { prefs, set, update, resize, apply, onApply, mirror, shafts, auto, onResize: null };
  apply();
  return api;
}
