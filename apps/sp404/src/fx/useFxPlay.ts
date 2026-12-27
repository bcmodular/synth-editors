// Playing the FX library (docs/sp404-design.md › FX): the DEL and AUDITION modes, LOCK per bus, morph per bus, and what
// pressing a preset, DEF or a scene does. Holding a stored preset or scene with AUDITION on (or Shift held) previews it,
// and letting go puts back what was there.

import { useCallback, useRef, useState } from "react";
import type { Bus } from "../core/fxTypes";
import {
  clearBus, deletePresetAt, deleteSceneAt, recallDefaults, recallPresetAt, recallSceneAt, slotsOn, storeDefaultsOn,
  storePresetAt, storeSceneAt, type Locks, type SlotRef,
} from "./fxLibrary";
import { applyMorph, morphTarget, startMorph, type BusMorph } from "./fxMorph";
import type { Buses } from "../core/fxModel";
import type { FxState } from "./fxState";
import { busName } from "../undo/labels";
import type { Change, FxStore } from "./useFxStore";

// DEL: a press deletes (a bus number clears its bus), until DEL is pressed again.
export type FxMode = "play" | "delete";

const LOCKS_KEY = "sp404.fxLocks";

function readLocks(): Set<Bus> {
  try {
    return new Set(JSON.parse(localStorage.getItem(LOCKS_KEY) ?? "[]") as Bus[]);
  } catch {
    return new Set();
  }
}

const toggled = <T>(set: ReadonlySet<T>, item: T): Set<T> => {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
};

type Morphs = Partial<Record<Bus, BusMorph>>;

// What a press on a preset slot does: in DEL mode delete it; else recall it, or store into it while it's empty.
function presetChange(mode: FxMode, ref: SlotRef, locks: Locks): Change {
  if (mode === "delete") return (s) => deletePresetAt(s, ref, locks);
  return (s) => (slotsOn(s, ref.bus)[ref.slot] ? recallPresetAt(s, ref) : storePresetAt(s, ref, locks));
}

function sceneChange(mode: FxMode, slot: number, locks: Locks): Change {
  if (mode === "delete") return (s) => deleteSceneAt(s, slot);
  return (s) => (s.scenes[slot] ? recallSceneAt(s, slot, locks) : storeSceneAt(s, slot));
}

const withBuses = (buses: Buses): Change => (s: FxState) => ({ ...s, buses });

// AUDITION: apply a change for as long as it's held, then put the buses back.
function usePreview(store: FxStore) {
  const before = useRef<Buses | null>(null);
  const hold = useCallback((change: Change) => {
    before.current ??= store.current.current.buses;
    store.apply(change);
  }, [store]);
  const release = useCallback(() => {
    if (before.current) store.apply(withBuses(before.current));
    before.current = null;
  }, [store]);
  const holding = useCallback(() => before.current !== null, []);
  return { hold, release, holding };
}

function useMorphs(store: FxStore) {
  const [morphs, setMorphs] = useState<Morphs>({});
  const latest = useRef(morphs);
  const put = (next: Morphs) => {
    latest.current = next;
    setMorphs(next);
  };
  // EXP: morph on (no target yet) or off (keeping the blend).
  const toggleMorph = useCallback((bus: Bus) => {
    const { [bus]: was, ...rest } = latest.current;
    put(was ? rest : { ...rest, [bus]: startMorph(store.current.current, bus) });
  }, [store]);
  const target = useCallback((bus: Bus, slot: number) => {
    put({ ...latest.current, [bus]: morphTarget(store.current.current, bus, slot) });
  }, [store]);
  const amount = useCallback((bus: Bus, value: number) => {
    const m = latest.current[bus];
    if (!m) return;
    const next = { ...m, amount: value };
    put({ ...latest.current, [bus]: next });
    store.apply((s) => applyMorph(s, bus, next), { label: `Morph on ${busName(bus)}`, mergeKey: `morph:${bus}` });
  }, [store]);
  const end = useCallback((bus: Bus) => {
    const { [bus]: _gone, ...rest } = latest.current;
    put(rest);
  }, []);
  return { morphs, toggleMorph, target, amount, end };
}

