// 3D scene: renderer, post-processing, the board and cathedral hall, piece meshes, camera moves
// and ambient effects. No game rules live here.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeMaterials, buildPiece, animateIdle, animateMaterials, setBakeRenderer, setRim } from './models.js';
import { createVisuals } from './visuals.js';
import { FX, ease, rand } from './effects.js';
import { defaultYaw } from './attacks.js';
import { buildCathedral, buildCandles, buildMist, setHallTime } from './cathedral.js';
import { Pipeline } from './pipeline.js';
import { Batcher, instanceAware, shadowFor } from './batch.js';
import { buildGuardians } from './guardians.js';
import { makeBoard, makeFrameStone, makeDaisStone, bevelTileGeometry, guardGlare } from './stone.js';
const $ = (id) => document.getElementById(id);

export const col = (hex, s = 1) => new THREE.Color(hex).multiplyScalar(s);
const PI = Math.PI;

// ================================================================ renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // the frame loop decides when shadows are redrawn
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
$('scene').appendChild(renderer.domElement);
setBakeRenderer(renderer);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0808);
scene.matrixWorldAutoUpdate = false; // matrices are updated once per frame, not once per pass
scene.fog = new THREE.FogExp2(0x0b0909, 0.03);
// static scenery (board, dais, hall); the only thing rendered into the hall reflection map
const world = new THREE.Group();
world.name = 'world';
scene.add(world);
const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = studioEnv;
scene.environmentIntensity = 0.6;

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 250);
camera.position.setFromSphericalCoords(14, 0.82, 0);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 5.5;
controls.maxDistance = 15;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = 1.36; // (the title camera may look up: see startLoop)

const pipeline = new Pipeline(renderer, scene, camera);
const visuals = createVisuals({ renderer, scene, camera, pipeline, controls, basePixelRatio: Math.min(window.devicePixelRatio, 2) });

const fx = new FX(scene, camera);
// Below a 16:10 screen, widen the vertical field of view so the board keeps its width on screen
// and leaves room for the side panels instead of running under them.
const WIDE_LENS = 42, WIDE_ASPECT = 1.6;
let lens = WIDE_LENS;
const lensFov = (deg, aspect = innerWidth / innerHeight) => {
  const halfH = Math.tan(THREE.MathUtils.degToRad(deg / 2)) * Math.max(1, WIDE_ASPECT / aspect);
  return Math.min(78, THREE.MathUtils.radToDeg(2 * Math.atan(halfH)));
};
// The hall and the duels are filmed with the wide lens. The board at rest has its own, a little longer,
// which keeps the far ranks nearly as large as the near ones; the change is spread over the camera's move.
function easeLens(dt) {
  const goal = titleCam.active || actionCam.saved ? WIDE_LENS : playView.lens;
  if (lens === goal) return;
  lens += (goal - lens) * Math.min(1, dt * 4);
  if (Math.abs(lens - goal) < 0.02) lens = goal;
  camera.fov = lensFov(lens);
  camera.updateProjectionMatrix();
}
const resize = () => {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = lensFov(lens);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  visuals.resize();
};
visuals.onResize = (h) => fx.setViewport(h, camera.fov);
addEventListener('resize', () => { visuals.auto.reset(1); resize(); });
resize();

// ================================================================ lights
scene.add(new THREE.HemisphereLight(0xa8a4b0, 0x140c0c, 0.6));
const moon = new THREE.DirectionalLight(0xffe8cc, 1.6);
moon.position.set(-5, 14, 6);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.02;
scene.add(moon);
const rimDark = new THREE.DirectionalLight(0xffa070, 0.55);
rimDark.position.set(0, 6, -12);
const rimHoly = new THREE.DirectionalLight(0xbcd0ff, 0.8); // also the key light on the dark army from the default camera
rimHoly.position.set(0, 6, 12);
scene.add(rimDark, rimHoly);
const hemi = scene.children.find((c) => c.isHemisphereLight);
// Stage lighting (Graphics > Stage Lighting): a soft pool of light on the board with the hall
// falling away into shadow, cool moonlight from the Holy windows and a lava glow behind the Dragons.
const stage = new THREE.SpotLight(0xfff0dc, 0, 40, 0.5, 0.75, 0);
stage.position.set(1.2, 15, 2.5);
stage.target.position.set(0, 0, 0);
const moonSpill = new THREE.SpotLight(0x8fb0ff, 0, 40, 0.32, 0.9, 0);
moonSpill.position.set(-3, 9, 14);
moonSpill.target.position.set(0, 0, 3.2);
const lavaGlow = new THREE.PointLight(0xff4a10, 0, 9, 1.6);
lavaGlow.position.set(0, 0.55, -5.4);
scene.add(stage, stage.target, moonSpill, moonSpill.target, lavaGlow);
const BASE_LIGHT = { hemi: 0.6, moon: 1.6, rimDark: 0.55, rimHoly: 0.8 };
let stageOn = true;
function setStage(on) {
  stageOn = on;
  stage.visible = moonSpill.visible = lavaGlow.visible = on;
  hallMood.apply();
}

