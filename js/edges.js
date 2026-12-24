// Glowing strips along each army's edge of the board: a sweep of light when the turn passes to that
// side.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uSweep, uSweepAmt;
varying vec2 vUv;
void main() {
  float across = pow(max(0.0, 1.0 - abs(vUv.y - 0.5) * 2.0), 1.6);
  float d = vUv.x - uSweep;
  float band = exp(-d * d * 90.0) * uSweepAmt;
  float tail = exp(-abs(d) * 7.0) * uSweepAmt * 0.22;
  float ends = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
  vec3 c = uColor * (band * 1.8 + tail);
  gl_FragColor = vec4(c * across * ends, 1.0);
}`;

const HEX = { w: 0xffd27a, b: 0xff5a1a };

export class Edges {
  constructor(scene) {
    this.strips = {};
    for (const c of ['w', 'b']) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(HEX[c]).multiplyScalar(0.6) },
          uSweep: { value: -1 }, uSweepAmt: { value: 0 },
        },
        vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8.3, 0.34), mat);
      m.rotation.x = -Math.PI / 2;
      // white's back edge is +z, black's is -z; uv.x runs along +x
      m.position.set(0, 0.022, c === 'w' ? 4.12 : -4.12);
      m.renderOrder = 3;
      m.visible = true; // drawn (black) for the first frames so the shader compiles up front
      scene.add(m);
      this.strips[c] = { m, mat, sweep: null };
    }
    this.warm = 3;
  }
  // sweep left to right as seen from that army's side of the board
  sweep(c) {
    this.strips[c].sweep = { t: 0, dir: c === 'w' ? 1 : -1 };
  }
  clear() {
    for (const c of ['w', 'b']) { this.strips[c].sweep = null; this.strips[c].mat.uniforms.uSweepAmt.value = 0; }
  }
  update(dt, t) {
    if (this.warm > 0) this.warm--;
    for (const c of ['w', 'b']) {
      const s = this.strips[c], u = s.mat.uniforms;
      if (s.sweep) {
        s.sweep.t += dt;
        const k = Math.min(1, s.sweep.t / 0.75);
        const x = -0.1 + 1.2 * (1 - Math.pow(1 - k, 2));
        u.uSweep.value = s.sweep.dir > 0 ? x : 1 - x;
        u.uSweepAmt.value = Math.sin(Math.PI * k);
        if (k >= 1) { s.sweep = null; u.uSweepAmt.value = 0; }
      }
      s.m.visible = this.warm > 0 || !!s.sweep;
    }
  }
}
