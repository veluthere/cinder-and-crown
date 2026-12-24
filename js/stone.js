// Stone surfaces: the 64 board tiles (veined ivory marble and black obsidian, or plain slate), the
// board's frame and the floor of the dais. The patterns are procedural but painted only once, at
// load, into textures: the old tiles worked their veins out again for every pixel of every frame,
// and shimmered in the distance because a pattern made that way can't be smoothed.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const NOISE = /* glsl */`
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { return vec2(h21(p + 3.7), h21(p + 91.3)); }
float n2(vec2 x) {
  vec2 i = floor(x), f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 1.7; a *= 0.5; } return s / 0.984; }
float ridge(float n) { return 1.0 - abs(2.0 * n - 1.0); }
// black marble with a few pale and gold veins (frame and dais inlays)
vec4 blackMarble(vec2 q) {
  vec2 w = vec2(fbm(q * 0.9), fbm(q * 0.9 + 5.2));
  float c = fbm(q * 1.4 + 2.0 * w), r = ridge(fbm(q * 0.8 + 1.8 * w + 3.0));
  vec3 col = mix(vec3(0.014, 0.013, 0.016), vec3(0.045, 0.04, 0.044), smoothstep(0.3, 0.75, c));
  col = mix(col, vec3(0.16, 0.14, 0.13), smoothstep(0.93, 1.0, r) * 0.45 * n2(q * 3.0));
  col = mix(col, vec3(0.30, 0.19, 0.07), smoothstep(0.975, 1.0, r) * smoothstep(0.45, 0.7, n2(q * 1.7 + 9.0)));
  return vec4(col, 0.36 + 0.14 * c);
}
`;
// Each body fills `col` (linear colour) and `rough` for the point `p`, in board units.
const BODIES = {
  marble: /* glsl */`
  vec2 cell = floor(p + 4.0), f = fract(p + 4.0) - 0.5;
  bool pale = mod(cell.x + (7.0 - cell.y), 2.0) > 0.5;
  // every tile is cut from another place in the slab, and laid in one of four directions
  vec2 seed = h22(cell + 0.5) * 40.0; float turn = floor(h21(cell + 7.0) * 4.0) * 1.5707963;
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * f + seed;
  float shade = h21(cell + 21.0);
  vec2 w = vec2(fbm(q * 1.5), fbm(q * 1.5 + 5.2));
  float cloud = fbm(q * 2.0 + 2.4 * w);
  if (pale) {
    float r1 = ridge(fbm(q * 1.1 + 1.7 * w + 3.0)), r2 = ridge(fbm(q * 2.6 + 1.3 * w + 11.0));
    col = mix(vec3(0.150, 0.138, 0.120), vec3(0.285, 0.265, 0.232), smoothstep(0.25, 0.75, cloud));
    col *= 0.93 + 0.14 * shade;
    col = mix(col, vec3(0.075, 0.072, 0.072), smoothstep(0.86, 1.0, r1) * 0.62);
    col = mix(col, vec3(0.095, 0.088, 0.082), smoothstep(0.93, 1.0, r2) * 0.45);
    col = mix(col, vec3(0.36, 0.23, 0.09), smoothstep(0.972, 0.995, r1) * smoothstep(0.35, 0.65, n2(q * 2.3 + 5.0)) * 0.8);
    rough = 0.52 + 0.14 * (cloud - 0.5) + 0.08 * n2(p * 60.0);
  } else {
    float r1 = ridge(fbm(q * 1.2 + 2.0 * w + 3.0));
    col = mix(vec3(0.011, 0.010, 0.014), vec3(0.046, 0.041, 0.052), smoothstep(0.3, 0.8, cloud));
    col *= 0.9 + 0.2 * shade;
    col += vec3(0.055, 0.030, 0.026) * smoothstep(0.55, 0.85, fbm(q * 1.3 + 3.0)) * 0.6;
    col = mix(col, vec3(0.17, 0.15, 0.15), smoothstep(0.94, 1.0, r1) * 0.35);
    col = mix(col, vec3(0.26, 0.13, 0.05), smoothstep(0.978, 1.0, r1) * 0.55);
    rough = 0.27 + 0.10 * cloud + 0.05 * n2(p * 45.0);
  }
  col *= 1.0 - 0.35 * smoothstep(0.38, 0.486, max(abs(f.x), abs(f.y))); // the edges have darkened with age
