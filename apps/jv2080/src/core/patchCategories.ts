// The patches of every bank sorted into the JV's own patch categories (Patch Common's Category, core/paramsMore.ts) for
// the patch library. The manual doesn't give the presets' categories, but its lists keep instruments together, so each
// preset bank is a set of ranges of patch numbers (1-based), chosen by hand from the names (and corrected where a
// patch read from the JV said otherwise, 2026-12-06); GM follows the GM families.
// The factory USER patches take the category of the PR-E patch each one is. They are guesses: a category read from a
// loaded patch (a PatchCategories record, kept by the editor) takes their place.

import { BANKS, patchLabel, PATCHES_PER_BANK, type Bank } from "./banks";
import { PATCH_CATEGORIES } from "./paramsMore";
import { PRESET_NAMES, presetName, type UserNames } from "./presetNames";
import { matchesQuery } from "./search";

type Ranges = readonly (readonly [first: number, last: number, category: string])[];

const PRESET_RANGES: Readonly<Record<string, Ranges>> = {
  "PR-A": [
    [1, 13, "AC.PIANO"], [14, 32, "EL.PIANO"], [33, 45, "KEYBOARDS"], [46, 61, "ORGAN"], [62, 80, "OTHER SYNTH"],
    [81, 88, "BELL"], [89, 89, "OTHER SYNTH"], [90, 99, "MALLET"], [100, 107, "ETHNIC"], [108, 115, "AC.GUITAR"],
    [116, 124, "EL.GUITAR"], [125, 128, "DIST.GUITAR"],
  ],
  "PR-B": [
    [1, 8, "DIST.GUITAR"], [9, 21, "BASS"], [22, 48, "SYNTH BASS"], [49, 65, "TECHNO SYNTH"], [66, 69, "SYNTH FX"],
    [70, 76, "HIT&STAB"], [77, 94, "HARD LEAD"], [95, 102, "FLUTE"], [103, 109, "WIND"], [110, 110, "ORCHESTRA"],
    [111, 118, "SAX"], [119, 121, "HARMONICA"], [122, 123, "ACCORDION"], [124, 128, "AC.BRASS"],
  ],
  "PR-C": [
    [1, 13, "AC.BRASS"], [14, 15, "SYNTH BRASS"], [16, 34, "VOX"], [35, 43, "STRINGS"], [44, 46, "ORCHESTRA"],
    [47, 48, "STRINGS"], [49, 50, "PLUCKED"], [51, 80, "SOFT PAD"], [81, 104, "BRIGHT PAD"], [105, 106, "PERCUSSION"],
    [107, 128, "SYNTH FX"],
  ],
  GM: [
    [1, 4, "AC.PIANO"], [5, 6, "EL.PIANO"], [7, 8, "KEYBOARDS"], [9, 11, "BELL"], [12, 14, "MALLET"], [15, 15, "BELL"],
    [16, 16, "ETHNIC"], [17, 21, "ORGAN"], [22, 22, "ACCORDION"], [23, 23, "HARMONICA"], [24, 24, "ACCORDION"],
    [25, 26, "AC.GUITAR"], [27, 29, "EL.GUITAR"], [30, 31, "DIST.GUITAR"], [32, 32, "EL.GUITAR"], [33, 38, "BASS"],
    [39, 40, "SYNTH BASS"], [41, 46, "STRINGS"], [47, 47, "PLUCKED"], [48, 48, "PERCUSSION"], [49, 50, "STRINGS"],
    [51, 52, "SOFT PAD"], [53, 55, "VOX"], [56, 56, "HIT&STAB"], [57, 62, "AC.BRASS"], [63, 64, "SYNTH BRASS"],
    [65, 68, "SAX"], [69, 72, "WIND"], [73, 80, "FLUTE"], [81, 88, "HARD LEAD"], [89, 96, "SOFT PAD"],
    [97, 104, "SYNTH FX"], [105, 112, "ETHNIC"], [113, 120, "PERCUSSION"], [121, 128, "SOUND FX"],
  ],
  "PR-E": [
    [1, 3, "AC.PIANO"], [4, 10, "EL.PIANO"], [11, 16, "ORGAN"], [17, 17, "KEYBOARDS"], [18, 18, "MALLET"],
    [19, 24, "BELL"], [25, 25, "ETHNIC"], [26, 29, "OTHER SYNTH"], [30, 33, "EL.GUITAR"], [34, 39, "DIST.GUITAR"],
    [40, 43, "ETHNIC"], [44, 49, "SYNTH BASS"], [50, 51, "ORCHESTRA"], [52, 53, "FLUTE"], [54, 54, "SAX"],
    [55, 59, "AC.BRASS"], [60, 62, "SYNTH BRASS"], [63, 77, "TECHNO SYNTH"], [78, 83, "PULSATING"],
    [84, 89, "SOFT LEAD"], [90, 93, "OTHER SYNTH"], [94, 100, "SOFT PAD"], [101, 105, "BRIGHT PAD"],
    [106, 106, "SOFT PAD"], [107, 118, "BRIGHT PAD"], [119, 128, "SYNTH FX"],
  ],
};