// ---------------------------------------------------------------- the hall answers the war
// The windows of the army that is ahead burn brighter and the other side's dim. When the Holy Kingdom
// wins, morning floods the whole hall; when the Dragon Legion wins, the blue glass goes dark and
// everything turns to fire. It is always on its way somewhere, never a sudden change.
const hallMood = {
  lean: 0, dawn: 0, fire: 0, goal: { lean: 0, dawn: 0, fire: 0 }, hall: null,
  // who is ahead: -1 (the Dragon Legion, by far) to 1 (the Holy Kingdom)
  balance(x) { this.goal.lean = Math.max(-1, Math.min(1, x)); },
  end(winner) { this.goal.dawn = winner === 'w' ? 1 : 0; this.goal.fire = winner === 'b' ? 1 : 0; },
  update(dt) {
    let moved = false;
    for (const k of ['lean', 'dawn', 'fire']) {
      const d = this.goal[k] - this[k];
      if (!d) continue;
      // three to four seconds to break at the end of a war, faster to settle back for the next
      const step = dt * (k === 'lean' ? 0.35 : this.goal[k] ? 0.3 : 0.8);
      this[k] = Math.abs(d) <= step ? this.goal[k] : this[k] + Math.sign(d) * step;
      moved = true;
    }
    if (moved) this.apply();
  },
  apply() {
    const e = (x) => x * x * (3 - 2 * x), dawn = e(this.dawn), fire = e(this.fire), lean = this.lean * (1 - Math.max(dawn, fire));
    const B = stageOn ? { hemi: 0.5, moon: 1.15, rimDark: 1.2, rimHoly: 1 } : BASE_LIGHT;
    hemi.intensity = B.hemi * (1 + 1.5 * dawn + 0.3 * fire);
    hemi.color.setHex(0xa8a4b0).lerp(moodC.setHex(0xffdcae), dawn).lerp(moodC.setHex(0xff7a52), fire * 0.8);
    moon.intensity = B.moon * (1 + 1.5 * dawn - 0.45 * fire);
    moon.color.setHex(0xffe8cc).lerp(moodC.setHex(0xffd08a), dawn).lerp(moodC.setHex(0xff6a3a), fire);
    rimDark.intensity = B.rimDark * (1 + 0.25 * -lean - 0.4 * dawn + 1.4 * fire);
    rimHoly.intensity = B.rimHoly * (1 + 0.25 * lean + 0.9 * dawn - 0.6 * fire);
    rimHoly.color.setHex(0xbcd0ff).lerp(moodC.setHex(0xffe0a8), dawn);
    stage.intensity = stageOn ? 1.1 * (1 + 0.25 * dawn - 0.25 * fire) : 0;
    moonSpill.intensity = stageOn ? 0.7 * (1 + 0.5 * lean + 3 * dawn - fire) : 0;
    moonSpill.color.setHex(0x8fb0ff).lerp(moodC.setHex(0xffd9a0), dawn);
    lavaGlow.intensity = stageOn ? 5 * (1 - 0.4 * lean - 0.7 * dawn + 3.5 * fire) : 0;
    scene.fog.color.setHex(0x0b0909).lerp(moodC.setHex(0x52341f), dawn).lerp(moodC.setHex(0x34100a), fire);
    const h = this.hall;
    if (!h) return;
    const g = h.glass.uniforms;
    g.uHoly.value = (1 + 0.5 * lean + 1.7 * dawn) * (1 - 0.88 * fire);
    g.uDark.value = (1 - 0.5 * lean + 1.5 * fire) * (1 - 0.35 * dawn);
    g.uDawn.value = dawn;
    for (const m of h.shafts) {
      const u = m.material.uniforms, holy = m.userData.W.z > 0 ? 1 : 0;
      if (!m.userData.c0) m.userData.c0 = u.uColor.value.clone();
      u.uColor.value.copy(m.userData.c0).multiplyScalar(1 + (holy ? 0.4 : -0.4) * lean)
        .lerp(moodC.setRGB(0.46, 0.34, 0.17), dawn).lerp(moodC.setRGB(holy ? 0.1 : 0.42, holy ? 0.02 : 0.1, 0.02), fire);
    }
  },
};
const moodC = new THREE.Color();