`,
  slate: /* glsl */`
  vec2 cell = floor(p + 4.0), f = fract(p + 4.0) - 0.5;
  bool pale = mod(cell.x + (7.0 - cell.y), 2.0) > 0.5;
  vec2 q = f + h22(cell + 0.5) * 40.0;
  float g = fbm(q * 5.0), crack = smoothstep(0.985, 1.0, ridge(fbm(q * 1.4 + 0.6 * fbm(q * 4.0))));
  col = (pale ? vec3(0.112, 0.114, 0.130) : vec3(0.018, 0.019, 0.023)) * (0.72 + 0.56 * g) * (0.94 + 0.12 * h21(p * 256.0));
  col *= 1.0 - 0.7 * crack;
  col *= 1.0 - 0.4 * smoothstep(0.40, 0.486, max(abs(f.x), abs(f.y)));
  rough = (pale ? 0.72 : 0.5) + 0.1 * (g - 0.5);
`,
  frame: /* glsl */`
  vec4 m = blackMarble(p * 0.9 + 17.0);
  col = m.rgb; rough = m.a;
  // mitred corners: a hairline joint where two lengths of stone meet
  vec2 a = abs(p);
  col *= 1.0 - 0.7 * smoothstep(0.012, 0.004, abs(a.x - a.y)) * step(4.1, max(a.x, a.y));
`,
  dais: /* glsl */`
  float r = length(p), a = atan(p.y, p.x);
  // inside the runes: basalt squares laid on the diagonal; under them a band of polished black
  // marble between two bronze rings; outside, a course of wedge-shaped slabs
  vec2 d = mat2(0.70711, 0.70711, -0.70711, 0.70711) * p * 1.05, id = floor(d), f = abs(fract(d) - 0.5);
  float joint = smoothstep(0.475, 0.492, max(f.x, f.y));
  float seg = a / 6.2831853 * 48.0, sf = abs(fract(seg) - 0.5);
  bool outer = r > 7.6, band = r > 6.66 && !outer;
  if (outer) { id = vec2(floor(seg), 77.0); joint = smoothstep(0.5 - 0.022, 0.5 - 0.010, sf); }
  float s = h21(id + 0.5), g = fbm(p * 2.2 + s * 30.0);
  col = mix(vec3(0.034, 0.031, 0.032), vec3(0.078, 0.071, 0.068), g) * (0.72 + 0.56 * s);
  col *= 0.9 + 0.2 * n2(p * 38.0);
  rough = 0.58 + 0.16 * g;
  col = mix(col, vec3(0.006), joint * 0.85); rough = mix(rough, 0.95, joint);
  if (band) { vec4 m = blackMarble(p * 0.7); col = m.rgb * 0.8; rough = m.a; }
  float ring = max(smoothstep(0.034, 0.024, abs(r - 6.66)), smoothstep(0.034, 0.024, abs(r - 7.60)));
  col = mix(col, vec3(0.26, 0.165, 0.065) * (0.8 + 0.4 * n2(p * 14.0)), ring); rough = mix(rough, 0.42, ring);
  col *= 1.0 - 0.55 * smoothstep(0.35, 0.0, max(abs(p.x), abs(p.y)) - 4.7); // grime gathers against the board
  col *= 1.0 - 0.3 * smoothstep(8.3, 8.6, r);
`,
};

// Paint a surface into a texture covering [-half, half] in x and z. Colours are stored as square
// roots, so the dark stone keeps its fine steps in 8 bits; alpha holds the roughness.
function paint(renderer, kind, half, size) {
  size = Math.min(size, renderer.capabilities.maxTextureSize);
  const rt = new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vP;\n${NOISE}\nvoid main() { vec2 p = vP * ${half.toFixed(3)}; vec3 col; float rough;\n${BODIES[kind]}\n gl_FragColor = vec4(sqrt(clamp(col, 0.0, 1.0)), clamp(rough, 0.05, 1.0)); }`,
  });
  const quad = new FullScreenQuad(mat), prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  quad.render(renderer);
  renderer.setRenderTarget(prev);
  quad.dispose(); mat.dispose();
  return rt;
}

