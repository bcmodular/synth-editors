// The patches of every bank sorted into the JV's own patch categories (Patch Common's Category, core/paramsMore.ts) for
// the patch library. The presets' are as the JV holds them (core/presetCategories.ts, scanned from the JV); a factory
// USER patch is a PR-E patch under the same name, and takes its category. What's in USER now may differ: a category
// read from a loaded patch (a PatchCategories record, kept by the editor) takes their place.

import { BANKS, patchLabel, PATCHES_PER_BANK, type Bank } from "./banks";
import { getParam, patchName, type Patch } from "./patch";
import { PATCH_CATEGORIES } from "./paramsMore";
import { param } from "./paramValue";
import { PRESET_CATEGORIES } from "./presetCategories";
import { PRESET_NAMES, presetName, type UserNames } from "./presetNames";
import { matchesQuery } from "./search";

const presetCategory = (bankName: string, patch: number) => PRESET_CATEGORIES[bankName]?.[patch - 1];

const factoryUser = (patch: number) =>
  presetCategory("PR-E", PRESET_NAMES["PR-E"]!.indexOf(PRESET_NAMES.USER![patch - 1]!) + 1);

// Categories read from loaded patches, by patch label ("PR-A 005"): the raw Category value (1–38).
export type PatchCategories = Readonly<Record<string, number>>;

// The category the editor files a patch under: one read from the patch if known, else the preset's (or, for USER, the
// factory patch's).
export function patchCategory(bank: Bank, patch: number, read: PatchCategories = {}): string | undefined {
  const raw = read[patchLabel(bank, patch)];
  if (raw) return PATCH_CATEGORIES[raw];
  return bank.name === "USER" ? factoryUser(patch) : presetCategory(bank.name, patch);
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

// What the library knows: names seen on the JV over the manual's, categories read over the tables'.
export interface Known {
  names?: UserNames;
  categories?: PatchCategories;
}

// What a read of the USER bank adds: every slot's name and category as the JV has them.
export function knownWithUser(known: Known, user: readonly (Patch | undefined)[] | undefined): Known {
  if (!user) return known;
  const bank = BANKS.find((b) => b.name === "USER")!;
  const names: Record<number, string> = { ...known.names };
  let categories = known.categories ?? {};
  user.forEach((p, i) => {
    if (!p) return;
    names[i + 1] = patchName(p);
    categories = sawCategory(categories, bank, i + 1, getParam(p, param("patchCategory")));
  });
  return { names, categories };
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
