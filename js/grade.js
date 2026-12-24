// The last pass: tone mapping and a cinematic colour grade (cool shadows / warm highlights, gentle
// S-curve, vignette, a trace of lens fringing at the edges and fine animated film grain). It also
// scales the picture up to the canvas, with a light sharpen, when the game renders below full size.
import * as THREE from 'three';

export const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    toneMappingExposure: { value: 1 },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) }, // canvas size in pixels
    uTexel: { value: new THREE.Vector2(1, 1) }, // one pixel of the source picture
    uGrain: { value: 0.022 },
    uFringe: { value: 0.0010 },
    uGrade: { value: 1 },
    uSharpen: { value: 0 },
  },
  vertexShader: /* glsl */`precision highp float;
attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`precision highp float;
uniform sampler2D tDiffuse; uniform float uTime, uGrain, uFringe, uGrade, uSharpen; uniform vec2 uRes, uTexel; varying vec2 vUv;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
void main() {
  vec2 d = vUv - 0.5;
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  if (uSharpen > 0.0) {
    // compared in a compressed range, so bright flames don't get dark outlines
    vec3 n = squash(texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb) + squash(texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb)
           + squash(texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb) + squash(texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb);
    vec3 s = squash(c);
    c *= clamp(1.0 + uSharpen * (s - n * 0.25) / max(s, vec3(0.02)), 0.6, 1.5);
  }
  if (uGrade > 0.5) {
    vec2 off = d * dot(d, d) * uFringe * 4.0;
    c.r = texture2D(tDiffuse, vUv - off).r; c.b = texture2D(tDiffuse, vUv + off).b;
  }
  c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb;
  float g = hash(vUv * uRes + fract(uTime * 7.13) * 431.0) - 0.5;
  if (uGrade > 0.5) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(vec3(0.93, 0.98, 1.08), vec3(1.06, 1.0, 0.90), smoothstep(0.08, 0.75, lum));
    c = clamp(c, 0.0, 1.0);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, 1.08);
    float v = smoothstep(0.98, 0.30, length(d * vec2(1.0, 0.82)) * 1.25);
    c *= mix(0.62, 1.0, v);
    c += g * uGrain * (1.0 - abs(l2 - 0.45) * 1.4);
  }
  c += g / 255.0; // breaks up banding in the dark gradients
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
};
