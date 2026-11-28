// Outgoing CCs: edits are coalesced to one message per CC per animation frame (a fast drag sends at most one per
// frame, and always the last value, as the TB-3's editQueue), and bulk sends are spaced out so the P-6 isn't flooded.

export type Schedule = (flush: () => void) => void;
export type Send = (msg: number[], label: string) => void;

const rafSchedule: Schedule = (flush) => requestAnimationFrame(flush);
export const BULK_GAP_MS = 2;

export interface SendQueue {
  edit(key: string, msg: number[], label: string): void;
  bulk(msgs: { msg: number[]; label: string }[]): void;
}

export type Wait = (ms: number, fn: () => void) => void;

export function createSendQueue(send: Send, schedule: Schedule = rafSchedule, wait: Wait = (ms, fn) => void setTimeout(fn, ms)): SendQueue {
  const pending = new Map<string, { msg: number[]; label: string }>();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const items = [...pending.values()];
    pending.clear();
    items.forEach((i) => send(i.msg, i.label));
  };
  let bulkRun = 0;
  return {
    edit(key, msg, label) {
      pending.set(key, { msg, label });
      if (scheduled) return;
      scheduled = true;
      schedule(flush);
    },
    bulk(msgs) {
      const run = ++bulkRun; // a newer bulk send replaces one still going
      const next = (i: number) => {
        if (run !== bulkRun || i >= msgs.length) return;
        send(msgs[i]!.msg, msgs[i]!.label);
        wait(BULK_GAP_MS, () => next(i + 1));
      };
      next(0);
    },
  };
}
