import { describe, expect, it } from "vitest";
import { dt1 } from "../core/sysex";
import { soundModeIn, wrongModeName } from "./useJvMode";

describe("the JV's mode", () => {
  it("is heard in a DT1 that starts at System Common's first byte", () => {
    expect(soundModeIn(dt1([0, 0, 0, 0], [1], 16))).toBe(1);
    expect(soundModeIn(dt1([0, 0, 0, 0], [0, 5, 0], 16))).toBe(0);
    expect(soundModeIn(dt1([0, 0, 0, 2], [0, 3, 0, 0], 16))).toBeUndefined(); // a patch choice
    expect(soundModeIn(dt1([3, 0, 0, 0], [1], 16))).toBeUndefined(); // the temporary patch
    expect(soundModeIn([0x90, 60, 100])).toBeUndefined();
  });

  it("is wrong when it isn't the tab's", () => {
    expect(wrongModeName(1, false, false)).toBeNull();
    expect(wrongModeName(0, false, false)).toBe("Performance");
    expect(wrongModeName(2, false, false)).toBe("GM");
    expect(wrongModeName(1, true, true)).toBe("Patch");
    expect(wrongModeName(0, true, true)).toBeNull();
  });

  it("isn't judged while unknown, or before the Performance tab has put the JV in its mode", () => {
    expect(wrongModeName(undefined, false, false)).toBeNull();
    expect(wrongModeName(1, true, false)).toBeNull();
  });
});