// The DEL and AUDITION modes, and LOCK per bus (locks are remembered between runs).
function useModes() {
  const [mode, setModeShown] = useState<FxMode>("play");
  const [locks, setLocks] = useState<Set<Bus>>(readLocks);
  const [audition, setAudition] = useState(false);
  const setMode = useCallback((next: FxMode) => setModeShown((m) => (m === next ? "play" : next)), []);
  const toggleLock = useCallback((bus: Bus) => setLocks((l) => {
    const next = toggled(l, bus);
    localStorage.setItem(LOCKS_KEY, JSON.stringify([...next]));
    return next;
  }), []);
  const toggleAudition = useCallback(() => setAudition((a) => !a), []);
  return { mode, setMode, locks, toggleLock, audition, toggleAudition };
}

type Modes = ReturnType<typeof useModes>;

// A held press previews only in play mode, and only something stored.
function previews(held: boolean, mode: FxMode, stored: unknown): boolean {
  if (mode !== "play") return false;
  return held && Boolean(stored);
}

// What a press on a slot does, for the undo step's name: delete in DEL mode, else recall what's there or store.
const pressVerb = (mode: FxMode, stored: unknown): string => (mode === "delete" ? "Delete" : stored ? "Recall" : "Store");

const storedSlot = (store: FxStore, { bus, slot }: SlotRef) => slotsOn(store.current.current, bus)[slot];

type Preview = ReturnType<typeof usePreview>;
type MorphControls = ReturnType<typeof useMorphs>;

function usePresses(store: FxStore, { mode, locks }: Modes, preview: Preview, morph: MorphControls) {
  // A preset slot pressed: the morph target while morph is on; else by mode (held with AUDITION or Shift: a preview).
  const pressPreset = useCallback((ref: SlotRef, held: boolean) => {
    const stored = storedSlot(store, ref);
    if (morph.morphs[ref.bus]) return void (stored && morph.target(ref.bus, ref.slot));
    if (previews(held, mode, stored)) return preview.hold((s) => recallPresetAt(s, ref));
    store.apply(presetChange(mode, ref, locks), { label: `${pressVerb(mode, stored)} preset on ${busName(ref.bus)}` });
  }, [mode, locks, morph, preview, store]);

  const pressScene = useCallback((slot: number, held: boolean) => {
    const stored = store.current.current.scenes[slot];
    if (previews(held, mode, stored)) return preview.hold((s) => recallSceneAt(s, slot, locks));
    store.apply(sceneChange(mode, slot, locks), { label: `${pressVerb(mode, stored)} FX scene ${slot + 1}` });
  }, [mode, locks, preview, store]);

  const pressDefaults = useCallback((bus: Bus) =>
    store.apply((s) => recallDefaults(s, bus), { label: `Recall defaults on ${busName(bus)}` }), [store]);
  // Store the bus's values as its effect's defaults (the Launchpad's Click + bus button).
  const storeDefaults = useCallback((bus: Bus) => store.apply((s) => storeDefaultsOn(s, bus, locks), { label: `Store defaults on ${busName(bus)}` }), [locks, store]);

  // A bus number in DEL mode clears the bus.
  const pressBus = useCallback((bus: Bus) => {
    if (mode !== "delete") return;
    morph.end(bus);
    store.apply((s) => clearBus(s, bus, locks), { label: `Clear ${busName(bus)}` });
  }, [mode, locks, morph, store]);

  return { pressPreset, pressScene, pressDefaults, storeDefaults, pressBus };
}

export function useFxPlay(store: FxStore) {
  const modes = useModes();
  const preview = usePreview(store);
  const morph = useMorphs(store);
  const presses = usePresses(store, modes, preview, morph);
  return {
    ...modes, ...presses, morphs: morph.morphs, toggleMorph: morph.toggleMorph, setMorphAmount: morph.amount,
    endMorph: morph.end, release: preview.release, auditioning: preview.holding,
  };
}

export type FxPlay = ReturnType<typeof useFxPlay>;
