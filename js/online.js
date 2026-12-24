// Two Warlords online: the lobby, rooms and the match itself, over the public relays in relay.js.
//
// A room has a five-letter code and two seats. Whoever creates it hosts: they choose the armies and the
// clock and let the first arrival in. When both are ready the match begins. In a room each player keeps
// sending one small object, always whole: who they are, whether they are ready, and the match with every
// move so far. A lost message, a dropped connection or a reload mends itself with the next one.
//
//   u, name           the player (u stays the same in a saved game, so a reload is still the same player)
//   p, n              this open page, and a rising number: only the newest message of a page counts
//   host, side, clock, guest   the host's word on the room; `side` is the host's army, `guest` a player's u
//   ready             the terms this player agreed to (see termsOf), or ''
//   g                 the match: { id, vs, side, clock, mv, ck, end, dr, ac, dn, rm, away }
//                       mv  every move, three characters each     ck  own seconds left after own last move
//                       end 'resign' | 'timeout' | 'agreement'    dr/ac/dn  number of the draw offer made/accepted/declined
//                       rm  wants a rematch                       away  looking at another screen
import { CLOCK_PRESETS } from './clock.js';
import { connectRelays } from './relay.js';

const ROOT = 'cinder-and-crown/v1', LOBBY = `${ROOT}/lobby`, topicOf = (code) => `${ROOT}/room/${code}`;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
const BEAT = 2500, GONE = 11000, NO_ROOM = 8000; // ms
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join('');
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => LETTERS[b % LETTERS.length]).join('');
const nextId = (id) => { const [base, n] = id.split('~'); return `${base}~${(Number(n) || 0) + 1}`; }; // the rematch
const other = (c) => (c === 'w' ? 'b' : 'w');
const termsOf = (side, clock) => `${side}-${clock}`;
export const cleanCode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const cleanName = (s) => String(s).replace(/[\p{C}<>&"]/gu, '').replace(/\s+/g, ' ').trimStart().slice(0, 16);

// ---- a move as three characters: from, to, promotion
export const encodeMove = (m) => String.fromCharCode(48 + m.from, 48 + m.to) + (m.promo || '-');
export const findMove = (legal, code) => legal.find((m) => encodeMove(m) === code) || null;

let relay = null, status = 'off'; // 'off' | 'loading' | 'ok' | 'none' (no relay can be reached)
let me = newId(), myName = '', seq = 0, sentAt = 0, adAt = 0, browsing = false;
const page = newId();
let room = null; // { code, host, side, clock, guest, ready, since, asked, met }
let match = null; // my side of `g` above, plus { log, asked, seen, vsName }
const peers = new Map(); // page -> the newest message from it
const rooms = new Map(); // code -> an open room somebody advertises
let handlers = { change() {}, start() {}, left() {} };

// What other people send is read field by field; anything of the wrong shape is dropped
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const sideOf = (v) => (v === 'w' || v === 'b' ? v : null);
const clockOf = (v) => (typeof v === 'string' && Object.hasOwn(CLOCK_PRESETS, v) ? v : 'none');
const nameOf = (v) => cleanName(typeof v === 'string' ? v.slice(0, 40) : '').trim();
function readPeer(d) {
  const g = d.g && typeof d.g === 'object' ? d.g : null;
  return {
    n: num(d.n), u: str(d.u, 40), name: nameOf(d.name), t: num(d.t), host: d.host === true, side: sideOf(d.side) || 'w', clock: clockOf(d.clock),
    guest: str(d.guest, 40), ready: str(d.ready, 20) || '',
    g: g && str(g.id, 60) && sideOf(g.side) ? {
      id: g.id, vs: str(g.vs, 40), side: g.side, clock: clockOf(g.clock), mv: str(g.mv, 6000) || '', ck: typeof g.ck === 'number' ? num(g.ck) : null,
      end: ['resign', 'timeout', 'agreement'].includes(g.end) ? g.end : null, dr: num(g.dr), ac: num(g.ac), dn: num(g.dn), rm: g.rm === true, away: g.away === true,
    } : null,
  };
}

// ---- sending
const stamp = (d) => { seq = Math.max(seq + 1, Date.now()); return { p: page, n: seq, ...d }; };
function publish() {
  if (!relay || !room) return;
  const d = { u: me, name: myName, t: room.since, host: room.host, ready: room.ready };
  if (room.host) Object.assign(d, { side: room.side, clock: room.clock, guest: room.guest });
  if (match) {
    const { id, vs, side, clock, mv, ck, end, dr, ac, dn, rm, away } = match;
    d.g = { id, vs, side, clock, mv, ck, end, dr, ac, dn, rm, away };
  }
  relay.publish(topicOf(room.code), stamp(d));
  sentAt = Date.now();
}
// Rooms answer when somebody asks the lobby, so a room waiting in a hidden tab is still found
function advertise(open = true) {
  if (!relay || !room || !room.host) return;
  adAt = Date.now();
  relay.publish(LOBBY, stamp({ code: room.code, name: myName, side: room.side, clock: room.clock, open: open && !room.guest && !match }));
}
const ask = () => { if (relay && browsing) relay.publish(LOBBY, stamp({ ask: true })); };

// ---- receiving
function onMessage(topic, d) {
  const from = str(d.p, 40);
  if (!from || from === page) return;
  if (topic === LOBBY) {
    if (d.ask === true) { if (Date.now() - adAt > 1000) advertise(); return; }
    const code = str(d.code, 5), known = code && rooms.get(code);
    if (!code || cleanCode(code) !== code || known && known.n >= num(d.n)) return;
    if (rooms.size > 40 && !known) return;
    rooms.set(code, { code, n: num(d.n), at: Date.now(), open: d.open === true, name: nameOf(d.name), side: sideOf(d.side) || 'w', clock: clockOf(d.clock) });
    handlers.change();
    return;
  }
  if (!room || topic !== topicOf(room.code)) return;
  const known = peers.get(from);
  if (known && known.n >= num(d.n)) return; // the same message by way of another relay, or an old one
  if (d.bye === true) { if (known) { known.n = num(d.n); known.at = 0; } } else {
    if (peers.size > 20 && !known) return;
    peers.set(from, { ...readPeer(d), at: Date.now() });
    // a hidden tab's own timer is slow, so it also answers when it hears something
    if (!known || Date.now() - sentAt > BEAT) publish();
  }
  step();
  handlers.change();
}
const here = () => [...peers.values()].filter((p) => p.u && p.u !== me && Date.now() - p.at < GONE);

// ---- the room
function begin(id, vs, vsName, side, clock) {
  match = { id, vs, vsName, side, clock, mv: '', ck: null, end: null, dr: 0, ac: 0, dn: 0, rm: false, away: false, log: '', asked: -1, seen: 0 };
  room.ready = '';
  publish();
  if (room.host) advertise(false);
  handlers.start(match);
}
function step() {
  if (!room || match) return;
  const others = here();
  if (room.host) {
    let guest = others.find((p) => p.u === room.guest);
    if (!guest) {
      guest = others.filter((p) => !p.host).sort((a, b) => a.t - b.t)[0];
      const u = guest ? guest.u : null;
      if (u !== room.guest) { room.guest = u; room.ready = ''; publish(); advertise(); }
    }
    const terms = termsOf(room.side, room.clock);
    if (guest && room.ready === terms && guest.ready === terms) begin(`${room.code}-${newId()}`, guest.u, guest.name, room.side, room.clock);
    return;
  }
  const host = others.find((p) => p.host);
  if (!host) {
    if (room.met) leaveRoom('The host left the room.');
    else if (!relay || !relay.up) room.asked = 0;
    else if (!room.asked) room.asked = Date.now();
    else if (Date.now() - room.asked > NO_ROOM) leaveRoom(`No open room has the code ${room.code}.`);
    return;
  }
  if (host.guest && host.guest !== me) { leaveRoom('That room is full.'); return; }
  if (!room.met) { room.met = true; publish(); }
  const terms = termsOf(host.side, host.clock);
  if (room.ready && room.ready !== terms) { room.ready = ''; publish(); } // the host changed the terms
  if (host.g && host.g.vs === me) begin(host.g.id, host.u, host.name, other(host.g.side), host.g.clock);
}
function enter(r) {
  goOnline();
  if (room) leaveRoom();
  peers.clear();
  room = { guest: null, ready: '', since: Date.now(), met: false, ...r };
  relay.subscribe(topicOf(room.code));
  publish();
  if (room.host) advertise();
}
export function createRoom({ side, clock }) { match = null; enter({ code: newCode(), host: true, side, clock }); handlers.change(); }
export function joinRoom(code) { match = null; enter({ code: cleanCode(code), host: false, side: 'w', clock: 'none' }); handlers.change(); }
export function leaveRoom(why = '') {
  if (!room) return;
  if (room.host) advertise(false);
  if (relay) { relay.publish(topicOf(room.code), stamp({ bye: true })); relay.unsubscribe(topicOf(room.code)); }
  room = match = null;
  peers.clear();
  if (why) handlers.left(why);
  handlers.change();
}
// the host changes the armies or the clock; both players then have to agree again
export function setTerms(patch) { if (room && room.host && !match) { Object.assign(room, patch); room.ready = ''; publish(); advertise(); handlers.change(); } }
export function setReady(on) {
  if (!room || match) return;
  const host = room.host ? room : here().find((p) => p.host);
  room.ready = on && host ? termsOf(host.side, host.clock) : '';
  publish();
  step();
  handlers.change();
}
export function setName(name) { myName = cleanName(name).trim(); publish(); }
// keep the list of open rooms fresh while it is on screen
export function browse(on) {
  if (on) goOnline();
  if (on === browsing) return;
  browsing = on;
  rooms.clear();
  ask();
}

export const net = {
  get status() { return status; },
  get match() { return match; },
  get rooms() { return [...rooms.values()].filter((r) => r.open && (!room || r.code !== room.code)).sort((a, b) => a.code < b.code ? -1 : 1); },
  // the room as the lobby shows it, or null
  get room() {
    if (!room) return null;
    const others = here(), host = room.host ? room : others.find((p) => p.host), foe = room.host ? others.find((p) => p.u === room.guest) : host;
    if (!host) return { code: room.code, host: false, finding: true };
    const terms = termsOf(host.side, host.clock);
    return { code: room.code, host: room.host, mySide: room.host ? room.side : other(host.side), clock: host.clock, ready: room.ready === terms, foe: foe ? { name: foe.name, ready: foe.ready === terms } : null };
  },
  // The opponent's half of the match, or null while they are not here. After a reload their old page can
  // linger for a moment beside the new one, so the state that fits this match and was heard last counts.
  get foe() {
    if (!match) return null;
    const fit = (p) => (match.rm && p.g.id === nextId(match.id) ? 2 : p.g.id === match.id ? 1 : 0);
    const best = here().filter((p) => p.u === match.vs && p.g && p.g.vs === me).sort((a, b) => fit(b) - fit(a) || b.at - a.at)[0];
    return best ? best.g : null;
  },
  // change my half of the match and tell the opponent
  set(patch) {
    if (!match || Object.keys(patch).every((k) => match[k] === patch[k])) return;
    Object.assign(match, patch);
    publish();
  },
};

// ---- the saved game
export const packMatch = () => (match && room ? { me, code: room.code, host: room.host, ...match } : null);
export function resumeMatch(data, mv) {
  if (room) leaveRoom();
  if (!data || !str(data.id, 60) || !str(data.vs, 40) || !sideOf(data.side) || !str(data.code, 5)) return;
  me = str(data.me, 40) || me;
  const { me: _, code, host, ...m } = data;
  match = { ...m, mv, log: str(data.mv, 6000) || '', end: null, rm: false, away: false };
  const saved = match;
  match = null;
  enter({ code, host: host === true, side: host ? data.side : other(data.side), clock: clockOf(data.clock), guest: host ? data.vs : null, met: true });
  match = saved;
  publish();
}

// ---- rematch: both ask for it, armies change sides
export function tryRematch() {
  const f = net.foe;
  if (!match || !match.rm || !f) return;
  const next = nextId(match.id);
  if ((f.id === match.id && f.rm) || f.id === next) begin(next, match.vs, match.vsName, other(match.side), match.clock);
}

export function onOnline(h) { handlers = h; }
// Nothing is contacted until the player opens the lobby or goes back to an online game
export function goOnline() {
  if (relay) return;
  status = 'loading';
  const change = () => {
    const was = status;
    status = relay.up ? 'ok' : relay.failed ? 'none' : status === 'ok' ? 'loading' : status;
    if (relay.up) { publish(); ask(); }
    if (status !== was) handlers.change();
  };
  let early = false;
  relay = connectRelays({ message: onMessage, change: () => { if (relay) change(); else early = true; } });
  relay.subscribe(LOBBY);
  if (early) change();
  let beats = 0;
  setInterval(() => {
    const now = Date.now();
    if (room && now - sentAt > BEAT) publish();
    if (++beats % 3 === 0) ask();
    for (const [code, r] of rooms) if (now - r.at > GONE) rooms.delete(code);
    step();
    if (room || browsing) handlers.change();
  }, 1000);
  addEventListener('pagehide', () => { if (room) { if (room.host) advertise(false); relay.publish(topicOf(room.code), stamp({ bye: true })); } });
}
