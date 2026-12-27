// Undo history for an editor. Session steps are snapshots of the session taken just before the action (what a
// snapshot holds is the app's business: `S`); file steps carry their own undo and redo (a library rename, move or new
// folder; in the SP-404 editor, a change on the device's mixer). See docs/tb3-phase3-design.md (Undo history).

export const HISTORY_DEPTH = 100;
export const MERGE_MS = 1000; // consecutive edits to one param within this merge into one step

// A library file operation that knows how to reverse itself. Either can fail (Finder may have
// changed things since): the step is then dropped.
export interface FileAction {
  undo(): Promise<void>;
  redo(): Promise<void>;
}

export type Change<S> = { kind: "session"; before: S } | { kind: "file"; action: FileAction };

export interface Step<S> {
  label: string; // e.g. "DELETE slot 3"
  change: Change<S>;
  merge?: Merge; // param edits: which param, and when last edited
}

export interface History<S> {
  past: readonly Step<S>[];
  future: readonly Step<S>[];
}

// Fits any snapshot type: it has no steps.
export const emptyHistory: History<never> = { past: [], future: [] };

export type Merge = { key: string; at: number };

export const sessionStep = <S>(label: string, before: S, merge?: Merge): Step<S> => ({
  label,
  change: { kind: "session", before },
  merge,
});

// `merge`: as for a session step, a further one with the same key soon after joins it (the first one's undo stands).
export const fileStep = (label: string, action: FileAction, merge?: Merge): Step<never> => ({
  label,
  change: { kind: "file", action },
  merge,
});

// A further edit to the same param soon after the last step joins that step.
function joinsLast(last: Step<unknown> | undefined, merge: Merge | undefined): boolean {
  if (!last?.merge || !merge) return false;
  return last.merge.key === merge.key && merge.at - last.merge.at <= MERGE_MS;
}

// Record a step about to happen (or, for files, just done). Clears redo.
export function record<S>(h: History<S>, step: Step<S>): History<S> {
  const last = h.past.at(-1);
  if (joinsLast(last, step.merge)) {
    return { past: [...h.past.slice(0, -1), { ...last!, merge: step.merge }], future: [] };
  }
  return { past: [...h.past, step].slice(-HISTORY_DEPTH), future: [] };
}

// After an undo or redo no later edit joins an earlier step.
const sealed = <S>(steps: readonly Step<S>[]): Step<S>[] =>
  steps.map((st, i) => (i === steps.length - 1 ? { label: st.label, change: st.change } : st));

// A session step taken back or redone holds `now`, so going the other way returns to it. A file
// step moves as it is.
const swapped = <S>(step: Step<S>, now: S): Step<S> =>
  step.change.kind === "session" ? sessionStep(step.label, now) : { label: step.label, change: step.change };

// Move the newest step of `from` onto `to`: undo moves past to future, redo moves it back.
// `change` is what to apply: the snapshot to restore, or the file action to run.
function shift<S>(from: readonly Step<S>[], to: readonly Step<S>[], now: S) {
  const step = from.at(-1);
  if (!step) return null;
  const moved = swapped(step, now);
  return { from: sealed(from.slice(0, -1)), to: [...to, moved], change: step.change, moved };
}

export interface Travel<S> {
  history: History<S>;
  change: Change<S>;
  moved: Step<S>; // the step as it now sits on the other side; `discard` it if the change fails
}

// Undo: what to apply, with the current state kept for redo. Null with nothing to undo.
export function undo<S>(h: History<S>, now: S): Travel<S> | null {
  const r = shift(h.past, h.future, now);
  return r && { history: { past: r.from, future: r.to }, change: r.change, moved: r.moved };
}

export function redo<S>(h: History<S>, now: S): Travel<S> | null {
  const r = shift(h.future, h.past, now);
  return r && { history: { past: r.to, future: r.from }, change: r.change, moved: r.moved };
}

// Drop a step whose file action failed.
export const discard = <S>(h: History<S>, step: Step<S>): History<S> => ({
  past: h.past.filter((s) => s !== step),
  future: h.future.filter((s) => s !== step),
});

// Opening a set: session steps no longer apply, library file steps still do.
export const keepFileSteps = <S>(h: History<S>): History<S> => ({
  past: sealed(h.past.filter((s) => s.change.kind === "file")),
  future: h.future.filter((s) => s.change.kind === "file"),
});

// The other way round (the SP-404's project changed: its mixer steps no longer apply, the session's still do).
export const keepSessionSteps = <S>(h: History<S>): History<S> => ({
  past: sealed(h.past.filter((s) => s.change.kind === "session")),
  future: h.future.filter((s) => s.change.kind === "session"),
});

export const undoLabel = (h: History<unknown>): string | null => h.past.at(-1)?.label ?? null;
export const redoLabel = (h: History<unknown>): string | null => h.future.at(-1)?.label ?? null;
