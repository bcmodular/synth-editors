import { describe, expect, it } from "vitest";
import { BANKS, PATCHES_PER_BANK } from "./banks";
import { findPreset, PRESET_NAMES, presetLabel, presetList, presetName, sawName, userNamesFrom } from "./presetNames";

const bank = (name: string) => BANKS.find((b) => b.name === name)!;
const USER = bank("USER");

describe("preset names", () => {
  it("has 128 names of up to 12 characters for every bank", () => {
    expect(Object.keys(PRESET_NAMES).sort()).toEqual(["GM", "PR-A", "PR-B", "PR-C", "PR-E", "USER"]);
    for (const names of Object.values(PRESET_NAMES)) {
      expect(names).toHaveLength(PATCHES_PER_BANK);
      for (const n of names) expect(n.length, n).toBeLessThanOrEqual(12);
    }
  });

  it("names patches as the manual does", () => {
    expect(presetName(bank("PR-A"), 1)).toBe("64voicePiano");
    expect(presetName(bank("PR-B"), 128)).toBe("Mute TP mod");
    expect(presetName(bank("GM"), 1)).toBe("Piano 1");
    expect(presetName(bank("PR-E"), 119)).toBe("2 0 8 0");
    expect(presetName(USER, 1)).toBe("2 0 8 0");
  });

  it("has the factory USER patches among PR-E's, each once", () => {
    const prE = PRESET_NAMES["PR-E"]!;
    expect(new Set(PRESET_NAMES.USER!.map((n) => prE.indexOf(n))).size).toBe(PATCHES_PER_BANK);
  });

  it("labels and finds a patch", () => {
    expect(presetLabel(bank("PR-A"), 5)).toBe("PR-A 005 Piano Thang");
    const all = presetList();
    expect(all).toHaveLength(BANKS.length * PATCHES_PER_BANK);
    expect(findPreset(all, "PR-C 066 D-50 Heaven")).toMatchObject({ bank: BANKS.indexOf(bank("PR-C")), patch: 66 });
    expect(findPreset(all, "D-50 Heaven")).toBeUndefined();
  });
});

describe("USER names seen on the JV", () => {
  it("take the factory name's place once seen", () => {
    const seen = sawName({}, USER, 2, "MY PAD");
    expect(presetName(USER, 2, seen)).toBe("MY PAD");
    expect(presetLabel(USER, 2, seen)).toBe("USER 002 MY PAD");
    expect(findPreset(presetList(seen), "USER 002 MY PAD")).toMatchObject({ patch: 2 });
    expect(presetName(bank("PR-E"), 2, seen)).toBe("Upright Pno"); // only USER
  });

  it("keep the record unchanged when the name is what's known, or the bank isn't USER", () => {
    const seen = {};
    expect(sawName(seen, USER, 2, "Keep :-)")).toBe(seen);
    expect(sawName(seen, bank("PR-A"), 2, "MY PAD")).toBe(seen);
  });

  it("drop anything stored that isn't a name for patch 1–128", () => {
    expect(userNamesFrom({ 2: "MY PAD", 0: "x", 129: "y", 3: 4 })).toEqual({ 2: "MY PAD" });
    expect(userNamesFrom(null)).toEqual({});
  });
});
