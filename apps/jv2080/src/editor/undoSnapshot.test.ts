import { describe, expect, it } from "vitest";
import { demoPatch } from "./demoPatch";
import { deleteSlot, freshSession, markSaved, storeSlot, loadBuffer } from "./sessionState";
import { restoreSnapshot, takeSnapshot } from "./undoSnapshot";

describe("snapshots", () => {
  it("restore the slots and active patch, but not the saved state", () => {
    const before = loadBuffer(storeSlot(loadBuffer(freshSession(), demoPatch(), "x.syx"), 2)!, demoPatch(), "y");
    const s = takeSnapshot(before);
    const later = markSaved(deleteSlot(before, 2), "saved.jvset");
    const back = restoreSnapshot(later, s);
    expect(back.slots).toBe(before.slots);
    expect(back.buffer).toBe(before.buffer);
    expect(back.bufferName).toBe("y");
    expect(back.setPath).toBe("saved.jvset");
    expect(back.savedKeys).toBe(later.savedKeys);
  });
});
