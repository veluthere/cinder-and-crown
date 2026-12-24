// The frame, from 3D scene to screen, in as few passes as possible:
//   1. the scene, multisampled, with its depth kept (nothing is drawn twice for ambient occlusion)
//   2. half size: ambient occlusion from that depth, smoothed without crossing edges
//   3. half size: the blurred version of the picture for depth of field
//   4. full size: occlusion and depth of field put together, bad pixels dropped
//   5. bloom
//   6. full size, to the screen: tone mapping, colour grade, vignette and grain
// The internal resolution can sit below the canvas (Adaptive resolution); the last pass scales it up.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FinalShader } from './grade.js';

const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const DEPTH = /* glsl */`
uniform highp sampler2D tDepth;
uniform vec2 uNF; // near, far
float viewZ(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).x; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
`;
const pass = (o) => new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...o });
const u = (value) => ({ value });

// Ground-truth style ambient occlusion: horizons are searched along three slices through each pixel
const aoMaterial = () => pass({
  uniforms: { tDepth: u(null), uNF: u(new THREE.Vector2()), uTan: u(new THREE.Vector2()), uTexel: u(new THREE.Vector2()), uOffset: u(new THREE.Vector2()), uRadius: u(0.34) },
  fragmentShader: /* glsl */`
varying vec2 vUv;
uniform vec2 uTan, uTexel, uOffset;
uniform float uRadius;
${DEPTH}
vec3 viewPos(vec2 uv) { float z = viewZ(uv); return vec3((uv * 2.0 - 1.0 + uOffset) * uTan * z, -z); }
vec3 closer(vec3 c, vec3 a, vec3 b) { vec3 l = c - a, r = b - c; return abs(l.z) < abs(r.z) ? l : r; }
void main() {
  vec3 P = viewPos(vUv);
  float z = -P.z;
  if (z > 60.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  vec3 dx = closer(P, viewPos(vUv - vec2(uTexel.x, 0.0)), viewPos(vUv + vec2(uTexel.x, 0.0)));
  vec3 dy = closer(P, viewPos(vUv - vec2(0.0, uTexel.y)), viewPos(vUv + vec2(0.0, uTexel.y)));
  vec3 N = normalize(cross(dx, dy));
  vec3 V = normalize(-P);
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float jitter = fract(noise * 7.0 + 0.37);
  // the search radius on screen, as a share of the picture's height
  vec2 rad = uRadius / (2.0 * uTan * z);
  float ao = 0.0;
  for (int i = 0; i < 3; i++) {
    float phi = (float(i) + noise) * 1.04719755;
    vec2 dir = vec2(cos(phi), sin(phi));
    vec3 D = vec3(dir, 0.0);
    vec3 axis = normalize(cross(D, V));
    vec3 T = cross(V, axis);
    vec3 pn = N - axis * dot(N, axis);
    float pl = max(length(pn), 1e-4);
    float n = sign(dot(T, pn)) * acos(clamp(dot(pn, V) / pl, -1.0, 1.0));
    vec2 h = vec2(cos(n + 1.5707963), cos(n - 1.5707963));
    for (int j = 0; j < 4; j++) {
      float s = (float(j) + jitter) / 4.0;
      vec2 off = dir * rad * max(s * s, 0.02);
      vec3 a = viewPos(vUv + off) - P, b = viewPos(vUv - off) - P;
      float la = length(a), lb = length(b);
      float fa = clamp(1.6 - 1.6 * la / uRadius, 0.0, 1.0), fb = clamp(1.6 - 1.6 * lb / uRadius, 0.0, 1.0);
      h.x = max(h.x, mix(h.x, dot(a / max(la, 1e-5), V), fa));
      h.y = max(h.y, mix(h.y, dot(b / max(lb, 1e-5), V), fb));
    }
    float h1 = n + min(acos(clamp(h.x, -1.0, 1.0)) - n, 1.5707963);
    float h2 = n + max(-acos(clamp(h.y, -1.0, 1.0)) - n, -1.5707963);
    float sn = sin(n), cn = cos(n);
    ao += pl * 0.25 * ((-cos(2.0 * h1 - n) + cn + 2.0 * h1 * sn) + (-cos(2.0 * h2 - n) + cn + 2.0 * h2 * sn));
  }
  ao = clamp(ao / 3.0, 0.0, 1.0);
  ao = mix(ao, 1.0, smoothstep(30.0, 60.0, z));
  gl_FragColor = vec4(ao, clamp(z / 64.0, 0.0, 1.0), 0.0, 1.0);
}`,
});
const aoBlurMaterial = () => pass({
  uniforms: { tAO: u(null), uStep: u(new THREE.Vector2()) },
  fragmentShader: /* glsl */`
varying vec2 vUv; uniform sampler2D tAO; uniform vec2 uStep;
void main() {
  vec2 c = texture2D(tAO, vUv).rg;
  float s = c.r, w = 1.0;
  for (int i = 1; i <= 3; i++) for (int k = -1; k <= 1; k += 2) {
    vec2 t = texture2D(tAO, vUv + uStep * float(i * k)).rg;
    float g = (1.0 - float(i) * 0.2) * exp(-abs(t.g - c.g) * 64.0 * 14.0 / max(1.0, c.g * 16.0));
    s += t.r * g; w += g;
  }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}`,
});

