// Spaces out messages to the S-1, after the TB-3's (apps/tb3/src/editor/pacer.ts), which drops messages over USB
// that arrive too close together. Each message gets a send time far enough after the one before, for Web MIDI's
// timestamped send; a lone message goes straight away. CHECK the gap on our S-1 (SEND ALL is the test): 3 ms is a
// guess from the TB-3's 2 ms + a little per byte.
export const GAP_MS = 3;

export interface Pacer {
  at(): number; // when the next message may go
}

export function createPacer(gap = GAP_MS, now: () => number = () => performance.now()): Pacer {
  let next = -Infinity;
  return {
    at() {
      const at = Math.max(now(), next);
      next = at + gap;
      return at;
    },
  };
}

// Coalesces edits: one pending message per key (last value wins), flushed once per scheduled tick, so a fast drag
// sends at most one CC per parameter per frame and the final value always goes. After apps/tb3/src/editor/editQueue.ts.
export type Schedule = (flush: () => void) => void;

export interface EditQueue {
  push(key: string, msg: number[]): void;
}

export function createEditQueue(send: (msg: number[]) => void, schedule: Schedule = (f) => requestAnimationFrame(f)): EditQueue {
  const pending = new Map<string, number[]>();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const msgs = [...pending.values()];
    pending.clear();
    msgs.forEach(send);
  };
  return {
    push(key, msg) {
      pending.set(key, msg);
      if (scheduled) return;
      scheduled = true;
      schedule(flush);
    },
  };
}
