// What this editor's undo history keeps of the session for each step (the history itself is packages/ui's
// undoHistory).
import type { Patch } from "../core/patch";
import type { Slots } from "../core/patchSet";
import type { SessionState } from "./sessionState";

// What a session step restores. The set's path and saved state are left out, so undoing after a
// save still marks the slot modified.
export interface Snapshot {
  slots: Slots;
  active: number | null;
  buffer: Patch | null;
  bufferName: string | null;
}

export const takeSnapshot = (s: SessionState): Snapshot => ({
  slots: s.slots,
  active: s.active,
  buffer: s.buffer,
  bufferName: s.bufferName,
});

export const restoreSnapshot = (s: SessionState, snap: Snapshot): SessionState => ({ ...s, ...snap });
