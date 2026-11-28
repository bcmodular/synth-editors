import { describe, expect, it } from "vitest";
import { ccMessage, changedIds, cleanPatch, initPatch, morph, patchMessages } from "./patch";
import { emptySlots, setFromJson, setToJson } from "./patchSet";
import { PARAMS } from "./params";

describe("granular patches", () => {
  it("makes a control change on a 1-based channel", () => {
    expect(ccMessage(4, 21, 64)).toEqual([0xb3, 21, 64]);
    expect(ccMessage(16, 7, 200)).toEqual([0xbf, 7, 127]);
  });

  it("sends every parameter", () => {
    const msgs = patchMessages(initPatch(), 4);
    expect(msgs).toHaveLength(PARAMS.length);
    expect(msgs.every((m) => m[0] === 0xb3)).toBe(true);
  });

  it("cleans a patch from a file", () => {
    const p = cleanPatch({ grains: 300, spread: -4, nonsense: 5, level: "loud" });
    expect(p.grains).toBe(127);
    expect(p.spread).toBe(0);
    expect(p.nonsense).toBeUndefined();
    expect(p.level).toBe(initPatch().level);
  });

  it("blends continuous values and snaps stepped ones at halfway", () => {
    const a = { ...initPatch(), grains: 0, filterType: 0 };
    const b = { ...initPatch(), grains: 100, filterType: 127 };
    expect(morph(a, b, 0.25).grains).toBe(25);
    expect(morph(a, b, 0.49).filterType).toBe(0);
    expect(morph(a, b, 0.5).filterType).toBe(127);
    expect(changedIds(a, morph(a, b, 1))).toEqual(["grains", "filterType"]);
  });

  it("round-trips a set", () => {
    const slots = emptySlots();
    slots[2] = { name: "Glass Cloud", patch: { ...initPatch(), spread: 40 } };
    const back = setFromJson(setToJson(slots));
    expect(back[2]).toEqual(slots[2]);
    expect(back[0]).toBeNull();
    expect(() => setFromJson("{}")).toThrow();
  });
});
