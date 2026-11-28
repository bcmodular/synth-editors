// A set of 16 granular patches (the SET slots, docs/p6-design.md), saved as one JSON file.

import { cleanPatch, type Patch } from "./patch";

export const SLOTS = 16;

export interface Slot {
  name: string;
  patch: Patch;
}

export type Slots = (Slot | null)[];

export const emptySlots = (): Slots => Array.from({ length: SLOTS }, () => null);

export const setToJson = (slots: Slots) => JSON.stringify({ format: "p6-granular-set", version: 1, slots }, null, 2);

export function setFromJson(text: string): Slots {
  const raw = JSON.parse(text) as { format?: string; slots?: unknown };
  if (raw.format !== "p6-granular-set" || !Array.isArray(raw.slots)) throw new Error("Not a P-6 granular set");
  const slots = emptySlots();
  raw.slots.slice(0, SLOTS).forEach((s, i) => {
    if (!s || typeof s !== "object") return;
    const { name, patch } = s as { name?: unknown; patch?: unknown };
    slots[i] = { name: typeof name === "string" && name ? name : `Patch ${i + 1}`, patch: cleanPatch(patch) };
  });
  return slots;
}