// ================================================================ textures
function canvasTex(size, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const radialTex = canvasTex(128, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
}, false);
const frameTex = canvasTex(128, (g, s) => {
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = `rgba(255,255,255,${(1 - i / 14) ** 2})`;
    g.lineWidth = 2;
    g.strokeRect(2 + i, 2 + i, s - 4 - 2 * i, s - 4 - 2 * i);
  }
}, false);
// ================================================================ board
const sqPos = (s) => new THREE.Vector3((s & 7) - 3.5, 0, 3.5 - (s >> 3));
const GLYPHS = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
const rgba = (light, a) => `rgba(${light ? '255,255,255' : '0,0,0'},${a})`;
function slate(base, n = 256, cracks = [2, 5]) {
  return canvasTex(n, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = rgba(Math.random() < 0.5, rand(0.02, 0.06));
      g.beginPath(); g.arc(rand(0, s), rand(0, s), rand(10, 55), 0, PI * 2); g.fill();
    }
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = rgba(Math.random() < 0.5, rand(0.02, 0.07));
      g.fillRect(rand(0, s), rand(0, s), rand(1, 3), rand(1, 3));
    }
    const nc = Math.round(rand(...cracks));
    for (let i = 0; i < nc; i++) {
      let x = rand(0, s), y = rand(0, s);
      const ang = rand(0, PI * 2), pts = [[x, y]];
      for (let k = 0; k < 8; k++) { const a = ang + rand(-0.9, 0.9), d = rand(8, 28); x += Math.cos(a) * d; y += Math.sin(a) * d; pts.push([x, y]); }
      for (const [stroke, off, w] of [[rgba(true, 0.08), 1.2, 1], [rgba(false, 0.6), 0, 1.4]]) {
        g.strokeStyle = stroke; g.lineWidth = w; g.beginPath();
        pts.forEach(([px, py], j) => (j ? g.lineTo(px + off, py + off) : g.moveTo(px + off, py + off)));
        g.stroke();
      }
    }
    g.strokeStyle = rgba(false, 0.35); g.lineWidth = 6; g.strokeRect(0, 0, s, s);
    g.strokeStyle = rgba(true, 0.05); g.lineWidth = 2; g.strokeRect(5, 5, s - 10, s - 10);
  });
}
// The board: 64 tiles in one draw call (stone.js). `tiles` are stand-ins that animations can nudge.
const board = makeBoard(renderer, sqPos);
const tiles = board.tiles;
world.add(board.mesh);
let groutMat;
const belowBoard = []; // scenery that can't appear in the board's reflection
{
  // dark mortar bed just under the tile tops
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(8.04, 8.04), new THREE.MeshStandardMaterial({ color: 0x0c0a0c, roughness: 0.9 }));
  bed.rotation.x = -PI / 2;
  bed.position.y = -0.012;
  world.add(bed);
  belowBoard.push(board.mesh, bed);
  // glowing seams: one mip-mapped texture of soft lines (smoothly anti-aliased at any distance),
  // ember-orange on the dragon side blending through gold to holy blue
  const seamTex = (() => {
    const N = 2048, px = N / 8;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    for (const [w, a] of [[26, 0.05], [12, 0.15], [6, 0.45], [3, 1]]) {
      g.fillStyle = 'rgba(255,255,255,' + a + ')';
      for (let i = 0; i <= 8; i++) {
        const x = Math.min(N - w / 2, Math.max(w / 2, i * px));
        g.fillRect(x - w / 2, 0, w, N);
        g.fillRect(0, x - w / 2, N, w);
      }
    }
    g.globalCompositeOperation = 'source-in';
    const gr = g.createLinearGradient(0, 0, 0, N);
    gr.addColorStop(0, '#ff4a0c'); gr.addColorStop(0.3, '#ff6a18'); gr.addColorStop(0.5, '#ffb050');
    gr.addColorStop(0.7, '#5a8cff'); gr.addColorStop(1, '#3a6cff');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  })();
  groutMat = new THREE.MeshBasicMaterial({ map: seamTex, color: col(0xffffff, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const grout = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), groutMat);
  grout.rotation.x = -PI / 2;
  grout.position.y = 0.002;
  grout.renderOrder = 1;
  world.add(grout);
  belowBoard.push(grout);

  const bronze = guardGlare(new THREE.MeshStandardMaterial({ color: 0x8a6a34, roughness: 0.42, metalness: 1 }), { knee: 0.18, max: 0.4, spec: 0.4 });
  const frame = new THREE.Mesh(bevelTileGeometry(9.4, 0.42, 0.05, 0.08), makeFrameStone(renderer));
  frame.position.y = -0.03;
  frame.receiveShadow = frame.castShadow = true;
  world.add(frame);
  const strips = [[8.14, 0.07, 0, 4.07], [8.14, 0.07, 0, -4.07], [0.07, 8.14, 4.07, 0], [0.07, 8.14, -4.07, 0]].map(([w, d, x, z]) =>
    new THREE.BoxGeometry(w, 0.04, d).translate(x, -0.025, z));
  world.add(new THREE.Mesh(mergeGeometries(strips), bronze));
  // coordinates, a double inlay line and corner ornaments: one drawing laid over the frame
  const N = 2048, k = N / 9.4, at = (v) => (v + 4.7) * k;
  const inlay = document.createElement('canvas');
  inlay.width = inlay.height = N;
  const inlayTex = new THREE.CanvasTexture(inlay);
  inlayTex.colorSpace = THREE.SRGBColorSpace;
  inlayTex.anisotropy = 8;
  const drawInlay = () => {
    const g = inlay.getContext('2d');
    g.clearRect(0, 0, N, N);
    g.fillStyle = g.strokeStyle = '#c9a45e';
    g.font = `600 ${0.25 * k}px Cinzel, Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const put = (txt, x, z, rot) => { g.save(); g.translate(at(x), at(z)); g.rotate(rot); g.fillText(txt, 0, 0.015 * k); g.restore(); };
    for (let i = 0; i < 8; i++) {
      put('abcdefgh'[i], i - 3.5, 4.36, 0); put('abcdefgh'[i], i - 3.5, -4.36, PI);
      put(String(i + 1), -4.36, 3.5 - i, 0); put(String(i + 1), 4.36, 3.5 - i, PI);
    }
    g.globalAlpha = 0.8;
    for (const [h, w] of [[4.6, 0.022], [4.55, 0.008]]) { g.lineWidth = w * k; g.strokeRect(at(-h), at(-h), 2 * h * k, 2 * h * k); }
    // a four-petalled rosette in each corner
    for (const x of [-4.33, 4.33]) for (const z of [-4.33, 4.33]) {
      g.save();
      g.translate(at(x), at(z));
      for (let i = 0; i < 4; i++) {
        g.rotate(PI / 2);
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0.09 * k, -0.07 * k, 0, -0.17 * k); g.quadraticCurveTo(-0.09 * k, -0.07 * k, 0, 0); g.fill();
        g.beginPath(); g.arc(0.095 * k, -0.095 * k, 0.018 * k, 0, PI * 2); g.fill();
      }
      g.lineWidth = 0.01 * k;
      g.beginPath(); g.arc(0, 0, 0.2 * k, 0, PI * 2); g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
    inlayTex.needsUpdate = true;
  };
  drawInlay();
  // the lettering is redrawn once its font has loaded
  if (document.fonts && document.fonts.load) document.fonts.load('600 40px Cinzel', 'abcdefgh12345678').then(drawInlay, () => {});
  const labels = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 9.4), new THREE.MeshBasicMaterial({ map: inlayTex, transparent: true, opacity: 0.78, depthWrite: false }));
  labels.rotation.x = -PI / 2;
  labels.position.y = -0.026;
  world.add(labels);
  const daisTex = slate('#1c1b1f', 512, [10, 16]);
  daisTex.wrapS = daisTex.wrapT = THREE.RepeatWrapping;
  daisTex.repeat.set(6, 1);
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 9.3, 1.3, 96, 1, true), new THREE.MeshStandardMaterial({ map: daisTex, roughness: 0.85, metalness: 0.1 }));
  dais.position.y = -1.1;
  dais.receiveShadow = true;
  world.add(dais);
  const daisTop = new THREE.Mesh(new THREE.CircleGeometry(8.6, 96).rotateX(-PI / 2), makeDaisStone(renderer));
  daisTop.position.y = -0.45;
  daisTop.receiveShadow = true;
  world.add(daisTop);
  belowBoard.push(frame, labels, dais, daisTop);
  const flag = canvasTex(256, (g) => {
    g.fillStyle = '#121014'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = `hsl(20, 6%, ${rand(9, 15)}%)`;
      g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  });
  flag.wrapS = flag.wrapT = THREE.RepeatWrapping;
  flag.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({ map: flag, roughness: 0.95 }));
  ground.rotation.x = -PI / 2;
  ground.position.y = -1.75;
  world.add(ground);
  belowBoard.push(ground);
}

// rune circle around dais
const runeRing = (() => {
  const tex = canvasTex(1024, (g, s) => {
    const c = s / 2;
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#ff3a14');
    grad.addColorStop(0.45, '#ff6a20');
    grad.addColorStop(0.55, '#ffc870');
    grad.addColorStop(1, '#ffe2a0');
    g.strokeStyle = grad;
    g.fillStyle = grad;
    g.lineWidth = 3;
    for (const r of [0.925, 0.995]) { g.beginPath(); g.arc(c, c, c * r, 0, PI * 2); g.stroke(); }
    g.font = '30px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const n = 72;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      g.save();
      g.translate(c + Math.cos(a) * c * 0.96, c + Math.sin(a) * c * 0.96);
      g.rotate(a + PI / 2);
      g.fillText(GLYPHS[i % GLYPHS.length], 0, 0);
      g.restore();
    }
  });
  const r = 7.5;
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r, 128, 1), new THREE.MeshBasicMaterial({
    map: tex, color: col(0xffffff, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  m.rotation.x = -PI / 2;
  m.position.y = -0.44;
  world.add(m);
  return m;
})();

let runeSpin = 0;

// candles, the classic hall (simple pillars and window cards) and the full cathedral
let flames, hallLights;
const classicHall = new THREE.Group();
classicHall.name = 'classicHall';
world.add(classicHall);
{
  const stone = new THREE.MeshStandardMaterial({ map: slate('#2c2a2e'), roughness: 0.85 });
  ({ flames, hallLights } = buildCandles(world, stone));
  const wc = document.createElement('canvas');
  wc.width = 128; wc.height = 384;
  {
    const g = wc.getContext('2d');
    g.beginPath();
    g.moveTo(10, 384); g.lineTo(10, 130); g.quadraticCurveTo(10, 24, 64, 4); g.quadraticCurveTo(118, 24, 118, 130); g.lineTo(118, 384);
    g.closePath();
    g.save(); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, 384);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#6a6a6a');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 384);
    g.strokeStyle = rgba(false, 0.85); g.lineWidth = 4;
    for (let y = 150; y < 384; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.beginPath(); g.moveTo(64, 70); g.lineTo(64, 384); g.stroke();
    g.beginPath(); g.arc(64, 90, 34, 0, PI * 2); g.stroke();
    g.beginPath(); g.arc(64, 90, 14, 0, PI * 2); g.stroke();
    g.restore();
  }
  const lancet = new THREE.CanvasTexture(wc);
  lancet.colorSpace = THREE.SRGBColorSpace;
  const colTex = slate('#3a3634');
  colTex.wrapS = colTex.wrapT = THREE.RepeatWrapping;
  colTex.repeat.set(2, 8);
  const colMat = new THREE.MeshStandardMaterial({ map: colTex, roughness: 0.9 });
  const holyWin = new THREE.Color(0.3, 0.4, 0.62), darkWin = new THREE.Color(0.95, 0.3, 0.08);
  const N = 14, R = 12.5;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2;
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 14, 14), colMat);
    shaft.position.set(x, 5.25, z);
    classicHall.add(shaft);
    const pb = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.6, 1.3), colMat);
    pb.position.set(x, -1.45, z);
    pb.rotation.y = a;
    classicHall.add(pb);
    const wa = a + PI / N, wz = Math.cos(wa) * (R + 0.8);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 6.3), new THREE.MeshBasicMaterial({
      map: lancet, color: darkWin.clone().lerp(holyWin, THREE.MathUtils.smoothstep(wz / (R + 0.8), -0.6, 0.6)), transparent: true,
    }));
    w.position.set(Math.sin(wa) * (R + 0.8), 3.4, wz);
    w.lookAt(0, 3.4, 0);
    classicHall.add(w);
  }
}
const cathedral = buildCathedral({ fx });
world.add(cathedral.group);
const mist = buildMist();
world.add(mist);

belowBoard.push(mist, runeRing);

// ---- hall reflection map: render the static hall (no pieces, effects or overlays) from just
// above the board into a cube map, so polished metal reflects candles and stained glass
const envCube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
const envCam = new THREE.CubeCamera(0.1, 80, envCube);
envCam.position.set(0, 1.6, 0);
let hallEnv = null;
function bakeHallEnv() {
  const hidden = [];
  for (const c of scene.children) if (c !== world && !c.isLight && c.visible) { c.visible = false; hidden.push(c); }
  const prevEnv = scene.environment;
  scene.environment = studioEnv;
  scene.updateMatrixWorld();
  envCam.update(renderer, scene);
  renderer.shadowMap.needsUpdate = true;
  scene.environment = prevEnv;
  for (const c of hidden) c.visible = true;
  if (hallEnv) hallEnv.dispose();
  hallEnv = pmrem.fromCubemap(envCube.texture);
  return hallEnv.texture;
}

// Graphics menu switches for the hall upgrades
let envDirty = true, envWanted = true;
visuals.onApply((p, low) => {
  const cath = p.cathedral;
  cathedral.group.visible = cath;
  classicHall.visible = !cath;
  cathedral.setLights(cath && !low);
  mist.visible = p.mist && !low;
  board.setStone(p.marble ? 'marble' : 'slate'); // Graphics > Marble Board
  setStage(p.stage);
  setRim(p.stage ? 1 : 0.35);
  envDirty = true;
  envWanted = p.envReflect;
});
hallMood.hall = { glass: cathedral.glass.material, shafts: visuals.shafts.children };
hallMood.apply();
function refreshEnv() {
  if (!envDirty) return;
  envDirty = false;
  if (envWanted) {
    scene.environment = bakeHallEnv();
    scene.environmentIntensity = 1.7;
  } else {
    scene.environment = studioEnv;
    scene.environmentIntensity = 0.32;
  }
}

// ================================================================ markers & overlays
const markers = new THREE.Group();
const lastGroup = new THREE.Group();
const checkGroup = new THREE.Group();
const hintGroup = new THREE.Group();
const premoveGroup = new THREE.Group();
const previewGroup = new THREE.Group();
scene.add(markers, lastGroup, checkGroup, hintGroup, premoveGroup, previewGroup);

const hoverMarker = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshBasicMaterial({ map: frameTex, color: col(0xffffff, 0.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
hoverMarker.rotation.x = -PI / 2;
hoverMarker.visible = false;
scene.add(hoverMarker);

function flatMesh(geo, color, map, opacity = 1, additive = true) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color, ...(map ? { map } : {}), transparent: true, opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
  }));
  m.rotation.x = -PI / 2;
  return m;
}
function clearGroup(g) {
  while (g.children.length) {
    const c = g.children.pop();
    if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose();
    if (c.material) c.material.dispose();
  }
}

function makeArcMesh(fromSq, toSq, colorHex, bright = 2.4) {
  const a = sqPos(fromSq).setY(0.08);
  const b = sqPos(toSq).setY(0.08);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y += Math.min(1.4, 0.35 + a.distanceTo(b) * 0.16);
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const geo = new THREE.TubeGeometry(curve, 24, 0.032, 8, false);
  const mat = new THREE.MeshBasicMaterial({ color: col(colorHex, bright), transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
  return new THREE.Mesh(geo, mat);
}

// ================================================================ pieces
const MATS = makeMaterials();
for (const side of Object.values(MATS)) for (const m of Object.values(side)) instanceAware(m);
const pieces = new Map();
const batcher = new Batcher(scene, camera); // draws matching pieces together

function spawnPiece(id, type, color, s) {
  const o = buildPiece(type, color, MATS);
  o.userData.id = id;
  o.position.copy(sqPos(s));
  o.rotation.y = defaultYaw(color);
  scene.add(o);
  batcher.add(o);
  pieces.set(id, o);
  return o;
}
function removePiece(o) {
  scene.remove(o);
  batcher.remove(o);
  if (pieces.get(o.userData.id) === o) pieces.delete(o.userData.id);
  o.traverse((c) => {
    if (!c.isMesh) return;
    if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose();
    if (c.material && c.material.userData.temp) c.material.dispose();
  });
}
function syncPieces(state) {
  const present = new Set();
  state.board.forEach((p, s) => {
    if (!p) return;
    present.add(p.id);
    let o = pieces.get(p.id);
    // pieces posed for the end-of-war tableau are rebuilt fresh (their poses and dimmed materials go)
    if (o && (o.userData.type !== p.t || o.userData.color !== p.c || o.userData.tableau)) { removePiece(o); o = null; }
    if (!o) o = spawnPiece(p.id, p.t, p.c, s);
    o.visible = true;
    o.position.copy(sqPos(s));
    o.rotation.set(0, defaultYaw(p.c), 0);
    o.scale.setScalar(1);
    o.userData.fig.rotation.set(0, 0, 0);
    o.userData.fig.position.z = 0;
    o.userData.fig.scale.setScalar(1);
    o.userData.lift = 0;
    o.userData.busy = false;
    o.userData.flapFast = false;
  });
  for (const [id, o] of pieces) if (!present.has(id)) removePiece(o);
}

// ================================================================ camera & Action Cam
let camToken = null;
function cancelCameraTween() {
  if (camToken) { camToken.cancelled = true; camToken = null; }
}
// Only a real drag or a wheel zoom takes the camera away from a running camera move. A plain click
// (hurrying an animation, picking a square) used to count as taking control too, so the Action Cam
// sometimes never swung back after a capture.
{
  const el = renderer.domElement;
  let down = null;
  const takeOver = () => {
    if (motion.fixedCam) return; // a locked camera can't be dragged, so a drag mustn't stop its moves
    cancelCameraTween();
    actionCam.userInterrupted = true;
  };
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; });
  el.addEventListener('pointermove', (e) => {
    if (!down || down.moved) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down.moved = true; takeOver(); }
  });
  window.addEventListener('pointerup', () => { down = null; });
  el.addEventListener('wheel', takeOver, { passive: true });
}

// The resting view of the board: angle from the vertical, distance, how far beyond the middle of the
// board it looks, and lens. On a wide screen it is steep enough that pieces hardly hide the ones behind them,
// and leaves room at the top for the enemy's guardian. Small screens have their own (see applyLayout).
export const VIEWS = {
  wide: { phi: 0.755, r: 14.9, ahead: 0.5, lens: 39.5 },
  small: { phi: 0.82, r: 14, ahead: 0, lens: WIDE_LENS },
  above: { phi: 0.015, r: 14, ahead: 0, lens: WIDE_LENS },
};
export const playView = { ...VIEWS.wide };

// `sweep` (a new war): the camera swoops low across the board while the armies deploy, then rises
// to the playing view
function setCameraSide(c, { sweep = false } = {}) {
  cancelCameraTween();
  const token = { cancelled: false };
  camToken = token;
  const off = camera.position.clone().sub(controls.target);
  const sph = new THREE.Spherical().setFromVector3(off);
  const target = c === 'w' ? 0 : PI;
  let d = target - sph.theta;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const t0 = sph.theta, p0 = sph.phi, r0 = sph.radius;
  const c0 = controls.target.clone();
  const pT = playView.phi, rT = playView.r, rest = new THREE.Vector3(0, 0, c === 'w' ? -playView.ahead : playView.ahead);
  const swing = sweep ? (d >= 0 ? -1 : 1) * 0.9 : 0;
  fx.tween(sweep ? 2.8 : 1.15, (e) => {
    const arc = Math.sin(PI * e);
    controls.target.lerpVectors(c0, rest, e);
    sph.theta = t0 + d * e + swing * arc;
    sph.phi = Math.min(1.36, p0 + (pT - p0) * e + (sweep ? 0.55 * arc : 0));
    sph.radius = r0 + (rT - r0) * e - (sweep ? 4.5 * arc : 0);
    camera.position.setFromSpherical(sph).add(controls.target);
  }, ease.inOut, token);
}

// impact punch: a brief zoom kick and roll layered on top of the camera (see the frame loop)
const camKick = { zoom: 0, roll: 0 };
const actionCam = {
  enabled: true,
  saved: null,
  userInterrupted: false,
  returning: null, // the view a running release is heading back to
  // mode: false (a duel, framed close), true (a finishing blow, closer still) or 'wide' (the move
  // that ends the war: pulled back and low, so the whole board sees it)
  focus(posA, posB, isFinisher = false) {
    const wide = isFinisher === 'wide';
    this.wide = wide;
    if (wide) isFinisher = false;
    if (!this.enabled) return;
    cancelCameraTween();
    this.userInterrupted = false;
    const curOff = camera.position.clone().sub(controls.target);
    // remember the player's own view: if the camera is still swinging back from the previous
    // capture (or never got released), keep that view rather than a half-way angle
    const home = this.saved || this.returning;
    this.saved = home ? { target: home.target.clone(), sph: home.sph.clone() } : {
      target: controls.target.clone(),
      sph: new THREE.Spherical().setFromVector3(curOff),
    };
    this.returning = null;
    const mid = posA.clone().add(posB).multiplyScalar(0.5);
    mid.y = 0.65;
    const token = { cancelled: false };
    camToken = token;
    // the swing starts from wherever the camera is now (the saved view may be a different one)
    const cur = new THREE.Spherical().setFromVector3(curOff);
    const t0 = cur.theta, p0 = cur.phi, r0 = cur.radius;
    const c0 = controls.target.clone();
    // close and low enough to stand among the pieces, and never so close that a fighter leaves the frame
    const apart = posA.distanceTo(posB), across = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const rT = wide ? Math.max(10, apart + 8) : isFinisher ? 5 : Math.min(7.6, Math.max(3.9, apart * 0.8 + 2.7, (apart / 2 + 0.7) / across));
    const [theta, pT] = this.clearView(posA, posB, mid, rT, wide ? [1.06] : isFinisher ? [1, 0.85] : [1.07, 0.88]);
    const dTheta = Math.atan2(Math.sin(theta - t0), Math.cos(theta - t0));
    const sph = new THREE.Spherical();
    fx.tween(0.65, (e) => {
      controls.target.lerpVectors(c0, mid, e);
      sph.set(r0 + (rT - r0) * e, p0 + (pT - p0) * e, t0 + dTheta * e);
      camera.position.setFromSpherical(sph).add(controls.target);
    }, ease.travel, token).then((ok) => {
      // then keep creeping in slowly while the attacker winds up, until release
      if (!ok) return;
      fx.tween(2.2, (e) => {
        sph.radius = rT * (1 - 0.08 * e);
        camera.position.setFromSpherical(sph).add(controls.target);
      }, ease.inOut, token);
    });
  },
  // The angle to watch from: side-on to the duel, near the player's own view, and with as few other
  // pieces as possible standing in front of the fighters.
  clearView(posA, posB, mid, r, tilts) {
    const home = this.saved.sph.theta, dx = posB.x - posA.x, dz = posB.z - posA.z;
    const side = dx * dx + dz * dz > 0.05 ? [Math.atan2(dz, -dx), Math.atan2(-dz, dx)] : [home];
    const fighters = [posA, posB];
    const others = this.bystanders().filter((p) => fighters.every((f) => Math.hypot(p.x - f.x, p.z - f.z) > 0.45));
    let best = null;
    for (const s of side) for (const off of [0, 0.3, -0.3, 0.6, -0.6]) for (const phi of tilts) {
      const theta = s + off;
      const cx = mid.x + r * Math.sin(phi) * Math.sin(theta), cz = mid.z + r * Math.sin(phi) * Math.cos(theta);
      const cy = mid.y + r * Math.cos(phi);
      const turn = Math.abs(Math.atan2(Math.sin(theta - home), Math.cos(theta - home)));
      let cost = turn * 0.35 + Math.abs(off) * 0.5 + (phi === tilts[0] ? 0 : 0.35);
      for (const f of fighters) for (const p of others) {
        const ax = f.x - cx, az = f.z - cz;
        const k = ((p.x - cx) * ax + (p.z - cz) * az) / (ax * ax + az * az); // how far along the line of sight it stands
        if (k <= 0 || k >= 0.97) continue;
        const gap = Math.hypot(cx + ax * k - p.x, cz + az * k - p.z);
        const over = cy + (0.45 - cy) * k; // height of the line of sight above that square
        if (gap < 0.6 && over < 1.25) cost += (1 - gap / 0.6) * (over < 0.95 ? 2 : 1);
      }
      if (!best || cost < best[2]) best = [theta, phi, cost];
    }
    return best;
  },
  bystanders: () => [], // where the pieces stand; the game fills this in
  punch(force = 1) {
    if (!this.enabled || !this.saved || this.userInterrupted) return;
    const z = 0.04 + 0.035 * force;
    const r = (Math.random() < 0.5 ? -1 : 1) * (0.01 + 0.012 * force);
    fx.tween(0.5, (_e, k) => {
      const s = k < 0.1 ? k / 0.1 : Math.pow(1 - (k - 0.1) / 0.9, 2);
      camKick.zoom = z * s;
      camKick.roll = r * s;
    }, ease.linear);
  },
  release() {
    if (!this.saved || this.userInterrupted) { this.saved = null; return; }
    const saved = this.saved;
    this.saved = null;
    this.returning = saved;
    cancelCameraTween();
    const token = { cancelled: false };
    camToken = token;
    const curOff = camera.position.clone().sub(controls.target);
    const s0 = new THREE.Spherical().setFromVector3(curOff);
    const c0 = controls.target.clone();
    const dTheta = Math.atan2(Math.sin(saved.sph.theta - s0.theta), Math.cos(saved.sph.theta - s0.theta));
    const sph = new THREE.Spherical();
    fx.tween(0.85, (e) => {
      controls.target.lerpVectors(c0, saved.target, e);
      sph.set(
        s0.radius + (saved.sph.radius - s0.radius) * e,
        s0.phi + (saved.sph.phi - s0.phi) * e,
        s0.theta + dTheta * e,
      );
      camera.position.setFromSpherical(sph).add(controls.target);
    }, ease.inOut, token).then(() => { if (this.returning === saved) this.returning = null; });
  },
};

// ================================================================ title camera
// While the title screen is open the camera stands somewhere in the hall and breathes a little. Each
// page, and each window on the page where a game is set up, has its own place; going from one to the
// next is one long move. Dragging holds it still for a while; starting a war hands the camera to the
// normal side tween, and closing the screen glides back. The guardian in view gets up to look back at
// the player; the menu turns from the dragon to the gryphon and back.
const POSES = { // where it stands, what it looks at, and whose guardian rises ('' for neither)
  home: [[2.9, 2.2, 0.2], [-2.1, 1.75, -7], 'b'],
  home2: [[-3.4, 1.7, -0.4], [2.6, 2.2, 7], 'w'],
  'ai-w': [[-1.4, 1.7, 0.2], [0, 2.7, 7], 'w'],
  'ai-b': [[1.5, 1.9, 0.2], [0, 1.2, -7], 'b'],
  pvp: [[7.4, 1.6, 0.2], [-1, 0.5, 0], ''],
  'ai-ai': [[5.8, 6.6, 6.2], [0, 0, -0.6], ''],
  // behind the results: the winner's guardian, still celebrating, in the light it has won
  'win-w': [[-3.8, 1.9, -1.4], [3.0, 2.3, 7]],
  'win-b': [[3.7, 2.3, 1.4], [-2.9, 2.0, -7]],
};
const titleCam = {
  active: false, t: 0, blend: 1, paused: 0, saved: null, from: null, pose: POSES.home, poses: POSES,
  start() {
    if (this.active) return;
    cancelCameraTween();
    this.active = true;
    this.saved = { pos: camera.position.clone(), target: controls.target.clone() };
    this.capture();
    this.greet();
  },
  greet() {
    const g = guardians.api;
    if (!g) return; // still loading: update() asks again
    this.greeted = this.pose;
    if (this.pose[2] === undefined) return;
    tmpP.fromArray(this.pose[0]);
    for (const c of ['w', 'b']) g.react(c, this.pose[2] === c ? 'greet' : 'rest');
    g.look(tmpP);
    this.lookAt = 0;
  },
  go(name) {
    const pose = POSES[name] || POSES.home;
    if (pose === this.pose) return;
    this.pose = pose;
    this.hold = 0;
    if (this.active) { this.capture(); this.greet(); }
  },
  capture() { this.from = { pos: camera.position.clone(), target: controls.target.clone() }; this.blend = 0; this.paused = 0; },
  stop() {
    if (!this.active) return;
    this.active = false;
    if (guardians.api) for (const c of ['w', 'b']) guardians.api.react(c, 'rest');
    const saved = this.saved;
    this.saved = null;
    if (camToken || !saved) return; // a new war already took the camera
    const token = { cancelled: false };
    camToken = token;
    const p0 = camera.position.clone(), c0 = controls.target.clone();
    fx.tween(1.0, (e) => {
      controls.target.lerpVectors(c0, saved.target, e);
      camera.position.lerpVectors(p0, saved.pos, e);
    }, ease.inOut, token);
  },
  update(dt) {
    if (!this.active) return;
    const still = document.body.classList.contains('reduced-motion');
    if (this.paused > 0) { this.paused -= dt; if (this.paused <= 0) this.capture(); return; }
    this.t += dt;
    if (this.greeted !== this.pose) this.greet();
    if (guardians.api && this.greeted && (this.lookAt += dt) > 1.5) { this.lookAt = 0; guardians.api.look(camera.position); }
    if (!still && (this.pose === POSES.home || this.pose === POSES.home2) && (this.hold = (this.hold || 0) + dt) > 17) this.go(this.pose === POSES.home ? 'home2' : 'home');
    const t = this.t, [p, q] = this.pose, sway = still ? 0 : 1;
    tmpP.set(p[0] + Math.sin(t * 0.13) * 0.55 * sway, p[1] + Math.sin(t * 0.09 + 1) * 0.22 * sway, p[2] + Math.sin(t * 0.11 + 2) * 0.55 * sway);
    tmpT.fromArray(q);
    if (camera.aspect < 1) tmpT.x *= Math.max(0, camera.aspect * 2.4 - 1.4); // on a tall screen the guardian stands in the middle
    this.blend = still ? 1 : Math.min(1, this.blend + dt / (this.pose === POSES.home2 || this.pose === POSES.home ? 4.5 : 2.6));
    const e = ease.inOut(this.blend);
    camera.position.lerpVectors(this.from.pos, tmpP, e);
    // turning to the other end of the hall, the gaze sweeps round over the board instead of through it
    controls.target.lerpVectors(this.from.target, tmpT, e);
    if (this.from.target.z * tmpT.z < 0) controls.target.x += Math.sin(PI * e) * 6 * Math.sign(-p[0] || 1);
  },
};
const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3();
controls.addEventListener('start', () => { if (titleCam.active) titleCam.paused = 5; });

// ================================================================ ambient hall effects
const tmp = new THREE.Vector3(), tmpV = new THREE.Vector3();
const emberHot = col(0xff7a2a, 2.5), emberCool = col(0x701000, 1);
const moteHot = col(0xffe6a8, 2.2), moteCool = col(0xffb040, 0.8);
const smokeCol = col(0x2c2426, 1);
const moteCol = new THREE.Color();
const hazeHot = col(0xff5a1e, 0.045), hazeCool = col(0x5a1608, 0.02), hazeSmoke = col(0x241a1a, 1);

function ambient(dt, t) {
  for (const f of flames) {
    // the flame itself is a shader billboard; particles only add a few rising sparks
    const n = Math.round(4 * dt + Math.random() * 0.52);
    for (let i = 0; i < n; i++) {
      tmp.set(f.pos.x + rand(-0.01, 0.01), f.pos.y + 0.1, f.pos.z + rand(-0.01, 0.01));
      tmpV.set(rand(-0.05, 0.05), rand(0.3, 0.6), rand(-0.05, 0.05));
      fx.glow.spawnAmbient(tmp, tmpV, f.c0, f.c1, rand(0.025, 0.04), 0.005, rand(0.5, 0.9), -0.1, 0.3);
    }
  }
  for (const l of hallLights) {
    l.flick = (l.flick || 0) * 0.82 + (Math.random() - 0.5) * 0.18;
    l.light.intensity = l.base * (0.86 + Math.sin(t * 9 + l.seed) * 0.07 + Math.sin(t * 23.7 + l.seed * 3) * 0.05 + l.flick);
  }
  if (Math.random() < dt * 24) {
    const a = rand(0, PI * 2), r = rand(2, 10);
    tmp.set(Math.cos(a) * r, rand(-0.4, 0.4), Math.sin(a) * r);
    const dark = tmp.z < 0;
    tmpV.set(rand(-0.15, 0.15), rand(0.25, 0.6), rand(-0.15, 0.15));
    fx.glow.spawnAmbient(tmp, tmpV, dark ? emberHot : moteHot, dark ? emberCool : moteCool, rand(0.04, 0.08), 0.01, rand(3, 6), 0, 0);
  }
  if (Math.random() < dt * 2.5) {
    tmp.set(rand(-7, 7), rand(-0.6, 0.3), rand(-8.5, -4.8));
    tmpV.set(rand(-0.08, 0.08), rand(0.12, 0.25), rand(-0.05, 0.05));
    fx.smoke.spawn(tmp, tmpV, smokeCol, smokeCol, rand(1.2, 1.8), rand(2.6, 3.6), rand(6, 9), -0.01, 0);
  }
  // low drifting heat haze over the dragon side
  if (Math.random() < dt * 1.8) {
    tmp.set(rand(-8, 8), rand(-0.35, 0.5), rand(-6.5, -1.2));
    tmpV.set(rand(0.05, 0.16), rand(0.01, 0.05), rand(-0.03, 0.03));
    fx.glow.spawnAmbient(tmp, tmpV, hazeHot, hazeCool, rand(1.8, 2.6), rand(3.2, 4.2), rand(7, 11), 0, 0);
  }
  if (Math.random() < dt * 0.9) {
    tmp.set(rand(-8, 8), rand(-0.5, 0.1), rand(-7.5, -4.6));
    tmpV.set(rand(0.04, 0.12), rand(0.02, 0.06), rand(-0.02, 0.02));
    fx.smoke.spawn(tmp, tmpV, hazeSmoke, hazeSmoke, rand(2.2, 3), rand(3.8, 5), rand(9, 13), 0, 0);
  }
  // dust motes drifting inside the window light shafts
  if (visuals.shafts.visible && Math.random() < dt * 14) {
    const sh = visuals.shafts.children[(Math.random() * visuals.shafts.children.length) | 0];
    const k = rand(0.2, 0.85);
    tmp.copy(sh.userData.F).lerp(sh.userData.W, k);
    tmp.x += rand(-0.6, 0.6) * (1.6 - k); tmp.z += rand(-0.6, 0.6) * (1.6 - k); tmp.y += rand(-0.3, 0.3);
    tmpV.set(rand(-0.04, 0.04), rand(-0.02, 0.04), rand(-0.04, 0.04));
    moteCol.copy(sh.userData.c).multiplyScalar(18);
    fx.glow.spawnAmbient(tmp, tmpV, moteCol, moteCol, rand(0.02, 0.035), 0.02, rand(3, 6), 0, 0);
  }
  setHallTime(t);
  cathedral.update(t, dt);
  hallMood.update(dt);
  groutMat.color.setScalar(0.72 + Math.sin(t * 1.6) * 0.06);
  // the rune circle glows steadily and turns slowly; it no longer flares when the turn passes
  runeRing.material.opacity = 0.75 + Math.sin(t * 1.2) * 0.2;
  runeRing.material.color.setScalar(1.6);
  runeSpin += dt * 0.02;
  runeRing.rotation.z = runeSpin;
}

// ================================================================ render loop
let simTime = 0, frameNo = 0;
const shakeOff = new THREE.Vector3();
let closeUp = 0; // 1 while the Action Cam frames a duel: the hall behind it goes softly out of focus
const pulseGroups = [markers, hintGroup, premoveGroup];

// Nothing in the hall moves except the rune circle, so its matrices are worked out once
world.updateMatrixWorld(true);
world.traverse((o) => { o.matrixAutoUpdate = false; });
runeRing.matrixAutoUpdate = true;
world.updateMatrixWorld = () => runeRing.updateMatrixWorld(true);
visuals.mirror.hidden = [...belowBoard, markers, lastGroup, checkGroup, hintGroup, premoveGroup, previewGroup, hoverMarker];

// The guardians of the hall load on their own; the game never waits for them for long
export const guardians = { api: null, sound: () => {} };
const guardiansReady = buildGuardians({ scene, fx, camera, sound: (...a) => guardians.sound(...a) }).then((g) => {
  guardians.api = g;
  visuals.mirror.hidden.push(g.group);
  visuals.onApply((p) => g.setEnabled(p.guardians !== false));
}).catch((e) => { console.warn('The guardians could not be loaded', e); });

// Shadows and the board's reflection don't need redrawing every frame. While the board is at rest
// they take turns; while a piece is on the move its shadow follows it on every frame.
function draw() {
  frameNo++;
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  batcher.update();
  board.update();
  let moving = false;
  for (const o of pieces.values()) if (o.userData.busy) { moving = true; break; }
  if (moving || frameNo % 2) renderer.shadowMap.needsUpdate = true;
  if (visuals.mirror.on && !(frameNo % 2)) visuals.mirror.update();
  pipeline.render();
}

// Compile every shader before the first frame, in the background where the browser can: the loading
// screen keeps moving, and the first capture doesn't stall.
async function prepare() {
  await Promise.race([guardiansReady, new Promise((r) => { setTimeout(r, 8000); })]); // also lets the caller finish adding things
  scene.traverse((o) => { if (o.isMesh && o.castShadow && !o.customDepthMaterial && !Array.isArray(o.material)) o.customDepthMaterial = shadowFor(o.material); });
  refreshEnv();
  scene.updateMatrixWorld();
  batcher.update();
  const wanted = { traverse: (fn) => scene.traverse((o) => { if (o.layers.mask) fn(o); }), traverseVisible() {} };
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(pipeline.sceneRT);
  const jobs = [renderer.compileAsync(wanted, camera, scene), ...pipeline.compile()];
  renderer.setRenderTarget(prev);
  await Promise.race([Promise.all(jobs), new Promise((res) => { setTimeout(res, 20000); })]).catch(() => {});
}

// hooks.update(rawDt, t) runs before rendering, hooks.after() after it
let frameFn = null;
// advance n frames by hand (debug / automated play-testing when the page is hidden)
export function stepFrames(n = 1, dt = 1 / 30) { for (let i = 0; i < n && frameFn; i++) frameFn(dt); }
export function startLoop(hooks = {}) {
  // The browser's own frame time, evened out: small timing errors would show as judder in slow moves
  let last = 0, steady = 1 / 60;
  const tick = (now) => {
    requestAnimationFrame(tick);
    const gap = last ? Math.max(0, now - last) / 1000 : 1 / 60;
    last = now;
    if (!document.hidden) visuals.auto.frame(gap);
    const raw = Math.min(gap, 0.05);
    steady += (raw - steady) * 0.1;
    frameFn(Math.abs(raw - steady) < steady * 0.3 ? steady : raw);
  };
  frameFn = (raw) => {
    simTime += raw;
    const t = simTime;
    camera.position.sub(shakeOff);
    shakeOff.set(0, 0, 0);
    fx.update(raw);
    ambient(raw, t);
    if (guardians.api) guardians.api.update(raw, t);
    if (hooks.update) hooks.update(raw, t);
    animateMaterials(MATS, t);
    for (const o of pieces.values()) animateIdle(o, t);
    closeUp += ((actionCam.saved && !actionCam.wide ? 1 : 0) - closeUp) * Math.min(1, raw * 5);
    visuals.update(t, closeUp);
    const pulse = 0.65 + Math.sin(t * 5) * 0.35;
    for (const g of pulseGroups) for (const m of g.children) if (m.userData.pulse) m.material.opacity = (m.userData.baseOpacity ?? 1) * (1 - m.userData.pulse * (1 - pulse));
    // legal-move markers pop in as a ripple (see showMoveMarkers)
    for (const m of markers.children) {
      const a = m.userData.appear;
      if (!a) continue;
      a.t += raw;
      const k = Math.min(1, Math.max(0, (a.t - a.at) / 0.2));
      const s = k <= 0 ? 0.001 : 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
      m.scale.setScalar(a.s0 * Math.max(0.001, s));
      if (k >= 1) { m.scale.setScalar(a.s0); delete m.userData.appear; }
    }
    for (const m of checkGroup.children) if (m.userData.pulseCheck) m.material.opacity = 0.5 + 0.5 * Math.sin(t * 7);
    // keep the camera inside the ring of hall pillars (radius 12.5): the lower the camera, the
    // closer it has to stay
    titleCam.update(raw);
    easeLens(raw);
    controls.minDistance = titleCam.active ? 1 : actionCam.saved || actionCam.returning ? 3 : 5.5;
    controls.maxPolarAngle = titleCam.active ? 2.2 : 1.36;
    controls.maxDistance = titleCam.active ? 24 : Math.min(15, 10.8 / Math.max(0.5, Math.sin(controls.getPolarAngle())));
    controls.update();
    if (fx.shakeAmt > 0.002 && motion.shake) {
      // a tremor with some swing to it, the same at any frame rate
      shakeOff.set(
        Math.sin(t * 61) * 0.6 + Math.sin(t * 97 + 1.3) * 0.4,
        (Math.sin(t * 73 + 2.1) * 0.6 + Math.sin(t * 113) * 0.4) * 0.7,
        Math.sin(t * 67 + 4.2) * 0.6 + Math.sin(t * 89 + 0.7) * 0.4,
      ).multiplyScalar(fx.shakeAmt);
      camera.position.add(shakeOff);
    }
    const zoom = motion.shake ? 1 + camKick.zoom : 1;
    if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
    if (motion.shake && camKick.roll) camera.rotateZ(camKick.roll);
    refreshEnv();
    draw();
    pinPrograms();
    if (hooks.after) hooks.after();
  };
  return prepare().then(() => { frameFn(1 / 60); requestAnimationFrame(tick); });
}

// Attack effects create short-lived materials and dispose them afterwards. three.js frees a shader
// program as soon as no material uses it, so every capture used to recompile the same ~13 shaders
// (a 60-150 ms stall, twice per capture). Holding one extra reference on each program keeps it
// cached for the session: an effect compiles at most once. The set of shaders is small and fixed.
let pinnedCount = 0;
function pinPrograms() {
  const list = renderer.info.programs;
  if (!list || list.length === pinnedCount) return;
  for (const p of list) if (!p.__pinned && typeof p.usedTimes === 'number') { p.usedTimes++; p.__pinned = true; }
  pinnedCount = list.length;
}

// Reduced-motion preferences (set from the Visuals menu / prefers-reduced-motion)
export const motion = { shake: true, fixedCam: false };

export {
  renderer, scene, camera, controls, visuals, fx, resize, sqPos, tiles, frameTex, radialTex,
  markers, lastGroup, checkGroup, hintGroup, premoveGroup, previewGroup,
  hoverMarker, flatMesh, clearGroup, makeArcMesh,
  MATS, pieces, spawnPiece, removePiece, syncPieces, setCameraSide,
  cancelCameraTween, actionCam, titleCam, hallMood, lensFov,
};
