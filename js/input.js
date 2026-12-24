// Pointer input on the 3D board: analytic piece picking, click-to-move and drag-and-drop.
// Game decisions are delegated to the controller through the `api` callbacks.
import * as THREE from 'three';
import { renderer, camera, controls, pieces, sqPos, hoverMarker } from './scene.js';
import { hideTooltip } from './ui.js';

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const planeHit = new THREE.Vector3();

function rayFromEvent(e) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}

function pickBoardPlane(e) {
  rayFromEvent(e);
  if (!ray.ray.intersectPlane(boardPlane, planeHit)) return -1;
  if (planeHit.x < -4 || planeHit.x > 4 || planeHit.z < -4 || planeHit.z > 4) return -1;
  const f = Math.min(7, Math.max(0, Math.floor(planeHit.x + 4)));
  const r = Math.min(7, Math.max(0, Math.floor(4 - planeHit.z)));
  return r * 8 + f;
}

// Square under the cursor. If `isTarget(sq)` accepts the board square directly under the cursor (a
// legal destination for the selected piece), that square wins even when a piece model stands in front
// of it on screen, so the click goes "through" the model. Otherwise: analytic cylinder picking against
// occupied squares (no triangle raycasts), then the board plane.
function pick(e, st, isTarget = null) {
  if (isTarget) {
    const under = pickBoardPlane(e);
    if (under >= 0 && isTarget(under)) return under;
  }
  rayFromEvent(e);
  if (st) {
    const ro = ray.ray.origin, rd = ray.ray.direction;
    let bestT = Infinity, bestSq = -1;
    const radSq = 0.36 * 0.36;
    const a = rd.x * rd.x + rd.z * rd.z;
    for (let s = 0; s < 64; s++) {
      if (!st.board[s] || a <= 1e-6) continue;
      const cx = (s & 7) - 3.5, cz = 3.5 - (s >> 3);
      const dx = ro.x - cx, dz = ro.z - cz;
      const b = 2 * (dx * rd.x + dz * rd.z);
      const c = dx * dx + dz * dz - radSq;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const sqD = Math.sqrt(disc);
      const t1 = (-b - sqD) / (2 * a), t2 = (-b + sqD) / (2 * a);
      const t = t1 > 0 ? t1 : t2;
      if (t > 0 && t < bestT) {
        const y = ro.y + rd.y * t;
        if (y >= 0 && y <= 1.25) { bestT = t; bestSq = s; }
      }
    }
    if (bestSq >= 0) return bestSq;
  }
  return pickBoardPlane(e);
}

/*
 api = {
   canAct(): boolean                      may the local player move right now
   displayed(): state                     state currently shown (live or replay)
   ownPieceAt(sq): boolean                piece of the side to move (selectable)
   selected(): sq                          currently selected square (-1 if none)
   select(sq), clear(), click(sq)
   targetMove(from, to): move | null      move from `from` that lands on/with `to`
   hover(sq, event, move)                 hover feedback (tooltip / previews); sq = -1 for none
   unlockAudio()
   hurry(): boolean                       speed up the move animation in progress (false if none)
 }
*/
export function initPointer(api) {
  const canvas = renderer.domElement;
  let downAt = null;
  let drag = null;
  // legal destinations of the selected piece take priority over piece models when picking
  const destOfSelection = () => {
    const sel = api.selected();
    return sel >= 0 && api.canAct() ? (sq) => sq !== sel && !!api.targetMove(sel, sq) : null;
  };

  // A second finger means pinch or turn, not a piece move: put the piece back and hand both fingers
  // to the camera (capture phase, so the camera controls see the second finger already enabled)
  window.addEventListener('pointerdown', (e) => {
    if (e.isPrimary || e.target !== canvas) return;
    if (drag) { drag.obj.position.copy(sqPos(drag.from)); if (drag.dragging) api.clear(); drag = null; hoverMarker.visible = false; api.hover(-1, null, null); }
    downAt = null;
    controls.enabled = true;
  }, true);

  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return;
    api.unlockAudio();
    api.closePopovers();
    if (e.button !== 0) return;
    downAt = [e.clientX, e.clientY];
    if (!api.canAct()) return;
    const s = pick(e, api.displayed(), destOfSelection());
    if (s < 0) return;
    const sel = api.selected();
    const isTarget = sel >= 0 && !!api.targetMove(sel, s);
    if (!isTarget && api.ownPieceAt(s)) {
      const p = api.displayed().board[s];
      const obj = pieces.get(p.id);
      if (obj) {
        controls.enabled = false;
        drag = { from: s, startX: e.clientX, startY: e.clientY, dragging: false, obj };
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (!drag.dragging && moved > 7) {
        drag.dragging = true;
        if (api.selected() !== drag.from) api.select(drag.from);
        hideTooltip();
      }
      if (drag.dragging) {
        const hoverSq = pickBoardPlane(e);
        if (ray.ray.intersectPlane(boardPlane, planeHit)) {
          drag.obj.position.set(THREE.MathUtils.clamp(planeHit.x, -4.1, 4.1), 0.42, THREE.MathUtils.clamp(planeHit.z, -4.1, 4.1));
        }
        if (hoverSq >= 0) {
          hoverMarker.visible = true;
          hoverMarker.position.copy(sqPos(hoverSq)).setY(0.01);
        } else hoverMarker.visible = false;
        api.hover(hoverSq, e, hoverSq >= 0 ? api.targetMove(drag.from, hoverSq) : null, true);
        return;
      }
    }
    if (e.buttons) { hideTooltip(); return; }
    const s = pick(e, api.displayed(), destOfSelection());
    if (s < 0) {
      hoverMarker.visible = false;
      canvas.style.cursor = 'default';
      api.hover(-1, e, null);
      return;
    }
    hoverMarker.visible = true;
    hoverMarker.position.copy(sqPos(s)).setY(0.01);
    const sel = api.selected();
    const mv = sel >= 0 && api.canAct() ? api.targetMove(sel, s) : null;
    canvas.style.cursor = api.canAct() && (api.ownPieceAt(s) || mv) ? 'pointer' : 'default';
    api.hover(s, e, mv);
  });

  function finishPointer(e) {
    controls.enabled = true;
    if (drag) {
      const d = drag;
      drag = null;
      if (d.dragging) {
        d.obj.position.copy(sqPos(d.from));
        downAt = null;
        const dropSq = pickBoardPlane(e);
        if (dropSq >= 0 && dropSq !== d.from && api.targetMove(d.from, dropSq)) api.click(dropSq);
        return;
      }
    }
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
    downAt = null;
    if (moved > 6) return;
    // a click while a move is playing out also hurries that animation (premove clicks still count)
    if (!api.canAct() && api.hurry) api.hurry();
    const s = pick(e, api.displayed(), destOfSelection());
    if (s >= 0) api.click(s);
    else api.clear();
    // a finger leaves no cursor behind, so neither should the hover glow and its tooltip
    if (e.pointerType === 'touch') { hoverMarker.visible = false; api.hover(-1, null, null); }
  }
  canvas.addEventListener('pointerup', finishPointer);
  window.addEventListener('pointerup', (e) => {
    if (e.target !== canvas && (drag || downAt)) finishPointer(e);
  });
  canvas.addEventListener('pointercancel', () => {
    controls.enabled = true;
    if (drag) { drag.obj.position.copy(sqPos(drag.from)); drag = null; }
    downAt = null;
  });
  canvas.addEventListener('pointerleave', () => {
    hoverMarker.visible = false;
    api.hover(-1, null, null);
  });
}
