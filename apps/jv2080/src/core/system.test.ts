import { describe, expect, it } from "vitest";
import { BANKS } from "./banks";
import { choosesPatch, holdsPatch, SYSTEM_STATE, systemState } from "./system";

describe("a patch chosen on the JV's panel", () => {
  it("is a DT1 that writes System Common 02–05", () => {
    expect(choosesPatch({ addr: [0, 0, 0, 2], data: [0, 2, 0, 4] })).toBe(true); // as the JV sends it
    expect(choosesPatch({ addr: [0, 0, 0, 0], data: [1, 0, 0] })).toBe(true); // a longer write that reaches it
    expect(choosesPatch({ addr: [0, 0, 0, 6], data: [64] })).toBe(false); // Master Tune
    expect(choosesPatch({ addr: [0, 0, 0, 0], data: [1, 0] })).toBe(false); // Sound Mode, Performance Number
    expect(choosesPatch({ addr: [3, 0, 0, 2], data: [65] })).toBe(false); // the temporary patch's name
  });
});

describe("the JV's state", () => {
  // As the JV answered on 2026-12-06: PR-E 007 chosen, Rx Program Change and Bank Select on, patch channel 6.
  const reply = [0, 7, 0, 6, 0x3f, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 0, 0x61, 2, 1, 1, 1, 1, 1, 1, 1, 1, 0x0f, 5];
  const bank = (name: string) => BANKS.find((b) => b.name === name)!;

  it("names the patch the JV holds, and where it takes program changes", () => {
    expect(reply).toHaveLength(SYSTEM_STATE.size);
    const s = systemState(reply);
    expect(s).toEqual({ groupType: 0, groupId: 7, patch: 7, takesPrograms: true, patchChannel: 5 });
    expect(holdsPatch(s, bank("PR-E"), 7)).toBe(true);
    expect(holdsPatch(s, bank("PR-A"), 7)).toBe(false);
    expect(holdsPatch(s, bank("PR-E"), 8)).toBe(false);
  });

  it("knows when the JV won't take program changes", () => {
    const off = [...reply];
    off[0x15 - 2] = 0; // Receive Bank Select off
    expect(systemState(off).takesPrograms).toBe(false);
  });
});
