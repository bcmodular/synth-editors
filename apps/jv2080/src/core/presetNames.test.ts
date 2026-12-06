import { describe, expect, it } from "vitest";
import { BANKS, PATCHES_PER_BANK } from "./banks";
import { findPreset, PRESET_NAMES, presetLabel, presetName, PRESETS } from "./presetNames";

const bank = (name: string) => BANKS.find((b) => b.name === name)!;

describe("preset names", () => {
  it("has 128 names of up to 12 characters for each preset bank, and none for USER", () => {
    expect(Object.keys(PRESET_NAMES).sort()).toEqual(["GM", "PR-A", "PR-B", "PR-C", "PR-E"]);
    for (const names of Object.values(PRESET_NAMES)) {
      expect(names).toHaveLength(PATCHES_PER_BANK);
      for (const n of names) expect(n.length, n).toBeLessThanOrEqual(12);
    }
    expect(presetName(bank("USER"), 1)).toBeUndefined();
  });

  it("names patches as the manual does", () => {
    expect(presetName(bank("PR-A"), 1)).toBe("64voicePiano");
    expect(presetName(bank("PR-B"), 128)).toBe("Mute TP mod");
    expect(presetName(bank("GM"), 1)).toBe("Piano 1");
    expect(presetName(bank("PR-E"), 119)).toBe("2 0 8 0");
  });

  it("labels and finds a preset", () => {
    expect(presetLabel(bank("PR-A"), 5)).toBe("PR-A 005 Piano Thang");
    expect(presetLabel(bank("USER"), 5)).toBe("USER 005");
    expect(PRESETS).toHaveLength(5 * PATCHES_PER_BANK);
    expect(findPreset("PR-C 066 D-50 Heaven")).toMatchObject({ bank: BANKS.indexOf(bank("PR-C")), patch: 66 });
    expect(findPreset("D-50 Heaven")).toBeUndefined();
  });
});
