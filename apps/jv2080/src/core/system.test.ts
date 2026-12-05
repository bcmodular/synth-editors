import { describe, expect, it } from "vitest";
import { choosesPatch } from "./system";

describe("a patch chosen on the JV's panel", () => {
  it("is a DT1 that writes System Common 02–05", () => {
    expect(choosesPatch({ addr: [0, 0, 0, 2], data: [0, 2, 0, 4] })).toBe(true); // as the JV sends it
    expect(choosesPatch({ addr: [0, 0, 0, 0], data: [1, 0, 0] })).toBe(true); // a longer write that reaches it
    expect(choosesPatch({ addr: [0, 0, 0, 6], data: [64] })).toBe(false); // Master Tune
    expect(choosesPatch({ addr: [0, 0, 0, 0], data: [1, 0] })).toBe(false); // Sound Mode, Performance Number
    expect(choosesPatch({ addr: [3, 0, 0, 2], data: [65] })).toBe(false); // the temporary patch's name
  });
});
