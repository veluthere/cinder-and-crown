// Draws matching pieces together. All pawns of an army share their geometry and materials, so each
// (geometry, material) pair is drawn once with a list of positions instead of once per piece. The
// pieces' own meshes stay in the scene graph (animation, fracturing and ghosts read them); they are
// only taken off the camera's layer while a batch draws them. A mesh whose material is swapped (a
// dying or dimmed piece) goes back to being drawn on its own, automatically.
import * as THREE from 'three';

// Prepares a piece material for drawing many at once: a shader that reads the piece's position from
// modelMatrix[3] (cloth sway) needs the instance's matrix instead. Also keeps highlights in check.
export function instanceAware(mat) {
  const prev = mat.onBeforeCompile;
  if (mat.userData.instanceAware) return;
  mat.userData.instanceAware = true;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    // polished bases facing a lamp stay bright without burning out
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect /= 1.0 + 1.6 * max(0.0, max(clearcoatSpecularDirect.r, clearcoatSpecularDirect.b) - 0.15);
  #endif
  reflectedLight.directSpecular /= 1.0 + 1.6 * max(0.0, max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.b) - 0.35);`);
    if (!sh.vertexShader.includes('modelMatrix[')) return;
    sh.vertexShader = `#ifdef USE_INSTANCING
#define PIECE_MATRIX (modelMatrix * instanceMatrix)
#else
#define PIECE_MATRIX modelMatrix
#endif
` + sh.vertexShader.replace(/modelMatrix\[/g, 'PIECE_MATRIX[');
  };
}

// Shadow materials that never change. three.js shares one between everything that casts a shadow and
// rebuilds its shader whenever the texture or the sidedness differs, which stalled the first capture.
export function shadowMaterial(side = THREE.FrontSide) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: side === THREE.DoubleSide ? THREE.DoubleSide : THREE.BackSide });
  Object.defineProperty(m, 'map', { get: () => null, set() {} }); // nothing here has cut-out textures
  return m;
}
const plainShadow = [shadowMaterial(), shadowMaterial(THREE.DoubleSide)];
export const shadowFor = (mat, set = plainShadow) => set[mat.side === THREE.DoubleSide ? 1 : 0];

const _sphere = new THREE.Sphere(), _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
const canBatch = (m) => !!m && !Array.isArray(m) && !m.userData.temp && (!m.transparent || m.blending === THREE.AdditiveBlending);

export class Batcher {
  constructor(scene, camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.name = 'batches';
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this.roots = new Map(); // piece -> [{ mesh, mat, geo, batch }]
    this.batches = new Map(); // geometry id : material id : mirrored -> batch
    this.order = [];
  }

  add(root) {
    root.updateMatrixWorld(true);
    const items = [];
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !canBatch(o.material) || !o.geometry.userData.shared) return;
      const flip = o.matrixWorld.determinant() < 0;
      items.push({ mesh: o, mat: o.material, geo: o.geometry, batch: this.batchFor(o, flip) });
    });
    this.roots.set(root, items);
  }

  remove(root) {
    const items = this.roots.get(root);
    if (!items) return;
    this.roots.delete(root);
    for (const it of items) it.mesh.layers.mask = 1;
  }

  batchFor(o, flip) {
    const key = `${o.geometry.id}:${o.material.id}:${flip ? 1 : 0}:${o.castShadow ? 1 : 0}`;
    let b = this.batches.get(key);
    if (!b) {
      b = { geo: o.geometry, mat: o.material, flip, cast: o.castShadow, receive: o.receiveShadow, cap: 0, n: 0, inView: 0, dirty: false, mesh: null };
      this.batches.set(key, b);
      this.grow(b, 4);
    }
    return b;
  }

  grow(b, cap) {
    const old = b.mesh;
    const m = new THREE.InstancedMesh(b.geo, b.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) { m.instanceMatrix.array.set(old.instanceMatrix.array); this.group.remove(old); old.dispose(); }
    m.castShadow = b.cast;
    m.customDepthMaterial = shadowFor(b.mat);
    m.receiveShadow = b.receive;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    // left-handed parts (figures are modelled mirrored) keep their winding: the batch carries the
    // mirroring and each instance the rest
    if (b.flip) m.matrix.makeScale(-1, 1, 1);
    m.matrixWorld.copy(m.matrix);
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6);
    // opaque pieces first: they hide the most expensive floor and wall pixels behind them
    m.renderOrder = b.mat.transparent ? 0 : -2;
    // pieces on screen come first in the list, so the main view skips the rest
    m.onBeforeRender = (_r, _s, cam) => { m.count = cam === this.camera ? b.inView : b.n; };
    m.onBeforeShadow = () => { m.count = b.n; };
    m.count = 0;
    b.mesh = m;
    b.cap = cap;
    b.dirty = true;
    this.group.add(m);
  }

  // Collect this frame's matrices (after the scene's matrices have been updated)
  update() {
    const cam = this.camera;
    _frustum.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const near = this.order;
    near.length = 0;
    for (const [root, items] of this.roots) {
      if (!root.parent || !root.visible) continue;
      const p = root.position;
      _sphere.center.set(p.x, p.y + 0.55, p.z);
      _sphere.radius = 1.0 * Math.max(root.scale.x, root.scale.y, 0.2);
      near.push({ items, seen: _frustum.intersectsSphere(_sphere), d: cam.position.distanceToSquared(p) });
    }
    near.sort((a, b) => (a.seen === b.seen ? a.d - b.d : a.seen ? -1 : 1));
    for (const b of this.batches.values()) { b.n = 0; b.inView = 0; }
    for (const { items, seen } of near) {
      for (const it of items) {
        const o = it.mesh;
        if (o.material !== it.mat || o.geometry !== it.geo) { o.layers.mask = 1; continue; }
        o.layers.mask = 0;
        if (!o.visible) continue;
        const b = it.batch;
        if (b.n === b.cap) this.grow(b, b.cap * 2);
        const src = o.matrixWorld.elements, dst = b.mesh.instanceMatrix.array, at = b.n * 16;
        for (let k = 0; k < 16; k++) {
          const v = b.flip && (k & 3) === 0 ? -src[k] : src[k];
          if (Math.abs(dst[at + k] - v) > 1e-6) { dst[at + k] = v; b.dirty = true; }
        }
        b.n++;
        if (seen) b.inView = b.n;
      }
    }
    for (const b of this.batches.values()) {
      b.mesh.visible = b.n > 0;
      b.mesh.count = b.n;
      if (!b.dirty || !b.n) continue;
      b.dirty = false;
      const a = b.mesh.instanceMatrix;
      a.clearUpdateRanges();
      a.addUpdateRange(0, b.n * 16);
      a.needsUpdate = true;
    }
  }
}
