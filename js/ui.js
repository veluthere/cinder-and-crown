// DOM helpers: the herald (toasts), screen-reader announcements, tooltips, the promotion dialog and the
// chess signs shown over the pieces in the view from above.
import * as THREE from 'three';
import * as Chess from './chess.js';
import { PIECE_NAMES, ROLE_NAMES } from './models.js';

export const $ = (id) => document.getElementById(id);
// flat chess signs, drawn as symbols in index.html
export const pieceIcon = (t) => `<svg class="pc" aria-hidden="true"><use href="#p-${t}"/></svg>`;
export const icon = (id, cls = 'ico') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
export const FACTION = { w: 'The Holy Kingdom', b: 'The Dragon Legion' };

// Toasts: a new toast never wipes one that has only just appeared. Each stays up at least
// TOAST_MIN_MS; anything arriving sooner waits its turn (at most two wait, the oldest is dropped).
const TOAST_MS = 1400, TOAST_MIN_MS = 750;
let toastTimer = 0, toastCls = 'info', toastFreeAt = 0;
const toastQueue = [];
// Endings and rewards ('holy' or 'dark' with nothing more to say) get the great lettering; everything that
// happens mid-game passes a `detail`, or is 'info', and stays one line under the arches.
function showToast(text, cls, detail) {
  const t = $('toast');
  t.textContent = '';
  const b = document.createElement('div');
  b.textContent = text;
  t.append(b);
  if (detail) { const sp = document.createElement('span'); sp.textContent = detail; t.append(sp); }
  else if (cls !== 'info') cls += ' great';
  t.className = cls + ' show';
  toastCls = cls;
  toastFreeAt = performance.now() + TOAST_MIN_MS;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(nextToast, toastQueue.length ? TOAST_MIN_MS : detail ? TOAST_MS + 900 : TOAST_MS);
}
function nextToast() {
  if (toastQueue.length) { showToast(...toastQueue.shift()); return; }
  $('toast').className = toastCls;
}
export function toast(text, cls = 'info', detail = '') {
  const wait = toastFreeAt - performance.now();
  if (wait > 0) {
    if (toastQueue.length >= 2) toastQueue.shift();
    toastQueue.push([text, cls, detail]);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(nextToast, wait);
    return;
  }
  toastQueue.length = 0;
  showToast(text, cls, detail);
}

// Polite live region for screen readers
let announceTimer = 0;
export function announce(text) {
  const el = $('srAnnounce');
  if (!el) return;
  clearTimeout(announceTimer);
  el.textContent = '';
  announceTimer = setTimeout(() => { el.textContent = text; }, 40);
}

export function showTooltip(cls, html, x, y) {
  const tt = $('tooltip');
  tt.className = cls;
  tt.innerHTML = html;
  // keep the whole tooltip on screen, measured at its real size
  const w = tt.offsetWidth || 240, h = tt.offsetHeight || 60;
  tt.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 16)) + 'px';
  tt.style.top = Math.max(8, Math.min(innerHeight - h - 8, y + 14)) + 'px';
}
export function hideTooltip() { $('tooltip').className = 'hidden'; }

// Spoken / written description of a move for the move log and announcements
export function describeMove(st, m, san) {
  const p = st.board[m.from];
  if (!p) return san;
  const who = PIECE_NAMES[p.c][p.t];
  if (m.castle) return `${PIECE_NAMES[p.c].k} castles ${m.castle === 'K' ? 'kingside' : 'queenside'}`;
  let s = `${who} ${Chess.sqName(m.from)} to ${Chess.sqName(m.to)}`;
  if (m.capSq >= 0) {
    const v = st.board[m.capSq];
    s += `, ${m.ep ? 'capturing en passant' : 'capturing'} ${v ? PIECE_NAMES[v.c][v.t] : ''}`;
  }
  if (m.promo) s += `, ascends to ${PIECE_NAMES[p.c][m.promo]}`;
  if (san.endsWith('#')) s += '. Checkmate';
  else if (san.endsWith('+')) s += '. Check';
  return s;
}

