// The granular side's state, as pure functions: the live patch, the 16 slots, the DEL and AUDITION modes, and morph
// (docs/p6-design.md › Granular). The hook (useGranular.ts) keeps this, sends what changes and saves it.

import { morph, samePatch, type Patch } from "../core/patch";
import { emptySlots, type Slots } from "../core/patchSet";

export type Mode = "normal" | "del" | "audition";

export interface MorphState {
  base: Patch; // the live values when morph was turned on
  target: number | null; // a slot
  amount: number; // 0–1
}

export interface GranularState {
  patch: Patch;
  slots: Slots;
  mode: Mode;
  morph: MorphState | null;
  setFile: string | null;
  setName: string;
}

export const initialState = (patch: Patch): GranularState => ({
  patch, slots: emptySlots(), mode: "normal", morph: null, setFile: null, setName: "Untitled set",
});

// The slot whose patch the live values match, if any.
export const activeSlot = (s: GranularState) => s.slots.findIndex((slot) => slot && samePatch(slot.patch, s.patch));

const withSlot = (s: GranularState, i: number, slot: Slots[number]): GranularState => ({
  ...s, slots: s.slots.map((x, j) => (j === i ? slot : x)),
});

// A slot clicked (not in AUDITION, which holds instead). In DEL a stored slot is deleted; otherwise an empty slot
// stores the live patch and a stored one is recalled. While morphing, a stored slot becomes the target instead.
export function clickSlot(s: GranularState, i: number): GranularState {
  const slot = s.slots[i];
  if (s.morph) return slot ? morphTo(s, i, s.morph.amount) : s;
  if (s.mode === "del") return slot ? withSlot(s, i, null) : s;
  if (s.mode === "audition") return s;
  if (!slot) return withSlot(s, i, { name: `Patch ${i + 1}`, patch: { ...s.patch } });
  return { ...s, patch: { ...slot.patch } };
}

export const renameSlot = (s: GranularState, i: number, name: string): GranularState => {
  const slot = s.slots[i];
  return slot && name.trim() ? withSlot(s, i, { ...slot, name: name.trim() }) : s;
};

export const setParam = (s: GranularState, id: string, v: number): GranularState =>
  s.morph ? s : { ...s, patch: { ...s.patch, [id]: v } };

export function toggleMorph(s: GranularState): GranularState {
  if (s.morph) return { ...s, morph: null }; // keeps the blended values
  return { ...s, mode: "normal", morph: { base: { ...s.patch }, target: null, amount: 0 } };
}

export function morphTo(s: GranularState, target: number | null, amount: number): GranularState {
  if (!s.morph) return s;
  const m = { ...s.morph, target, amount: Math.max(0, Math.min(1, amount)) };
  const to = target === null ? null : s.slots[target]?.patch;
  return { ...s, morph: m, patch: to ? morph(m.base, to, m.amount) : { ...m.base } };
}

export const setMode = (s: GranularState, mode: Mode): GranularState => (s.morph ? s : { ...s, mode: s.mode === mode ? "normal" : mode });