// Depth of field. Everything between uSharp.x and uSharp.y (the board, or the duel during the Action
// Cam) is in perfect focus; blur grows outside that range.
const COC = /* glsl */`
uniform vec2 uSharp; uniform vec2 uGrow;
float coc(float z) { return clamp(max((uSharp.x - z) / uSharp.x * uGrow.x, (z - uSharp.y) / z * uGrow.y), 0.0, 1.0); }
`;
const dofMaterial = () => pass({
  uniforms: { tScene: u(null), tDepth: u(null), uNF: u(new THREE.Vector2()), uSharp: u(new THREE.Vector2(1, 100)), uGrow: u(new THREE.Vector2(2, 1)), uRadius: u(new THREE.Vector2()) },
  fragmentShader: /* glsl */`
varying vec2 vUv; uniform sampler2D tScene; uniform vec2 uRadius;
${DEPTH}${COC}
vec3 tap(vec2 uv) { vec3 c = min(texture2D(tScene, uv).rgb, vec3(12.0)); return any(isnan(c)) ? vec3(0.0) : c; }
void main() {
  float zc = viewZ(vUv), cc = coc(zc);
  vec3 acc = tap(vUv); float ws = 1.0, spill = 0.0;
  for (int i = 0; i < 20; i++) {
    float fi = float(i), r = sqrt((fi + 0.5) / 20.0), a = fi * 2.39996323;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uRadius;
    float zt = viewZ(uv), ct = coc(zt);
    float w = smoothstep(r - 0.25, r, ct);
    if (zt > zc + 0.05) w = min(w, smoothstep(r - 0.25, r, cc)); // sharp things in front keep their outline
    acc += tap(uv) * w; ws += w;
    if (zt < zc - 0.05) spill += w;
  }
  gl_FragColor = vec4(acc / ws, max(cc, min(1.0, spill / 10.0)));
}`,
});

const composeMaterial = () => pass({
  uniforms: {
    tScene: u(null), tAO: u(null), tDof: u(null), tDepth: u(null), uNF: u(new THREE.Vector2()), uAoTexel: u(new THREE.Vector2()),
    uAO: u(0), uDof: u(0),
  },
  fragmentShader: /* glsl */`
varying vec2 vUv; uniform sampler2D tScene, tAO, tDof; uniform vec2 uAoTexel; uniform float uAO, uDof;
${DEPTH}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); // one bad pixel must never reach the bloom
  c = clamp(c, 0.0, 64.0);
  if (uAO > 0.0) {
    // the half-size occlusion is read from the neighbours at this pixel's own depth, so it
    // doesn't leak around the outlines of the pieces
    float z = clamp(viewZ(vUv) / 64.0, 0.0, 1.0), s = 0.0, w = 0.0;
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      vec2 t = texture2D(tAO, vUv + (vec2(float(i), float(j)) - 0.5) * uAoTexel).rg;
      float g = 1.0 / (0.002 + abs(t.g - z) * 8.0);
      s += t.r * g; w += g;
    }
    float ao = s / w, l = max(c.r, max(c.g, c.b));
    c *= mix(1.0, pow(ao, 1.25), uAO * (1.0 - smoothstep(0.6, 1.6, l))); // light sources aren't occluded
  }
  if (uDof > 0.0) {
    vec4 d = texture2D(tDof, vUv);
    c = mix(c, d.rgb, smoothstep(0.02, 0.35, d.a));
  }
  gl_FragColor = vec4(c, 1.0);
}`,
});