let promoCancelFn = null;
export const cancelPromotion = () => { if (promoCancelFn) { promoCancelFn(); return true; } return false; };
export function askPromotion(color) {
  return new Promise((res) => {
    const box = document.querySelector('#promoModal .promo');
    box.className = 'promo ' + (color === 'w' ? 'holy' : 'dark');
    const wrap = $('promoChoices');
    wrap.innerHTML = '';
    const finish = (choice) => {
      promoCancelFn = null;
      $('promoModal').classList.add('hidden');
      res(choice);
    };
    promoCancelFn = () => finish(null);
    for (const t of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button');
      b.innerHTML = `<span class="g">${pieceIcon(t)}</span><span class="nm">${PIECE_NAMES[color][t]}</span><span class="rl">${ROLE_NAMES[t]}</span>`;
      b.setAttribute('aria-label', `${PIECE_NAMES[color][t]} (${ROLE_NAMES[t]})`);
      b.onclick = () => finish(t);
      wrap.appendChild(b);
    }
    $('btnPromoCancel').onclick = () => finish(null);
    $('promoModal').classList.remove('hidden');
    wrap.firstChild.focus();
  });
}
$('promoModal').addEventListener('click', (e) => {
  if (e.target === $('promoModal') && promoCancelFn) promoCancelFn();
});

// Tool tips: the name and its key, shown under the hovered or focused button
{
  const tip = document.createElement('div');
  tip.id = 'tbTip';
  tip.className = 'hidden';
  tip.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tip);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const show = (b) => {
    if (!b.dataset.tip || document.body.classList.contains('compact')) return;
    const keys = b.dataset.key ? b.dataset.key.split('+').map((k) => `<kbd>${esc(k)}</kbd>`).join('') : '';
    tip.innerHTML = `${esc(b.dataset.tip)}${keys ? `<span class="keys">${keys}</span>` : ''}`;
    tip.classList.remove('hidden');
    const r = b.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
    tip.style.top = `${r.bottom + 8}px`;
  };
  const hide = () => tip.classList.add('hidden');
  for (const b of document.querySelectorAll('#tools [data-tip]')) {
    if (b.dataset.key) b.setAttribute('aria-keyshortcuts', b.dataset.key.replace('Ctrl', 'Control'));
    b.addEventListener('mouseenter', () => show(b));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) show(b); });
    b.addEventListener('mouseleave', hide);
    b.addEventListener('blur', hide);
    b.addEventListener('click', hide);
  }
}

// The keyboard page
export function toggleKeys(open = $('keysModal').classList.contains('hidden')) {
  $('keysModal').classList.toggle('hidden', !open);
  if (open) $('keysModal').querySelector('.back').focus();
}
$('btnKeysSettings').onclick = () => toggleKeys(true);

// ---------------------------------------------------------------- the view from above
// Every piece carries its flat chess sign, sized to the squares on screen
const badgePool = new Map();
const projVec = new THREE.Vector3(), projB = new THREE.Vector3();
export function updateRoleBadges(enabled, st, pieces, camera) {
  const layer = $('badgesLayer');
  if (!enabled || !st) { layer.classList.add('hidden'); return; }
  layer.classList.remove('hidden');
  projVec.set(0, 0.5, 0).project(camera);
  projB.set(1, 0.5, 0).project(camera);
  const square = Math.hypot((projB.x - projVec.x) * innerWidth, (projB.y - projVec.y) * innerHeight) / 2;
  layer.style.setProperty('--b', `${(square * 0.66).toFixed(1)}px`);
  const seen = new Set();
  for (let s = 0; s < 64; s++) {
    const p = st.board[s];
    if (!p) continue;
    const obj = pieces.get(p.id);
    if (!obj || !obj.visible) continue;
    seen.add(p.id);
    let el = badgePool.get(p.id);
    if (!el) {
      el = document.createElement('div');
      layer.appendChild(el);
      badgePool.set(p.id, el);
    }
    const kind = p.c + p.t;
    if (el.dataset.kind !== kind) { el.dataset.kind = kind; el.className = `p-badge ${p.c}`; el.innerHTML = pieceIcon(p.t); }
    projVec.copy(obj.position);
    projVec.y += 0.5;
    projVec.project(camera);
    el.style.display = projVec.z > 1 ? 'none' : 'grid';
    el.style.transform = `translate(${((projVec.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((-projVec.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px)`;
  }
  for (const [id, el] of badgePool) if (!seen.has(id)) { el.remove(); badgePool.delete(id); }
}
