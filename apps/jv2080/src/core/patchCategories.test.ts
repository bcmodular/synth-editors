import { describe, expect, it } from "vitest";
import { BANKS, PATCHES_PER_BANK } from "./banks";
import {
  allPatches, findPatches, patchCategoriesFrom, patchCategory, sawCategory,
} from "./patchCategories";
import { PRESET_CATEGORIES } from "./presetCategories";
import { PATCH_CATEGORIES } from "./paramsMore";

const bank = (name: string) => BANKS.find((b) => b.name === name)!;
const numbers = Array.from({ length: PATCHES_PER_BANK }, (_, i) => i + 1);

describe("patch categories", () => {
  it("files every patch of every bank under one of the JV's categories", () => {
    expect(Object.keys(PRESET_CATEGORIES).sort()).toEqual(["GM", "PR-A", "PR-B", "PR-C", "PR-E"]);
    for (const c of Object.values(PRESET_CATEGORIES)) expect(c).toHaveLength(PATCHES_PER_BANK);
    for (const b of BANKS) {
      for (const n of numbers) expect(PATCH_CATEGORIES, `${b.name} ${n}`).toContain(patchCategory(b, n));
    }
  });

  it("files presets as the JV does, and USER by the PR-E patch each factory patch is", () => {
    // As read from the JV on 2026-12-06.
    expect(patchCategory(bank("PR-A"), 1)).toBe("AC.PIANO");
    expect(patchCategory(bank("PR-B"), 4)).toBe("DIST.GUITAR"); // Phripphuzz
    expect(patchCategory(bank("PR-C"), 5)).toBe("AC.BRASS"); // Trombone
    expect(patchCategory(bank("GM"), 6)).toBe("EL.PIANO"); // E.Piano 2
    expect(patchCategory(bank("USER"), 2)).toBe("TECHNO SYNTH"); // Keep :-), PR-E 074
    expect(patchCategory(bank("USER"), 49)).toBe(patchCategory(bank("PR-E"), 86)); // SH-2000
  });

  it("takes a category read from the patch over the guess", () => {
    const read = sawCategory({}, bank("PR-A"), 1, PATCH_CATEGORIES.indexOf("EL.PIANO"));
    expect(patchCategory(bank("PR-A"), 1, read)).toBe("EL.PIANO");
    expect(patchCategory(bank("PR-B"), 1, read)).toBe("DIST.GUITAR");
  });

  it("ignores NO ASSIGN and values out of range, and keeps the record when nothing changes", () => {
    const read = {};
    expect(sawCategory(read, bank("PR-A"), 1, 0)).toBe(read);
    expect(sawCategory(read, bank("PR-A"), 1, 99)).toBe(read);
    const once = sawCategory(read, bank("PR-A"), 1, 2);
    expect(sawCategory(once, bank("PR-A"), 1, 2)).toBe(once);
    expect(patchCategoriesFrom({ "PR-A 001": 2, "PR-A 002": 0, "PR-A 003": "x" })).toEqual({ "PR-A 001": 2 });
  });
});

describe("findPatches", () => {
  const all = allPatches({ names: { 1: "MY PIANO" } });

  it("lists every patch, with names seen on the JV", () => {
    expect(all).toHaveLength(BANKS.length * PATCHES_PER_BANK);
    expect(all[0]).toMatchObject({ bankName: "USER", patch: 1, name: "MY PIANO" });
  });

  it("filters by words, category and bank", () => {
    expect(findPatches(all, { query: "e piano", bank: "GM" }).map((p) => p.name)).toEqual(["E.Piano 1", "E.Piano 2"]);
    expect(findPatches(all, { query: "", category: "HARMONICA" }).every((p) => p.category === "HARMONICA")).toBe(true);
    expect(findPatches(all, { query: "rhodes", bank: "PR-A", category: "EL.PIANO" }).length).toBeGreaterThan(5);
  });
});
