// Stalemate: frost creeps across the board from the trapped king, feathering into crystals, while
// a few flakes drift down. Cleared when a new war starts or a move is taken back.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */`
uniform vec2 uCenter;
uniform float uRadius, uAlpha;
varying vec2 vP;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
void main() {
  float d = distance(vP, uCenter);
  float front = uRadius - d + (fbm(vP * 1.7) - 0.5) * 1.4;
  float cover = smoothstep(0.0, 0.6, front);
  float r = 1.0 - abs(fbm(vP * 6.0 + 3.1) * 2.0 - 1.0);
  float ridges = pow(clamp(r, 0.0, 1.0), 6.0);
  float rim = exp(-front * front * 18.0) * step(-0.3, front);
  float edge = smoothstep(4.2, 3.9, max(abs(vP.x), abs(vP.y)));
  float a = (cover * (0.1 + 0.22 * ridges) + rim * 0.22) * uAlpha * edge;
  vec3 c = mix(vec3(0.72, 0.86, 1.0), vec3(1.0), ridges);
  gl_FragColor = vec4(c, a);
}`;

export class Frost {
  constructor(scene) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uCenter: { value: new THREE.Vector2() }, uRadius: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false,
    });
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 8.4), this.mat);
    this.m.rotation.x = -Math.PI / 2;
    this.m.position.y = 0.023;
    this.m.renderOrder = 2;
    scene.add(this.m);
    this.state = null; // { t, fading }
    this.warm = 3; // drawn invisibly for the first frames so the shader compiles up front
  }
  start(center) {
    this.mat.uniforms.uCenter.value.set(center.x, center.z);
    this.mat.uniforms.uRadius.value = 0;
    this.mat.uniforms.uAlpha.value = 1;
    this.state = { t: 0, fading: false };
  }
  clear(instant = false) {
    if (!this.state) return;
    if (instant) { this.state = null; this.mat.uniforms.uAlpha.value = 0; return; }
    this.state.fading = true;
  }
  get active() { return !!this.state && !this.state.fading; }
  update(dt, fx) {
    if (this.warm > 0) this.warm--;
    const s = this.state, u = this.mat.uniforms;
    if (s) {
      s.t += dt;
      u.uRadius.value = 12 * (1 - Math.pow(1 - Math.min(1, s.t / 3.2), 2));
      if (s.fading) {
        u.uAlpha.value = Math.max(0, u.uAlpha.value - dt * 2.5);
        if (u.uAlpha.value <= 0) this.state = null;
      } else if (fx && Math.random() < dt * 10) {
        // a few flakes drift down over the frozen board
        _p.set((Math.random() - 0.5) * 8, 2.2 + Math.random(), (Math.random() - 0.5) * 8);
        _v.set((Math.random() - 0.5) * 0.15, -0.35, (Math.random() - 0.5) * 0.15);
        fx.glow.spawn(_p, _v, flakeA, flakeB, 0.05, 0.03, 5, 0, 0);
      }
    }
    this.m.visible = this.warm > 0 || !!this.state;
  }
}
const _p = new THREE.Vector3(), _v = new THREE.Vector3();
const flakeA = new THREE.Color(0xe8f4ff).multiplyScalar(1.3), flakeB = new THREE.Color(0xa8ccff).multiplyScalar(0.6);
