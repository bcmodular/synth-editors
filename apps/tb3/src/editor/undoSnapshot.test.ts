import { describe, expect, it } from "vitest";
import { demoPatch } from "./demoPatch";
import { chooseMorphTarget, deleteSlot, freshSession, markSaved, noMorph, storeSlot, loadBuffer } from "./sessionState";
import { restoreSnapshot, takeSnapshot } from "./undoSnapshot";

describe("snapshots", () => {
  it("restore the slots, active patch and morph, but not the saved state", () => {
    const before = loadBuffer(storeSlot(loadBuffer(freshSession(), demoPatch(), "x.syx"), 2)!, demoPatch(), "y");
    const morph = chooseMorphTarget(2);
    const s = takeSnapshot(before, morph);
    const later = markSaved(deleteSlot(before, 2), "saved.tb3set");
    const back = restoreSnapshot(later, s);
    expect(back.morph).toBe(morph);
    expect(back.session.slots).toBe(before.slots);
    expect(back.session.buffer).toBe(before.buffer);
    expect(back.session.bufferName).toBe("y");
    expect(back.session.setPath).toBe("saved.tb3set");
    expect(back.session.savedKeys).toBe(later.savedKeys);
  });
});
