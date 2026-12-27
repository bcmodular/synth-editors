// Undo and redo for the editor, on packages/ui's undoHistory. One history for both halves of the window:
// - an FX step is a snapshot of the FX state (buses, presets, defaults, scenes) taken just before the change; going
//   back to it sends the SP-404 what differs, as any change does;
// - a mixer step carries its own undo and redo, which send the desk's earlier values back to the device (the mixer's
//   values live on the SP-404, so there is no state here to snapshot).
// Off while a preset or scene is being auditioned (the buses hold the auditioned sound) and while a mixer step runs.

import { useCallback, useRef } from "react";
import { undoHistory as history, useLatest } from "@synth-editors/ui";
import type { FxState } from "../fx/fxState";

type History = history.History<FxState>;
type Step = history.Step<FxState>;

// What the history needs of the FX store (useFxStore binds it).
export interface FxSide {
  current: () => FxState;
  restore: (s: FxState) => void; // put a snapshot back and send what differs
  busy: () => boolean; // auditioning
}

// A change worth a step: what the UNDO button's tip calls it, and for a value that is dragged or turned a key, so
// its moves in quick succession are one step.
export interface UndoStep {
  label: string;
  mergeKey?: string;
}

// The FX side, if undo may run now: nothing is being auditioned and no mixer step is under way.
function free(side: FxSide | null, running: boolean): FxSide | null {
  if (running) return null;
  return side?.busy() ? null : side;
}

const mergeOf = (key: string | undefined) => (key === undefined ? undefined : { key, at: performance.now() });

export function useHistory() {
  const hist = useLatest<History>(history.emptyHistory);
  const { ref, commit } = hist; // both stay the same between renders, so what's built on them does too
  const fx = useRef<FxSide | null>(null);
  const running = useRef(false);

  const bindFx = useCallback((side: FxSide) => void (fx.current = side), []);
  const add = useCallback((step: Step) => commit(history.record(ref.current, step)), [commit, ref]);
  const rememberFx = useCallback((step: UndoStep, before: FxState) =>
    add(history.sessionStep(step.label, before, mergeOf(step.mergeKey))), [add]);
  const rememberAction = useCallback((step: UndoStep, action: history.FileAction) =>
    add(history.fileStep(step.label, action, mergeOf(step.mergeKey))), [add]);
  // The SP-404's project changed: the mixer steps were for the other project's pads.
  const forgetMixer = useCallback(() => commit(history.keepSessionSteps(ref.current)), [commit, ref]);

  const run = useCallback((action: () => Promise<void>, step: Step) => {
    running.current = true;
    action()
      .catch(() => commit(history.discard(ref.current, step)))
      .finally(() => void (running.current = false));
  }, [commit, ref]);

  const travel = useCallback((go: typeof history.undo, verb: "undo" | "redo") => {
    const side = free(fx.current, running.current);
    if (!side) return;
    const r = go(ref.current, side.current());
    if (!r) return;
    commit(r.history);
    if (r.change.kind === "session") side.restore(r.change.before);
    else run(r.change.action[verb], r.moved);
  }, [commit, ref, run]);

  return {
    bindFx, rememberFx, rememberAction, forgetMixer,
    undo: useCallback(() => travel(history.undo, "undo"), [travel]),
    redo: useCallback(() => travel(history.redo, "redo"), [travel]),
    undoLabel: history.undoLabel(hist.state),
    redoLabel: history.redoLabel(hist.state),
  };
}

export type EditorHistory = ReturnType<typeof useHistory>;
