// What the editor has learnt about the JV's patches by loading them (only once the JV has confirmed it holds the patch
// asked for: useJvSession's loadFromBank), kept across sessions: USER names seen on the JV
// (core/presetNames.ts) and categories read from patches (core/patchCategories.ts). Until then the manual's names and
// the guessed categories stand.

import { useCallback, useState } from "react";
import type { Bank } from "../core/banks";
import { getParam, patchName, type Patch } from "../core/patch";
import { patchCategoriesFrom, sawCategory, type Known } from "../core/patchCategories";
import { param } from "../core/paramValue";
import { sawName, userNamesFrom } from "../core/presetNames";

const NAMES_KEY = "jv2080.learntNames";
const CATEGORIES_KEY = "jv2080.learntCategories";
// Kept before loads were checked against the JV (2026-12-06): wrong whenever the JV hadn't changed patch, so dropped.
const OLD_KEYS = ["jv2080.userNames", "jv2080.patchCategories"];

function restore<T>(key: string, from: (json: unknown) => T): T {
  try {
    return from(JSON.parse(localStorage.getItem(key) ?? "{}"));
  } catch {
    return from({});
  }
}

function keep(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Remembering it is a convenience.
  }
}

function restoreKnown(): Required<Known> {
  try {
    OLD_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Nothing kept, nothing to drop.
  }
  return { names: restore(NAMES_KEY, userNamesFrom), categories: restore(CATEGORIES_KEY, patchCategoriesFrom) };
}

// A patch loaded from a bank: its name (USER only) and its category, where they add to what's known.
function learn(known: Required<Known>, bank: Bank, number: number, patch: Patch): Required<Known> {
  const names = sawName(known.names, bank, number, patchName(patch));
  const categories = sawCategory(known.categories, bank, number, getParam(patch, param("patchCategory")));
  if (names !== known.names) keep(NAMES_KEY, names);
  if (categories !== known.categories) keep(CATEGORIES_KEY, categories);
  const same = names === known.names && categories === known.categories;
  return same ? known : { names, categories };
}

export function useKnownPatches() {
  const [known, setKnown] = useState(restoreKnown);
  const saw = useCallback((bank: Bank, number: number, patch: Patch) =>
    setKnown((cur) => learn(cur, bank, number, patch)), []);
  return { known, saw };
}
