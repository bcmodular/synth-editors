// The settings of one FX slot's effect, as the desk has them. The full read of the desk only takes each slot's model,
// so the loaded model's parameters are read when a slot is looked at, and again when its model changes; after that
// the desk's notifications keep them current.

import { useEffect, useState } from "react";
import type { DeskCache } from "../core/cache";
import { SLOT_MIX, type Effect, type EffectParam } from "../core/effects";
import { fxParam } from "../core/fxPlanner";
import { readAll } from "../core/reader";
import type { Desk } from "../desk/useDesk";
import type { DeskValue } from "../core/value";

export type SlotValues = Record<string, DeskValue | undefined>; // by parameter name

export const settingsOf = (effect: Effect | null): EffectParam[] => (effect ? [SLOT_MIX, ...effect.params] : []);

const valuesOf = (cache: DeskCache, slot: number, settings: EffectParam[]): SlotValues =>
  Object.fromEntries(settings.map((x) => [x.name, cache.get(fxParam(slot, x).address)]));

export function useSlotValues(desk: Desk, slot: number, effect: Effect | null): SlotValues {
  const { cache, client, link } = desk;
  const [values, setValues] = useState<SlotValues>({});

  useEffect(() => {
    const settings = settingsOf(effect);
    const refresh = () => setValues(valuesOf(cache, slot, settings));
    refresh();
    const prefix = `/fx/${slot}/`;
    const off = cache.onChange((address) => {
      if (address.startsWith(prefix)) refresh();
    });
    const abort = new AbortController();
    if (client && link === "connected") void readAll(client, settings.map((x) => fxParam(slot, x)), undefined, abort.signal);
    return () => {
      off();
      abort.abort();
    };
  }, [cache, client, link, slot, effect]);

  return values;
}
