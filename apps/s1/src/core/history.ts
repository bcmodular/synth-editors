// Undo and redo for edits made in the app. An edit can only be sent to the pattern that's playing (a CC goes to the
// current pattern), so undo and redo work per pattern: they take the newest edit to the current one. Consecutive
// edits to one parameter close together (a drag) are one step. A step keeps the value before and after; undo puts
// the before back and sends it (see useSession). The S-1 restarting clears the history: its edits are gone.
import type { Value } from "./session";

export const HISTORY_DEPTH = 200;
export const MERGE_MS = 1000;

export interface Edit {
  pattern: number; // the tone's index in the session (64: the pattern isn't known)
  key: string;
  before: Value;
  after: Value;
  at: number; // ms
}

export interface History {
  past: readonly Edit[];
  future: readonly Edit[];
}

export const emptyHistory: History = { past: [], future: [] };

const joins = (last: Edit | undefined, e: Edit) =>
  last !== undefined && last.pattern === e.pattern && last.key === e.key && e.at - last.at <= MERGE_MS;

// An edit just made. Clears redo for its pattern.
export function record(h: History, e: Edit): History {
  const last = h.past.at(-1);
  const future = h.future.filter((f) => f.pattern !== e.pattern);
  if (joins(last, e)) return { past: [...h.past.slice(0, -1), { ...e, before: last!.before }], future };
  return { past: [...h.past, e].slice(-HISTORY_DEPTH), future };
}

// The newest edit to `pattern` in `from`, taken out.
function takeNewest(from: readonly Edit[], pattern: number) {
  let i = from.length - 1;
  while (i >= 0 && from[i]!.pattern !== pattern) i--;
  if (i < 0) return null;
  return { edit: from[i]!, rest: [...from.slice(0, i), ...from.slice(i + 1)] };
}

// Undo: the edit to take back (put its `before` back), or null with nothing to undo for this pattern.
export function undo(h: History, pattern: number): { history: History; edit: Edit } | null {
  const t = takeNewest(h.past, pattern);
  return t && { history: { past: t.rest, future: [...h.future, t.edit] }, edit: t.edit };
}

// Redo: the edit to make again (put its `after` back).
export function redo(h: History, pattern: number): { history: History; edit: Edit } | null {
  const t = takeNewest(h.future, pattern);
  return t && { history: { past: [...h.past, t.edit], future: t.rest }, edit: t.edit };
}

export const canUndo = (h: History, pattern: number) => h.past.some((e) => e.pattern === pattern);
export const canRedo = (h: History, pattern: number) => h.future.some((e) => e.pattern === pattern);
