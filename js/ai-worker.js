// AI web worker: move choice, hints and post-game analysis run off the main thread.
import { chooseMove, analyzePosition } from './chess.js';

self.onmessage = (e) => {
  const d = e.data;
  if (d.type === 'analyze') {
    d.items.forEach((it, index) => {
      self.postMessage({ reqId: d.reqId, type: 'step', index, result: analyzePosition(it.state, d.timeMs, it.posCounts) });
    });
    self.postMessage({ reqId: d.reqId, type: 'done' });
    return;
  }
  self.postMessage({ reqId: d.reqId, type: 'move', move: chooseMove(d.state, d.level, d.posCounts || null, d.clock || null) });
};
