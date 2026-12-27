// What this editor's undo history keeps of the session for each step (the history itself is packages/ui's
// undoHistory), the morph included.
import type { Patch } from "../core/patch";
import type { Slots } from "../core/patchSet";
import type { MorphState, SessionState } from "./sessionState";

// What a session step restores. The set's path and saved state are left out, so undoing after a
// save still marks the slot modified.
export interface Snapshot {
  slots: Slots;
  active: number | null;
  buffer: Patch | null;
  bufferName: string | null;
  morph: MorphState;
}

export const takeSnapshot = (s: SessionState, morph: MorphState): Snapshot => ({
  slots: s.slots,
  active: s.active,
  buffer: s.buffer,
  bufferName: s.bufferName,
  morph,
});

export function restoreSnapshot(s: SessionState, snap: Snapshot): { session: SessionState; morph: MorphState } {
  const { morph, ...rest } = snap;
  return { session: { ...s, ...rest }, morph };
}
