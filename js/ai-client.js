// Engine access for the opponent AI, hints, draw offers and post-game analysis, each on its own
// channel so they never queue behind each other. The built-in engine runs in a web worker (or inline
// when workers are unavailable). Cancelling a request stops its search immediately.
import * as Chess from './chess.js';

// Fallback when workers are unavailable: the same work on the main thread, one position at a time so
// the page can breathe in between. Stops as soon as alive() says the request was cancelled.
function runInline(payload, handle, alive) {
  let index = 0;
  const step = () => {
    if (!alive()) return;
    if (payload.type !== 'analyze') {
      handle({ type: 'move', move: Chess.chooseMove(payload.state, payload.level, payload.posCounts, payload.clock || null) });
    } else if (index < payload.items.length) {
      const it = payload.items[index];
      handle({ type: 'step', index, result: Chess.analyzePosition(it.state, payload.timeMs, it.posCounts) });
      index++;
      setTimeout(step, 0);
    } else {
      handle({ type: 'done' });
    }
  };
  setTimeout(step, 30);
}

function channel() {
  let worker = null, nextId = 0, pending = null, broken = false;
  const inline = () => {
    const p = pending;
    runInline(p.payload, (msg) => {
      if (msg.type !== 'step') pending = null;
      p.handle(msg);
    }, () => pending === p);
  };
  const ensure = () => {
    if (worker || broken) return worker;
    try {
      worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        if (!pending || e.data.reqId !== pending.id) return;
        const p = pending;
        if (e.data.type !== 'step') pending = null;
        p.handle(e.data);
      };
      worker.onerror = (err) => {
        console.warn('AI worker failed, falling back to the main thread', err.message || err);
        broken = true;
        worker = null;
        if (pending) inline();
      };
    } catch {
      broken = true;
      worker = null;
    }
    return worker;
  };
  return {
    // handle(msg) receives { type: 'move', move } or { type: 'step' | 'done', ... }
    request(payload, handle) {
      this.cancel();
      const id = ++nextId;
      pending = { id, handle, payload };
      const w = ensure();
      if (w) w.postMessage({ ...payload, reqId: id });
      else inline();
      return id;
    },
    cancel() {
      if (!pending) return;
      pending = null;
      if (worker) { worker.terminate(); worker = null; }
    },
    get busy() { return !!pending; },
  };
}

export const aiChannel = channel();
export const hintChannel = channel();
export const analysisChannel = channel();
export const drawChannel = channel();
export const puzzleChannel = channel();
export const evalChannel = channel(); // live win chance during play
