import { describe, expect, it } from "vitest";
import { setRaw } from "../core/patch";
import type { Patch } from "../core/patch";
import { slotKey } from "../core/patchSet";
import type { Slots } from "../core/patchSet";
import { paramById } from "../core/params";
import { demoPatch } from "./demoPatch";
import {
  copySlot,
  currentPatch,
  deleteSlot,
  freshSession,
  markSaved,
  openSet,
  replaceSlot,
  revertSet,
  revertSlot,
  saveStatus,
  storeSlot,
  swapSlots,
} from "./sessionState";
import type { SessionState } from "./sessionState";

const cutoff = paramById("vcf_cutoff");
const withCutoff = (v: number): Patch => setRaw(demoPatch(), cutoff, v);

const A = withCutoff(10);
const B = withCutoff(100);
const C = withCutoff(50);

// A set with A in slot 0 and B in slot 1, saved, with slot 0 active.
function session(over: Partial<SessionState> = {}): SessionState {
  const slots: Slots = freshSession().slots.map((_, i) => [{ name: "A", patch: A }, { name: "B", patch: B }][i] ?? null);
  return { ...freshSession(), setPath: "set.tb3set", slots, savedKeys: slots.map(slotKey), active: 0, ...over };
}

describe("DELETE and Replace", () => {
  it("deleting the active slot keeps its patch in the buffer", () => {
    const s = deleteSlot(session(), 0);
    expect(s.slots[0]).toBeNull();
    expect(s.active).toBeNull();
    expect(s.buffer).toBe(A);
    expect(s.bufferName).toBe("A");
    expect(currentPatch(s)).toBe(A);
  });

  it("replacing the active slot keeps what it held in the buffer", () => {
    const s = replaceSlot(session(), 0, { name: "C", patch: C });
    expect(s.slots[0]).toEqual({ name: "C", patch: C });
    expect(currentPatch(s)).toBe(A);
  });
});

describe("sets", () => {
  it("opening a set keeps the editor on the patch it showed, as the buffer", () => {
    const s = openSet(session(), "other.tb3set", freshSession().slots);
    expect(s.setPath).toBe("other.tb3set");
    expect(s.active).toBeNull();
    expect(s.buffer).toBe(A);
    expect(s.bufferName).toBe("A");
    expect(saveStatus(s).dirty).toBe(false);
  });

  it("tracks which slots differ from the saved set until it is saved", () => {
    const s = deleteSlot(storeSlot(session(), 3)!, 1);
    const { modified, dirty } = saveStatus(s);
    expect(dirty).toBe(true);
    expect(modified[3]).toBe(true);
    expect(modified[1]).toBe(false); // deleted: nothing to mark
    expect(modified[0]).toBe(false);
    const saved = markSaved(s, "new.tb3set");
    expect(saved.setPath).toBe("new.tb3set");
    expect(saveStatus(saved).dirty).toBe(false);
  });
});

describe("revert to saved", () => {
  it("empties a slot stored since; if active, its patch stays in the editor as the buffer", () => {
    const stored = storeSlot(session(), 5)!;
    const r = revertSlot(stored, 5)!;
    expect(r.slots[5]).toBeNull();
    expect(r.active).toBeNull();
    expect(currentPatch(r)).toBe(A);
  });

  it("for the set, an active slot stored since moves to the buffer", () => {
    const r = revertSet(storeSlot(session(), 5)!)!;
    expect(r.slots[5]).toBeNull();
    expect(r.active).toBeNull();
    expect(currentPatch(r)).toBe(A);
  });
});

describe("swapping slots", () => {
  it("swaps two filled slots, and the active slot follows its patch", () => {
    const r = swapSlots(session(), { from: 0, to: 1 })!;
    expect(r.slots[0]!.name).toBe("B");
    expect(r.slots[1]!.name).toBe("A");
    expect(r.active).toBe(1);
    expect(currentPatch(r)).toBe(A);
    expect(saveStatus(r).modified.slice(0, 2)).toEqual([true, true]);
  });
});

describe("copying slots", () => {
  it("copies over a filled slot; over the active one, its patch stays in the editor", () => {
    const r = copySlot(session(), { from: 1, to: 0 })!;
    expect(r.slots[0]!.name).toBe("B");
    expect(r.active).toBeNull();
    expect(currentPatch(r)).toBe(A);
  });
});