export const RANGED_BANKS = Object.keys(PRESET_RANGES);

const fromRanges = (ranges: Ranges | undefined, patch: number) =>
  ranges?.find(([first, last]) => patch >= first && patch <= last)?.[2];

// A factory USER patch is a PR-E patch under the same name.
const factoryUser = (patch: number) => {
  const prE = PRESET_NAMES["PR-E"]!.indexOf(PRESET_NAMES.USER![patch - 1]!) + 1;
  return fromRanges(PRESET_RANGES["PR-E"], prE);
};

// Categories read from loaded patches, by patch label ("PR-A 005"): the raw Category value (1–38).
export type PatchCategories = Readonly<Record<string, number>>;

// The category the editor files a patch under: one read from the patch if known, else the guess.
export function patchCategory(bank: Bank, patch: number, read: PatchCategories = {}): string | undefined {
  const raw = read[patchLabel(bank, patch)];
  if (raw) return PATCH_CATEGORIES[raw];
  return bank.name === "USER" ? factoryUser(patch) : fromRanges(PRESET_RANGES[bank.name], patch);
}

// A category read from a loaded patch: recorded unless it's NO ASSIGN (0) or out of range, or already known.
export function sawCategory(read: PatchCategories, bank: Bank, patch: number, raw: number): PatchCategories {
  const label = patchLabel(bank, patch);
  const named = raw > 0 && raw < PATCH_CATEGORIES.length;
  return !named || read[label] === raw ? read : { ...read, [label]: raw };
}

// A record read back from storage; anything that isn't a named category is dropped.
export function patchCategoriesFrom(json: unknown): PatchCategories {
  if (!json || typeof json !== "object") return {};
  const ok = ([, v]: [string, unknown]) => typeof v === "number" && v > 0 && v < PATCH_CATEGORIES.length;
  return Object.fromEntries(Object.entries(json).filter(ok));
}

export interface PatchEntry {
  bank: number; // index in BANKS
  patch: number; // 1–128
  bankName: string;
  name: string;
  category: string;
}

// What the library knows: names seen on the JV over the manual's, categories read over the guesses.
export interface Known {
  names?: UserNames;
  categories?: PatchCategories;
}

export function allPatches({ names, categories }: Known = {}): PatchEntry[] {
  return BANKS.flatMap((bank, b) => Array.from({ length: PATCHES_PER_BANK }, (_, i) => ({
    bank: b,
    patch: i + 1,
    bankName: bank.name,
    name: presetName(bank, i + 1, names) ?? "",
    category: patchCategory(bank, i + 1, categories) ?? "?",
  })));
}

export interface PatchFilter {
  query: string;
  category?: string;
  bank?: string;
}

// The patches matching every word of the query (as the wave library's search), in a category and a bank if given.
export function findPatches(patches: readonly PatchEntry[], { query, category, bank }: PatchFilter): PatchEntry[] {
  const matches = matchesQuery(query);
  return patches.filter((p) =>
    (!category || p.category === category) && (!bank || p.bankName === bank) && matches(p.name));
}
