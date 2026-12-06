// The USER patch names seen on the JV (core/presetNames.ts), kept across sessions. Until a patch is seen its factory
// name stands; a load that reads back a different name records it.

import { useCallback, useState } from "react";
import type { Bank } from "../core/banks";
import { sawName, userNamesFrom, type UserNames } from "../core/presetNames";

const KEY = "jv2080.userNames";

function restore(): UserNames {
  try {
    return userNamesFrom(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

export function useUserNames() {
  const [seen, setSeen] = useState(restore);
  const saw = useCallback((bank: Bank, patch: number, name: string) => setSeen((cur) => {
    const next = sawName(cur, bank, patch, name);
    if (next === cur) return cur;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Remembering them is a convenience.
    }
    return next;
  }), []);
  return { seen, saw };
}