export class Pipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.ao = true; this.dof = true; this.grade = true;
    this.sharp = new THREE.Vector2(1, 100); // depth range in focus
    this.grow = new THREE.Vector2(2.2, 1.5); // how fast blur grows in front of and behind it
    this.samples = 4;
    const half = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
    const byte = { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.sceneRT = this.makeSceneRT(1, 1);
    this.hdr = new THREE.WebGLRenderTarget(1, 1, half);
    this.aoA = new THREE.WebGLRenderTarget(1, 1, { ...byte, type: THREE.HalfFloatType });
    this.aoB = this.aoA.clone();
    this.dofRT = new THREE.WebGLRenderTarget(1, 1, half);
    this.mAO = aoMaterial(); this.mBlur = aoBlurMaterial(); this.mDof = dofMaterial(); this.mCompose = composeMaterial();
    this.mFinal = new THREE.RawShaderMaterial({ ...FinalShader, uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms), depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.quad = new FullScreenQuad(null);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.62, 0.5, 1.05);
    // NaN guard: one bad pixel would be blurred by the bloom into a large black block
    const hp = this.bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
      'vec4 texel = texture2D( tDiffuse, vUv ); if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0);');
    this.w = this.h = 1;
  }
  makeSceneRT(w, h) {
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthTexture });
  }
  // w, h: internal resolution in pixels; samples: multisampling for the scene
  setSize(w, h, samples = this.samples) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (w === this.w && h === this.h && samples === this.samples) return;
    this.w = w; this.h = h; this.samples = samples;
    this.sceneRT.dispose(); this.sceneRT.depthTexture.dispose();
    this.sceneRT = this.makeSceneRT(w, h);
    this.hdr.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    for (const t of [this.aoA, this.aoB, this.dofRT]) t.setSize(hw, hh);
    this.bloom.setSize(w, h);
  }
  // start compiling the passes' shaders; returns a promise for each
  compile() {
    const r = this.renderer, cam = new THREE.Camera(), prev = r.getRenderTarget();
    const jobs = [this.mAO, this.mBlur, this.mDof, this.mCompose].map((m) => { this.quad.material = m; return r.compileAsync(this.quad._mesh, cam); });
    r.setRenderTarget(null);
    this.quad.material = this.mFinal;
    jobs.push(r.compileAsync(this.quad._mesh, cam));
    r.setRenderTarget(prev);
    return jobs;
  }
  draw(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }
  render() {
    const r = this.renderer, cam = this.camera, S = this.sceneRT;
    r.setRenderTarget(S);
    r.render(this.scene, cam);

    const auto = r.autoClear;
    r.autoClear = false;
    const depth = S.depthTexture, e = cam.projectionMatrix.elements;
    const hw = this.aoA.width, hh = this.aoA.height;
    const c = this.mCompose.uniforms;
    if (this.ao) {
      const a = this.mAO.uniforms, b = this.mBlur.uniforms;
      a.tDepth.value = depth;
      a.uNF.value.set(cam.near, cam.far);
      a.uTan.value.set(1 / e[0], 1 / e[5]);
      a.uOffset.value.set(e[8], e[9]);
      a.uTexel.value.set(1 / hw, 1 / hh);
      this.draw(this.mAO, this.aoA);
      b.tAO.value = this.aoA.texture; b.uStep.value.set(1 / hw, 0);
      this.draw(this.mBlur, this.aoB);
      b.tAO.value = this.aoB.texture; b.uStep.value.set(0, 1 / hh);
      this.draw(this.mBlur, this.aoA);
    }
    if (this.dof) {
      const d = this.mDof.uniforms;
      d.tScene.value = S.texture; d.tDepth.value = depth;
      d.uNF.value.set(cam.near, cam.far);
      d.uSharp.value.copy(this.sharp); d.uGrow.value.copy(this.grow);
      const rad = 0.0075; // largest blur, as a share of the picture's height
      d.uRadius.value.set(rad * this.h / this.w, rad);
      this.draw(this.mDof, this.dofRT);
    }
    c.tScene.value = S.texture; c.tDepth.value = depth;
    c.tAO.value = this.aoA.texture; c.tDof.value = this.dofRT.texture;
    c.uNF.value.set(cam.near, cam.far);
    c.uAoTexel.value.set(1 / hw, 1 / hh);
    c.uAO.value = this.ao ? 0.92 : 0;
    c.uDof.value = this.dof ? 1 : 0;
    this.draw(this.mCompose, this.hdr);

    this.bloom.render(r, null, this.hdr, 0, false);

    const f = this.mFinal.uniforms;
    f.tDiffuse.value = this.hdr.texture;
    f.toneMappingExposure.value = r.toneMappingExposure;
    f.uTexel.value.set(1 / this.w, 1 / this.h);
    f.uGrade.value = this.grade ? 1 : 0;
    this.draw(this.mFinal, null);
    r.autoClear = auto;
  }
}

// Lamps that don't reach a surface cost nothing. The hall has a dozen point lights, and three.js
// works out the full highlight for every one of them on every pixel, even far outside its range or
// when an effect light is off. A plain loop with an early exit also makes the shaders several times
// shorter, so they compile faster at startup. (Point lights here never cast shadows.)
{
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const a = src.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'), b = src.indexOf('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
  if (a >= 0 && b > a) {
    THREE.ShaderChunk.lights_fragment_begin = `${src.slice(0, a)}#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
    getPointLightInfo( pointLights[ i ], geometryPosition, directLight );
    if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif
${src.slice(b)}`;
  }
}
