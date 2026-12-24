// Particle system, tweening and reusable visual-effect primitives.
import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);
export const ease = {
  linear: (k) => k,
  inOut: (k) => k * k * (3 - 2 * k),
  travel: (k) => { const a = k * k * (3 - 2 * k); return a + (1 - Math.pow(1 - k, 3) - a) * k; }, // sets off briskly, arrives gently
  heavy: (k) => k * k * (0.45 + 0.55 * (3 - 2 * k)), // slow to get going, stops hard
  out: (k) => 1 - Math.pow(1 - k, 3),
  in: (k) => k * k * k,
  back: (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
};

// ---------------------------------------------------------------- particles
const PVERT = /* glsl */`
  attribute vec3 pcolor; attribute float psize; attribute float palpha;
  uniform float uScale; varying vec3 vColor; varying float vAlpha;
  void main(){
    vColor = pcolor; vAlpha = palpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = psize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const PFRAG = /* glsl */`
  varying vec3 vColor; varying float vAlpha; uniform float uSoft;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d);
    a = mix(a * a * 1.6, a, uSoft);
    gl_FragColor = vec4(vColor, clamp(a * vAlpha, 0.0, 1.0));
  }`;

const PATTRS = ['position', 'pcolor', 'psize', 'palpha'];
export class Particles {
  constructor(max, blending, soft = 0) {
    this.max = max;
    this.gain = 1; // brightness of effect particles (spawn); ambient ones use spawnAmbient at full brightness
    this.n = 0;
    const f = (k) => new Float32Array(max * k);
    this.pos = f(3); this.vel = f(3); this.c0 = f(3); this.c1 = f(3);
    this.s0 = f(1); this.s1 = f(1); this.life = f(1); this.maxLife = f(1); this.grav = f(1); this.drag = f(1);
    this.colArr = f(3); this.sizeArr = f(1); this.alphaArr = f(1);
    const g = new THREE.BufferGeometry();
    const attr = (name, arr, k) => {
      const a = new THREE.BufferAttribute(arr, k);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
    };
    attr('position', this.pos, 3);
    attr('pcolor', this.colArr, 3);
    attr('psize', this.sizeArr, 1);
    attr('palpha', this.alphaArr, 1);
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uSoft: { value: soft } },
      vertexShader: PVERT, fragmentShader: PFRAG,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  spawn(p, v, c0, c1, s0, s1, life, grav = 0, drag = 0) { this.add(p, v, c0, c1, s0, s1, life, grav, drag, this.gain); }
  // scenery (torches, embers, haze): not affected by the effects brightness
  spawnAmbient(p, v, c0, c1, s0, s1, life, grav = 0, drag = 0) { this.add(p, v, c0, c1, s0, s1, life, grav, drag, 1); }
  add(p, v, c0, c1, s0, s1, life, grav, drag, g) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = v.x; this.vel[i3 + 1] = v.y; this.vel[i3 + 2] = v.z;
    this.c0[i3] = c0.r * g; this.c0[i3 + 1] = c0.g * g; this.c0[i3 + 2] = c0.b * g;
    const e = c1 || c0;
    this.c1[i3] = e.r * g; this.c1[i3 + 1] = e.g * g; this.c1[i3 + 2] = e.b * g;
    this.s0[i] = s0; this.s1[i] = s1; this.life[i] = life; this.maxLife[i] = life;
    this.grav[i] = grav; this.drag[i] = drag;
  }
  copy(from, to) {
    for (let k = 0; k < 3; k++) {
      this.pos[to * 3 + k] = this.pos[from * 3 + k];
      this.vel[to * 3 + k] = this.vel[from * 3 + k];
      this.c0[to * 3 + k] = this.c0[from * 3 + k];
      this.c1[to * 3 + k] = this.c1[from * 3 + k];
    }
    this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from];
    this.life[to] = this.life[from]; this.maxLife[to] = this.maxLife[from];
    this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.copy(--this.n, i); continue; }
      const i3 = i * 3, d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const k = 1 - this.life[i] / this.maxLife[i];
      for (let c = 0; c < 3; c++) this.colArr[i3 + c] = this.c0[i3 + c] + (this.c1[i3 + c] - this.c0[i3 + c]) * k;
      this.sizeArr[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.alphaArr[i] = k < 0.12 ? k / 0.12 : Math.pow(1 - (k - 0.12) / 0.88, 1.3);
      i++;
    }
    const g = this.geo;
    g.setDrawRange(0, this.n);
    if (this.n === 0) return; // nothing alive: nothing drawn, nothing to upload
    // upload only the live particles, not the whole buffer (9000 slots for the glow system)
    for (const a of PATTRS) {
      const attr = g.attributes[a];
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- crack decal texture
// radial fissures with forks, drawn once on a canvas (white on transparent, used as an alpha map)
let _crackTex = null;
function crackTexture() {
  if (_crackTex) return _crackTex;
  const S = 512, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const crack = (x, y, ang, len, w, depth) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 7;
    for (let i = 0; i < steps; i++) {
      ang += rand(-0.45, 0.45);
      x += Math.cos(ang) * len / steps;
      y += Math.sin(ang) * len / steps;
      g.lineTo(x, y);
      if (depth > 0 && Math.random() < 0.28) {
        g.stroke();
        crack(x, y, ang + rand(-1, 1) * 0.9, len * rand(0.3, 0.55), w * 0.6, depth - 1);
        g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
      }
      w *= 0.86;
      g.lineWidth = Math.max(1, w);
    }
    g.stroke();
  };
  const n = 9;
  for (let i = 0; i < n; i++) crack(S / 2, S / 2, (i / n) * Math.PI * 2 + rand(-0.25, 0.25), rand(150, 245), rand(7, 11), 2);
  // shattered core
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.arc(S / 2, S / 2, 16, 0, Math.PI * 2); g.fill();
  _crackTex = new THREE.CanvasTexture(cv);
  return _crackTex;
}

// ---------------------------------------------------------------- light effects
function slashMaterial(color, gain) {
  return new THREE.ShaderMaterial({
    uniforms: { uHead: { value: -2.6 }, uLen: { value: 1.8 }, uColor: { value: new THREE.Color(color).multiplyScalar(3.5 * gain) }, uAlpha: { value: 1 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uHead, uLen, uAlpha; uniform vec3 uColor; varying vec2 vP;
      void main(){ float a = atan(vP.y, vP.x); float d = uHead - a; if (d < 0.0 || d > uLen) discard;
        float r = length(vP); float edge = clamp(1.0 - abs((r - 0.45) / 0.11), 0.0, 1.0);
        float f = 1.0 - d / uLen; gl_FragColor = vec4(uColor * (0.5 + 1.5 * f), f * edge * edge * uAlpha); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
}
function beamMaterial(color, bright) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color).multiplyScalar(bright) }, uAlpha: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uTime, uAlpha; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float fade = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
        float stripe = 0.65 + 0.35 * sin(vUv.y * 60.0 - uTime * 30.0 + sin(vUv.x * 25.0) * 2.0);
        gl_FragColor = vec4(uColor * stripe, fade * uAlpha); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------- FX manager
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// One effect that fails must not take the others, or the move waiting on them, down with it
function guarded(fn, ...args) {
  try { return fn(...args); } catch (err) { console.error(err); return false; }
}

export class FX {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.speed = 1;
    this.hurry = 1; // raised while the player hurries the current move's animation
    this.jobs = [];
    this.glow = new Particles(9000, THREE.AdditiveBlending, 0);
    // overall brightness of attack effects (glowing particles, flash lights, screen flash, slashes,
    // light pillars, lightning, glowing cracks)
    this.gain = 0.6;
    this.glow.gain = this.gain;
    this.smoke = new Particles(2500, THREE.NormalBlending, 1);
    this.smoke.points.renderOrder = 1;
    this.glow.points.renderOrder = 2;
    scene.add(this.smoke.points, this.glow.points);
    this.shakeAmt = 0;
    this.stopT = 0; // hit-stop: remaining real seconds of near-frozen animation time
    this.pace = 1; // eases back to full speed after a hit-stop
    this.screenFx = true; // full-screen flashes (off with reduced motion)
    this.flashEl = null;
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 9, 2);
      l.position.set(0, -50, 0);
      scene.add(l);
      this.lights.push(l);
    }
  }
  setViewport(heightPx, fov) {
    const s = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    this.glow.mat.uniforms.uScale.value = s;
    this.smoke.mat.uniforms.uScale.value = s;
  }
  update(rawDt) {
    let dt = rawDt * this.speed * this.hurry;
    if (this.stopT > 0) { this.stopT -= rawDt * this.hurry; this.pace = 0.05; } else if (this.pace < 1) this.pace = Math.min(1, this.pace + (rawDt * this.hurry) / 0.16);
    dt *= this.pace;
    const jobs = this.jobs;
    this.jobs = [];
    for (const j of jobs) if (guarded(j, dt) !== false) this.jobs.push(j);
    // particles always run in real time so ambient fire looks right at any animation speed
    this.glow.update(rawDt);
    this.smoke.update(rawDt);
    this.shakeAmt *= Math.pow(0.0015, rawDt);
    return dt;
  }
  run(fn) { this.jobs.push(fn); }
  tween(dur, fn, e = ease.inOut, token = null) {
    return new Promise((res) => {
      let t = 0;
      if (token && token.cancelled) { res(false); return; }
      if (dur <= 0) { fn(1, 1, 0); res(true); return; }
      this.run((dt) => {
        if (token && token.cancelled) { res(false); return false; }
        t += dt;
        const k = Math.min(1, t / dur);
        guarded(fn, e(k), k, dt);
        if (k >= 1) { res(true); return false; }
      });
    });
  }
  wait(d) { return this.tween(d, () => {}, ease.linear); }
  // call fn(dt, k) every frame for dur seconds
  during(dur, fn) { return this.tween(dur, (e, k, dt) => fn(dt || 0, k), ease.linear); }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  // freeze animation time (not particles) for a moment so a blow lands with weight
  hitstop(d) { if (this.screenFx) this.stopT = Math.max(this.stopT, d); }

  // full-screen flash centred on a world position (additive-looking via mix-blend-mode: screen)
  screenFlash(pos, color, strength = 0.5, dur = 0.3) {
    if (!this.screenFx || typeof document === 'undefined') return;
    if (!this.flashEl) {
      this.flashEl = document.createElement('div');
      this.flashEl.setAttribute('aria-hidden', 'true');
      Object.assign(this.flashEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '3', mixBlendMode: 'screen', opacity: '0' });
      document.body.appendChild(this.flashEl);
    }
    const v = pos.clone().project(this.camera);
    const x = ((v.x + 1) / 2) * 100, y = ((1 - v.y) / 2) * 100;
    const c = new THREE.Color(color);
    const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
    this.flashEl.style.background = `radial-gradient(circle at ${x}% ${y}%, rgba(255,255,255,0.95) 0%, rgba(${rgb},0.75) 18%, rgba(${rgb},0.18) 55%, rgba(${rgb},0) 85%)`;
    const el = this.flashEl;
    const peak = Math.min(0.85, strength) * this.gain;
    el.style.opacity = String(peak);
    const t0 = performance.now();
    this.run(() => {
      const t = (performance.now() - t0) / 1000; // real time: unaffected by animation speed or hit-stop
      el.style.opacity = String(Math.max(0, peak * Math.max(0, 1 - t / dur) ** 2));
      return t < dur;
    });
  }

  // glowing fissures splitting the floor, cooling to dark cracks, then fading
  cracks(pos, color, size = 1.2, life = 2.6) {
    const tex = crackTexture();
    const mk = (mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rand(0, Math.PI * 2);
      m.position.set(pos.x, 0.012, pos.z);
      m.scale.setScalar(0.2);
      m.renderOrder = 1;
      this.scene.add(m);
      return m;
    };
    const dark = mk(new THREE.MeshBasicMaterial({ color: 0x050302, alphaMap: tex, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    const hot = mk(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(4 * this.gain), alphaMap: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    hot.rotation.z = dark.rotation.z;
    return this.tween(life, (e, k) => {
      const grow = Math.min(1, k * 9); // cracks race outward in the first ~0.3 s
      const sc = size * (0.25 + 0.75 * (1 - (1 - grow) ** 3));
      dark.scale.setScalar(sc); hot.scale.setScalar(sc);
      hot.material.opacity = Math.max(0, 1 - k * 2.2) * (0.85 + Math.random() * 0.15);
      dark.material.opacity = 0.85 * (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
    }, ease.linear).then(() => { this.dispose(dark); this.dispose(hot); });
  }

  flash(pos, color, intensity = 30, dur = 0.5) {
    const l = this.lights.reduce((a, b) => (a.intensity <= b.intensity ? a : b));
    l.position.copy(pos);
    l.color.set(color);
    this.tween(dur, (e) => { l.intensity = intensity * this.gain * (1 - e); }, ease.out);
  }

  // ---- particle helpers
  burst(pos, o = {}) {
    const n = o.count ?? 40, sp = o.speed ?? 3;
    const c0 = new THREE.Color(o.color ?? 0xffffff).multiplyScalar(o.bright ?? 2.5);
    const c1 = new THREE.Color(o.color2 ?? o.color ?? 0xffffff).multiplyScalar(o.bright2 ?? o.bright ?? 2.5);
    const sys = o.smoke ? this.smoke : this.glow;
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
      if (_v.lengthSq() > 1) _v.normalize();
      _v.multiplyScalar(sp * rand(0.3, 1));
      _v.y += (o.up ?? 0) * rand(0.5, 1);
      if (o.flat) _v.y *= 0.25;
      _v2.copy(pos);
      if (o.radius) _v2.add(new THREE.Vector3(rand(-1, 1), rand(-0.5, 1), rand(-1, 1)).multiplyScalar(o.radius));
      sys.spawn(_v2, _v, c0, c1, (o.size ?? 0.12) * rand(0.6, 1.3), o.size1 ?? 0.02, rand(0.5, 1) * (o.life ?? 0.9), o.gravity ?? 0, o.drag ?? 1.5);
    }
  }
  // shockwave as particles: a ring of glowing sparks racing outward along the floor and burning
  // out, plus a few embers kicked upward. Reaches about `radius` from the centre.
  shockwave(pos, color, radius = 1.5, dur = 0.6, y = 0.03) {
    const drag = 3.2, life = Math.max(0.35, dur * 1.15);
    const reach = (l) => drag / (1 - Math.exp(-drag * l)); // speed that travels 1 unit in time l
    const hot = new THREE.Color(color).multiplyScalar(3.2), cool = new THREE.Color(color).multiplyScalar(0.5);
    const white = new THREE.Color(0xffffff).multiplyScalar(2.6);
    const n = Math.round(46 + radius * 26);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rand(-0.05, 0.05);
      const l = life * rand(0.75, 1.05);
      const sp = radius * reach(l) * rand(0.8, 1.05);
      _v.set(Math.cos(ang), 0, Math.sin(ang));
      _v2.set(pos.x, y + 0.03, pos.z).addScaledVector(_v, 0.06);
      _v.multiplyScalar(sp).setY(rand(0.05, 0.5));
      this.glow.spawn(_v2, _v, i % 4 ? hot : white, cool, rand(0.05, 0.09), 0.01, l, 0.6, drag);
    }
    // a softer, slower inner ring and some rising embers
    for (let i = 0; i < n * 0.4; i++) {
      const ang = rand(0, Math.PI * 2), l = life * rand(0.6, 1);
      _v.set(Math.cos(ang), 0, Math.sin(ang));
      _v2.set(pos.x, y + 0.04, pos.z);
      _v.multiplyScalar(radius * 0.55 * reach(l) * rand(0.5, 1)).setY(rand(0.6, 2.2));
      this.glow.spawn(_v2, _v, hot, cool, rand(0.04, 0.07), 0.01, l, 1.5, drag);
    }
    return this.wait(dur);
  }
  // one of each kind of light effect, for shader warm-up at load
  warmObjects() {
    const tex = crackTexture(), plane = () => new THREE.PlaneGeometry(1, 1), glow = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
    const mesh = (m) => new THREE.Mesh(plane(), m);
    const bolt = new THREE.InstancedMesh(plane(), new THREE.MeshBasicMaterial(glow), 1);
    bolt.setMatrixAt(0, new THREE.Matrix4());
    return [
      mesh(new THREE.MeshBasicMaterial({ alphaMap: tex, transparent: true, depthWrite: false })),
      mesh(new THREE.MeshBasicMaterial({ alphaMap: tex, ...glow })),
      mesh(new THREE.MeshBasicMaterial({ ...glow, side: THREE.DoubleSide })),
      mesh(new THREE.MeshBasicMaterial()),
      mesh(slashMaterial(0xffffff, 0)), mesh(beamMaterial(0xffffff, 0)), bolt,
    ];
  }
  dispose(obj) {
    this.scene.remove(obj);
    obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }

  // sweeping crescent slash at pos, facing from `from`
  slash(pos, from, color, size = 1, roll = Math.PI / 4, dur = 0.32) {
    const mat = slashMaterial(color, this.gain);
    const m = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.6, 72, 1), mat);
    m.position.copy(pos);
    m.lookAt(from.x, pos.y, from.z);
    m.rotateZ(roll);
    m.scale.setScalar(size);
    this.scene.add(m);
    return this.tween(dur, (e, k) => {
      mat.uniforms.uHead.value = -2.6 + 5.4 * e;
      mat.uniforms.uAlpha.value = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    }, ease.out).then(() => this.dispose(m));
  }

  // vertical pillar of light from the sky
  beam(pos, color, radius = 0.45, dur = 1.0) {
    const mk = (r, bright) => {
      const mat = beamMaterial(color, bright * this.gain);
      const g = new THREE.CylinderGeometry(r, r, 14, 32, 1, true);
      g.translate(0, 7, 0);
      const m = new THREE.Mesh(g, mat);
      m.position.set(pos.x, 0, pos.z);
      return m;
    };
    const outer = mk(radius, 1.0), inner = mk(radius * 0.35, 2.4);
    this.scene.add(outer, inner);
    let t = 0;
    return this.tween(dur, (e, k, dt) => {
      t += dt || 0;
      const a = k < 0.15 ? k / 0.15 : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      const w = k < 0.15 ? 0.2 + 0.8 * (k / 0.15) : k > 0.7 ? 1 - 0.8 * ((k - 0.7) / 0.3) : 1 + Math.sin(t * 40) * 0.05;
      for (const m of [outer, inner]) {
        m.material.uniforms.uTime.value = t;
        m.material.uniforms.uAlpha.value = a;
        m.scale.set(w, 1, w);
      }
      if (Math.random() < 0.9) {
        for (let i = 0; i < 4; i++) {
          const ang = rand(0, Math.PI * 2), r = radius * rand(0.3, 1.1);
          _v2.set(pos.x + Math.cos(ang) * r, rand(0, 1.2), pos.z + Math.sin(ang) * r);
          _v.set(-Math.sin(ang) * 1.5, rand(2, 5), Math.cos(ang) * 1.5);
          const c = new THREE.Color(color).multiplyScalar(3);
          this.glow.spawn(_v2, _v, c, c, rand(0.06, 0.14), 0.01, rand(0.4, 0.9), 0, 0.5);
        }
      }
    }, ease.linear).then(() => { this.dispose(outer); this.dispose(inner); });
  }

  // jagged lightning bolt made of thin glowing cylinders
  lightning(from, to, color, dur = 0.5, bolts = 3) {
    const N = 12, max = bolts * N + N;
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    cyl.translate(0, 0.5, 0);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(6 * this.gain), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const bolt = new THREE.InstancedMesh(cyl, mat, max);
    bolt.frustumCulled = false;
    this.scene.add(bolt);
    const up = new THREE.Vector3(0, 1, 0), dir = to.clone().sub(from);
    const p = new THREE.Vector3(), prev = new THREE.Vector3(), d = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
    const piece = (at, way, len, r) => {
      if (bolt.count < max) bolt.setMatrixAt(bolt.count++, m.compose(at, q.setFromUnitVectors(up, way), sc.set(r, len, r)));
    };
    const rebuild = () => {
      bolt.count = 0;
      for (let b = 0; b < bolts; b++) {
        prev.copy(from);
        for (let i = 1; i <= N; i++) {
          const k = i / N;
          p.copy(from).addScaledVector(dir, k);
          if (i < N) {
            const j = (1 - k * 0.6) * 0.45;
            p.x += rand(-j, j); p.z += rand(-j, j); p.y += rand(-j, j) * 0.3;
          }
          const len = d.subVectors(p, prev).length();
          piece(prev, d.normalize(), len, b === 0 ? 0.035 : 0.018);
          // forks
          if (b === 0 && i > 2 && i < N - 1 && Math.random() < 0.3) piece(p, d.set(rand(-1, 1), rand(-1, 0.2), rand(-1, 1)).normalize(), rand(0.3, 0.8), 0.012);
          prev.copy(p);
        }
      }
      bolt.instanceMatrix.needsUpdate = true;
    };
    let acc = 0;
    rebuild();
    return this.tween(dur, (e, k, dt) => {
      acc += dt || 0;
      if (acc > 0.05) { acc = 0; rebuild(); }
      mat.opacity = (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1) * (0.6 + Math.random() * 0.4);
    }, ease.linear).then(() => { this.scene.remove(bolt); bolt.dispose(); cyl.dispose(); mat.dispose(); });
  }

  // object follows a parabolic arc; onFrame(pos, dt) for trails
  projectile(obj, from, to, height, dur, onFrame, spin) {
    const ctrl = from.clone().add(to).multiplyScalar(0.5);
    ctrl.y += height * 2;
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    return this.tween(dur, (e, k, dt) => {
      const b = (t, out) => out.set(0, 0, 0).addScaledVector(from, (1 - t) * (1 - t)).addScaledVector(ctrl, 2 * (1 - t) * t).addScaledVector(to, t * t);
      b(k, p);
      b(Math.min(1, k + 0.01), q);
      obj.position.copy(p);
      if (spin) { obj.rotation.x += spin * (dt || 0); obj.rotation.z += spin * 0.7 * (dt || 0); }
      else if (q.distanceToSquared(p) > 1e-8) obj.lookAt(q);
      if (onFrame) onFrame(p, dt || 0, k);
    }, ease.linear);
  }

  // continuous stream of particles from a moving source toward a target
  stream(getFrom, to, o, dur) {
    const c0 = new THREE.Color(o.color).multiplyScalar(o.bright ?? 3);
    const c1 = new THREE.Color(o.color2 ?? o.color).multiplyScalar(o.bright2 ?? 2);
    const from = new THREE.Vector3();
    return this.during(dur, (dt) => {
      getFrom(from);
      const n = Math.round((o.rate ?? 400) * dt);
      for (let i = 0; i < n; i++) {
        _v.copy(to).sub(from);
        const dist = _v.length();
        _v.normalize().multiplyScalar(dist / (o.travel ?? 0.4));
        _v.x += rand(-1, 1) * (o.spread ?? 0.6) * dist; _v.y += rand(-1, 1) * (o.spread ?? 0.6) * dist * 0.6; _v.z += rand(-1, 1) * (o.spread ?? 0.6) * dist;
        _v2.copy(from).addScaledVector(_v, rand(0, dt));
        this.glow.spawn(_v2, _v, c0, c1, o.size ?? 0.08, o.size1 ?? 0.35, rand(0.7, 1.1) * (o.life ?? 0.55), o.gravity ?? -1, o.drag ?? 0.6);
      }
    });
  }
}

export { rand };
