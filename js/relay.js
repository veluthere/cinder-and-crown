// The wire between two players: small JSON messages passed through free public MQTT relays, so nobody
// needs an account and no server has to be run. Every message goes through all the relays that answer,
// and the receiver keeps the newest, so one relay being down doesn't matter. The relays are open to
// anyone: nothing private may be sent (only names, room codes and chess moves are).
const RELAYS = globalThis.__ccRelays || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const KEEPALIVE = 180; // seconds; browsers slow the timers of a hidden tab to one a minute

const enc = new TextEncoder(), dec = new TextDecoder();
const field = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(head, ...parts) {
  const body = parts.flatMap((p) => [...p]), size = [];
  let n = body.length;
  do { size.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
  return new Uint8Array([head, ...size, ...body]);
}

// One relay: MQTT 3.1.1, only what is needed (connect, subscribe, publish without receipts, ping)
function link(url, topics, onMessage, onChange) {
  const self = { up: false, tried: false, send(topic, bytes) { if (self.up) ws.send(packet(0x30, field(topic), bytes)); }, sub, unsub };
  let ws = null, buf = new Uint8Array(0), wait = 1000, id = 0, timer = 0;
  const nextId = () => { id = id % 65535 + 1; return [id >> 8, id & 255]; };
  function sub(t) { if (self.up) ws.send(packet(0x82, nextId(), field(t), [0])); }
  function unsub(t) { if (self.up) ws.send(packet(0xa2, nextId(), field(t))); }
  function lost(s) {
    if (s !== ws) return;
    ws = null; self.up = false; self.tried = true; clearTimeout(timer);
    onChange();
    setTimeout(open, wait);
    wait = Math.min(wait * 2, 60000);
  }
  function open() {
    let s;
    buf = new Uint8Array(0);
    try { s = ws = new WebSocket(url, 'mqtt'); } catch { ws = s = {}; lost(s); return; } // refused by the page's own rules
    s.binaryType = 'arraybuffer';
    timer = setTimeout(() => { if (!self.up) { lost(s); try { s.close(); } catch { /* already gone */ } } }, 10000);
    s.onopen = () => s.send(packet(0x10, field('MQTT'), [4, 2, KEEPALIVE >> 8, KEEPALIVE & 255], field(`cc${Math.random().toString(36).slice(2, 14)}`)));
    s.onclose = () => lost(s);
    s.onmessage = ({ data }) => { if (s === ws) read(new Uint8Array(data)); };
  }
  function read(more) {
    const all = new Uint8Array(buf.length + more.length);
    all.set(buf); all.set(more, buf.length); buf = all;
    for (;;) {
      let size = 0, at = 1, shift = 0, b;
      do { if (at >= buf.length) return; b = buf[at++]; size |= (b & 127) << shift; shift += 7; } while (b & 128 && at < 5);
      if (size > 65536) { ws.close(); return; }
      if (buf.length < at + size) return;
      const kind = buf[0] >> 4, qos = (buf[0] >> 1) & 3, body = buf.subarray(at, at + size);
      buf = buf.slice(at + size);
      if (kind === 2) {
        if (body[1]) { ws.close(); return; }
        self.up = self.tried = true; wait = 1000; clearTimeout(timer);
        for (const t of topics) sub(t);
        onChange();
      } else if (kind === 3) {
        const len = body[0] << 8 | body[1];
        onMessage(dec.decode(body.subarray(2, 2 + len)), body.subarray(2 + len + (qos ? 2 : 0)));
      }
    }
  }
  setInterval(() => { if (self.up) ws.send(new Uint8Array([0xc0, 0])); }, KEEPALIVE * 400);
  open();
  return self;
}

export function connectRelays({ message, change }) {
  const topics = new Set();
  const onMessage = (topic, bytes) => {
    let data;
    try { data = JSON.parse(dec.decode(bytes)); } catch { return; }
    if (data && typeof data === 'object' && topics.has(topic)) message(topic, data);
  };
  const links = [];
  for (const url of RELAYS) links.push(link(url, topics, onMessage, () => change()));
  return {
    get up() { return links.some((l) => l.up); },
    get failed() { return links.length === RELAYS.length && links.every((l) => l.tried && !l.up); },
    subscribe(t) { if (!topics.has(t)) { topics.add(t); for (const l of links) l.sub(t); } },
    unsubscribe(t) { if (topics.delete(t)) for (const l of links) l.unsub(t); },
    publish(t, data) { const bytes = enc.encode(JSON.stringify(data)); for (const l of links) l.send(t, bytes); },
  };
}