// A material that reads a painted surface by position on the board
function stoneMaterial(tex, half, { glare = {}, ...opts } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...opts });
  const uniforms = { tStone: { value: tex } };
  m.userData.stone = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vStone;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vStone = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
#else
  vStone = (modelMatrix * vec4(position, 1.0)).xz * (1.0 + min(0.0, position.y) * 0.21); // sides fold the top's pattern over the edge
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vStone; uniform sampler2D tStone;')
      .replace('#include <map_fragment>', `vec4 stoneTex = texture2D(tStone, vStone / ${(half * 2).toFixed(3)} + 0.5);
  diffuseColor.rgb *= stoneTex.rgb * stoneTex.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * stoneTex.a;');
  };
  m.customProgramCacheKey = () => 'stone' + half;
  return guardGlare(m, glare);
}

// Glare guard: rolls off the brightest light a surface can send back (a candle or brazier caught in
// the polish at a low camera angle) so it stays a soft sheen instead of a blown-out patch. `spec`
// scales the highlights of the lamps themselves: the board's shine comes from its reflections.
export function guardGlare(m, { knee = 0.2, max = 0.42, spec = 0.05 } = {}) {
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n  reflectedLight.directSpecular *= ${spec.toFixed(3)};`)
      .replace('#include <opaque_fragment>', `{
  float ggL = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  const float ggK = ${knee.toFixed(3)}, ggM = ${max.toFixed(3)};
  if (ggL > ggK) outgoingLight *= (ggK + (ggM - ggK) * (1.0 - exp(-(ggL - ggK) / (ggM - ggK)))) / ggL;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${prevKey.call(m)}-guard${knee}-${max}-${spec}`;
  return m;
}

// A slab with rounded, bevelled top edges (top face at y = 0), built from an extruded rounded square
// so the bevel catches highlights.
export function bevelTileGeometry(size = 0.972, depth = 0.14, bevel = 0.022, radius = 0.03) {
  const s = size / 2 - bevel, r = radius;
  const sh = new THREE.Shape();
  sh.moveTo(-s + r, -s); sh.lineTo(s - r, -s); sh.quadraticCurveTo(s, -s, s, -s + r);
  sh.lineTo(s, s - r); sh.quadraticCurveTo(s, s, s - r, s); sh.lineTo(-s + r, s);
  sh.quadraticCurveTo(-s, s, -s, s - r); sh.lineTo(-s, -s + r); sh.quadraticCurveTo(-s, -s, -s + r, -s);
  const g = new THREE.ExtrudeGeometry(sh, { depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 3 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -(depth - bevel), 0); // top bevel ends at y = 0
  g.computeVertexNormals();
  return g;
}

// The 64 tiles in one draw call. `tiles` are light stand-ins ({ position, userData.sq }): the
// animations nudge their height, and update() passes that on.
export function makeBoard(renderer, sqPos) {
  const HALF = 4;
  const painted = {};
  const mat = stoneMaterial(null, HALF, {});
  const mesh = new THREE.InstancedMesh(bevelTileGeometry(), mat, 64);
  mesh.receiveShadow = true;
  mesh.name = 'tiles';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  const tiles = [], shown = new Float32Array(64), m4 = new THREE.Matrix4();
  for (let s = 0; s < 64; s++) {
    const t = { position: sqPos(s), userData: { sq: s } };
    tiles.push(t);
    mesh.setMatrixAt(s, m4.makeTranslation(t.position));
  }
  const setStone = (kind) => {
    if (!painted[kind]) painted[kind] = paint(renderer, kind, HALF, 3072);
    mat.userData.stone.tStone.value = painted[kind].texture;
  };
  const update = () => {
    let dirty = false;
    for (let s = 0; s < 64; s++) {
      const p = tiles[s].position;
      if (p.y === shown[s]) continue;
      shown[s] = p.y;
      mesh.setMatrixAt(s, m4.makeTranslation(p));
      dirty = true;
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, tiles, setStone, update };
}
export const makeFrameStone = (renderer) => stoneMaterial(paint(renderer, 'frame', 4.7, 2048).texture, 4.7, { glare: { knee: 0.16, max: 0.32, spec: 0.2 } });
export const makeDaisStone = (renderer) => stoneMaterial(paint(renderer, 'dais', 8.6, 2048).texture, 8.6, { glare: { knee: 0.2, max: 0.4, spec: 0.3 } });
